#!/usr/bin/env bash
# Creates Hosting-only assets in an ephemeral checkout for the live deploy.
# Build the Dateline camera bundle in this ephemeral checkout.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
test -f app/public/index.html
test -f public/index.html
test ! -e app/public/diagnostics.html
test ! -e app/public/dateline-release.json
npm ci --prefix app/liveness-build --no-audit --no-fund
npm run build --prefix app/liveness-build
while IFS= read -r -d '' path; do
  relative=${path#public/}
  [[ "$relative" == index.html ]] && continue
  target="app/public/$relative"
  if [[ -e "$target" ]]; then
    cmp -- "$path" "$target" >/dev/null || { echo "Hosting asset collision: $relative" >&2; exit 1; }
  else
    install -D -m 0644 -- "$path" "$target"
  fi
done < <(find public -type f -print0)
cp -- public/index.html app/public/diagnostics.html
printf '%s\n' '{"enabled":true,"firebaseProject":"dateline-bb0ff"}' > app/public/dateline-release.json
