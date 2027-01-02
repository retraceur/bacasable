# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Add a `--blueprint <path|url>` option to the `start` command. Both Blueprint v1 and v2 declarations are accepted and merged with bacÀsable settings (bacÀsable debug constants are defaults the Blueprint can override, the mail interceptor always runs first).
- Refuse `wordpress.org` resources in Blueprints (`wordpress.org/plugins`, `wordpress.org/themes`, bare plugin/theme slugs) with an explicit error suggesting a GitHub URL instead (#20).
- Warn when a Blueprint sets a WP/PHP version, as they are driven by `--retraceur` and `--php`.

### Changed

- Update `@wp-playground/cli` to `^3.1.68` (includes the multi-worker Blueprint fixes of 3.1.66).

### Fixed

- Fix the `The theme directory "point" does not exist.` error in `wp-content` mode when the local `themes/` directory contains other themes: Retraceur's default theme is now mounted unless a local copy is found.


## [1.0.0] - 2026-09-15

### Added

- Auto-mount Retraceur default themes in `wp-content` mode when no local `themes/` directory is found or it is empty, removing the need to manually copy the default theme.
- Add `hasThemesDirectory()` utility function in `src/utils/is-wp-content-directory.ts`.
- Migrate from the `wp-now` fork to `@wp-playground/cli` as the core engine, bringing 6 PHP workers, native SQLite management, and better performance.
- Resolve Retraceur versions dynamically from the [GitHub releases Atom feed](https://github.com/retraceur/coeur/releases.atom), removing the static version mapping.
- Validate requested Retraceur versions against the feed before attempting any download, providing a clear error message with available versions on invalid input.
- Support any release tag from the Atom feed out of the box, including pre-releases (`4.0.0-beta1`, `4.0.0-RC1`, etc.).
- Detect `latest` as the most recent stable release, skipping pre-releases automatically.
- Intercept all outgoing emails during development and save them to `wp-content/bacasable-emails.json` via an injected mu-plugin.
- Enable WP debug constants by default via `blueprint.constants`:
  - `WP_DEBUG: true` and `WP_SCRIPT_DEBUG: true` for all modes.
  - `WP_DEBUG_LOG: true` and `WP_DEBUG_DISPLAY: false` for `retraceur` and `wp-content` modes (errors written to `wp-content/debug.log`).
  - `WP_DEBUG_DISPLAY: true` for `plugin` and `theme` modes.
- Support GitHub Codespaces via `github-codespaces.ts`.
- Add `β Testing` mode: start from an empty directory to test any Retraceur pre-release without any project context.

### Changed

- Update `@wp-playground/cli` from v3.1.13 to v3.1.54.
- Replace `unzipper` with `yauzl` for ZIP extraction, eliminating all npm deprecation warnings (`fstream`, `rimraf`, `glob`, `inflight`).
- Translate remaining French inline comments to English in `src/main.ts` for consistency.
- Rename `src/retraceur-aire-de-jeux/` to `src/utils/` for clarity.
- Use the resolved version tag (e.g. `4.2.0`) instead of the alias (e.g. `latest`) as the cache directory name, preventing stale cache issues.
- Skip Retraceur download when the detected mode is `retraceur` (local installation), using the local path directly.
- Replace the stdout messages from `@wp-playground/cli` to use Retraceur branding (`bacÀsable CLI`, `Retraceur is running`, `/retraceur` mount paths).
- Update default PHP version from `8.0` to `8.3`.
- Update Node.js requirement from `>= 18.0.0` to `>= 22.0.0`.

### Fixed

- Fix npm deprecation warnings displayed when running `npx @retraceur/bacasable` due to `unzipper`'s outdated dependency chain.

### Removed

- Drop all manual PHP-WASM server management code (forked from `wp-now`):
  - `src/bacasable.ts` (manual PHP instance management)
  - `src/start-server.ts` (Express server)
  - `src/execute-php.ts` (PHP execution)
  - `src/execute-wp-cli.ts` (WP-CLI support)
  - `src/config.ts`
  - `src/get-sqlite-path.ts`
  - `src/get-wp-cli-path.ts`
  - `src/get-wp-cli-tmp-path.ts`
  - `src/add-trailing-slash.ts`
  - `src/run-cli.ts`
- Remove `downloadSqliteIntegrationPlugin()` and `downloadMuPlugins()` — both are now managed internally by `@wp-playground/cli`.
- Remove `downloadWPCLI()` — WP-CLI is no longer supported.
- Remove `hpagent` dependency (proxy support deferred to v2.0.0).
- Remove `@php-wasm/node`, `@php-wasm/universal`, `@wp-playground/blueprints`, `@webcontainer/env`, `compression`, `compressible`, `express`, `chokidar` dependencies.
- Remove `src/assets/` directory.


## [1.0.0-beta2] - 2026-09-13


## [1.0.0-beta1] - 2026-09-06


## [0.9.0] - 2026-02-14

### Added

- Initial release of bacÀsable as a fork of [wp-now](https://github.com/wordpress/playground-tools/tree/trunk/packages/wp-now).
- Download Retraceur from GitHub (`retraceur/coeur`) instead of wordpress.org.
- Static version mapping for Retraceur versions (`2.0.0`, `2.0.1`, `3.x`, etc.).
- Automatic mode detection: `plugin`, `theme`, `wp-content`, `retraceur`.
- Skip Retraceur download when running from a local Retraceur installation.
- SQLite integration via the `sqlite-database-integration` plugin.
- PHP WebAssembly via `@php-wasm/node` and `@php-wasm/universal`.
- Support for PHP 8.0, 8.1, 8.2, 8.3.
- GitHub Codespaces support.
- Port finder to avoid conflicts with other local servers.
- Retraceur branding (renamed CLI, renamed functions, renamed directories).
