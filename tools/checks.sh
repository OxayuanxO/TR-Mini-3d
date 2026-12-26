#!/bin/bash
# Every check of the project, several side by side. tools/checks.sh [folder for their output] [how many at once]
cd "$(dirname "$0")/.." || exit 1
L=${1:-local/checks}
mkdir -p "$L"
rm -f "$L"/*.txt
run() {
  n=$1
  shift
  if "$@" >"$L/$n.txt" 2>&1; then
    echo "PASS $n"
  else
    echo "FAIL $n"
    tail -6 "$L/$n.txt" | cut -c1-400
    return 1
  fi
}
export -f run
export L
# the longest first, so that none of them is left running alone at the end
long="tests/model/lines.ts tests/scene/tunnel.ts tests/scene/seams.ts tests/scene/rails.ts tests/scene/decks.ts tests/scene/ride.ts tests/scene/stations.ts"
{
  for t in $long $(ls tests/*/*.ts | grep -vxF "$(tr ' ' '\n' <<<"$long")"); do
    n=${t#tests/}
    n=${n%.ts}
    echo "${n/\//-} node $t"
  done
  printf '%s\n' "types-pipeline npx tsc --noEmit -p pipeline" "types-web npx tsc --noEmit -p web" \
    "types-tools npx tsc --noEmit -p tools" "types-worker bash tools/types-worker.sh" "secrets node pipeline/src/check-secrets.ts" "style node tools/check-style.ts" "format npx prettier --check **/*.{ts,mjs,css,js} --log-level warn"
} | xargs -P "${2:-$(nproc)}" -I{} bash -c 'run {}' && echo 全部通過
