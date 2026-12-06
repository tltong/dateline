# Dateline Cloud Functions
Dateline Hosting and Functions are deployed independently. This setup adds only
`datelineHealth`, an IAM-private Gen 2 HTTPS endpoint in Singapore that returns
`{"ok":true}` for GET. It uses a separate runtime identity with no project roles.
Nothing in the web client calls it, and it does not use live app data.

## Local development
Use Node.js 22. From the repository root:

    npm ci --prefix functions
    npm test --prefix functions
    npx --yes firebase-tools@15.38.1 emulators:exec --only functions --project demo-dateline "bash scripts/smoke-functions.sh"

Use Git Bash or WSL for the last command on Windows. The demo project does not
need credentials. The workflow runs the same checks before deployment.

## One-time setup in Google Cloud Shell
Use an administrator authorized to enable APIs and configure IAM in
`dateline-bb0ff`. Review `scripts/setup-functions-wif.sh` before running it. From a
checkout of the setup branch in Cloud Shell:

    bash scripts/setup-functions-wif.sh
    bash scripts/setup-functions-wif.sh --apply

The first invocation is a preview. The second requires typing the exact project
ID. The script trusts only the specified repo ID, owner ID, branch and workflow.
The script never creates or prints key material. It can be rerun after an
interruption; it refuses to overwrite a provider with different trust settings.

In GitHub, under Settings → Secrets and variables → Actions → Variables, add the
repository variable `DATELINE_FUNCTIONS_WIF_PROVIDER` with the value printed by
the script. The provider resource name is not a secret. Do not grant project
Owner to the workflow identity or reuse the Hosting key.

## First release
Review the branch, then merge it when ready. Note: the existing Hosting workflow
already runs on pushes to main; this branch does not change its workflow or web
files. The new Functions workflow runs only when manually dispatched. In
GitHub Actions, choose **Deploy Dateline Cloud Functions → Run workflow** and
select **main**. It runs tests and deploys only `datelineHealth`. Check the run
and confirm the function is ACTIVE. Anonymous callers should receive 401 or 403;
for a live HTTP 200 check, use an approved identity with Cloud Run Invoker scoped
to that one service (not the project). No public access is required.
