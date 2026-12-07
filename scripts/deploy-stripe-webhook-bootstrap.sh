#!/usr/bin/env bash
# First pass only: creates a stable Stripe test destination and processes nothing.
set -euo pipefail
PROJECT=dateline-bb0ff
REGION=asia-southeast1
URL="https://$REGION-$PROJECT.cloudfunctions.net/stripeWebhook"
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../app"
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == 133153428389 ]]
ENVFILE="functions/.env.$PROJECT"
[[ ! -e "$ENVFILE" ]] || { echo "Use a clean checkout (would overwrite $ENVFILE)." >&2; exit 2; }
read -r -p "Type $PROJECT to deploy the paused Stripe endpoint only: " answer
[[ "$answer" == "$PROJECT" ]]
npm ci --prefix functions
npm test --prefix functions
LOG=$(mktemp)
BODY=$(mktemp)
trap 'rm -f "$ENVFILE" "$LOG" "$BODY"' EXIT
printf 'DATELINE_RUNTIME_ACCOUNT=dateline-app-runtime@%s.iam.gserviceaccount.com\nMEDIA_BUCKET=%s.firebasestorage.app\n' "$PROJECT" "$PROJECT" > "$ENVFILE"
if ! npx --yes firebase-tools@15.38.1 deploy --project "$PROJECT" --non-interactive --only functions:dateline-app:stripeWebhook 2>&1 | tee "$LOG"; then
  grep -q 'Error: Functions successfully deployed but could not set up cleanup policy' "$LOG" || exit 1
fi
for attempt in 1 2 3 4 5; do
  status=$(curl -sS --max-time 20 --output "$BODY" --write-out '%{http_code}' -H 'Content-Type: application/json' --data '{}' "$URL") || status=000
  if [[ "$status" == 503 ]] && grep -Fq 'stripe_webhook_not_configured' "$BODY"; then
    printf '\nVerified Stripe sandbox endpoint (intentionally paused):\n%s\n' "$URL"
    exit 0
  fi
  sleep 4
done
echo 'Could not verify that the endpoint is reachable and paused.' >&2
exit 1
