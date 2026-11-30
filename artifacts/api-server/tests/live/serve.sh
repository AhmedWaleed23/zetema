#!/bin/sh
# Starts the local harness API and web app for one model profile and leaves them running, for
# browser sessions at http://127.0.0.1:5173 (sign in at /sign-in with any test name).
# Run from the repository root on the Docker host:
#   artifacts/api-server/tests/live/serve.sh <free|gemini|fixture> <env-file or -> [stop]
# The env file holds OPENROUTER_API_KEY for that profile only and stays outside the checkout.
# UNCAPPED=1 lifts the app's own request caps (demo profile); the default keeps them (limits on).
# RUN=<name> uses a separate database. The paid profile needs PAID_MAX_REQUESTS and PAID_MAX_USD
# from the owner's written authorization; the ceilings count every paid request in that database.
set -eu
PROFILE=$1 ENVFILE=$2
NODE=${NODE_CONTAINER:-explainit-node} PG=${PG_CONTAINER:-explainit-pg}
docker exec "$NODE" sh -c "pkill -f 'generated-artifacts/[e]2e-server.mjs' || true; pkill -f '[v]ite.e2e.config' || true"
[ "${3:-}" = stop ] && exit 0
DB=explainit_live_${RUN:-$PROFILE}
set -- -e NODE_ENV=development -e HARNESS_HOST=127.0.0.1 -e DATABASE_URL=postgres://postgres:dev@$PG:5432/$DB \
  -e EXPLAINIT_DIAGNOSIS_LIBRARY=${LIBRARY:-on} -e LOG_LEVEL=${LOG_LEVEL:-info}
[ "${UNCAPPED:-0}" = 1 ] && set -- "$@" -e EXPLAINIT_LOCAL_UNCAPPED_INFERENCE=1
case $PROFILE in
  free) MODEL=nvidia/nemotron-3.5-super-vl:free; set -- "$@" --env-file "$ENVFILE" -e HARNESS_PROVIDER=none ;;
  gemini) MODEL=google/gemini-3.1-flash-lite
    set -- "$@" --env-file "$ENVFILE" -e HARNESS_PROVIDER=none -e EXPLAINIT_PAID_INFERENCE=1 -e EXPLAINIT_PAID_MODELS=$MODEL \
      -e EXPLAINIT_PAID_MAX_REQUESTS="$PAID_MAX_REQUESTS" -e EXPLAINIT_PAID_MAX_USD="$PAID_MAX_USD" ;;
  fixture) MODEL=harness-fixture:free; set -- "$@" -e HARNESS_PROVIDER=fixture ;;
  *) echo "unknown profile $PROFILE" >&2; exit 2 ;;
esac
set -- "$@" -e OPENROUTER_MODEL=$MODEL -e OPENROUTER_VISION_MODEL=$MODEL

docker exec "$PG" psql -U postgres -tc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 ||
  docker exec "$PG" psql -U postgres -qc "CREATE DATABASE $DB"
docker exec -e DATABASE_URL=postgres://postgres:dev@$PG:5432/$DB -w /workspace "$NODE" pnpm --filter @workspace/db run push-force >/dev/null
docker exec -w /workspace/artifacts/api-server "$NODE" node tests/e2e/build.mjs
docker exec -d "$@" -w /workspace/artifacts/api-server "$NODE" sh -c 'node --enable-source-maps generated-artifacts/e2e-server.mjs >/tmp/live-server.log 2>&1'
docker exec -d -w /workspace/artifacts/explainit "$NODE" sh -c 'pnpm run e2e-web >/tmp/live-web.log 2>&1'
i=0
until docker exec "$NODE" curl -fs -b e2e_user=ready http://127.0.0.1:8080/api/status >/dev/null 2>&1 &&
  docker exec "$NODE" curl -fs http://127.0.0.1:5173/ >/dev/null 2>&1; do
  i=$((i + 1)); [ $i -gt 90 ] && { echo "the harness did not start" >&2; exit 1; }; sleep 2
done
echo "serving $(git rev-parse --short HEAD) with $MODEL on http://127.0.0.1:5173 (database $DB, request caps $([ "${UNCAPPED:-0}" = 1 ] && echo lifted || echo on))"
