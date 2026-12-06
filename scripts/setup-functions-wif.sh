#!/usr/bin/env bash
set -euo pipefail

PROJECT=dateline-bb0ff
REGION=asia-southeast1
POOL=dateline-functions
PROVIDER=github-main
REPO_ID=1484911095
OWNER_ID=13938342
DEPLOYER="dateline-fn-deployer@$PROJECT.iam.gserviceaccount.com"
RUNTIME="dateline-fn-runtime@$PROJECT.iam.gserviceaccount.com"
CONDITION="assertion.repository_owner_id == '$OWNER_ID' && assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == 'tltong/dateline/.github/workflows/firebase-functions.yml@refs/heads/main'"
MAPPING='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'

case "${1:-}" in
  ""|--apply) ;;
  *) echo "Usage: bash $0 [--apply]"; exit 2 ;;
esac
command -v gcloud >/dev/null || { echo 'Run this in Google Cloud Shell.'; exit 2; }
ACTIVE=$(gcloud auth list --filter='status:ACTIVE' --format='value(account)')
test -n "$ACTIVE" || { echo 'Sign in as a project administrator in Cloud Shell first.'; exit 2; }
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
[[ "$NUMBER" =~ ^[0-9]+$ ]] || { echo 'Could not verify the target project.'; exit 2; }
printf 'Project: %s (%s)\nSigned in as: %s\n' "$PROJECT" "$NUMBER" "$ACTIVE"
cat <<PLAN
Plan: enable APIs for Functions and keyless deployment, create two service accounts,
allow the deployer to deploy Functions in $PROJECT, and trust only
tltong/dateline main's firebase-functions.yml workflow.
The runtime service account gets no project role. For a Compute default builder,
grant Cloud Run Builder and let the deployer act as that build identity.
This does not deploy a function, change Hosting, or create a key.
PLAN
if [[ "${1:-}" != --apply ]]; then
  echo 'Preview only. Run again with --apply to make changes.'
  exit 0
fi
read -r -p "Type $PROJECT to apply: " CONFIRM
[[ "$CONFIRM" == "$PROJECT" ]] || { echo 'No changes made.'; exit 2; }

gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firebase.googleapis.com cloudresourcemanager.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT" --quiet

for name in dateline-fn-deployer dateline-fn-runtime; do
  if ! gcloud iam service-accounts describe "$name@$PROJECT.iam.gserviceaccount.com" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$name" --display-name="$name" --project="$PROJECT" --quiet
  fi
done

if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --project="$PROJECT" --display-name='Dateline Functions' --quiet
fi
if existing=$(gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" \
    --location=global --project="$PROJECT" --format=json 2>/dev/null); then
  EXISTING="$existing" CONDITION="$CONDITION" python3 - <<'PY'
import json, os
p = json.loads(os.environ['EXISTING'])
if (p.get('state') != 'ACTIVE' or p.get('disabled', False)
    or p.get('attributeCondition') != os.environ['CONDITION']
    or p.get('oidc', {}).get('issuerUri') != 'https://token.actions.githubusercontent.com'
    or p.get('attributeMapping') != {'google.subject': 'assertion.sub', 'attribute.repository_id': 'assertion.repository_id'}):
    raise SystemExit('Existing provider differs from expected settings; inspect it before proceeding.')
PY
else
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --workload-identity-pool="$POOL" \
    --location=global --project="$PROJECT" --display-name='GitHub Dateline main' --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION" --quiet
fi

for role in roles/cloudfunctions.developer roles/firebase.viewer roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOYER" --role="$role" --condition=None --quiet >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME" --project="$PROJECT" --member="serviceAccount:$DEPLOYER" \
  --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null

build=$(gcloud builds get-default-service-account --project="$PROJECT" --region="$REGION" --format='value(serviceAccountEmail)')
build=${build##*/}
case "$build" in
  "$NUMBER-compute@developer.gserviceaccount.com")
    gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$build" --role=roles/run.builder --condition=None --quiet >/dev/null
    gcloud iam service-accounts add-iam-policy-binding "$build" --project="$PROJECT" --member="serviceAccount:$DEPLOYER" \
      --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null
    ;;
  "$NUMBER@cloudbuild.gserviceaccount.com") ;;
  *) echo "Unexpected Cloud Build default identity: ${build:-none}. Inspect Cloud Build settings before continuing."; exit 3 ;;
esac

gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/$REPO_ID" \
  --role=roles/iam.workloadIdentityUser --condition=None --quiet >/dev/null
printf '\nGitHub Actions repository variable:\nDATELINE_FUNCTIONS_WIF_PROVIDER=projects/%s/locations/global/workloadIdentityPools/%s/providers/%s\n' "$NUMBER" "$POOL" "$PROVIDER"
