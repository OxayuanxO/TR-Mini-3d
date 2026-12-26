#!/bin/bash
# The types of Cloudflare's runtime are made from wrangler.jsonc, not kept; then the service is checked against them.
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
npx wrangler types worker/cloudflare.d.ts --env-file /dev/null && npx tsc --noEmit -p worker
