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
