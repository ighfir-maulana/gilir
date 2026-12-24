<img src="apps/web/public/favicon.svg" width="72" height="72" alt="">

# Gilir

Fair duty rosters for Islamic boarding schools (*pesantren*). *Gilir* is Indonesian for "to take turns".

[![CI](https://github.com/ighfir-maulana/gilir/actions/workflows/ci.yml/badge.svg)](https://github.com/ighfir-maulana/gilir/actions/workflows/ci.yml)
[![Security](https://github.com/ighfir-maulana/gilir/actions/workflows/security.yml/badge.svg)](https://github.com/ighfir-maulana/gilir/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0b5a50.svg)](LICENSE)

[Bahasa Indonesia](README.id.md) | [Get started](#getting-started) | [Documentation](docs/README.md) | [Changelog](CHANGELOG.md)

![Home screen showing tonight's three guard shifts and the nights that follow](docs/images/home-desktop.jpg)

In a boarding school, students share the work: guarding the dormitory at night and keeping it clean. Someone has to remember whose turn it is, avoid giving the same people the same jobs, and retype the announcement for the WhatsApp group. That is slow, and easily unfair.

Gilir picks the people who have waited longest and prepares the announcement. It is made for staff who are not technical: the interface is in plain Indonesian and works on a phone.

## What it schedules

Two teams share one app and one student list. Neither team can see the other's schedules.

| Team | Duty | How people are chosen |
|---|---|---|
| Security | Night duty: three shifts of two, every night | Longest wait first, with rotating shifts. Never two nights in a row |
| Cleaning | Bathrooms: one person per place, every week | Longest wait first, avoiding each person's last two places |
| Cleaning | All-hands cleaning: everyone, divided over areas | Avoids each person's last eight areas |
| Cleaning | Water tanks and scrap: whenever needed | A separate queue for each duty |

![Weekly cleaning divided over nine areas](docs/images/cleaning-desktop.jpg)

## Features

- **Review before publishing.** Every schedule starts as a draft that staff can check and change.
- **Quick changes.** Replace, swap, or move a person without cancelling the schedule. When someone is absent, the home screen says what to do next.
- **Personal limits.** Mark a duty that someone skips, or an area they must not be given. The reason is never stored.
- **WhatsApp announcements** from templates that admins can edit.
- **Past duties and corrections**, so turns stay right when a schedule was not followed.
- **Audit trail** of every change, visible to that team's admins only.
- **Admin handover** through a one-time link, with no technical help needed.

| Share tonight's roster | See everyone's turn | Swap two people |
|---|---|---|
| <img src="docs/images/share-mobile.jpg" width="260" alt="Dialog with the WhatsApp announcement ready to copy"> | <img src="docs/images/students-mobile.jpg" width="260" alt="Student list with each person's next duty"> | <img src="docs/images/swap-mobile.jpg" width="260" alt="Dialog for swapping two people between cleaning areas"> |

All names and places in the screenshots are fictional.

## How fair is it?

The automated tests simulate months of schedules for 36 to 38 students, with up to 10% absent. They fail if any of these limits is exceeded:

| Measure | Limit |
|---|---|
| Night duty: most and fewest turns after 90 nights | At most 1 apart |
| Night duty: two nights in a row | Never |
| Bathrooms: most and fewest turns after a year | At most 2 apart |
| Bathrooms: same place within two turns | Never |
| All-hands cleaning: same area within eight turns, except the scrap area | At most 1% of turns |

The algorithm is a pure TypeScript package, so results can be reproduced from a seed. See [how scheduling works](docs/architecture.md#how-a-night-is-scheduled).

## Technology

| Layer | Choice |
|---|---|
| Web app | React 19, TypeScript (strict), Vite, Tailwind CSS 4 |
| Scheduling | Pure TypeScript package with property-based tests |
| Backend | Supabase: PostgreSQL 17, Row Level Security, Edge Function |
| Hosting | Any static host; configured for Cloudflare Pages |
| Tests | Vitest, fast-check, pgTAP |

## Getting started

You need Node.js 22 or later, [pnpm](https://pnpm.io), Docker, and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```sh
git clone https://github.com/ighfir-maulana/gilir.git
cd gilir
pnpm install
supabase start
cp apps/web/.env.example apps/web/.env.local
```

Set `VITE_SUPABASE_ANON_KEY` in `apps/web/.env.local` to the `ANON_KEY` shown by `supabase status -o env`, then run:

```sh
pnpm dev
```

Open <http://localhost:5173> and sign in with a local test account:

| Team and role | Email | Password |
|---|---|---|
| Security admin | `admin@gilir.test` | `AdminLokal123` |
| Security operator | `operator@gilir.test` | `OperatorLokal123` |
| Cleaning admin | `kebersihan@gilir.test` | `AdminLokal123` |

These accounts and 38 fictional students come from `supabase/seed.sql`. **Never run the seed on a deployed database.**

## Run it for your own school

Each school runs its own copy with its own database. Follow the [runbook](docs/operations/runbook.md) (in Indonesian) to set up, back up, and update it.

| Variable | Required | Meaning |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Publishable (anon) key. Never use a secret or service role key |
| `VITE_ORG_NAME` | No | Institution name shown in the app |

## Privacy and security

- The database checks every permission and hard rule. The browser is never trusted.
- Only staff can sign in. Students have no accounts, and nothing is public.
- The app stores nicknames, an optional full name, absence periods, and duty history. It never records a diagnosis.
- Duty history is deleted after 24 months. There are no trackers.

Found a vulnerability? Please report it privately, see the [security policy](SECURITY.md).

## Project structure

```text
apps/web/              Web app
packages/scheduler/    Scheduling algorithms, no I/O
supabase/
  migrations/          Schema, permissions, schedule rules, audit, retention
  functions/           Staff account management
  tests/               Permission and rule tests
ops/                   Backup workflows for a private repository
docs/                  Architecture, decisions, requirements, runbook
```

## Quality checks

```sh
pnpm check         # lint, format, types, unit and property tests
supabase test db   # permissions and schedule rules
```

Both run on every pull request, together with CodeQL and a dependency review.

Screens are checked with axe-core against WCAG 2.2 AA rules at 320, 375, and 1280 px. This is automated testing, not a certification; known gaps are listed in the [UX audit](docs/design/audit-ux.md).

## Contributing

Issues and pull requests are welcome in English or Indonesian. Start with the [contributing guide](CONTRIBUTING.md). For questions, see [support](SUPPORT.md).

## License

[MIT](LICENSE)
