#!/usr/bin/env bash
# Deploys the latest code on the droplet. Run from anywhere: ./scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Pulling latest code"
git pull --ff-only

echo "==> Installing dependencies"
pnpm install --frozen-lockfile

echo "==> Building"
pnpm build

echo "==> Applying database migrations"
pnpm db:deploy

echo "==> Restarting processes"
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

echo "==> Health check"
sleep 3
curl -fsS http://127.0.0.1:4000/v1/health && echo
echo "Deploy finished."
