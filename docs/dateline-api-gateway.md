# Dateline API gateway

`datelineApi` is one Firebase v2 callable for new first-party features. It is a
compatibility boundary, not a generic URL proxy. Existing Firebase callables
and UI paths keep their current contracts. The first operation is only
`system.ping`: it does not read/write data, return an identity, or check a balance.

Browser example, using the existing signed-in Firebase App and Functions SDK:

```js
const call = httpsCallable(getFunctions(app, 'asia-southeast1'), 'datelineApi');
const {data} = await call({version: 1, operation: 'system.ping', payload: {}});
// data = {version: 1, result: {ok: true}}
```

## Add an operation

Register one explicit server-side operation in the gateway, assign a policy,
validate its input, and delegate to its feature module. Use the authenticated
actor from Firebase, never a claimed actor in the payload. Resource-specific
permissions (owner or date participant, for example) remain in the feature
module and must be checked even for signed-in users. Give each new operation
positive and negative tests. Keep existing v1 operations compatible; new
breaking contracts require an explicit version rollout.

The gateway supports signed-in, active-account and administrator policies.
Inactive and missing accounts fail the latter two policies. Administrator
operations also require a verified Firebase custom claim, not a value from the
request body. There is no administrator operation shipped in v1. Unknown
operations and extra envelope keys are rejected, and request size is capped.
Keep Stripe webhooks, background triggers, database rules and new AWS/Stripe
secrets out of this gateway; their release paths and permissions are separate.

## One-time release (do not run until authorized)

The gateway branch can be tested without changing production. An authorized
Google Cloud Shell user can preview `bash scripts/setup-dateline-gateway.sh`,
then use `--apply` to deploy only `datelineApi` to Dateline's Firebase project.
The script checks that the gateway is absent, verifies its identity and
Firebase Auth rejection after creating it, and grants the existing GitHub
deployer rights on only this function. It does not change Hosting or release
other Functions. The public Cloud Run invocation layer only lets requests
reach Firebase; the callable still rejects requests without a valid Firebase
sign-in. For (only) recovery after successful creation with an incomplete grant,
review the deployed revision, then use `--grant-only`; it does not rebuild.

After the gateway is approved and enabled, use the existing keyless
`dateline-app-functions.yml` workflow and a normal scoped release manifest
targeting `datelineApi`. Run one real signed-in smoke request at rollout.
No Cloud Shell command is needed per new browser operation.
