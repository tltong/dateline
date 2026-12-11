# Optional profile video
One optional clip in Account / Profile Management. It can be uploaded during onboarding, replaced or removed independently of text/profile photo edits. Hidden, suspended, deleted or blocked accounts cannot serve video to other members. Existing age eligibility still applies. Video is shown only on full profile surfaces (including date preview and applicant profile); no clip request until Play. No video in Discovery cards or Share My Date.

## Media flow
The lazy-loaded browser utility uses Mediabunny to inspect clip duration, let users pick a segment if longer than 15 seconds, remove source metadata and prepare a compatible MP4 locally. The final limit is exactly 5,000,000 bytes and 15 seconds. Its thumbnail is separate. Larger clips are resized on the device (720p, with a 480p fallback), and the original is not sent to Firebase. If the browser cannot process a clip, a smaller supported file is required, or users can skip the feature. No client codec library is loaded on Discovery or on sign-in.

An authenticated gateway operation accepts the prepared clip and JPEG, with a size cap specific to that operation. The shared backend video utility validates actual MP4 contents and size before creating private immutable objects; thumbnail metadata is stripped server-side. The client receives no public Storage URL. Authorization checks run again before returning bytes. A user who already downloaded a clip cannot be made to forget that copy.

Firestore keeps an active asset pointer and tracks pending cleanup. The old clip remains available if the new upload or validation fails; after the pointer switches, deletion is attempted and retried by the existing lifecycle schedule. Account deletion detaches the video before removing the Firebase Auth account. The video feature does not change existing photo access or bucket retention policies (cloud soft-deleted versions, if enabled, remain governed by the existing bucket policy).

## Release
Before enabling the UI, verify bucket permissions and release the source for the existing functions datelineApi, advanceDateLifecycle, and deleteMyAccount through the keyless workflow. The one-time setup script grants the existing app runtime object operations only under profile-videos/ on the Dateline bucket. Do not make the bucket public, change Storage Rules, or create permanent credentials. After backend verification, publish Hosting. Confirm anonymous callables fail and run sandbox/emulator authorization checks; real Android and iPhone codec support varies.

The browser bundle includes unmodified Mediabunny 1.66.7 (MPL-2.0). Complete package source is at https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.7.tgz.
The optional AAC encoder (MPL-2.0, with separate codec notices) is unmodified: https://registry.npmjs.org/@mediabunny/aac-encoder/-/aac-encoder-1.66.7.tgz .
