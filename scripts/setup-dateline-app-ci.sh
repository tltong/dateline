#!/usr/bin/env bash
# Dateline-only setup for source redeploys of existing app Functions. No release here.
set -euo pipefail
PROJECT=dateline-bb0ff
NUMBER=133153428389
POOL=dateline-app-actions
PROVIDER=github-main
DEPLOYER="dateline-ci-functions@$PROJECT.iam.gserviceaccount.com"
BUILDER="dateline-ci-builder@$PROJECT.iam.gserviceaccount.com"
RUNTIME="dateline-app-runtime@$PROJECT.iam.gserviceaccount.com"
WORKFLOW=tltong/dateline/.github/workflows/dateline-app-functions.yml@refs/heads/main
CONDITION="assertion.repository_owner_id == '13938342' && assertion.repository_id == '1484911095' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '$WORKFLOW'"
MAPPING='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
SOURCE_PERMISSIONS='cloudfunctions.functions.sourceCodeSet,cloudfunctions.operations.get,resourcemanager.projects.get,serviceusage.services.get,serviceusage.services.use'
UPDATE_PERMISSIONS='cloudfunctions.functions.get,cloudfunctions.functions.update'
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == "$NUMBER" ]] || { echo 'Project mismatch.' >&2; exit 2; }
gcloud iam service-accounts describe "$RUNTIME" --project="$PROJECT" --format='value(email)'
printf 'Trust: only %s\n' "$WORKFLOW"
echo 'Creates separate keyless deploy/build identities. Grants source updates on existing app functions only.'
echo 'No Firebase releases, secret reads, project IAM access from CI, or change to the private health function.'
read -r -p "Type $PROJECT to set up app deployment: " confirmed
[[ "$confirmed" == "$PROJECT" ]] || exit 2
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT" --quiet
created=0
for account in dateline-ci-functions dateline-ci-builder; do
  if ! gcloud iam service-accounts describe "$account@$PROJECT.iam.gserviceaccount.com" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$account" --display-name="$account" --project="$PROJECT" --quiet
    created=1
  fi
done
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --project="$PROJECT" --display-name='Dateline app release' --quiet
fi
if ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" \
    --display-name='Dateline app main workflow' --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION" --quiet
fi
gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" --format=json |
  EXPECTED="$CONDITION" python3 -c 'import json,os,sys; p=json.load(sys.stdin); ok=(p.get("state")=="ACTIVE" and not p.get("disabled",False) and p.get("oidc",{}).get("issuerUri")=="https://token.actions.githubusercontent.com" and not p.get("oidc",{}).get("allowedAudiences") and p.get("attributeCondition")==os.environ["EXPECTED"] and p.get("attributeMapping")=={"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}); sys.exit(0 if ok else "Unexpected identity provider settings; refusing to grant access.")'
ensure_role() {
  local name=$1 permissions=$2
  if ! gcloud iam roles describe "$name" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam roles create "$name" --project="$PROJECT" --title="$name" --permissions="$permissions" --stage=GA --quiet
  fi
  gcloud iam roles describe "$name" --project="$PROJECT" --format=json |
    EXPECTED="$permissions" python3 -c 'import json,os,sys; p=json.load(sys.stdin); sys.exit(0 if not p.get("deleted") and p.get("stage")!="DISABLED" and set(p.get("includedPermissions",[]))==set(os.environ["EXPECTED"].split(",")) else "Unexpected custom role; refusing to grant access.")'
}
ensure_role datelineCiSource "$SOURCE_PERMISSIONS"
ensure_role datelineCiFunctionUpdate "$UPDATE_PERMISSIONS"
if ((created)); then echo 'Waiting for the new identities to be visible in IAM.'; sleep 65; fi
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOYER" --role="projects/$PROJECT/roles/datelineCiSource" --condition=None --quiet >/dev/null
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/run.builder --condition=None --quiet >/dev/null
for account in "$RUNTIME" "$BUILDER"; do
  gcloud iam service-accounts add-iam-policy-binding "$account" --project="$PROJECT" --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/1484911095" \
  --role=roles/iam.workloadIdentityUser --condition=None --quiet >/dev/null
python3 scripts/dateline-functions-ci.py grant-existing
echo 'Dateline app CI IAM setup complete. No Functions or Hosting were deployed.'
