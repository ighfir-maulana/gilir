# Architecture

## Overview

```mermaid
flowchart LR
  A[Staff phone or laptop] -->|HTTPS| B[Static web app<br/>React, Cloudflare Pages]
  B --> S[Scheduler package<br/>pure TypeScript, in the browser]
  B -->|publishable key + user token| C[Supabase API]
  C --> D[(PostgreSQL<br/>RLS, functions, audit log)]
  B -->|user token| E[Edge Function: pengurus]
  E -->|service role| C
  D --> R[pg_cron: daily retention]
```

There is no custom application server. The database is the security boundary, because anything in the browser can be bypassed.

## Parts

| Part | Responsibility |
|---|---|
| `packages/scheduler` | Chooses who is on night duty (`generate`) or cleaning duty (`chores`, `weekly`). Pure functions: history, roster, absences, date, and seed in; draft with reasons out |
| `apps/web` | Interface. All Supabase access goes through `src/services` |
| `supabase/migrations` | Schema, permissions, schedule rules, audit, retention |
| `supabase/functions/pengurus` | Creates staff accounts and one-time sign-in links. The only place that uses the service role |

## How a night is scheduled

1. Keep active students who are not absent and were not on duty the night before.
2. Sort by who has waited longest, then by who has done the fewest duties.
3. Place each person in the shift after their previous one (1 → 2 → 3 → 1), avoiding pairs who met in their last two duties.
4. Save the result as a draft. Staff review it and publish.

Publishing re-checks every hard rule in the database, in one transaction with a lock.

| Rule | Kind | Enforced in |
|---|---|---|
| No duty on two nights in a row | Hard | Scheduler, UI, database |
| Nobody on duty while absent | Hard | Scheduler, UI, database |
| Exactly two people in each of three shifts | Hard | Scheduler, UI, database |
| Shift rotation | Soft | Scheduler |
| No repeated pairs | Soft | Scheduler |

## How bathroom cleaning is scheduled

1. Keep active students who are available on every day from the start to the deadline.
2. Take the people who have waited longest, then those with the fewest turns. Ties are broken by a seeded random order.
3. Match people to places so that nobody repeats a place from their last two turns, using a minimum-cost matching.
4. Save as drafts. Staff review and publish.

When someone cannot make it, the app first offers a swap with a person from the next round, so both keep the same number of turns.

| Rule | Kind | Enforced in |
|---|---|---|
| One person per place, one place per person in a round | Hard | Scheduler, UI, database |
| Nobody scheduled while absent | Hard | Scheduler, UI, database |
| Longest wait first | Soft, staff can choose someone else | Scheduler, UI |
| No repeat of the last two places | Soft | Scheduler, UI |

## How weekly all-hands cleaning is scheduled

1. Everyone available takes part, except people who are set to skip it. Area sizes start from the usual number and scale with attendance.
2. Everyone is matched to areas with a minimum-cost matching that avoids their last eight areas. If a repeat is unavoidable, the oldest one is cheapest.
3. An area a person must not work in is never assigned. If too many people are excluded from an area, its seats move to other areas.
4. When absences, limits, or the student list change, the app proposes the smallest adjustment. Staff review it before saving.

The database requires one area per person and rejects adding someone who is absent, skips this duty, or must not work in that area.

`chore_limits` holds the duties a person skips and the areas they must not work in. Only cleaning admins write it. It never stores a reason, because the reason may be health data.

## How on-demand duties are scheduled

Water tank (`tank`) and scrap (`scrap`) duties have no fixed rhythm. Staff enter a date and the number of people, plus the places for water tank duty. Scrap duty has no places.

1. Take the people at the front of that duty's own queue, skipping anyone absent.
2. Skip anyone with bathroom, tank, or scrap duty on the same day. The database enforces this too. Weekly cleaning does not count, because everyone joins it.
3. Postpone anyone with another of these duties in the same week, but only if the substitute has had no more turns than they have. The queue wins over this preference. Bathroom cleaning follows the same two rules.

A weekly area can be marked as scrap duty. It is then filled from the scrap queue, and those turns count there.

A new water tank place is registered when the schedule is saved. Rounds use the same draft, publish, and correction steps as the other duties.

## Duties recorded per person

`chore_duties` holds past cleaning duties of one person that are not in any schedule, like `manual_duties` does for night duty. Only cleaning admins write it, through functions that check dates, reasons, and stale screens. A person has either a schedule or a record for a duty on a given date, never both, so no turn counts twice. Records feed every queue described above.

Place names and announcement text are data entered in the app. They are never part of the code.

## Roles

Every account has a role and a section. See [ADR 0005](adr/0005-separate-sections-in-one-database.md).

| | Security operator | Security admin | Cleaning operator | Cleaning admin |
|---|---|---|---|---|
| Read students, record absences | Yes | Yes | Yes | Yes |
| Add, rename, or remove students | Yes | Yes | No | No |
| Read, create, and publish night duty | Yes | Yes | No | No |
| Edit the announcement text, correct past nights | No | Yes | No | No |
| Read, create, and publish cleaning duty | No | No | Yes | Yes |
| Edit places, times, and cleaning text, correct past rounds | No | No | No | Yes |
| Manage staff, read the audit log | No | Own section | No | Own section |

People who are not signed in, or who are not active staff, can read nothing.

## Data protection

- Only nicknames, an optional full name, absence periods, and duty history are stored. Illness is recorded without a diagnosis.
- Duty history is deleted after 24 months. People who left are anonymised after 12 months.
- No analytics, trackers, or third-party fonts.
- The institution name is configuration (`VITE_ORG_NAME`), not code. See [ADR 0004](adr/0004-keep-deployment-details-out-of-the-repository.md).
