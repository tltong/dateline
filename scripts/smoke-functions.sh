#!/usr/bin/env bash
set -euo pipefail
url=http://127.0.0.1:5001/demo-dateline/asia-southeast1/datelineHealth
curl --fail --silent --show-error --max-time 10 "$url" | node -e '
  const assert = require("node:assert/strict");
  const fs = require("node:fs");
  assert.deepEqual(JSON.parse(fs.readFileSync(0, "utf8")), { ok: true });
'
status=$(curl --silent --show-error --max-time 10 --request POST --output /dev/null --write-out '%{http_code}' "$url")
test "$status" = 405
