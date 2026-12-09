# Dateline photo verification

This is an optional photo-to-selfie check, not a name, age or identity verification.
The camera SDK is isolated in `app/public/utils/camera`; the Firebase feature
owns the session, budget and badge. Only the two existing path families for
profiles and dates gain badge fields. No client-side Firestore access is added.

## Build and check locally

Using Node.js 22:

```sh
npm ci --prefix app/functions
npm test --prefix app/functions
npm ci --prefix app/liveness-build
npm run build --prefix app/liveness-build
node --test app/scripts/*.test.mjs
```

Hosting assembly runs the camera build. The bundle is loaded on demand only
after the user chooses a saved photo and explicitly starts capture.

## Configure in a nonproduction Firebase environment first

The backend is off by default. With `DATELINE_PHOTO_VERIFICATION_ENABLED=true`, only
UIDs in `DATELINE_PHOTO_VERIFICATION_PILOT_UIDS` are enabled unless the separate
`DATELINE_PHOTO_VERIFICATION_PUBLIC=true` flag is explicitly set.
Set these non-secret values on a release authorized for testing:

- `DATELINE_AWS_REGION=ap-southeast-5`
- `DATELINE_AWS_BACKEND_ROLE_ARN` and `DATELINE_AWS_CAMERA_ROLE_ARN` from the AWS setup.
- `DATELINE_AWS_AUDIENCE` must match the audited AWS backend role trust policy.
- `DATELINE_RUNTIME_ACCOUNT` must name the Google runtime identity that the AWS role trusts.
  For a distinct staging identity, configure a distinct AWS trust/roles rather than
  granting it the production runtime identity. A separate pair may use matching
  role name suffixes (e.g. `-Staging`) and needs an audience of the form
  `<firebase-project-id>-photo-verification-<aws-account-id>`.

The Google runtime obtains a Google ID token with the expected audience and uses
regional AWS STS. No AWS access keys are written into Firebase secrets, config,
or browser storage. The browser gets temporary, Malaysia-only Rekognition
stream credentials. IAM scope is action and region, not individual session ID.
Dateline binds valid session results to the initiating UID and immutable photo ID.
The browser never submits a verdict. AWS sessions expire; pending records are
bounded to one attempt per user and removed on account deletion or when the
selected photo is removed. Completed checks retain a per-photo pass timestamp,
not the selfie, facial vector, match score, or AWS credentials.

Allow at most five starts per user and 200 starts project-wide per UTC day,
with a short cooldown between starts. Failed or abandoned starts count toward
the cap. Geographic permission is inherited from the scoped IAM roles.

## One-time Dateline production bootstrap

Run `bash scripts/deploy-dateline-photo-verification.sh` in an authorized
Google Cloud Shell from a clean checkout. Leave the pilot UID blank to provision
the backend with verification off, or enter a consenting test account’s UID.
The script does not publish Hosting. Do not publish Hosting until it verifies
the scoped backend deployment. For an explicitly authorized public rollout,
run the same script with `--public` instead; no pilot UID is requested.
Existing user and project-wide limits continue to apply. The success line
confirms the rollout configuration and authentication gates, not a live AWS capture.

## Release gates

1. Verify keyless federation from the actual authorized Firebase runtime, including
   that it cannot assume a different AWS role. Do not enable capture to check
   federation alone. The existing production CI cannot create the two new
   callables or apply new environment settings; a one-time release setup is needed.
2. In a restricted pilot, use consenting test participants. Verify camera permission,
   successful capture, retry and cancellation in Android Chrome and iOS Safari.
   Verify pass/fail and check at least one WebP image. Both backend thresholds
   (95 liveness, 99 similarity) are provisional until tested for false acceptance
   and rejection, including lighting, photo quality and group photos. The adapter
   requires exactly one detected target face in the comparison result.
3. Review AWS AI services data settings and applicable personal data obligations
   before real-user testing. Do not configure an audit image bucket.
4. Deploy the two callables and existing updated profile, Discovery and deletion
   reads/writes before the Hosting UI, with the feature off by default, a consenting pilot UID for limited access,
   or the explicit `--public` option for an authorized public rollout. For rollback, turn off the flag or revert Hosting; existing
   verified photos still display badge state while verification is disabled.

References: [Google identity federation to AWS](https://aws.amazon.com/blogs/security/access-aws-using-a-google-cloud-platform-native-workload-identity/),
[AWS camera component](https://ui.docs.amplify.aws/react/connected-components/liveness),
[Rekognition Face Liveness](https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html),
[Rekognition CompareFaces](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_CompareFaces.html).
