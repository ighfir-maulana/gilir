# Gilir

[![CI](https://github.com/ighfir-maulana/gilir/actions/workflows/ci.yml/badge.svg)](https://github.com/ighfir-maulana/gilir/actions/workflows/ci.yml)
[![Security](https://github.com/ighfir-maulana/gilir/actions/workflows/security.yml/badge.svg)](https://github.com/ighfir-maulana/gilir/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0b5a50.svg)](LICENSE)

Fair night-duty rosters for Islamic boarding schools (*pesantren*). *Gilir* is Indonesian for "to take turns".

[Bahasa Indonesia](README.id.md)

![Home screen showing tonight's three shifts and the nights that follow](docs/images/home-desktop.jpg)

Every night, six students guard the dormitory in three shifts of two. Deciding who is next from memory and retyping the WhatsApp announcement is slow, and often unfair. Gilir picks the people who have waited longest, rotates their shifts, and prepares the announcement.

It is built for admins who are not technical. The interface is in plain Indonesian and works on a phone.

| Share tonight's roster | See everyone's turn |
|---|---|
| <img src="docs/images/share-mobile.jpg" width="300" alt="Dialog with the WhatsApp announcement ready to send"> | <img src="docs/images/students-mobile.jpg" width="300" alt="Student list with each person's next duty"> |

All names in the screenshots are fictional.

## Features

- **Fair schedules** for one or seven nights, with a reason for every choice
- **No two nights in a row**, checked by the algorithm, the interface, and the database
- **Quick changes** when someone cannot make it, without cancelling the schedule
- **WhatsApp announcement** from an editable template
- **Absences, past duties, and corrections**, each with an audit trail
- **Admin handover** through a one-time link, with no technical help needed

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

| Role | Email | Password |
|---|---|---|
| Admin | `admin@gilir.test` | `AdminLokal123` |
| Operator | `operator@gilir.test` | `OperatorLokal123` |
| Cleaning admin | `kebersihan@gilir.test` | `AdminLokal123` |

These accounts come from `supabase/seed.sql`. **Never run the seed on a deployed database.**

## Configuration

| Variable | Required | Meaning |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Publishable (anon) key. Never use a secret or service role key |
| `VITE_ORG_NAME` | No | Institution name shown in the app |

To run it for your own school, follow the [runbook](docs/operations/runbook.md) (in Indonesian).

## Project structure

```text
apps/web/              Web app
packages/scheduler/    Scheduling algorithm, no I/O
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

Screens are checked with axe-core against WCAG 2.2 AA rules at 320, 375, and 1280 px. This is automated testing, not a certification; known gaps are listed in the [UX audit](docs/design/audit-ux.md).

## Documentation

- [Architecture](docs/architecture.md) and [decision records](docs/adr/README.md)
- [All documents](docs/README.md)
- [Contributing](CONTRIBUTING.md), [security policy](SECURITY.md), [changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
