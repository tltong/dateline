#!/usr/bin/env bash
# Installs only the sandbox checkout, wallet and token-gated date functions. No Hosting.
set -euo pipefail
PROJECT=dateline-bb0ff
REGION=asia-southeast1
URL="https://$REGION-$PROJECT.cloudfunctions.net/stripeWebhook"
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../app"
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == 133153428389 ]]
for key in STRIPE_TEST_WEBHOOK_SECRET STRIPE_TEST_SECRET_KEY; do
  [[ -n "$(gcloud secrets versions list "$key" --project="$PROJECT" --filter=state=ENABLED --limit=1 --format='value(name)')" ]] || { echo "Missing enabled $key." >&2; exit 2; }
done
ENVFILE="functions/.env.$PROJECT"
[[ ! -e "$ENVFILE" ]] || { echo "Use a clean checkout (would overwrite $ENVFILE)." >&2; exit 2; }
read -r -p "Approved Dateline tester invite IDs (comma-separated, no spaces): " testers
[[ "$testers" =~ ^[a-zA-Z0-9_-]{1,128}(,[a-zA-Z0-9_-]{1,128}){0,19}$ ]] || { echo 'Enter one to twenty valid invite IDs.' >&2; exit 2; }
read -r -p "Type $PROJECT to deploy sandbox Checkout and date functions: " answer
[[ "$answer" == "$PROJECT" ]]
npm ci --prefix functions
npm test --prefix functions
node --test scripts/*.test.mjs
LOG=$(mktemp)
BODY=$(mktemp)
trap 'rm -f "$ENVFILE" "$LOG" "$BODY"' EXIT
printf 'DATELINE_RUNTIME_ACCOUNT=dateline-app-runtime@%s.iam.gserviceaccount.com\nMEDIA_BUCKET=%s.firebasestorage.app\nDATELINE_STRIPE_TEST_UIDS=%s\n' "$PROJECT" "$PROJECT" "$testers" > "$ENVFILE"
only=functions:dateline-app:stripeWebhook,functions:dateline-app:startTokenPurchase,functions:dateline-app:getMyPaymentStatus,functions:dateline-app:getMyTokenWallet,functions:dateline-app:acceptApplicant,functions:dateline-app:confirmDate
if ! npx --yes firebase-tools@15.38.1 deploy --project "$PROJECT" --non-interactive --only "$only" 2>&1 | tee "$LOG"; then
  grep -q 'Error: Functions successfully deployed but could not set up cleanup policy' "$LOG" || exit 1
fi
status=$(curl -sS --max-time 20 --output "$BODY" --write-out '%{http_code}' -H 'Content-Type: application/json' --data '{}' "$URL")
[[ "$status" == 400 ]] && grep -Fq 'missing_stripe_signature' "$BODY"
echo 'Sandbox date-flow backend deployed. No live Stripe payments and no Hosting changes.'
