# Contributing

Thank you for helping. Issues and pull requests are welcome in English or Indonesian.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Read the [architecture overview](docs/architecture.md) and the [decision records](docs/adr/README.md).
- Questions and setup help: see [SUPPORT.md](SUPPORT.md).
- Report security problems privately, see [SECURITY.md](SECURITY.md).

## Set up

Follow [Getting started](README.md#getting-started), then create a branch from `main`.

## Rules for this codebase

1. **Never commit real data.** No real names, schedules, announcement texts, keys, or deployment addresses. Use the seed data, also in screenshots.
2. **Hard rules live in the database.** The UI may repeat a check for convenience, but never replace it.
3. **`packages/scheduler` stays pure.** No I/O, clock, or global randomness; pass them in.
4. **Never edit a migration that is already on `main`.** Add a new one, with a pgTAP test for every permission or rule it changes.
5. **The interface is for non-technical staff.** Write plain Indonesian, without jargon, and keep it usable at 320 px and by keyboard. Reuse the shared buttons in `apps/web/src/components`.

## Before opening a pull request

```sh
pnpm check         # lint, format, types, unit and property tests
supabase test db   # permissions and schedule rules
```

The database tests expect only the seed data. If you added data while trying the app, run `supabase db reset` first; this deletes your local data.

Write commit subjects in the imperative mood ("Add…", "Fix…") and keep each pull request to one topic. Note user-visible changes under *Unreleased* in [CHANGELOG.md](CHANGELOG.md).
