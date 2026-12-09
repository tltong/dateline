# Dateline: adding new functions through GitHub

The existing main workflow is source-only. Its v2 API update mask intentionally
does not change runtime settings, and its deployer cannot create new functions.
Leave that workflow and its grants unchanged during this test.

## Private canary (prepared, not authorized or run)

The candidate branch's workflow uses a new GitHub OIDC trust and service account,
without a downloaded key. It can create one fixed test function through its
hardcoded script, give it one nonsecret setting, and verify it is active with
internal-only ingress. It builds stand-alone source that never contacts Firebase
or reads app data. A different no-role runtime account runs the canary. The
workflow never grants invoking, uploads app source, mutates an existing function,
or touches Hosting. It refuses an unexpected pre-existing canary configuration.
It uses zero minimum instances and one maximum instance. A build and stored
container may incur small charges. Cleanup and grant removal are admin actions;
there is no delete permission in CI.

**IAM boundary:** Google authorizes function creation on the parent project/location
resource, not the requested function name. The canary workflow validates the name
and project in code; that is not an IAM name restriction on the create grant.
Its federated account is therefore narrowly trusted to the exact workflow,
repository IDs, branch and push event, and cannot attach the app runtime.
The build identity is separate, with Google's Cloud Run Builder role.
Do not give untrusted contributors write access to the trusted branch.

After separate admin authorization, first preview the setup script from a pinned
reviewed revision, then use `--apply` in an authorized Google Cloud Shell.
It creates the canary identities and role only, not the function. Then push a
manifest change from `verify` to `create` on the trusted branch, inspect the
run, and restore the manifest to `verify`. Verify IAM scope, creation, internal
ingress and persisted configuration. If the canary already exists, verification
does not overwrite it. If creating again is necessary, have an administrator
review the previous operation and clean up the specific canary first.

## Production follow-on (not granted by the canary)

Use a separate main-only OIDC workflow and an explicitly reviewed release manifest.
Pin project, location, Gen2 runtime, build identity and approved app runtime;
validate exact exported entry points and approved nonsecret environment keys.
Create explicitly named, previously absent endpoints. Never delete or overwrite
one implicitly. Treat callable and webhook reachability separately: for a new
browser-callable endpoint, the Cloud Run invocation configuration must permit
the request to reach Firebase's application-layer Auth check. Start with a
nonsecret callable, validate its signed-out rejection and signed-in behavior,
and do not grant blanket Cloud Run IAM changes to CI. Existing function runtime
configuration updates, new triggers, new secret bindings and service-agent
changes are separate from this canary. Keep deployment permission separate from
direct data/secret grants; approved deployable code can still exercise whatever
permissions its attached runtime already has.

References:
- [Create method and its permission scope](https://docs.cloud.google.com/functions/docs/reference/rest/v2/projects.locations.functions/create)
- [Deploy functions and runtime identity](https://docs.cloud.google.com/run/docs/deploy-functions)
- [Workload Identity Federation for deployment pipelines](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)
