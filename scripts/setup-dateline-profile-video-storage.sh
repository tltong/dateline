#!/usr/bin/env bash
set -euo pipefail
project=dateline-bb0ff
bucket=dateline-bb0ff.firebasestorage.app
identity="dateline-app-runtime@${project}.iam.gserviceaccount.com"
role=roles/storage.objectUser
title=dateline_profile_video_objects
condition="resource.name.startsWith('projects/_/buckets/$bucket/objects/profile-videos/')"
case "${1:-}" in ''|--apply) ;; *) echo 'Usage: bash scripts/setup-dateline-profile-video-storage.sh [--apply]' >&2; exit 2;; esac
echo "Project: $project"
echo "Bucket: gs://$bucket"
echo "Grant $identity create/read/delete access only to objects under profile-videos/."
echo "No photo permissions, Firebase Storage rules, app data, or hosting releases are changed."
if [[ "${1:-}" != --apply ]]; then echo 'Preview only. No changes made.'; exit; fi
read -r -p "Type $project to apply: " answer
[[ "$answer" == "$project" ]] || { echo 'Cancelled.'; exit 1; }
gcloud iam service-accounts describe "$identity" --project="$project" --format='value(email)' | grep -Fx "$identity"
gcloud storage buckets describe "gs://$bucket" --project="$project" --format='value(name)' | grep -Fx "$bucket"
gcloud projects add-iam-policy-binding "$project" \
 --member="serviceAccount:$identity" --role="$role" --condition="expression=$condition,title=$title" --quiet >/dev/null
gcloud projects get-iam-policy "$project" --format=json |
 jq -e --arg role "$role" --arg identity "serviceAccount:$identity" --arg condition "$condition" \
 'any(.bindings[]; .role==$role and .condition.expression==$condition and (.members | index($identity)!=null))' >/dev/null
echo 'Dateline profile-video object permissions verified. No deployment run.'
