# Dateline keyless backend releases

Hosting already deploys from main. This separate workflow is for routine Node.js
22 source updates to existing Gen 2 Functions in the `dateline-app` codebase.
It uses short-lived GitHub OIDC, bound to this repo's numeric identities and the
exact main-branch workflow. It does not use a downloaded service account key.

## One-time authorization

Run `bash scripts/setup-dateline-app-ci.sh` from this repository in an
authorized Dateline Google Cloud Shell. Review the printed target and enter
`dateline-bb0ff` to apply. It creates a dedicated deployer and build identity
and grants the deployer source upload and **per-function** update permissions.
It doesn't grant Owner, Editor, access to read secrets, or permission to act as
the App Engine default account. The health function and its CI stay unchanged.
The builder receives Google's standard Cloud Run Builder role and does not
receive Dateline account, payment, or Storage access roles.

## Releasing

The request file is `.github/deploy/dateline-app-functions.json`. For a
read-only permission check leave `mode` at `verify`; for a release to the current
commit on main, set `mode` to `release` and list the existing Functions to update.
A push changing that file on main triggers the workflow. The workflow runs
tests before Google authentication. Maximum 24 targeted Functions per request
with at most three simultaneous builds.

The release updates only the source and selects the restricted build account.
Existing trigger bindings, runtime identity, limits, environment, Stripe
sandbox settings and Secret Manager bindings are preserved and compared after
each release. A rollout doesn't enable live Stripe payments.
Firebase security rules, new/deleted Functions, scheduler configuration, new
infrastructure and new IAM/secret bindings aren't part of this source-only
workflow. Provision those separately when needed. For a newly provisioned
standard app Function, the authorization script can be rerun to grant access.

Before using this workflow for a material release, run a verification request
and release one known-good app Function with exactly the already-deployed
source. Check its real response and Action logs. If rollback is necessary,
restore the previous source in Git and release the same function list.
