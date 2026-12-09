# Dateline production creation workflow
The isolated test [created and verified a private function](https://github.com/tltong/dateline/actions/runs/48343696596).
This is a separate, unactivated production release workflow. Existing app
function releases, Hosting, and the private canary are not altered by this branch.

## One-time admin setup
1. Review the exact bootstrap on this branch. Run it without arguments in an
   admin Cloud Shell to preview, then with `--apply` only if authorizing production
   creation. It validates the account/project and uses dedicated keyless
   deploy/build identities. It does not create a function.
2. After setup, merge the workflow into a protected main branch in verify mode.
   Test the first release with a reviewed, harmless callable that rejects
   missing Firebase Auth and does not read data. Verify the exact command logs,
   a signed-in request with a test account, and no change to existing endpoints.
3. Each explicit production create request proposes one unique name, exported
   entry point, access mode, and nonsecret settings. Return the manifest to
   verify immediately once the reviewed run is queued.

## Boundaries
* The create grant is evaluated against the parent project/location, not against
  the function ID. The workflow enforces the `dateline-api-` namespace and the
  Singapore region. Restrict write access to main; the workflow and its
  scripts run with production deployment power.
* The Cloud Run invocation policy role is conditioned on the new service
  prefix in the exact project and region. Internal HTTP functions never receive
  a public invoker. A browser Firebase callable must pass the pre-release
  unauthenticated test; the workflow checks the linked service and its IAM
  policy, then confirms the deployed callable still rejects missing Auth.
  Approval of an externally reachable callable should include review of its
  authenticated authorization and rate limits, not just the anonymous check.
* Cloud Build gets read access to the Google-managed source objects for this
  namespace, not to app uploads. The deployer can attach only the approved
  build and app runtime identities through these grants. Code deployed as the
  app runtime can use that runtime's existing data permissions; treat approved
  source changes accordingly. No direct secret or app-data grants are added.
* No automatic delete, replacement of existing functions, new secrets, new
  trigger types, or modification of any existing app function. Updating
  newly provisioned functions in the older source-only workflow requires its
  own scoped enablement. A partially created function is not overwritten on
  retry. Inspect its create operation before any cleanup or second attempt.

[Google Cloud create permission](https://docs.cloud.google.com/functions/docs/reference/rest/v2/projects.locations.functions/create) ·
[Build account source access](https://docs.cloud.google.com/functions/docs/building) ·
[Function invocation IAM](https://docs.cloud.google.com/functions/docs/securing/managing-access-iam)
