## v1.11.0 — local OCR, document folders and verified cleanup

- Read English text in images and individual scanned PDF pages on device.
- Add opt-in document folder tools independent of image permissions.
- Bind text and image selections to the original input and rescan document copies.
- Page through long document reports, remove approved findings across pages and flag EXIF GPS information.
- Report missing optional dependencies, update PDF.js and correct Claude Code setup examples.

## v1.9.0 — focused reports and Word cleanup

- Check the installed package version with `--version` or `-v`.
- Count invisible characters by Unicode code point across the entire input. Page through text findings and clean approved IDs from any page.
- Request summary reports for text, PDF, DOCX and TXT to omit source excerpts and property values.
- Remove selected core properties from supported Word copies alongside body formatting.

## v1.8.3 — configuration safety and connection health

- Read-only per-client `status` command for seven supported clients; no configured executable invocation.
- Serialize cooperating installers, reject linked/oversized settings and detect same-content file replacements.
- Additional race and status regressions; continue preserving PDF.js patch and audit gates.

## v1.8.2 — reliability and security hardening

- Continue setup/uninstall for unaffected assistants after config conflicts, with individual outcomes and safe retry instructions.
- Recheck reviewed configurations before replacement; protect newly created configs with exclusive publication.
- Expose the existing experimental offline C2PA adapter through an explicit CLI command.
- Require token authentication for hosted MCP and add high-severity dependency audit gates.

## v1.8.1 — security patch

- Pin optional PDF.js to 6.2.108, the first patched release for CVE-2026-16633 (GHSA-hq66-cqwq-w95j).
- Keep extraction-only processing; explicitly disable XFA and reject unexpected PDF.js versions.
- Route third-party console diagnostics away from stdio JSON-RPC; preserve existing PDF, DOCX, TXT and image tools.
- Add regression coverage for harmless embedded PDF actions and missing optional PDF dependencies. Metadata cleanup is not malware sanitization.

## v1.6.0 — 2026-12-03

Adds six local MCP tools for PDF, DOCX and TXT inspection and selective cleanup. Exports a separate copy with the selected changes. PDF tools support Info and catalog XMP properties. Word and text tools locate individual hidden characters. Use Node 22.13 or later for PDF support.

## v1.4.0 (planned npm release, 2026-12-02)

- Add `--source local` for a permanent, fully offline-after-clone MCP install without npm 12 Git-source downloads.
- Pin planned npm launch to `zazalens-mcp@1.4.0`; Git-source launch now opts into `--allow-git=root` **only when explicitly selected**.
- Add `uninstall codex|claude|both`, with ownership checks, backups, and no removal of unrelated MCP entries.
- Add local installation, migration and uninstall regression tests.
- Warn that `EALLOWGIT` is an npm behavior and avoid recommending global npm security downgrades.

# Changelog

## 1.3.0 - 2026-12-02

- Add `npx`-compatible `zazalens-mcp` CLI with `serve`, `doctor`, and `setup codex|claude|both` commands.
- Support GitHub-first installs before npm registry publication, with optional pinning to a git ref.
- Preserve unrelated Codex/Claude config, refuse unsafe overwrites, and save backups before changes.
- Add explicit `--replace` for upgrading older Zaza Lens entries and `--allow-images` opt-in local file access.
- Add CLI/stdio integration tests and verify package contents via CI.

## 1.2.0 — 2026-12-02

- Prepared source layout and Windows setup helpers for GitHub distribution.
- Added a standalone no-dependency protocol health check and GitHub Actions tests.
- Added required `resultType: complete` in modern MCP responses while keeping legacy response shapes.
- Documented clear separation of GitHub source storage, local STDIO execution and hosted Next.js MCP endpoint.
- Carried forward exact Unicode/image metadata inspection and conservative selective cleanup.

## 1.1.0 — initial MCP companion

- Four local/remote MCP tools plus two opt-in local image file tools.
- Private-by-default optional hosted route in the full Next.js website bundle.
