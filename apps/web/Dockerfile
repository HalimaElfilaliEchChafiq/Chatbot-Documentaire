# Build context: the repository root.
FROM node:24.24.0-alpine3.25 AS build
WORKDIR /repo
RUN npm install --global pnpm@10.18.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web
COPY apps/web apps/web
RUN pnpm --filter web build

FROM node:24.24.0-alpine3.25
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# The runtime needs Node only. Removing the package managers also removes their known vulnerabilities.
# One more try after a pause, because a short network failure would stop the whole build.
RUN (apk upgrade --no-cache || (sleep 15 && apk upgrade --no-cache)) \
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn*
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public apps/web/public
USER 1000
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s \
  CMD ["wget", "-q", "--spider", "http://127.0.0.1:3000/sign-in"]
CMD ["node", "apps/web/server.js"]
