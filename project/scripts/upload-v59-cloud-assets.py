"""Upload an immutable playtest asset archive to the linked Railway project's private bucket."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ROOT / '运行环境'
CLI = RUNTIME / 'railway-cli/node_modules/@railway/cli/bin/railway.exe'
sys.path.insert(0, str(RUNTIME / 'railway-cli/python-s3'))
import boto3
from boto3.s3.transfer import TransferConfig
from botocore.config import Config
from botocore.exceptions import ClientError


def railway(directory, *args, value=None):
    result = subprocess.run([str(CLI), *args], cwd=directory, input=value,
                            capture_output=True, text=True, encoding='utf-8')
    if result.returncode:
        # Variable commands can contain a temporary signed link; never echo their output.
        raise RuntimeError(f'Railway {args[0]} failed (exit {result.returncode})')
    return result.stdout


def hash_file(file):
    sha = hashlib.sha256()
    with file.open('rb') as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b''):
            sha.update(chunk)
    return sha.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='Railway-linked full cloud deployment directory')
    parser.add_argument('archive', type=Path, help='tar.gz containing public/assets')
    parser.add_argument('--bucket', default='game-assets')
    parser.add_argument('--service', default='game')
    args = parser.parse_args()
    directory, archive = args.directory.resolve(), args.archive.resolve()
    revision = json.loads((directory/'data/config.json').read_text(encoding='utf-8'))['weishuHumanPlaytest']['feedbackRevision']
    size = archive.stat().st_size
    digest = hash_file(archive)
    key = f'playtest-r{revision}/assets-{digest[:16]}.tar.gz'
    credentials = json.loads(railway(directory, 'bucket', 'credentials', '--bucket', args.bucket, '--json'))
    bucket = credentials['bucketName']
    client = boto3.client('s3', endpoint_url=credentials['endpoint'],
                          region_name=credentials['region'],
                          aws_access_key_id=credentials['accessKeyId'],
                          aws_secret_access_key=credentials['secretAccessKey'],
                          config=Config(signature_version='s3v4', s3={'addressing_style': 'virtual'},
                                        request_checksum_calculation='when_required',
                                        response_checksum_validation='when_required',
                                        connect_timeout=15, read_timeout=90,
                                        retries={'max_attempts': 5, 'mode': 'standard'}))
    def matches():
        try:
            head = client.head_object(Bucket=bucket, Key=key)
        except ClientError as error:
            if error.response['Error']['Code'] in ('404', 'NoSuchKey', 'NotFound'):
                return False
            raise
        return head['ContentLength'] == size and head.get('Metadata', {}).get('sha256') == digest

    if not matches():
        sent = 0
        last = 0
        lock = threading.Lock()

        def progress(amount):
            nonlocal sent, last
            with lock:
                sent += amount
                if sent - last >= 64 * 1024 * 1024 or sent >= size:
                    print(f'Uploaded {min(sent, size)/2**20:.0f}/{size/2**20:.0f} MiB', flush=True)
                    last = sent

        client.upload_file(str(archive), bucket, key,
                           ExtraArgs={'ContentType': 'application/gzip', 'Metadata': {'sha256': digest}},
                           Config=TransferConfig(multipart_threshold=16*2**20, multipart_chunksize=16*2**20,
                                                 max_concurrency=6), Callback=progress)
    if not matches():
        raise RuntimeError('Uploaded asset archive size or digest metadata does not match')
    url = client.generate_presigned_url('get_object', Params={'Bucket': bucket, 'Key': key}, ExpiresIn=86400)
    railway(directory, 'variable', 'set', 'ASSET_BUNDLE_URL', '--stdin', '--service', args.service,
            '--skip-deploys', '--json', value=url)
    railway(directory, 'variable', 'set', 'ASSET_BUNDLE_SHA256', '--stdin', '--service', args.service,
            '--skip-deploys', '--json', value=digest)
    receipt = {'revision': revision, 'bucket': args.bucket, 'object': key, 'bytes': size, 'sha256': digest}
    (archive.parent/'cloud-asset-upload.json').write_text(json.dumps(receipt, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(receipt), flush=True)


if __name__ == '__main__':
    main()
