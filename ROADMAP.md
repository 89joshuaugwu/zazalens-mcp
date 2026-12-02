# Zaza Lens MCP — evidence-first development roadmap

Updated December 2, 2026.

## Completed in v1.4.0 source (not an npm release yet)

- Local-first text Unicode and PNG/JPEG/WebP metadata inspection shared with the website.
- Explicit inspection/cleanup tool annotations: inspection read-only; cleanup produces separate results/files rather than overwriting originals.
- Opt-in local image path allowlist, symlink-aware containment checks, file-size limits, write-new-only behavior.
- npm 12-compatible permanent-clone CLI setup and safe config-only uninstall.
- Exact-version npm launch specification, suitable for release only after the package is published.
- Tests for safe installer setup, backups, ownership checks, no-write dry runs, and removal.

## Priority 1: reliable distribution

- Choose and add a license with the owner's approval; verify npm package-name ownership.
- Publish a tagged, pinned npm package with account 2FA / trusted publishing; verify on a clean Windows machine.
- Test Codex CLI, VS Code and Claude Desktop on real clients, including initial setup, upgrade, uninstall and restart.
- Add a security-conscious CI release workflow only after the owner is ready; never commit publish tokens.

## Priority 2: trustworthy provenance

- Integrate maintained C2PA manifest parsing, signature and trust-chain verification into the website, with a separate **verified / invalid / unverified / absent** status, and user-friendly explanations.
- Test JPEG, PNG and WebP with legitimate C2PA samples, signed manifests, tampered media, malformed files, and provider variants.
- Keep provider names from editable metadata visibly distinct from verified signers; do not present a universal AI detection score.
- Review EXIF GPS/device privacy features before exposing metadata through AI assistants.

## Priority 3: Claude web private pilot, not a public anonymous endpoint

- Validate the deployed stateless HTTPS MCP route against a real Claude web custom connector.
- Use the documented fixed-request-header bearer token for an owner-only test if supported by the client's configuration. Never expose credentials in client-side JavaScript or public docs.
- Add request quotas, rate limiting, per-user authentication (OAuth where appropriate), denial-of-service controls, logging without sensitive content, and explicit user consent before a broader release.
- Label remote file-data transfer clearly. Remote MCP can't access local image paths.

## Priority 4: usability and coverage

- Add an honest Unicode/prompt-injection formatting safety workflow with positions and code points; do not claim semantic malware detection.
- Improve sample output, troubleshooting, in-app setup validation and an uninstall button/command.
- Evaluate PDF/DOCX MCP tools only after safe input handling and consistent report semantics.
- Research `.mcpb` desktop extensions if current Claude Desktop documentation confirms the format and distribution route.

## Non-goals

Universal AI-author detection, removal of invisible pixel watermarks, credential forgery, defeating platform disclosure requirements, or guaranteeing that metadata cleanup changes how content is classified by other systems.
