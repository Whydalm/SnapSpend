FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS dependencies
RUN pnpm install --prod --frozen-lockfile

FROM base AS frontend
RUN pnpm install --frozen-lockfile
COPY frontend/scripts ./frontend/scripts
RUN pnpm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 TZ=America/Toronto
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json server.js ./
COPY backend ./backend
COPY db ./db
COPY frontend/index.html ./frontend/
COPY frontend/assets ./frontend/assets
COPY frontend/styles ./frontend/styles
COPY --from=frontend /app/frontend/dist ./frontend/dist
USER node
EXPOSE 3000
CMD ["node", "server.js"]
