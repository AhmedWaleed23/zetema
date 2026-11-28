#!/bin/sh
# Reserved-assignment evaluation. Run only after the candidate, cases, rubric and expected support
# boundary are frozen, with a filled copy of holdout-template.json kept outside the checkout:
#   artifacts/api-server/tests/live/holdout.sh <free|gemini> <env-file> <filled-cases.json> <private-out-dir>
# The same statement, drafts, requests and model run twice from empty databases: library on, then off.
set -eu
PROFILE=$1 ENVFILE=$2 CASES=$3 OUT=$4
HERE=$(dirname "$0")
grep -q REPLACE "$CASES" && { echo "fill in every REPLACE value first" >&2; exit 2; }
mkdir -p "$OUT"
STAMP=$(date +%Y%m%d%H%M%S)
cp "$CASES" artifacts/api-server/generated-artifacts/holdout-cases.json
trap 'rm -f artifacts/api-server/generated-artifacts/holdout-cases.json' EXIT
for LIB in on off; do
  RUN=holdout_${LIB}_$STAMP LIBRARY=$LIB "$HERE/run.sh" "$PROFILE" "$ENVFILE" main,baseline "$OUT/holdout-$PROFILE-library-$LIB.json" artifacts/api-server/generated-artifacts/holdout-cases.json
done
node "$HERE/report.mjs" "$CASES" "$OUT/holdout-$PROFILE.md" "$OUT/holdout-$PROFILE-blind.json" "$OUT/holdout-$PROFILE-key.json" - \
  "library-on=$OUT/holdout-$PROFILE-library-on.json" "library-off=$OUT/holdout-$PROFILE-library-off.json"
