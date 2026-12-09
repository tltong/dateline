#!/usr/bin/env bash
# Production bootstrap, limited-account pilot, or public rollout. Never deploys Hosting.
set -euo pipefail
PROJECT=dateline-bb0ff
REGION=asia-southeast1
RUNTIME="dateline-app-runtime@$PROJECT.iam.gserviceaccount.com"
AWS_ACCOUNT=446731258910
EXISTING=(getMyOnboarding saveProfileDraft completeProfile updateMyProfile getDiscoverableDate listDiscoverableDates getDiscoveryHostProfile getApplicantProfile deleteMyAccount)
NEW=(startPhotoVerification finishPhotoVerification)
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
public=false
case "$#:${1:-}" in
  0:) ;;
  1:--public) public=true ;;
  *) echo "Usage: $0 [--public]" >&2; exit 2 ;;
esac
cd "$ROOT/app"
for c in gcloud node npm npx python3 curl; do command -v "$c" >/dev/null || { echo "Missing $c." >&2; exit 2; }; done
node -e 'if (+process.versions.node.split(".")[0] < 22) { console.error("Use Node.js 22 or later."); process.exit(2); }'
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')" == 133153428389 ]]
[[ "$(gcloud iam service-accounts describe "$RUNTIME" --project="$PROJECT" --format='value(uniqueId)')" == 108776306792783330754 ]]
ENVFILE="functions/.env.$PROJECT"
[[ ! -e "$ENVFILE" && ! -e functions/.env ]] || { echo 'Use a clean checkout. Existing environment file found.' >&2; exit 2; }
FIREBASE=(npx --yes firebase-tools@15.38.1)
"${FIREBASE[@]}" apps:list WEB --project "$PROJECT" >/dev/null
npm ci --prefix functions --no-audit --no-fund
npm test --prefix functions
node --test scripts/*.test.mjs

echo "Only the two new and nine related app functions will be deployed to $PROJECT."
echo 'Does not change Hosting, data, payments, secrets, or the project IAM policy.'
pilot=
if [[ "$public" == true ]]; then
  echo 'Public rollout: optional AWS photo verification for eligible signed-in Dateline users.'
  echo 'Before real-user capture, review AWS data-use settings and the in-app consent notice.'
else
  echo 'Leave the pilot ID blank to deploy with verification off for everyone.'
  echo 'Or enter the Firebase ID of a consenting Dateline test account (shown as the invite ID in Profile).'
  read -r -p 'Pilot Firebase user ID (optional): ' pilot
  if [[ -n "$pilot" && ! "$pilot" =~ ^[A-Za-z0-9_-]{1,128}$ ]]; then echo 'Invalid pilot ID. No deployment.' >&2; exit 2; fi
fi
read -r -p "Type $PROJECT to deploy these functions: " confirm
[[ "$confirm" == "$PROJECT" ]] || { echo 'Cancelled.'; exit 2; }
umask 077
temp=$(mktemp -d)
trap 'rm -f -- "$ENVFILE"; rm -rf -- "$temp"' EXIT
# Snapshot the existing targeted configurations. Refuse an unplanned runtime or
# inconsistent app-set values rather than overwrite them blindly.
for fn in "${EXISTING[@]}"; do
  gcloud functions describe "$fn" --gen2 --region="$REGION" --project="$PROJECT" --format=json > "$temp/$fn.json"
done
python3 - "$temp" "$RUNTIME" "$ENVFILE" "$PROJECT" "$pilot" "$AWS_ACCOUNT" "$public" "$REGION" <<'PYCONF'
import json,re,sys
from pathlib import Path
temp,runtime,file,project,pilot,account,public,region=sys.argv[1:]
managed={"DATELINE_RUNTIME_ACCOUNT","DATELINE_PHOTO_VERIFICATION_ENABLED",
         "DATELINE_PHOTO_VERIFICATION_PUBLIC","DATELINE_PHOTO_VERIFICATION_PILOT_UIDS",
         "DATELINE_AWS_REGION","DATELINE_AWS_BACKEND_ROLE_ARN","DATELINE_AWS_CAMERA_ROLE_ARN","DATELINE_AWS_AUDIENCE"}
defaults={"FIREBASE_CONFIG","GCLOUD_PROJECT","GOOGLE_CLOUD_PROJECT","EVENTARC_CLOUD_EVENT_SOURCE",
          "FUNCTION_SIGNATURE_TYPE","FUNCTION_TARGET","LOG_EXECUTION_ID"}
keep={}
for fp in sorted(Path(temp).glob("*.json")):
    svc=json.loads(fp.read_text())["serviceConfig"]
    if svc.get("serviceAccountEmail")!=runtime:
        raise SystemExit("Unexpected runtime account on "+fp.stem+"; stopping before deploy.")
    values=svc.get("environmentVariables",{})
    for k,v in values.items():
        if k=="FUNCTION_REGION":
            if v!=region:
                raise SystemExit("Unexpected function region on "+fp.stem+"; stopping before deploy.")
            continue
        if k in managed or k in defaults: continue
        if k not in {"MEDIA_BUCKET","DATELINE_STRIPE_TEST_ENABLED"} or not isinstance(v,str) or not re.fullmatch(r"[A-Za-z0-9._-]+",v):
            raise SystemExit("Unexpected environment configuration on "+fp.stem+"; stopping before deploy.")
        if k in keep and keep[k]!=v:
            raise SystemExit("Conflicting existing environment configuration: "+k)
        keep[k]=v
keep.setdefault("MEDIA_BUCKET",project+".firebasestorage.app")
keep.update({
 "DATELINE_RUNTIME_ACCOUNT":runtime,
 "DATELINE_PHOTO_VERIFICATION_ENABLED":"true" if pilot or public=="true" else "false",
 "DATELINE_PHOTO_VERIFICATION_PUBLIC":public,
 "DATELINE_AWS_REGION":"ap-southeast-5",
 "DATELINE_AWS_BACKEND_ROLE_ARN":f"arn:aws:iam::{account}:role/DatelinePhotoVerificationBackend",
 "DATELINE_AWS_CAMERA_ROLE_ARN":f"arn:aws:iam::{account}:role/DatelinePhotoVerificationCamera",
 "DATELINE_AWS_AUDIENCE":f"{project}-photo-verification-{account}",
})
if pilot: keep["DATELINE_PHOTO_VERIFICATION_PILOT_UIDS"]=pilot
Path(file).write_text("".join(f"{k}={v}\n" for k,v in keep.items()))
PYCONF

targets=()
for fn in "${NEW[@]}" "${EXISTING[@]}"; do targets+=("functions:dateline-app:$fn"); done
selection=$(IFS=,; echo "${targets[*]}")
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
ok=1
"${FIREBASE[@]}" deploy --project "$PROJECT" --non-interactive --only "$selection" 2>&1 | tee "$temp/deploy.log" || ok=0
if [[ "$ok" != 1 ]] && ! grep -Fq 'Functions successfully deployed but could not set up cleanup policy' "$temp/deploy.log"; then
  echo 'Deploy did not complete. Do not publish Hosting until this is resolved.' >&2
  exit 1
fi
mkdir "$temp/current"
for fn in "${NEW[@]}" "${EXISTING[@]}"; do
  gcloud functions describe "$fn" --gen2 --region="$REGION" --project="$PROJECT" --format=json > "$temp/current/$fn.json"
done
python3 - "$temp/current" "$RUNTIME" "$started" "$pilot" "$public" <<'PYCHECK'
from datetime import datetime
import json,sys
from pathlib import Path
folder,runtime,started,pilot,public=sys.argv[1:]
stamp=lambda t:datetime.fromisoformat(t.replace("Z","+00:00"))
for p in sorted(Path(folder).glob("*.json")):
    f=json.loads(p.read_text())
    service=f["serviceConfig"]
    env=service.get("environmentVariables",{})
    checks=(f.get("state")=="ACTIVE",service.get("serviceAccountEmail")==runtime,
            stamp(f["updateTime"])>=stamp(started),
            env.get("DATELINE_PHOTO_VERIFICATION_PUBLIC")==public,
            env.get("DATELINE_PHOTO_VERIFICATION_ENABLED")==("true" if pilot or public=="true" else "false"),
            env.get("DATELINE_PHOTO_VERIFICATION_PILOT_UIDS","")==pilot)
    if not all(checks): raise SystemExit("Backend deploy not verified for "+p.stem)
    print(p.stem+": active; rollout settings verified")
PYCHECK
for fn in "${NEW[@]}"; do
  http=$(curl --silent --show-error --max-time 30 --retry 2 --output "$temp/callable" --write-out '%{http_code}' \
    -H 'Content-Type: application/json' --data '{"data":{}}' "https://$REGION-$PROJECT.cloudfunctions.net/$fn")
  [[ "$http" == 401 ]]
  python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["error"]["status"]=="UNAUTHENTICATED"' "$temp/callable"
done
if [[ "$public" == true ]]; then mode=public; elif [[ -n "$pilot" ]]; then mode=one-account-pilot; else mode=off; fi
echo "Dateline photo backend verified: $mode; Hosting unchanged."
