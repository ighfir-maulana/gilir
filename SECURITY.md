# Security policy

Gilir stores personal data (names, absence periods, duty history), so security reports are taken seriously.

## Reporting a vulnerability

**Please do not open a public issue.** Use **Security → Report a vulnerability** on this repository to send a private report. Include the steps to reproduce, the impact, and the affected version or commit.

Test only against your own local instance (`supabase start`). Do not test against a deployment you do not own.

You can expect a first reply within 7 days. Please allow time for a fix before publishing details.

## Supported versions

Only the latest commit on `main` receives security fixes. To update a deployment, follow section 6 of the [runbook](docs/operations/runbook.md).

## Security model

| Boundary | Control |
|---|---|
| Visitors who are not signed in | No table grants. Public sign-up is disabled |
| Signed-in users | Row Level Security. Access requires an active row in `staff` |
| Between teams | Security and cleaning staff cannot read or change each other's schedules, texts, staff, or audit log |
| Schedule changes | `SECURITY DEFINER` functions that re-check every hard rule in one transaction |
| Concurrent edits | Stale writes are rejected (`PT409`) |
| Audit log | Append-only. Readable by that team's admins only |
| Secrets | The browser only receives the publishable key. The service role key exists only in the Edge Function |

The publishable (anon) key in the web bundle is public by design and is not a vulnerability by itself.
