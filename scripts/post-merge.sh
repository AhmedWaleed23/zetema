#!/bin/bash
set -e
pnpm install --frozen-lockfile
node scripts/prepare-explainit-dev.cjs
pnpm --filter @workspace/db run push
