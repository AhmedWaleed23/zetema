FROM node:24-bookworm-slim

WORKDIR /app

# Enable pnpm matching workspace lockfile
RUN corepack enable && corepack prepare pnpm@10.32.1 --activate

# Copy workspace manifests first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY lib/api-client-react/package.json lib/api-client-react/
COPY lib/api-spec/package.json lib/api-spec/
COPY lib/api-zod/package.json lib/api-zod/
COPY lib/db/package.json lib/db/
COPY artifacts/api-server/package.json artifacts/api-server/
COPY artifacts/explainit/package.json artifacts/explainit/
COPY scripts/package.json scripts/

RUN pnpm install --frozen-lockfile

# Copy full workspace source
COPY . .

# Optional Clerk build-time keys (unset by default for Reviewer-access deployments)
ARG VITE_CLERK_PUBLISHABLE_KEY=""
ARG VITE_CLERK_PROXY_URL=""
ENV VITE_CLERK_PUBLISHABLE_KEY=${VITE_CLERK_PUBLISHABLE_KEY}
ENV VITE_CLERK_PROXY_URL=${VITE_CLERK_PROXY_URL}

# Build workspace libraries, Vite SPA bundle, and Express API server bundle
RUN pnpm run typecheck:libs \
  && PORT=22646 BASE_PATH=/ pnpm --filter @workspace/explainit run build \
  && pnpm --filter @workspace/api-server run build

ENV NODE_ENV=production
ENV PORT=8080
ENV STATIC_WEB_DIR=/app/artifacts/explainit/dist/public

EXPOSE 8080

CMD ["node", "scripts/cloudrun-start.mjs"]
