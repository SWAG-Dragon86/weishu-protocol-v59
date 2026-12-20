FROM node:22.16.0-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY . .
RUN mkdir -p .cache plugins && chown -R node:node .cache plugins
USER node
EXPOSE 8080
CMD ["node","cloud-start.mjs"]
