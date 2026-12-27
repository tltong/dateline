# Dateline coding standard

Adapted from the ReadyHeroX coding standard to Dateline's existing web-first Firebase architecture. Apply this standard to new work and changes; do not perform unrelated refactors merely to conform existing code.

## Feature placement and synchronization

- App backend functionality belongs in `app/functions/`; web functionality in `app/public/`. Each feature has its own directory in the corresponding `features/` tree, preserving existing area groupings and standalone features.
- Keep backend and web implementations synchronized whenever shared behavior, data models or API contracts change. Keep the repository-root diagnostics application and its configuration separate.
- Keep web, Android and iOS clients on the same backend business APIs; do not duplicate business rules in client apps.

## Feature structure and dependencies

Expose each feature's public JavaScript API through a named `<feature>_module.js` entry point at its root. Code outside a feature imports through that entry point. Wire concrete repositories and gateways there; avoid circular dependencies. Use the subdirectories a feature needs:

| Subdirectory | Responsibility |
| --- | --- |
| `domain/` | Models, rules, validation and repository/gateway interfaces; independent of UI, application, infrastructure and external services. |
| `application/` | Use cases and workflows coordinating domain rules and repositories/gateways. |
| `infrastructure/` | Concrete repositories, data mapping, and adapters to external services. |
| `pages/` | Page entry points and page-specific HTML, JavaScript and CSS, together under `pages/<page_name>/`. |
| `components/` | UI components owned by a single feature. |
| `config/` | Feature-owned settings, defaults and templates. |
| `auth/` | Feature-specific authentication flows and session handling. |

Keep reusable operations in the corresponding `utils/` tree. Shared Firebase, location/Places, camera, photo and video processing utilities must not contain feature-specific business rules. Features invoke utilities rather than duplicating them.

## Shared UI and navigation

Check whether an existing component can be reused or extended before creating a new complex UI component. Keep shared components in `app/public/utils/ui/<component_name>/` with their JavaScript and CSS; pass data and callbacks so they remain independent of Firebase and feature logic. Keep single-feature components in the owning feature. Retain the shared navigation and controller conventions, preserve reachable links, and preserve relevant screen state on return. Load heavy photos/videos and nonessential data only when needed; avoid unnecessary repeated requests.

### Shared static assets

- Store reusable, application-owned UI images, illustrations and logos in `app/public/assets/images/`, and shared icons in `app/public/assets/icons/`. Use descriptive, consistent filenames and reference the same asset from every consuming page rather than duplicating it.
- Store shared, application-owned promotional videos and captions in `app/public/assets/videos/`; optimize display variants and attach a source only after explicit user interaction.
- Keep genuinely feature-specific artwork with its owning feature; move it into the shared assets folder when it becomes reusable. Version these static assets in GitHub and deploy them with Firebase Hosting. Optimize image dimensions and file sizes for mobile, prefer SVG for suitable icons, and provide accessible labels or alternative text where appropriate.
- Keep user-uploaded profile photos, videos, messages and safety media in their existing access-controlled Firebase Storage or backend storage paths. Never store personal or private user media in the public assets directory or GitHub.

## Database ownership and access

Every application-owned Firestore collection, subcollection or standalone document has one owning feature. Other features, pages and entry points use its public API, not direct cross-feature queries or writes. Keep Firestore paths, query logic and mapping in the owning feature's infrastructure repositories. Perform database operations through the shared Firebase CRUD/data access utilities in `app/functions/utils/firebase/` or `app/public/utils/firebase/` as appropriate.

Store only data the feature needs. Define relationships using stable IDs and relationship-specific fields in a linking schema with a single owning feature (e.g. date and applicant relationship); do not duplicate private profile data unnecessarily. Preserve existing data compatibility.

## Authentication, authorization and privacy

Use the shared Firebase authentication utilities. Keep `app/functions/index.js` as thin authenticated callable wrappers; validation and use cases live in the owning feature. Enforce permissions server-side and in Firestore/Storage rules where browser access is permitted. Never rely on UI hiding as authorization.

Protect private identities, venue details, media, conversation threads and safety links according to the applicable business rules. Check blocking and participant eligibility before access or interaction. Do not expose private data through direct links, notifications, errors or logs. Do not weaken existing moderation, blocking or safety capabilities as a side effect of UI changes.

## External providers and public HTTP APIs

Encapsulate provider calls in shared utilities or owning-feature gateways. If LLM functionality is introduced, route all LLM calls through `utils/llm/llm_utils.js` with provider-specific implementations in that directory. Store credentials exclusively in backend secret storage, never in source, frontend configuration or logs.

Expose public HTTP endpoints only where necessary. Explain why public access is needed and obtain explicit approval before introducing a new public endpoint or broadening an existing endpoint's access. Verify webhooks and keep external provider operations appropriately scoped.

## Data and API compatibility

Keep existing stored documents readable as schemas evolve, and deployed clients compatible. Define a migration and transition plan before introducing a breaking schema or API change. Version APIs only when breaking changes require it. Preserve existing date lifecycle, token accounting and privacy rules unless the user explicitly approves a change.

## Retry safety and atomicity

Make retries idempotent, especially payment/webhook, token, date lifecycle, invitation and media operations. Use transactions or atomic writes when related changes must succeed together. Preserve existing active media until a replacement is valid and committed; then clean up superseded objects safely.

## Testing

Cover business rules, public feature behavior and permissions with focused tests. Use Firebase emulators for security rules, queries, transactions and representative multi-user flows; use invented test accounts, not real customer data. Test mobile UI, navigation, loading/error states, and regressions for changed flows. Distinguish mocked/emulator tests from verified production behavior.

## Releases

Work on a separate branch; review the exact changes and run relevant automated checks before production. Obtain explicit release approval, use the project's configured GitHub Actions deployment process, verify the live result and preserve rollback options. Do not deploy from an unrelated workspace or modify another project. Do not expand IAM permissions, enable live payments or expose new public endpoints without explicit approval. Documentation changes do not authorize an app release.
