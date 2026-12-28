# Zaza Lens MCP

**Inspect the evidence. Keep the original.** A free local Model Context Protocol (MCP) companion to [Zaza Lens](https://zazalens.vercel.app/) by Buildwithzaza.

This repository is intended for `https://github.com/89joshuaugwu/zazalens-mcp`.

Zaza Lens reads hidden Unicode characters in text and supported metadata in PNG, JPEG and WebP images. A tool name or metadata value is a clue, **not proof that content came from AI**. The server cannot reliably identify AI-written text, detect invisible image watermarks or verify Content Credentials signatures. It does not claim to erase AI fingerprints.

## New in 1.11.0

- Inspect EXIF camera details and flag supported GPS data. Coordinates are hidden in the GPS summary. The EXIF block stays in the image to preserve orientation. Other metadata can also contain location information.
- Use `extract_text_ocr` with `file_base64` and an optional 1-based PDF `page` (1–200). It reads visible English text in one page or a PNG, JPEG or WebP. Check recognition against the original. OCR cannot recover invisible formatting. The input limit is 25 MiB and images are limited to 16 megapixels.
- Run `npx -y zazalens-mcp@latest doctor` to test inspection, cleanup and OCR. The local npm install uses the English model supplied by its optional dependencies. Missing PDF or OCR dependencies are reported separately.
- Follow `next_offset` on document reports with the original input and `offset`. Use `include_text: false` to omit the body. New selection IDs are tied to the original, so inspect again after editing or upgrading.
- Opt into one **dedicated** document folder with `npx -y zazalens-mcp@latest setup codex --allow-documents "/absolute/path/to/review"`. On Windows use a full folder path. This grants read access to supported files in that folder and its subfolders, plus creation of new copies. Image permissions remain separate. Repeat desired folder options when upgrading. To disable folder access, replace the entry without these flags.
- For `inspect_document_file`, provide an absolute `path`. The report omits the complete text by default. Use summary for counts only. Call `clean_document_file` with the same path and approved `finding_ids` to save a sibling copy. PDF cleanup changes supported properties only. The assistant provider may receive tool inputs and results.

## Public text inspection

Add the following Streamable HTTP connector to an MCP client and choose **No sign-in**.

```text
https://zazalens-mcp-public.joshuaugwu89.workers.dev/mcp
```

This separate Cloudflare Worker offers read-only `inspect_text` for short, non-sensitive passages. Text is sent to Cloudflare. The shared beta allows 500 inspections per UTC day (five per minute per IP and Cloudflare location), with up to 4,000 UTF-16 units per call. For files and cleanup, use the browser inspector or local installation.

## Install from npm

Install Node.js 22.13 or newer. To choose multiple assistants, run:

```sh
npx -y zazalens-mcp@latest setup
```

This command runs the latest published installer. The connection it creates uses that release until you update it.

**Security update.** This version includes the fix for [CVE-2026-16633](https://github.com/advisories/GHSA-hq66-cqwq-w95j). Run `npx -y zazalens-mcp@latest setup --replace` outside a source checkout to update selected existing connections. Restart those assistants afterward.

Use the arrow keys to move, Space to toggle an assistant, A to toggle all, and Enter to review. Confirm the configuration changes before restarting the selected apps.

For one assistant, run `npx -y zazalens-mcp@latest setup <client>`. Use the ID that matches the app in which you want to use Zaza Lens.

| App | Where you use it | Client ID |
| --- | --- | --- |
| Claude Desktop | Desktop chat | claude-desktop (also accepts `claude`) |
| Claude Code | Terminal or IDE integration | claude-code |
| Codex | Terminal or IDE extension | codex |
| Gemini CLI | Terminal | gemini |
| GitHub Copilot CLI | Terminal | copilot |
| Cursor | Code editor | cursor |
| Windsurf | Cascade in the editor | windsurf |

Use `--version` to see the installed version and `doctor` to check the package. Append `--dry-run` to preview setup, or use `uninstall <client>` to remove a connection. In a noninteractive script, `setup all --yes` and `setup all --dry-run` retain the six original targets. Use an individual ID for a scripted Claude Code setup. The legacy `both` alias still addresses Codex and Claude Desktop. File access requires an explicit allowlisted folder.

Settings use each client’s **user-level** configuration: `~/.gemini/settings.json` (or `$GEMINI_CLI_HOME/.gemini/settings.json`), `~/.cursor/mcp.json`, `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`), and `~/.codeium/windsurf/mcp_config.json`. The reviewed installer adds a tool filter for the Copilot CLI configuration format. Check the target harness and its settings path before setup. For a remote workspace, run setup on the machine where the harness runs. The Windsurf target configures legacy Cascade. If your editor has migrated to Devin Desktop, open Customize → MCPs to configure its separate user profile.

Official client references: [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/), [Cursor](https://cursor.com/docs/mcp), [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers), [VS Code Copilot](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), [Devin Desktop](https://docs.devin.ai/desktop/devin-local/customizations).

## Alternative: permanent local Git clone

For a source-based installation that avoids npm downloads on each MCP startup, install Node.js 22.13+ and Git, then run in PowerShell:

```powershell
New-Item -ItemType Directory -Force "$HOME\Tools" | Out-Null
cd "$HOME\Tools"
git clone https://github.com/89joshuaugwu/zazalens-mcp.git
cd .\zazalens-mcp
node .\setup\check.mjs
node .\bin\cli.mjs setup all --source local
```

You can replace `all` with `codex` or `claude`. Keep the cloned directory in place, because the assistant launches `mcp/stdio.mjs` from this path. For local-only verification, use `node .\bin\cli.mjs doctor`; for config removal, use `node .\bin\cli.mjs uninstall both`.

The older GitHub-backed `npx -y github:89joshuaugwu/zazalens-mcp ...` command can fail with `EALLOWGIT` on npm 12. **Do not disable npm Git security settings globally** to work around this.

### Verify installation and troubleshoot

```powershell
node --version
npm --version
node .\bin\cli.mjs doctor
```

If Node is not found, reinstall a supported LTS from https://nodejs.org/ and open a fresh terminal. If MCP tools are not visible, restart the connected assistant and inspect its MCP configuration. If you moved the cloned folder, update the Zaza Lens entry with `--replace` only after reviewing the old entry.

## Install it on Windows (manual fallback)

1. Download this repository using **Code > Download ZIP** on GitHub (or use the attached repository release ZIP if one has been officially published).
2. Extract it to a **permanent folder**, for example `C:\Tools\zazalens-mcp`. Do not move the folder after connecting it.
3. Install **Node.js 22.13 or newer** from https://nodejs.org/ if you have not already. Check with `node --version`.
4. Open the extracted folder and double-click `setup\Setup-Codex.cmd` **or** `setup\Setup-Claude.cmd`. Review the scripts before running them; they only connect the local server to the selected app. They require no administrator permission.
5. Restart the AI app, then ask: **“Use Zaza Lens to inspect the exact hidden characters in this text: Hello​ World.”** (There is a zero-width space between Hello and World.)

**To test without connecting anything:** open a terminal in the extracted folder and run `node setup/check.mjs`. It should print `PASS`.

**Already use Codex or Claude and prefer commands?** See [SETUP-FOR-EVERYONE.md](SETUP-FOR-EVERYONE.md) and [AGENTS.md](AGENTS.md).

## Install directly from GitHub (requires Git)

```powershell
git clone https://github.com/89joshuaugwu/zazalens-mcp.git
cd zazalens-mcp
node setup/check.mjs
```

No `npm install` is needed for the **local MCP**. It has no paid AI API, database or background service. Compatible assistants start the server automatically through the configured `node mcp/stdio.mjs` command.

> GitHub stores the code. GitHub Pages does not run an MCP server. The local server runs on the user's PC, whereas a hosted MCP endpoint needs a separate service such as a server-capable Next.js deployment.

## What your assistant can call

| Tool | Purpose | Access |
| --- | --- | --- |
| `inspect_text` | Find hidden formatting characters, positions and Unicode codes | Local or private HTTP |
| `clean_text` | Remove only user-approved finding IDs from original text | Local or private HTTP |
| `inspect_image` | Inspect base64 PNG/JPEG/WebP metadata (2 MiB limit) | Local or private HTTP |
| `clean_image` | Export base64 image copy with selected removable metadata omitted | Local or private HTTP |
| `inspect_pdf` | Extract page text, locate formatting characters and inspect Info/XMP metadata (25 MiB limit) | Local stdio |
| `clean_pdf` | Return a base64 PDF copy with selected properties removed | Local stdio |
| `inspect_docx`, `clean_docx` | Inspect Word body text and properties, export a copy with selected core properties and formatting removed | Local stdio |
| `inspect_txt`, `clean_txt` | Read UTF-8 or BOM-marked UTF-16, export selected changes to UTF-8 | Local stdio |
| `extract_text_ocr` | English OCR on one scanned PDF page or image, using installed model files | Local stdio, optional dependencies |
| `inspect_document_file`, `clean_document_file` | Inspect a permitted document and write a separate verified copy | Local only, opt in |
| `inspect_image_file` | Scan an image directly from an explicitly allowed folder (8 MiB limit) | Local only; opt in |
| `clean_image_file` | Save a separate cleaned copy (never overwrite existing file) | Local only; opt in |

**Local file access is OFF by default.** To enable the two image file tools, re-run the PowerShell install script with an `-AllowedImageFolder` parameter or manually configure `ZAZA_MCP_ALLOWED_DIRS` for a folder you trust. The local server itself makes no outgoing network calls. The AI app may transmit findings to its provider.

PDF support requires the optional PDF.js package and its native optional dependencies. For a source checkout, run `npm install --include=optional` to enable PDF tools. If the optional dependency is unavailable, the other supported tools remain usable. Supply the same original bytes for both calls. Select only removable IDs. Unselected XMP, visible text, embedded files and custom properties can contain additional copies of a value. PDF property cleanup is not document redaction. The **Zaza Lens website** has separate browser-based PDF/DOCX/TXT inspection and supported export features.

## Tell an AI assistant to set it up

Share this URL with a *coding assistant that can use a terminal*:

`https://github.com/89joshuaugwu/zazalens-mcp`

Suggested message:

> Open the Zaza Lens MCP GitHub repository above. Read `README.md` and `AGENTS.md`, check what the code does, and ask before installing or editing my assistant's configuration. With my approval, clone the repo to a permanent folder, check Node.js 22.13+, run `node setup/check.mjs`, and connect `mcp/stdio.mjs` as a local MCP. Do not expose my files or enable a public hosted server without asking.

A standard chat window without terminal or filesystem access cannot install programs on your PC. Claude Desktop, Codex, or another suitably enabled agent may be able to do it after you approve the necessary access.

## Developers

```sh
node --version       # >=22
node setup/check.mjs # smoke test
node --test tests/*.test.mjs # engine and protocol tests
node mcp/stdio.mjs    # waits for an MCP client on stdin/stdout
```

The local implementation supports legacy 2025-11-25 initialization and current 2026-07-28 discovery/metadata requests. It is a dependency-free protocol implementation; not a claim of exhaustive interoperability certification. It should be tested on each client. No npm registry download is necessary for the local server.

**Repository files:** `mcp/` protocol and safe local file tools; `public/inspector/` the shared browser detection rules; `tests/` tests; `setup/` Windows setup and health check; `.github/workflows/` automatic tests.

For the full Next.js website, use the separate `Zaza-Lens-Website-NextJS-MCP.zip` bundle, not this local-MCP-only repository. The website can expose an optional, disabled-by-default, bearer-token-protected `/mcp` endpoint, but production public use requires authentication and abuse prevention. See `SETUP-FOR-EVERYONE.md`.

**Licensing:** The public MCP source is distributed under the [MIT License](LICENSE). Other bundled projects, including the private website, may use different notices or terms.

**Safety/privacy:** The scanner does not prove AI authorship or make content immune to provenance checks. Review individual metadata changes and keep required disclosures. Never give an untrusted MCP access to confidential files without reviewing its code and permissions.

## December 2026 image-inspection update

This release expands recognition of explicit model/tool names in readable metadata and includes regression tests for Gemini, Imagen, OpenAI, Adobe Firefly, Midjourney and open-source generators. The website also shows the uploaded image even when a non-removable C2PA marker is the only finding, and explains why there is no “fixed” image. Read [PROVIDER_COVERAGE.md](PROVIDER_COVERAGE.md) for exactly what is and is not verified.

### Browser connections and credentials

Local stdio setup connects a desktop client. Browser chat requires a separately configured hosted MCP connection. Test pasted text with `inspect_text`; attachment delivery depends on the client. The HTTP handler requires a configured token by default. This update adds PDF, DOCX and TXT tools to local stdio only. Normal image inspection reports credential markers. Signature verification is a separate experimental local command requiring c2patool (see PROVIDER_COVERAGE.md).

### Claude Code in an IDE

For Claude Code in a terminal or IDE, run `npx -y zazalens-mcp@latest setup claude-code`. For Claude Desktop, use `npx -y zazalens-mcp@latest setup claude-desktop`. Add `--replace` to update an existing entry. Restart your client and run `claude mcp get zaza-lens` for Claude Code.

## Configuration conflicts (v1.8.2)

Setup and uninstall now report each selected assistant separately. A changed or malformed configuration is skipped, and unaffected assistants continue. A partial result returns a nonzero exit status. Close the affected app, review its current settings, and rerun the individual setup command with `--replace` (and the original source/file-access options). Existing configurations are backed up; no automatic retry overwrites a changed file. Do not run competing config editors simultaneously.

## Experimental local Content Credentials verification

Install the official c2patool separately and set `ZAZA_C2PATOOL` to its absolute executable path. Run `npx -y zazalens-mcp@latest verify <absolute-image-path>` explicitly. This uses the existing local adapter with remote manifest fetching and live OCSP disabled; it does not download a verifier, modify the image, or register a shell-capable MCP tool. Trust depends on the installed verifier and its trust anchors. Real signed/tampered sample interoperability remains to be validated; regular inspection still reports unverified markers.

The HTTP handler included in this package requires a bearer token. The separate public Cloudflare connector is limited to text inspection.

## Reviewing long reports (v1.9.0)

Use `detail: "summary"` with `inspect_text`, `inspect_pdf`, `inspect_docx` or `inspect_txt` for counts by Unicode code point without returning text excerpts, extracted body text or property values. The original input is still required. File tools also report the property count and a source hash.

For exact locations and IDs, use the default full text report. Set `limit` to a page size from 1 to 150, then pass `next_offset` as `offset` with the same original text until it is null. Offsets count findings. The public connector accepts up to 40 results per call. Each public page uses one inspection.

For local cleanup, review the findings and pass up to 120,000 distinct approved text IDs together with the original text to `clean_text`. Inspect the new copy before selecting further changes. In supported DOCX files, `clean_docx` can remove selected core properties such as creator and last editor along with body formatting. App and custom properties are read-only. Signed and macro-enabled packages are excluded from DOCX export.

## Connection health (v1.8.3)

Run `npx -y zazalens-mcp@latest status` (or `status claude-code`, `status codex`, etc.) outside the source repository. The check reads settings without executing configured commands or showing stored secrets. `current` means the entry matches the default pinned npm configuration; `configured-review` can be a legitimate local install or custom options. `not-configured` and `needs-review` identify missing or unsafe-to-read entries. This is configuration validation, not proof the assistant connected. Restart the app and ask it to call `inspect_text` with a non-sensitive example.

Setup serializes cooperating Zaza Lens writers and checks file identity as well as contents, including replacement with identical bytes. It rejects linked or oversized configs. If a crash leaves a `.zazalens-lock` beside a config, confirm no installer is running before deleting only that lock file. Other applications do not honor this lock; close them before updating. Atomic rename is not a universal compare-and-swap.
