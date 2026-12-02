# Security and privacy

- Only run the MCP from a repository you reviewed and trust. Never ask users to paste secret API keys or tokens into a public issue.
- The local server has no network calls and no Node dependencies. Local AI clients may transmit any content you submit to their model provider.
- File access is disabled by default. To allow image-by-path tools, set `ZAZA_MCP_ALLOWED_DIRS` to one or more explicit absolute paths. Local tools check real paths and never overwrite existing image files.
- `clean_text` and `clean_image` require specific finding IDs; using them may alter meaningful content and cannot establish human authorship.
- Content Credentials are flagged but signatures are NOT verified. Invisible provider watermarks are not detected or removed.
- Remote MCP in the separate website bundle is disabled until configured. Do not operate it publicly without per-user authentication, rate limits, quotas, abuse monitoring and appropriate cost controls.
- Please report suspected vulnerabilities to the repository owner privately; do not include personal files or tokens in public issue reports.

## One-command installation

The `npx ...` setup flow downloads and runs JavaScript from npm or GitHub. Read the public code and check its owner before running. Prefer a pinned release tag when available. The installer presents the exact config path before making changes and requires interactive confirmation (or an explicit `--yes`). Existing files receive timestamped backups. `--replace` is opt-in and refuses entries unrelated to Zaza Lens. `--allow-images` is the only setup option that enables local path-based file access; the default remains disabled.

There is no automatic npm publication in this repository. Owners should enable npm 2FA or trusted publishing and review the package tarball before any release.

## Installing and uninstalling

Use the official repository and review its code. On npm 12, Git-backed `npx` is disabled by default. Do not set `allow-git=all` globally. A permanent clone with `--source local` avoids npm and does not make network requests on assistant startup. The future npm release uses an exact pinned version.

The `uninstall` command removes only entries identified as Zaza Lens; it backs up existing config files first. It does not delete the source folder, npm cache, or history. Tool annotations are hints to MCP clients, not a guarantee that clients will always prompt; ask the user before modifying content or writing new files.
