# InstaDate2 redesign migration to Dateline

The source for this import is [instadate2-draft at 32533a3](https://github.com/tltong/instadate2-draft/tree/32533a3260b1335b34db9dbfdbb83bb00f06d9b6).
The original InstaDate2 Firebase project, source repository, users, photos, dates,
and balances are not part of this migration. The Dateline homepage and its
separate diagnostics database stay in place until a release is explicitly
prepared. No real payments, credentials, or production data are copied.

## Layout and local verification

- `app/public/`: web screens, still one HTML file per screen inside its feature folder.
- `app/functions/`: authenticated callable wrappers, feature-owned backend modules,
  and shared Firebase access utilities.
- `app/firebase.json`: app configuration for emulators; defaults to a demo project.
- Repository-root `public/`, `functions/`, and `firebase.json`: existing Dateline
  homepage, private health function and deployment configuration. Existing
  production workflows do not deploy anything from `app/`.

From `app/`, use Node.js 22 and Java 21:

    npm ci --prefix functions
    npm test --prefix functions
    node --test scripts/*.test.mjs
    npx --yes firebase-tools@15.38.1 emulators:exec --project demo-instadate2 --only auth,firestore,storage 'node scripts/emulator-smoke.mjs --direct'

To use the web app locally, run `npx --yes firebase-tools@15.38.1 emulators:start --project demo-instadate2` and open http://localhost:5000.
Use only invented accounts and the supplied demo venue and wallet credits.

## Before public cutover

1. Use a separate staging Firebase project to exercise email/password and Google sign-in,
   Storage uploads, and callable Functions end to end. Keep Dateline Hosting at its
   current URL until the staging checks pass.
2. The hosted client reads `/__/firebase/init.json` at runtime only when a release
   generates `/dateline-release.json` with `enabled: true` and the expected
   `firebaseProject`. The release file is intentionally absent from source.
   Do not enable the release file before the app Functions, Auth and Storage
   are ready. Demo wallet credit and demo venues remain emulator-only.
3. Review the app rules and indexes against each target before any rules deployment.
   Do not merge the app rules with, or deploy them over, the named diagnostics database.
   Confirm the required Storage bucket, lifecycle job, moderation controls and
   Google Places setup with project-scoped permissions.
4. Deploy the app backend as a separate Functions codebase with its own deployment and
   limited runtime permissions. Do not widen the existing diagnostics deployer merely to
   get all features online.
5. Switch Hosting only after the app is reachable and verified on staging. Preserve a
   separate route for the current diagnostics page and keep the prior Hosting version
   available for rollback. Live payments stay disabled pending provider approval.

## Read-only production preflight

From an authorized Dateline Google Cloud Shell, these commands list names and
status only. They do not display the secret value or change the project:

```bash
gcloud secrets versions list PLACES_API_KEY --project=dateline-bb0ff --filter='state=ENABLED' --format='table(name,state)'
gcloud services list --enabled --project=dateline-bb0ff --filter='config.name=places.googleapis.com' --format='value(config.name)'
```

If the Places secret is missing, provision a Dateline-scoped server key for
Places API (New) in Secret Manager, not in GitHub or a message. Do not reuse a
secret from another project without explicit approval. Production date
acceptance and confirmation each require a token, while the present draft
intentionally has neither purchases nor any live way to issue test credits.
Resolve how approved beta users receive credits before advertising a working
date flow; do not turn on live checkout to solve that.

## First backend deployment (independent of Hosting)

From this branch in your Dateline Google Cloud Shell, run
`bash scripts/deploy-dateline-app-backend.sh` for a read-only preflight, then
`bash scripts/deploy-dateline-app-backend.sh --apply` to set up and deploy the
app backend. The apply step requires project-admin permissions for initial IAM
setup and Firebase CLI access (use `npx --yes firebase-tools@15.38.1 login --no-localhost`
only if the CLI cannot already access Dateline). It uses a separate limited
runtime and deploys only the app Functions, default Firestore indexes, and
Storage rules. It does not deploy Hosting, Firestore rules, or diagnostics.
No credential file is generated.

Public cutover still requires end-to-end tests, including a real Places lookup
and the token-funded date flow with approved testers. The release marker is not
created by the backend script.
