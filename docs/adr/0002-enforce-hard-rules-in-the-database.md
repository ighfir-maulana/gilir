# 0002. Enforce hard rules in the database

Status: accepted, 2026-12-22

## Context

The app has no server of its own, so a signed-in user could call the API directly and skip the checks in the interface.

## Decision

Schedules can only be changed through PostgreSQL functions that validate and write in one transaction. Direct writes are revoked.

## Consequences

The rules hold for every client and for simultaneous edits. The cost is that some rules exist in both TypeScript and SQL, so each needs its own tests.
