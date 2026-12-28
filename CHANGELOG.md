# Changelog

All notable changes to Taboor will be documented in this file.

## [Unreleased]

## [0.4.0] - 2026-12-28

### Added

- Added historical snapshot storage using a dedicated directory.
- Added support for saving and loading multiple historical snapshots.
- Added snapshot metadata, including format version, snapshot ID, and creation timestamp.
- Added `--history-dir` and `--snapshot-id` CLI options.
- Added historical compatibility checks against all retained snapshots.
- Added backward compatibility checks across historical versions.
- Added forward compatibility checks against the latest historical snapshot in rolling mode.
- Added historical snapshot IDs to compatibility reports.
- Added manual snapshot retention without automatic deletion.

### Changed

- Extended the `check` command to support historical snapshots.
- Updated compatibility reports to identify the historical snapshot responsible for each issue.
- Improved reporting when breaking changes and warnings affect the same job.
- Preserved the existing single-snapshot workflow.

### Documentation

- Updated README with historical snapshot creation and checking workflows.
- Documented manual snapshot retention and Git tracking.
- Added examples for rolling and drain-old historical compatibility checks.
- Updated CLI options and CI usage examples.

### Tests

- Added historical snapshot storage tests.
- Added historical compatibility engine tests.
- Added CLI integration tests for rolling and drain-old modes.
- Added reporting tests for historical source identification.
- Added tests for combined warnings and breaking changes.
- Verified legacy single-snapshot compatibility.

## [0.3.0] - 2026-12-24

### Added

- Added `--help` and `-h` CLI options.
- Added `--version` and `-v` CLI options.
- Added CLI usage instructions and exit codes.

### Documentation

- Updated README with CLI options, help, version, and exit codes.

### Tests

- Added automated tests for CLI help and version commands.

## [0.2.0] - 2026-12-24

### Fixed

- Fixed job identification in compatibility reports.
- Prevented issues from similarly prefixed job names from being grouped together.

### Added

- Expanded compatibility comparison tests.
- Added reporting tests for similarly prefixed job names.
- Added coverage for optional fields, enums, nested objects, and strict schemas.

### Changed

- Raised the minimum supported Node.js version from 20 to 22.
- Updated GitHub Actions to v7.
- Added Node.js 26 to the CI testing matrix.
