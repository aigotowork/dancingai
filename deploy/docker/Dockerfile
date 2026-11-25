ARG NODE_IMAGE=node:24.21.0-bookworm-slim
FROM ${NODE_IMAGE} AS native
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/inspection
COPY package.json package-lock.json ./
COPY packages ./packages
RUN npm ci --ignore-scripts --no-audit --no-fund && npm_config_build_from_source=true npm_config_nodedir=/usr/local npm rebuild better-sqlite3
COPY scripts/check-package.mjs ./scripts/check-package.mjs
RUN node scripts/check-package.mjs
# Public runtime images contain compiled modules, never first-party TypeScript or source maps.
# @dancingai/cli uses .mjs modules from its src directory at runtime.
RUN find node_modules -type f -name '*.map' -delete && \
    rm -rf node_modules/@dancingai/api/src node_modules/@dancingai/feedback/src \
      node_modules/@dancingai/inspection-contracts/src node_modules/@dancingai/service-contract/src \
      node_modules/@icomment/sources/src node_modules/@dancingai/api/assets/workbench/bundled/closure.json
FROM ${NODE_IMAGE}
ENV NODE_ENV=production
WORKDIR /opt/inspection
COPY --from=native /opt/inspection/node_modules ./node_modules
COPY package.json run.mjs admin.mjs inspection-storage.mjs smoke.mjs ./
COPY scripts/health.mjs scripts/access.mjs scripts/access-smoke.mjs scripts/feedback-bytes.mjs scripts/project-secrets.mjs ./scripts/
RUN mkdir /data /private && chown node:node /data /private
USER node
EXPOSE 8822
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 CMD ["node", "run.mjs", "health"]
ENTRYPOINT ["node", "run.mjs"]
CMD ["serve"]
