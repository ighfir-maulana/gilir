# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-24

Cleaning duties join night duty, for a second team with its own schedules.

### Added

- Filter students by turn (upcoming, done, never) and by shift.
- Staff sections: security and cleaning. Each section sees only its own schedules, staff, and change log; students and absences are shared.
- Weekly bathroom cleaning for the cleaning section: places, start day and deadline, fair division for up to eight weeks, review and publish, swapping turns or places, WhatsApp text, history, and corrections.
- Weekly all-hands cleaning: areas with usual size and notes that admins can add, edit, and delete, no repeat of a person's last eight areas where possible, one-tap adjustment when someone is absent or joins, and manual swaps.
- On-demand water tank and scrap duties: staff enter the date and number of people (and the places, for water tanks), and the app picks from each duty's own queue. A weekly area can be marked as scrap duty and shares that queue.
- Cleaning admins can add, change, and delete a person's past duties from the Students page.
- Cleaning admins can set which duties a person skips and which weekly areas they must not be given. The reason is never stored.

### Changed

- The sign-in page, browser title, and invitation text use the app name, Gilir, because more than one section signs in there.
- Buttons look the same everywhere: green for the main action and the selected option, red for deleting. Everything clickable shows a pointer.
- The documentation covers both teams, with new screenshots, a support page, and instructions for updating a deployment.

### Fixed

- Loaded data is cleared when a different account signs in on the same device.

## [0.1.0] - 2026-12-22

First public version.

### Added

- Fair schedule generation for one or seven nights, with a reason shown for every assignment.
- Review, publish, and replace a person in a published night.
- WhatsApp announcement text with an editable template and weekly summary.
- Student list, absence periods, and records of duties done before using the app.
- Corrections to past nights, with a required reason.
- Staff roles (admin and operator) and admin handover through a one-time link.
- Append-only audit log and automatic data retention.
- Protection against two people overwriting each other's changes.
