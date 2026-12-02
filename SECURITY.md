# Security and privacy

- Only run the MCP from a repository you reviewed and trust. Never ask users to paste secret API keys or tokens into a public issue.
- The local server has no network calls and no Node dependencies. Local AI clients may transmit any content you submit to their model provider.
- File access is disabled by default. To allow image-by-path tools, set `ZAZA_MCP_ALLOWED_DIRS` to one or more explicit absolute paths. Local tools check real paths and never overwrite existing image files.
- `clean_text` and `clean_image` require specific finding IDs; using them may alter meaningful content and cannot establish human authorship.
- Content Credentials are flagged but signatures are NOT verified. Invisible provider watermarks are not detected or removed.
- Remote MCP in the separate website bundle is disabled until configured. Do not operate it publicly without per-user authentication, rate limits, quotas, abuse monitoring and appropriate cost controls.
- Please report suspected vulnerabilities to the repository owner privately; do not include personal files or tokens in public issue reports.
