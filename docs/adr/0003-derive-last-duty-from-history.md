# 0003. Derive the last duty from history

Status: accepted, 2026-12-22

## Context

Storing "last shift" and "total duties" on each student is simple, but any correction to a past schedule leaves them wrong.

## Decision

Those values are always computed from published nights and manual duty records. Admins edit the records, never the result. A night has only one source: a published schedule or manual records.

## Consequences

Corrections cannot leave contradictory data, and every edit is traceable. Reads need a view, which is fine at this scale.
