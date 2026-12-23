# 0005. Separate sections in one database

Status: accepted, 2026-12-23

## Context

A second team, cleaning, will plan its own duties for the same students. Neither team should see the other's schedules: the night-duty text describes physical security. Both teams need the same student list and absences.

## Decision

- Keep one app and one database. Every staff account belongs to one section, `security` or `cleaning`.
- Night duty stays as it is. Cleaning gets its own tables instead of turning night duty into a general roster engine.
- Policies and functions check the section in the database. Hiding a menu is not access control.
- Every audit row is assigned a section when it is written. A table nobody has classified is rejected, so new data cannot become visible to everyone by accident.
- An admin manages only their own section. The exception is a section where no admin has signed in yet: another section's admin can set up its first accounts.

## Consequences

Students and absences are recorded once. Clashes between night duty and cleaning are not detected, which the teams accepted. Someone who works in both sections needs two accounts. Another institution runs its own copy with its own database; this is not a multi-tenant system.
