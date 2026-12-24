#!/bin/bash
# Every check of the project, several side by side. tools/checks.sh [folder for their output] [how many at once]
cd "$(dirname "$0")/.." || exit 1; L=${1:-local/checks}; mkdir -p "$L"; rm -f "$L"/*.txt
run() { n=$1; shift; if "$@" > "$L/$n.txt" 2>&1; then echo "PASS $n"; else echo "FAIL $n"; tail -6 "$L/$n.txt" | cut -c1-400; return 1; fi; }; export -f run; export L
{ printf '%s\n' "types-pipeline npx tsc --noEmit -p pipeline" "types-web npx tsc --noEmit -p web" "types-server npx tsc --noEmit -p server" "secrets node pipeline/src/check-secrets.ts"; node -e "for (const m of require('./package.json').scripts.check.matchAll(/pipeline\/src\/(?:check|test)-([\w-]+)\.ts/g)) console.log(m[1], 'node', m[0])"; } | xargs -P "${2:-6}" -I{} bash -c 'run {}' && echo 全部通過
