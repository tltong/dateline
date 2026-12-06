# Dateline Firestore diagnostics

This feature is intentionally separate from the private datelineHealth function.
It never calls that endpoint, touches the default Firestore database, or writes
application records. The existing connectivity test remains public; writes
require Google sign-in and an explicit operator allowlist in the diagnostics DB.

## Provision, in this order

1. Check the target is dateline-bb0ff. In Firebase Authentication, enable the
   Google provider if it is not enabled. Use the project's authorized web
   domain(s). Do not enable anonymous sign-in for this test.
2. Create the named Standard Firestore database dateline-diagnostics in
   asia-southeast1, in production/locked mode. Do not change the default DB.
3. Apply only the named database configuration from this branch, as an
   authorized admin:

       npx --yes firebase-tools@15.38.1 deploy --config firebase.diagnostics.json --only firestore:rules --project dateline-bb0ff --non-interactive

   Optionally configure a Firestore TTL policy for the attempts collection group
   on the expiresAt field in the diagnostics database to clean up after closed
   tabs. A normal successful test deletes the document immediately.
4. In Firebase Authentication, copy the Firebase UID for each approved Google
   account. In the diagnostics database, add a console-only document
   diagnosticOperators/{UID} with enabled set to the boolean true. Delete the
   document to revoke access. No client can modify or list the allowlist.
5. Release the homepage only after the rules are ready. Test with one approved
   account and one unapproved account. The approved account should pass; the
   unapproved account must be denied. The test uses crypto-generated values,
   reads from the server, and confirms deletion before reporting success.

If Google sign-in or this database is not ready, do not open up Firestore rules
as a workaround. The public Hosting/Auth test can still be used.
