# Zaza Lens roadmap

## v1.8.2 source

- Per-assistant setup/uninstall outcomes and conflict isolation; preserve existing safe backups.
- Exact PDF.js security pin retained; audit gates for high/critical dependency advisories.
- Explicit experimental C2PA CLI using separately installed trusted c2patool. No automatic binary download or MCP shell tool.
- Token-only private HTTP endpoint.

## Remaining validation and features

- Real app interoperability, including fresh Windows install/upgrade/uninstall for all seven clients.
- Validate C2PA against official signed, tampered and malformed fixtures and explicit trust anchors; evaluate browser SDK separately. Never conflate metadata markers with validated provenance.
- Hosted Claude web pilot: real client connection, token rotation, per-user OAuth and durable distributed rate limits/quotas before public launch.
- Audit local file TOCTOU, third-party native/parser dependencies and Socket findings; do not bulk-upgrade dependencies.
- Accessibility, reports, additional clients and desktop extension after real-client testing.

## v1.8.3 additions

- Cooperating-writer serialization and file identity checks, read-only client configuration health. Real assistant execution still requires client-specific acceptance tests.
