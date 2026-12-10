# Share My Date

The owner opts in on a mutually confirmed date. The URL is a bearer capability:
16 random bytes encoded as 22 URL-safe characters. The fragment in
`/share/#<token>` prevents the token appearing in ordinary Hosting path/referrer
logs or link previews. The browser passes it only in the body of the public read
request. Forwarding the URL can give someone else access. No PIN, sign-in, phone
number, SMS, or automatic collecting of location. The owner cannot turn the
link off early. The URL expires seven days after the scheduled date start,
not seven days after link generation.

Owner-only operations use the authenticated `datelineApi` gateway. The recipient
page uses isolated read commands on the existing Places-backed endpoint, so it
can show the approved venue name and address without persisting Google Places
content or requiring another secret. Its ordinary venue lookup still requires
sign-in. Response data, paged pin history and photos all validate the same
capability and expiry. Browser fetches and responses opt out of caching. Static
preview metadata is generic. Anonymous request budgeting is local to each
function instance; it is not a global DDoS control.

Each owner has a separate private record. Marking a date concluded locks that
owner's check-ins independently; it never alters the core date record. The
existing date scheduler calls the core date “completed” at the scheduled start,
which is not the end of the Share My Date session. Cancellation is authoritative
and locks both sessions; already-created links show a cancellation message with
the old trail still readable. Expired links become inaccessible immediately;
the existing date lifecycle job removes expired tokens and pin rows in bounded
batches. It retains the small owner status record so Past Dates can indicate
that a link expired. Photos always use the current visible profile slots.

The Date Dashboard uses the latest started confirmed booking for Active Date,
and retains access to older links in Past Dates. Check-ins are accepted only for
the current active booking, until completion, cancellation, or link expiry.
An exact GPS fix is requested only on the explicit primary action; a permission
denial or unavailable fix still allows a timestamp-only check-in.
