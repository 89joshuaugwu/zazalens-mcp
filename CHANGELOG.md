# Changelog

## 1.2.0 — 2026-12-02

- Prepared source layout and Windows setup helpers for GitHub distribution.
- Added a standalone no-dependency protocol health check and GitHub Actions tests.
- Added required `resultType: complete` in modern MCP responses while keeping legacy response shapes.
- Documented clear separation of GitHub source storage, local STDIO execution and hosted Next.js MCP endpoint.
- Carried forward exact Unicode/image metadata inspection and conservative selective cleanup.

## 1.1.0 — initial MCP companion

- Four local/remote MCP tools plus two opt-in local image file tools.
- Private-by-default optional hosted route in the full Next.js website bundle.
