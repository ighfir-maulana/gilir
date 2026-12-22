# 0004. Keep deployment details out of the repository

Status: accepted, 2026-12-22

## Context

A guard roster says who watches a building and when. The announcement text can contain physical security details.

## Decision

The repository contains no institution name, deployment address, real names, or announcement text. The name is set with `VITE_ORG_NAME`. Backups run in a separate private repository, because artifacts of a public repository can be downloaded by others.

## Consequences

The code can be public and reused without exposing the school using it. Operators keep one private repository for `ops/`.
