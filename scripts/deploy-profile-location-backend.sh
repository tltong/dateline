#!/usr/bin/env bash
# Run in an authorized Dateline Cloud Shell. Does not change Hosting.
set -euo pipefail
PROJECT=dateline-bb0ff
REGION=asia-southeast1
API=geocoding-backend.googleapis.com
KEY_ID=dateline-profile-geocoding
SECRET=GEOCODING_API_KEY
FIREBASE=(npx --yes firebase-tools@15.38.1)
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../app"
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == 133153428389 ]]
"${FIREBASE[@]}" apps:list WEB --project "$PROJECT" >/dev/null
npm ci --prefix functions
npm test --prefix functions
node --test scripts/*.test.mjs
ENVFILE="functions/.env.$PROJECT"
[[ ! -e "$ENVFILE" ]] || { echo "Use a clean checkout (would overwrite $ENVFILE)." >&2; exit 2; }
echo "Enable Geocoding, provision an API-restricted server key if needed, and deploy four profile functions. Hosting stays unchanged."
read -r -p "Type $PROJECT to deploy: " confirmed
[[ "$confirmed" == "$PROJECT" ]]
gcloud services enable "$API" apikeys.googleapis.com --project="$PROJECT" --quiet
if [[ -z "$(gcloud secrets versions list "$SECRET" --project="$PROJECT" --filter='state=ENABLED' --limit=1 --format='value(name)' 2>/dev/null || true)" ]]; then
 if ! gcloud services api-keys describe "$KEY_ID" --project="$PROJECT" --location=global >/dev/null 2>&1; then
  gcloud services api-keys create --key-id="$KEY_ID" --display-name='Dateline profile geocoding' --api-target="service=$API" --project="$PROJECT" --no-user-output-enabled
 fi
 [[ "$(gcloud services api-keys describe "$KEY_ID" --project="$PROJECT" --location=global --format='value(restrictions.apiTargets[0].service)')" == "$API" ]]
 gcloud services api-keys get-key-string "$KEY_ID" --project="$PROJECT" --location=global --format='value(keyString)' |
   tr -d '\r\n' | "${FIREBASE[@]}" functions:secrets:set "$SECRET" --project "$PROJECT" --data-file=- --non-interactive
fi
# Confirm the restricted key works against a public Kuala Lumpur landmark before releasing code.
gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT" |
 node -e 'const k=require("node:fs").readFileSync(0,"utf8").trim();const u=new URL("https://maps.googleapis.com/maps/api/geocode/json");u.search=new URLSearchParams({key:k,latlng:"3.158,101.712",language:"en"});fetch(u,{signal:AbortSignal.timeout(10000)}).then(r=>r.json()).then(j=>{if(j.status!=="OK"||!j.results.some(r=>r.address_components.some(c=>c.types.includes("country")&&c.short_name==="MY")))throw Error();console.log("Geocoding key verified for Malaysia.");}).catch(()=>{console.error("Geocoding could not be verified. If the key was just created, wait a minute and rerun.");process.exitCode=1;});'
printf 'DATELINE_RUNTIME_ACCOUNT=dateline-app-runtime@%s.iam.gserviceaccount.com\nMEDIA_BUCKET=%s.firebasestorage.app\n' "$PROJECT" "$PROJECT" > "$ENVFILE"
trap 'rm -f "$ENVFILE"' EXIT
"${FIREBASE[@]}" deploy --project "$PROJECT" --non-interactive --only functions:dateline-app:suggestProfileLocation,functions:dateline-app:saveProfileDraft,functions:dateline-app:completeProfile,functions:dateline-app:updateMyProfile
gcloud functions describe suggestProfileLocation --gen2 --project="$PROJECT" --region="$REGION" --format='table(name,state)'
