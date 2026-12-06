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
    node --test scripts/pages.test.mjs
    npx --yes firebase-tools@15.38.1 emulators:exec --project demo-instadate2 --only auth,firestore,storage 'node scripts/emulator-smoke.mjs --direct'

To use the web app locally, run `npx --yes firebase-tools@15.38.1 emulators:start --project demo-instadate2` and open http://localhost:5000.
Use only invented accounts and the supplied demo venue and wallet credits.

## Before public cutover

1. Use a separate staging Firebase project to exercise email/password and Google sign-in,
   Storage uploads, and callable Functions end to end. Keep Dateline Hosting at its
   current URL until the staging checks pass.
2. Wire hosted browser configuration at runtime, using the target Hosting site's
   Firebase configuration rather than compiling a production API key into the code.
   Keep the demo wallet credit and demo venue strictly emulator-only.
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
