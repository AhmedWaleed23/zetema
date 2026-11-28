#!/bin/sh
# Starts the local harness API for one model profile and replays a frozen case file against it.
# Run from the repository root on the Docker host:
#   artifacts/api-server/tests/live/run.sh <free|gemini|fixture> <env-file or -> <phases> <out.json> [cases.json]
# The env file holds OPENROUTER_API_KEY for that profile only and stays outside the checkout.
# LIBRARY=off switches the diagnosis library off; UNCAPPED=0 keeps the app's normal request caps.
# RUN=<name> uses a separate, empty database for that run (isolated accounts and plans).
# The paid profile needs PAID_MAX_REQUESTS and PAID_MAX_USD from the owner's written authorization.
set -eu
PROFILE=$1 ENVFILE=$2 PHASES=$3 OUT=$4
CASES=${5:-artifacts/api-server/tests/live/cases.json}
NODE=${NODE_CONTAINER:-explainit-node} PG=${PG_CONTAINER:-explainit-pg}
DB=explainit_live_${RUN:-$PROFILE}
set -- -e NODE_ENV=development -e HARNESS_HOST=127.0.0.1 -e DATABASE_URL=postgres://postgres:dev@$PG:5432/$DB \
  -e EXPLAINIT_DIAGNOSIS_LIBRARY=${LIBRARY:-on} -e LOG_LEVEL=${LOG_LEVEL:-info}
[ "${UNCAPPED:-1}" = 1 ] && set -- "$@" -e EXPLAINIT_LOCAL_UNCAPPED_INFERENCE=1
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
docker exec "$NODE" sh -c 'pkill -f 'generated-artifacts/[e]2e-server.mjs' || true'
docker exec -w /workspace/artifacts/api-server "$NODE" node tests/e2e/build.mjs
docker exec -d "$@" -w /workspace/artifacts/api-server "$NODE" sh -c 'node --enable-source-maps generated-artifacts/e2e-server.mjs >/tmp/rc-server.log 2>&1'
i=0
until docker exec "$NODE" curl -fs -b e2e_user=ready http://127.0.0.1:8080/api/status >/dev/null 2>&1; do
  i=$((i + 1)); [ $i -gt 90 ] && { echo "the harness API did not start" >&2; exit 1; }; sleep 2
done
docker exec -w /workspace/artifacts/api-server "$NODE" sh -c 'cat "$1" >/tmp/rc-cases.json && pnpm exec esbuild tests/live/compare.ts --bundle --platform=node --format=cjs --external:pg-native --log-level=warning --outfile=generated-artifacts/live-compare.cjs' sh "/workspace/$CASES"
# REVIEWERS=2 starts that many independent accounts at the same moment; each gets its own result file.
N=${REVIEWERS:-1}
if [ "$N" = 1 ]; then
  docker exec "$@" -w /workspace/artifacts/api-server "$NODE" node generated-artifacts/live-compare.cjs /tmp/rc-cases.json /tmp/rc-out.json "$PROFILE" "$PHASES"
  docker cp "$NODE":/tmp/rc-out.json "$OUT" >/dev/null
  echo "wrote $OUT"
else
  for k in $(seq 1 "$N"); do
    docker exec "$@" -w /workspace/artifacts/api-server "$NODE" node generated-artifacts/live-compare.cjs /tmp/rc-cases.json /tmp/rc-out-$k.json "$PROFILE$k" "$PHASES" &
  done
  wait
  for k in $(seq 1 "$N"); do
    docker cp "$NODE":/tmp/rc-out-$k.json "${OUT%.json}-$k.json" >/dev/null
    echo "wrote ${OUT%.json}-$k.json"
  done
fi
