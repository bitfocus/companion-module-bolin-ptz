# Changelog

All notable changes to this module will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-08

### Added

- Support for the RANGE and R9-L420N cameras: Picture WDR, Bright and ND Filter controls
- Gamma - Mode action, feedback, variable and presets on models with selectable gamma curves
- Gain Priority exposure mode on models that support it

### Changed

- EXU Teleconverter, ND Filter and DC 12V Output are now only shown on supported cameras
- Gamma, exposure mode, iris, and focus near limit options now follow what the connected camera supports

### Fixed

- Roll position was limited to ±15° on cameras with a wider range, such as the RANGE
- EXU controls failing after the camera's login session expired

## [1.2.0] - 2026-10-02

### Added

- EXU camera controls: actions, feedbacks, variables, and presets for Teleconverter, ND Filter, and DC 12V Output

## [1.1.0] - 2026-07-06

### Added

- PTZ - Set Zoom Lock action. _Note: this only applies locally, and will not affect other controllers_
- Feedback and variables for outdoor camera features, such as Wiper, Defog, and Heater

### Changed

- Configuration now stores the password as a secret, instead of plaintext.

### Fixed

- Tally mod no functioning correctly on outdoor camera models
- Incorrect substream framerate variable when mode was set to "Follow Output"
- Volume handling to accommodate both % and dB units

## [1.0.0] - 2026-02-03

### Added

- Initial release of the module

[1.3.0]: https://github.com/bitfocus/companion-module-bolin-ptz/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/bitfocus/companion-module-bolin-ptz/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/bitfocus/companion-module-bolin-ptz/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/bitfocus/companion-module-bolin-ptz/releases/tag/v1.0.0
