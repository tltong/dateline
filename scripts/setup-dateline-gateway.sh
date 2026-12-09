#!/usr/bin/env bash
set -euo pipefail
PROJECT=dateline-bb0ff
REGION=asia-southeast1
RUNTIME="dateline-app-runtime@$PROJECT.iam.gserviceaccount.com"
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
case "$#:${1:-}" in
  0:) action=preview;;
  1:--apply) action=create;;
  1:--grant-only) action=grant;;
  *) echo "Usage: $0 [--apply|--grant-only]" >&2; exit 2;;
esac
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == 133153428389 ]]
echo 'Scope: datelineApi only. No Hosting or existing application endpoints will be redeployed.'
echo 'The browser may reach this gateway, but every operation requires Firebase sign-in.'
echo 'The existing keyless GitHub identity gets source update access only on datelineApi.'
if [[ "$action" == preview ]]; then echo 'Preview only. No changes made.'; exit 0; fi
[[ "$(gcloud iam service-accounts describe "$RUNTIME" --project="$PROJECT" --format='value(uniqueId)')" == 108776306792783330754 ]]
gcloud iam service-accounts describe "dateline-ci-functions@$PROJECT.iam.gserviceaccount.com" --project="$PROJECT" >/dev/null
gcloud iam roles describe datelineCiFunctionUpdate --project="$PROJECT" --format=json |
  python3 -c 'import json,sys; r=json.load(sys.stdin); assert not r.get("deleted") and r.get("stage")!="DISABLED" and set(r["includedPermissions"])=={"cloudfunctions.functions.get","cloudfunctions.functions.update"}'
if [[ "$action" == create ]]; then
  python3 "$ROOT/scripts/dateline-gateway-iam.py" absent
else
  python3 "$ROOT/scripts/dateline-gateway-iam.py" existing
fi
read -r -p "Type $PROJECT to set up the gateway: " response
[[ "$response" == "$PROJECT" ]] || { echo 'Cancelled.'; exit 2; }
umask 077
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
if [[ "$action" == create ]]; then
  cd "$ROOT/app"
  ENVFILE="functions/.env.$PROJECT"
  [[ ! -e "$ENVFILE" && ! -e functions/.env ]] || { echo 'Use a clean checkout; environment file already exists.' >&2; exit 2; }
  trap 'rm -f -- "$ENVFILE"; rm -rf -- "$temp"' EXIT
  node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)'
  npm ci --prefix functions --no-audit --no-fund
  npm test --prefix functions
  printf 'DATELINE_RUNTIME_ACCOUNT=%s\nMEDIA_BUCKET=%s.firebasestorage.app\n' "$RUNTIME" "$PROJECT" > "$ENVFILE"
  ok=1
  npx --yes firebase-tools@15.38.1 deploy --project "$PROJECT" --non-interactive --only functions:dateline-app:datelineApi 2>&1 |
    tee "$temp/deploy.log" || ok=0
  if [[ "$ok" != 1 ]] && ! grep -Fq 'Functions successfully deployed but could not set up cleanup policy' "$temp/deploy.log"; then
    echo 'Deployment did not finish; inspect before retrying.' >&2
    exit 1
  fi
fi
python3 "$ROOT/scripts/dateline-gateway-iam.py" existing
http=$(curl -sS --max-time 30 --retry 2 -o "$temp/body" -w '%{http_code}' \
  -H 'Content-Type: application/json' --data '{"data":{"version":1,"operation":"system.ping"}}' \
  "https://$REGION-$PROJECT.cloudfunctions.net/datelineApi")
[[ "$http" == 401 ]]
python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["error"]["status"]=="UNAUTHENTICATED"' "$temp/body"
python3 "$ROOT/scripts/dateline-gateway-iam.py" grant
echo 'Dateline gateway live; sign-in required; scoped GitHub access verified.'
