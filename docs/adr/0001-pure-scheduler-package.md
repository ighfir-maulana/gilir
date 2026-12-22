# 0001. Keep the scheduler a pure package

Status: accepted, 2026-12-22

## Context

Fairness bugs are hard to see: the first algorithm design gave people three nights in a row, then 17 nights off. That only showed up in a year-long simulation.

## Decision

The scheduler is a separate package without I/O. History, date, and random seed are passed in.

## Consequences

A simulated year runs in the test suite, and any draft can be reproduced from its seed. The database must check the hard rules again, because it cannot trust the browser.
