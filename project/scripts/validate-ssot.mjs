import {auditSSOT} from '../src/ssot.mjs';
const r=auditSSOT();console.log(JSON.stringify(r,null,2));if(!r.ok)process.exitCode=2;
