# Security and privacy

- Only run the MCP from a repository you reviewed and trust. Never ask users to paste secret API keys or tokens into a public issue.
- The local server does not upload inspected files. Document inspection uses parser dependencies; installing or updating the npm package may require network access. Local AI clients may transmit any content you submit to their model provider.
- File access is disabled by default. To allow image-by-path tools, set `ZAZA_MCP_ALLOWED_DIRS` to one or more explicit absolute paths. Local tools check real paths and never overwrite existing image files.
- `clean_text` and `clean_image` require specific finding IDs; using them may alter meaningful content and cannot establish human authorship.
- Content Credentials are flagged but signatures are NOT verified. Invisible provider watermarks are not detected or removed.
- Remote MCP in the separate website bundle is disabled until configured. Do not operate it publicly without per-user authentication, rate limits, quotas, abuse monitoring and appropriate cost controls.
- Please report suspected vulnerabilities to the repository owner privately; do not include personal files or tokens in public issue reports.

## One-command installation

The `npx ...` setup flow downloads and runs JavaScript from npm or GitHub. Read the public code and check its owner before running. Prefer a pinned release tag when available. The installer presents the exact config path before making changes and requires interactive confirmation (or an explicit `--yes`). Existing files receive timestamped backups. `--replace` is opt-in and refuses entries unrelated to Zaza Lens. `--allow-images` is the only setup option that enables local path-based file access; the default remains disabled.

Publishing is configured through the GitHub Release workflow. Creating a published release may trigger npm publication; owners must review the package and release gate before doing so.

## Installing and uninstalling

Use the official repository and review its code. On npm 12, Git-backed `npx` is disabled by default. Do not set `allow-git=all` globally. A permanent clone with `--source local` avoids npm and does not make network requests on assistant startup. The future npm release uses an exact pinned version.

The `uninstall` command removes only entries identified as Zaza Lens; it backs up existing config files first. It does not delete the source folder, npm cache, or history. Tool annotations are hints to MCP clients, not a guarantee that clients will always prompt; ask the user before modifying content or writing new files.

## PDF parser security

v1.8.1 pins optional PDF.js 6.2.108 for CVE-2026-16633. Both document readers use text/metadata extraction rather than the PDF.js viewer and do not enable PDF scripting. XFA is explicitly disabled. A PDF metadata export preserves other content, which may include active PDF actions; it is not malware sanitization. Use a trusted viewer and do not assume an exported PDF is safe to open. Optional parser failures must not stop other inspection tools or corrupt JSON-RPC stdout.

## Installer conflicts and private hosted access

v1.8.2 never intentionally overwrites a configuration that differs from the reviewed snapshot. New files are created exclusively; existing replacements use a final check and atomic rename, not an OS-wide compare-and-swap. Close assistants and other config editors before setup. A partial failure is reported per assistant. The HTTP handler no longer accepts ZAZA_MCP_PUBLIC as an anonymous override. Rotate exposed tokens, use HTTPS, and configure platform-level quotas before any public pilot. No public OAuth service is enabled.

## v1.8.3 configuration safety

Installer reads are bounded, regular-file and identity checked. Cooperating Zaza Lens writers acquire an exclusive sibling lock before final checks and replacement. A stale lock is never broken automatically. Other writers may not honor this lock; close apps before running setup. `status` never launches commands extracted from configuration or prints their arguments or environment values.
