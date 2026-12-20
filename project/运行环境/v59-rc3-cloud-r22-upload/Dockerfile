FROM node:22.16.0-alpine AS assets
ARG ASSET_BUNDLE_URL
ARG ASSET_BUNDLE_SHA256
RUN mkdir -p /bundle && test -n "$ASSET_BUNDLE_URL" && test -n "$ASSET_BUNDLE_SHA256" \
 && wget -q -O /tmp/assets.tar.gz "$ASSET_BUNDLE_URL" \
 && printf "%s  /tmp/assets.tar.gz\n" "$ASSET_BUNDLE_SHA256" | sha256sum -c - \
 && tar -xzf /tmp/assets.tar.gz -C /bundle && rm /tmp/assets.tar.gz
FROM node:22.16.0-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY . .
COPY --from=assets /bundle/public/assets ./public/assets
RUN mkdir -p .cache plugins && chown -R node:node .cache plugins
USER node
EXPOSE 8080
CMD ["node","cloud-start.mjs"]
