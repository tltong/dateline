#!/usr/bin/env bash
# First Dateline app backend deploy. Does not publish Hosting or enable checkout.
set -euo pipefail
PROJECT=dateline-bb0ff
NUMBER=133153428389
REGION=asia-southeast1
RUNTIME_NAME=dateline-app-runtime
RUNTIME="$RUNTIME_NAME@$PROJECT.iam.gserviceaccount.com"
BUCKET="$PROJECT.firebasestorage.app"
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
FIREBASE=(npx --yes firebase-tools@15.38.1)
case "${1:-}" in
  ''|--apply) ;;
  *) echo "Usage: bash $0 [--apply]" >&2; exit 2 ;;
esac
[[ $# -le 1 ]]
for cli in gcloud node npm npx python3; do command -v "$cli" >/dev/null || { echo "Missing $cli." >&2; exit 2; }; done
node -e 'if (+process.versions.node.split(".")[0] < 22) { console.error("Use Node.js 22 or later.");process.exit(2); }'
ACTUAL=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
[[ "$ACTUAL" == "$NUMBER" ]] || { echo 'Wrong project number.' >&2; exit 2; }
ACCOUNT=$(gcloud auth list --filter='status:ACTIVE' --format='value(account)')
[[ -n "$ACCOUNT" ]]
VERSION=$(gcloud secrets versions list PLACES_API_KEY --project="$PROJECT" --filter='state=ENABLED' --limit=1 --format='value(name)')
[[ -n "$VERSION" ]] || { echo 'No enabled PLACES_API_KEY version.' >&2; exit 2; }
gcloud firestore databases describe --database='(default)' --project="$PROJECT" --format='value(name)'
gcloud storage buckets describe "gs://$BUCKET" --project="$PROJECT" --format='value(name)'
printf 'Project: %s (%s)\nAccount: %s\n' "$PROJECT" "$NUMBER" "$ACCOUNT"
echo 'Plan: deploy only the dateline-app Functions, default database indexes, and app Storage rules.'
echo 'Creates a separate runtime identity. Does not change Hosting, Firestore rules, diagnostics or payments.'
if [[ "${1:-}" != '--apply' ]]; then echo 'Preview only. Rerun with --apply to make changes.'; exit 0; fi
cd "$ROOT/app"
# Fail before IAM changes if the Firebase CLI cannot access the project.
"${FIREBASE[@]}" apps:list WEB --project "$PROJECT" >/dev/null
npm ci --prefix functions
npm test --prefix functions
node --test scripts/*.test.mjs
ENVFILE="functions/.env.$PROJECT"
[[ ! -e "$ENVFILE" ]] || { echo "Refusing to overwrite $ENVFILE. Start from a clean checkout." >&2; exit 2; }
read -r -p "Type $PROJECT to deploy the backend: " CONFIRM
[[ "$CONFIRM" == "$PROJECT" ]] || { echo 'No cloud changes made.'; exit 2; }
gcloud services enable places.googleapis.com cloudscheduler.googleapis.com --project="$PROJECT" --quiet
if ! gcloud iam service-accounts describe "$RUNTIME" --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$RUNTIME_NAME" --display-name='Dateline app runtime' --project="$PROJECT" --quiet
fi
MEMBER="serviceAccount:$RUNTIME"
DB_CONDITION="expression=resource.name=='projects/$PROJECT/databases/(default)',title=dateline_default_database"
bind_database() {
  local delay output
  for delay in 2 4 8 16 32 0; do
    if output=$(gcloud projects add-iam-policy-binding "$PROJECT" --member="$MEMBER" --role=roles/datastore.user --condition="$DB_CONDITION" --quiet 2>&1); then return 0; fi
    if [[ "$delay" == 0 || "$output" != *"Service account $RUNTIME does not exist"* ]]; then
      printf '%s\n' "$output" >&2; return 1
    fi
    printf 'Waiting %s seconds for the runtime identity to propagate.\n' "$delay"
    sleep "$delay"
  done
}
bind_database
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="$MEMBER" --role=roles/storage.objectViewer --quiet >/dev/null
gcloud secrets add-iam-policy-binding PLACES_API_KEY --project="$PROJECT" --member="$MEMBER" --role=roles/secretmanager.secretAccessor --condition=None --quiet >/dev/null
# Only the current account-deletion use case needs this Auth admin permission.
ROLE=datelineAppAuthDelete
if ! gcloud iam roles describe "$ROLE" --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam roles create "$ROLE" --project="$PROJECT" --title='Dateline app account deletion' \
    --permissions=firebaseauth.users.delete --stage=GA --quiet
fi
[[ "$(gcloud iam roles describe "$ROLE" --project="$PROJECT" --format=json | python3 -c 'import sys,json; print(",".join(sorted(json.load(sys.stdin).get("includedPermissions", []))))')" == firebaseauth.users.delete ]] || { echo 'Existing Auth role differs from expected.' >&2; exit 3; }
gcloud projects add-iam-policy-binding "$PROJECT" --member="$MEMBER" --role="projects/$PROJECT/roles/$ROLE" --condition=None --quiet >/dev/null
printf 'DATELINE_RUNTIME_ACCOUNT=%s\nMEDIA_BUCKET=%s\n' "$RUNTIME" "$BUCKET" > "$ENVFILE"
trap 'rm -f "$ENVFILE"' EXIT
# Separate codebase and default DB indexes only; no Firestore rules deployment.
"${FIREBASE[@]}" deploy --only firestore:indexes,storage,functions:dateline-app --project "$PROJECT" --non-interactive
gcloud functions describe searchVenues --gen2 --region="$REGION" --project="$PROJECT" --format='table(name,state,serviceConfig.serviceAccountEmail)'
echo 'Hosting unchanged. A live venue search and end-to-end app test are still required.'
