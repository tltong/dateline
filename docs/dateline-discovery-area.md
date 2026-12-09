# Discovery location privacy

- An open listing needs a reviewed neighbourhood or district. The host reviews the
  Google Maps suggestion from the existing venue details and enters the location label
  that will appear in Discovery. No city-only fallback. If the provider does not give
  a suitable administrative area, search within the host country using only the area
  types, then validate the selected area's type, city and proximity on save.
- Venue access: the host sees their venue; only the selected, confirmed guest
  sees the venue/place ID/location note. A cancellation or block removes the guest's
  access going forward. Discovery never returns those fields. The area place ID stays
  private. Previously disclosed information cannot be recalled.
- Do not persist the Google Places response, geometry, venue name or formatted address.
  Dates retain place IDs and the host-reviewed label, using existing city-based discovery.
  Discovery does not call Google for each card.
- Older records with unreviewed area text are not listed in Discovery. They remain
  accessible in My Dates and existing participant history. An unlocked post can
  be edited to validate its neighbourhood. Do not backfill from untrusted legacy text.
- Public comments and custom date types reject common exact-location disclosures,
  including known exact venue names and map URLs. This is not a guarantee against
  deliberate hints or off-app sharing. Date-action notes reject identifiable links,
  coordinates and copied private location notes before confirmation.
- No new external functions. Places callables accept the optional `kind: "area"`.
  Date create/edit validates the host input independently of the browser preview.
