---
name: data-privacy
description: Use when touching auth, API authorization, personal or health-adjacent data (readiness, soreness, pain flags, nutrition), logging, analytics or data export and deletion (issues tagged Expertise privacy).
---

# Data privacy and access control for FormFuel

Requirements: PRD §3.6, §20.3. First users are in Singapore (PDPA) and the Philippines (Data
Privacy Act of 2012). This skill encodes engineering rules; legal questions are flagged, not settled.

## Rules (must)

- Every API route that reads or writes client data checks: the caller is that client, or the
  caller is that client's **active** coach. Unit-test the deny cases.
- Postgres row-level security is enabled on every table with no `anon`/`authenticated` policies;
  product data is reachable only through the API.
- Never log request bodies, tokens, emails, readiness, soreness, pain flags or food entries. Log ids.
- Never put personal or health-adjacent data in URLs or query strings.
- No third-party analytics or tracking scripts in the MVP.
- Ending a coach relationship revokes coach access immediately; the client's data stays.
- Account deletion removes or anonymizes the user's personal data; export returns it as JSON.
- Secrets only in env vars; never the Supabase service role key in any app.

## Flags for a qualified professional (list under Needs you / Post-merge action)

- Privacy notice and consent wording at sign-up and invite acceptance.
- Whether readiness, soreness and pain flags count as sensitive personal data under PDPA or PH DPA.
- Cross-border transfer notice if any processor stores data outside Singapore.
- Data retention periods and breach notification process.

## Anti-patterns

- Authorization checked only in the UI.
- A coach id taken from the request body instead of the verified token.
- `console.log(req.body)` or error reports carrying payloads.

## Checklist

- [ ] Deny tests for another coach's client and for an ended relationship.
- [ ] No sensitive fields in logs, URLs or analytics.
- [ ] RLS enabled on new tables (migration check).

## References

- Singapore PDPA overview (PDPC): https://www.pdpc.gov.sg/overview-of-pdpa/the-legislation/personal-data-protection-act
- Philippines Data Privacy Act (NPC): https://privacy.gov.ph/data-privacy-act/
- OWASP API Security Top 10: https://owasp.org/API-Security/
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security

## Lessons

<!-- One line per mistake that happened on this project, with date. -->
