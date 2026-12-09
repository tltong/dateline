#!/usr/bin/env bash
# One-time Dateline admin setup for the production new-function workflow.
set -euo pipefail
PROJECT=dateline-bb0ff
NUMBER=133153428389
POOL=dateline-prod-create
PROVIDER=github-main
DEPLOYER="dateline-ci-create-prod@$PROJECT.iam.gserviceaccount.com"
BUILDER="dateline-ci-new-builder@$PROJECT.iam.gserviceaccount.com"
RUNTIME="dateline-app-runtime@$PROJECT.iam.gserviceaccount.com"
ROLE=datelineCiProdCreate
INVOKER_ROLE=datelineCiNewInvoker
INVOKER_PERMISSIONS='run.services.getIamPolicy,run.services.setIamPolicy'
REGION=asia-southeast1
REF=refs/heads/main
WORKFLOW="tltong/dateline/.github/workflows/dateline-new-functions.yml@$REF"
CONDITION="assertion.repository_owner_id == '13938342' && assertion.repository_id == '1484911095' && assertion.ref == '$REF' && assertion.workflow_ref == '$WORKFLOW' && (assertion.event_name == 'push' || assertion.event_name == 'workflow_dispatch')"
MAPPING='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
PERMISSIONS='cloudfunctions.functions.create,cloudfunctions.functions.get,cloudfunctions.functions.sourceCodeSet,cloudfunctions.operations.get,resourcemanager.projects.get,serviceusage.services.get,serviceusage.services.use'
case "$#:${1:-}" in
  0:) apply=false;;
  1:--apply) apply=true;;
  *) echo "Usage: $0 [--apply]" >&2; exit 2;;
esac
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == "$NUMBER" ]]
echo "Dateline production creation in $PROJECT; trust limited to $WORKFLOW"
echo 'Create a separate keyless deployer and builder. The deployer may attach the existing app runtime.'
echo 'Cloud Functions create permission is project-scoped. The workflow allows only new dateline-api-* names.'
echo 'Only the new Dateline Cloud Run service prefix can have invocation IAM changed by this identity.'
echo 'No function update/delete permission, direct app data grants, secret grants, or deploy during setup.'
echo 'This does not change the existing source-only deployer.'
if [[ "$apply" != true ]]; then echo 'Preview only. No changes made.'; exit 0; fi
read -r -p "Type $PROJECT to grant production creation permissions: " confirmed
[[ "$confirmed" == "$PROJECT" ]] || { echo 'Cancelled.'; exit 2; }
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT" --quiet
retry() {
  for delay in 0 3 8 15 30; do
    sleep "$delay"
    if "$@"; then return 0; fi
  done
  return 1
}
[[ "$(gcloud iam service-accounts describe "$RUNTIME" --project="$PROJECT" --format='value(uniqueId)')" == 108776306792783330754 ]]
for account in "$DEPLOYER" "$BUILDER"; do
  if ! gcloud iam service-accounts describe "$account" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create "${account%@*}" --project="$PROJECT" --quiet
  fi
  retry gcloud iam service-accounts describe "$account" --project="$PROJECT" --format='value(email)' >/dev/null
done
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --project="$PROJECT" --display-name='Dateline production creation' --quiet
fi
describe_provider() {
  gcloud iam workload-identity-pools providers describe "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" --format=json
}
if ! describe_provider >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --workload-identity-pool="$POOL" --location=global --project="$PROJECT" \
    --display-name='Production function creation' --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping="$MAPPING" --attribute-condition="$CONDITION" --quiet
fi
retry describe_provider |
  EXPECTED="$CONDITION" python3 -c 'import json,os,sys; p=json.load(sys.stdin); ok=p.get("state")=="ACTIVE" and not p.get("disabled",False) and p.get("oidc",{}).get("issuerUri")=="https://token.actions.githubusercontent.com" and not p.get("oidc",{}).get("allowedAudiences") and p.get("attributeCondition")==os.environ["EXPECTED"] and p.get("attributeMapping")=={"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}; sys.exit(0 if ok else "Unexpected identity provider; no deploy grants added.")'
ensure_role() {
  local name=$1 permissions=$2
  if ! gcloud iam roles describe "$name" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam roles create "$name" --project="$PROJECT" --title="$name" --permissions="$permissions" --stage=GA --quiet
  fi
  gcloud iam roles describe "$name" --project="$PROJECT" --format=json |
    EXPECTED="$permissions" python3 -c 'import json,os,sys; p=json.load(sys.stdin); sys.exit(0 if not p.get("deleted") and p.get("stage")!="DISABLED" and set(p.get("includedPermissions",[]))==set(os.environ["EXPECTED"].split(",")) else "Unexpected custom role; stopping.")'
}
ensure_role "$ROLE" "$PERMISSIONS"
ensure_role "$INVOKER_ROLE" "$INVOKER_PERMISSIONS"
run_condition="expression=resource.type == 'run.googleapis.com/Service' && (resource.name.startsWith('projects/$PROJECT/locations/$REGION/services/dateline-api-') || resource.name.startsWith('projects/$NUMBER/locations/$REGION/services/dateline-api-')),title=dateline_api_service_prefix"
source_condition="expression=resource.type == 'storage.googleapis.com/Object' && resource.name.startsWith('projects/_/buckets/gcf-v2-sources-$NUMBER-$REGION/objects/dateline-api-'),title=dateline_api_build_source"
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOYER" --role="projects/$PROJECT/roles/$INVOKER_ROLE" --condition="$run_condition" --quiet >/dev/null
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/storage.objectViewer --condition="$source_condition" --quiet >/dev/null
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOYER" --role="projects/$PROJECT/roles/$ROLE" --condition=None --quiet >/dev/null
retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/run.builder --condition=None --quiet >/dev/null
for account in "$BUILDER" "$RUNTIME"; do
  retry gcloud iam service-accounts add-iam-policy-binding "$account" --project="$PROJECT" --member="serviceAccount:$DEPLOYER" --role=roles/iam.serviceAccountUser --condition=None --quiet >/dev/null
done
retry gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project="$PROJECT" \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/1484911095" \
  --role=roles/iam.workloadIdentityUser --condition=None --quiet >/dev/null
echo 'Dateline production function-creation IAM ready. No function or Hosting deployed.'
