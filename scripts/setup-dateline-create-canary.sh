#!/usr/bin/env bash
# One-time Dateline admin setup for the private function-creation canary.
set -euo pipefail
PROJECT=dateline-bb0ff
NUMBER=133153428389
POOL=dateline-create-canary
PROVIDER=github-canary
DEPLOYER="dateline-ci-create-canary@$PROJECT.iam.gserviceaccount.com"
BUILDER="dateline-ci-canary-builder@$PROJECT.iam.gserviceaccount.com"
RUNTIME="dateline-ci-canary-runtime@$PROJECT.iam.gserviceaccount.com"
ROLE=datelineCiCanaryCreate
REF=refs/heads/dateline-function-provisioning
WORKFLOW="tltong/dateline/.github/workflows/dateline-functions-create-canary.yml@$REF"
CONDITION="assertion.repository_owner_id == '13938342' && assertion.repository_id == '1484911095' && assertion.ref == '$REF' && assertion.workflow_ref == '$WORKFLOW' && assertion.event_name == 'push'"
MAPPING='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
PERMISSIONS='cloudfunctions.functions.create,cloudfunctions.functions.get,cloudfunctions.functions.sourceCodeSet,cloudfunctions.operations.get,resourcemanager.projects.get,serviceusage.services.get,serviceusage.services.use'
case "$#:${1:-}" in
  0:) apply=false;;
  1:--apply) apply=true;;
  *) echo "Usage: $0 [--apply]" >&2; exit 2;;
esac
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == "$NUMBER" ]]
echo "Dateline canary in $PROJECT; trust limited to $WORKFLOW"
echo 'Create keyless deploy, build and runtime identities. The runtime is granted no project role.'
echo 'Cloud Functions create is granted at project scope, not just for the canary name.'
echo 'No function update/delete permission, app runtime access, secret grants, Hosting deploy, or function deploy.'
echo 'Existing production app deployment identities are not changed.'
if [[ "$apply" != true ]]; then echo 'Preview only. No changes made.'; exit 0; fi
read -r -p "Type $PROJECT to grant the canary permissions: " confirmed
[[ "$confirmed" == "$PROJECT" ]] || { echo 'Cancelled.'; exit 2; }
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT" --quiet
retry() {
  for delay in 0 3 8 15 30; do
    sleep "$delay"
    if "$@"; then return 0; fi
  done
  return 1
}
for account in "$DEPLOYER" "$BUILDER" "$RUNTIME"; do
  if ! gcloud iam service-accounts describe "$account" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create "${account%@*}" --project="$PROJECT" --quiet
  fi
  retry gcloud iam service-accounts describe "$account" --project="$PROJECT" --format='value(email)' >/dev/null
done
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --project="$PROJECT" --display-name='Dateline private create canary' --quiet
fi
describe_provider() {
  gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" --format=json
}
if ! describe_provider >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" \
    --display-name='Private creation canary' --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION" --quiet
fi
retry describe_provider |
  EXPECTED="$CONDITION" python3 -c 'import json,os,sys; p=json.load(sys.stdin); ok=p.get("state")=="ACTIVE" and not p.get("disabled",False) and p.get("oidc",{}).get("issuerUri")=="https://token.actions.githubusercontent.com" and not p.get("oidc",{}).get("allowedAudiences") and p.get("attributeCondition")==os.environ["EXPECTED"] and p.get("attributeMapping")=={"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}; sys.exit(0 if ok else "Unexpected identity provider; no deploy grants added.")'
if ! gcloud iam roles describe "$ROLE" --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam roles create "$ROLE" --project="$PROJECT" --title="$ROLE" --permissions="$PERMISSIONS" --stage=GA --quiet
fi
gcloud iam roles describe "$ROLE" --project="$PROJECT" --format=json |
  EXPECTED="$PERMISSIONS" python3 -c 'import json,os,sys; p=json.load(sys.stdin); sys.exit(0 if not p.get("deleted") and p.get("stage")!="DISABLED" and set(p.get("includedPermissions",[]))==set(os.environ["EXPECTED"].split(",")) else "Unexpected custom role; no deploy grants added.")'
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOYER" --role="projects/$PROJECT/roles/$ROLE" --condition=None --quiet >/dev/null
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/run.builder --condition=None --quiet >/dev/null
for account in "$BUILDER" "$RUNTIME"; do
  retry gcloud iam service-accounts add-iam-policy-binding "$account" --project="$PROJECT" --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null
done
retry gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/1484911095" \
  --role=roles/iam.workloadIdentityUser --condition=None --quiet >/dev/null
echo 'Dateline private create canary IAM ready. No function or Hosting deployed.'
