# Changelog

All notable changes to Taboor will be documented in this file.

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

## [0.3.0] - 2026-12-24

### Added

- Added --help and -h CLI options.
- Added --version and -v CLI options.
- Added CLI usage instructions and exit codes.

### Documentation

- Updated README with CLI options, help, version, and exit codes.

### Tests

- Added automated tests for CLI help and version commands.
