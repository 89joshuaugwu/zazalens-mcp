# Zaza Lens MCP: easy setup for Windows, Codex and Claude

This is a local, free MCP inspector. It does not claim to identify all AI-generated content or remove invisible watermarks. It reads supported text formatting markers and image metadata, and makes selected cleaned copies only when supported.

## Choose a connection method

| Where | Status | How |
| --- | --- | --- |
| Codex CLI / VS Code extension | Local supported | Permanent Git clone + local CLI |
| Claude Desktop | Local supported | Same local CLI (traditional JSON MCP setup) |
| Claude web (`claude.ai`) | Remote pilot only | Needs a separate HTTPS MCP endpoint with authentication; local stdio configs do not work in Claude web |
| Versioned npm installer | Planned | Owner must publish and verify `zazalens-mcp@1.4.0` first |

## Install the local server now

1. Install Node.js 22.13 or newer (Node 24 LTS recommended) from https://nodejs.org/ and Git from https://git-scm.com/. Open a new PowerShell terminal.
2. Use a permanent folder outside other repositories, then clone:

```powershell
New-Item -ItemType Directory -Force "$HOME\Tools" | Out-Null
cd "$HOME\Tools"
git clone https://github.com/89joshuaugwu/zazalens-mcp.git
cd .\zazalens-mcp
node .\setup\check.mjs
```

3. Choose one assistant:

```powershell
node .\bin\cli.mjs setup codex --source local
node .\bin\cli.mjs setup claude --source local
node .\bin\cli.mjs setup both --source local
```

Run **one** of those three setup commands. The installer lists which config file it will edit, waits for confirmation, and backs up any existing config. Other MCP servers remain untouched. Keep this source folder in place; the assistant launches the saved local `mcp/stdio.mjs` file.

4. Restart Codex or Claude Desktop and ask your assistant to inspect `Hello​ World` for invisible characters. It should report `U+200B` at line 1, column 6. Review the evidence before requesting cleanup.

### Already installed the earlier ZIP-based MCP?

Run `node .\bin\cli.mjs setup both --source local --dry-run` to see the planned changes. If the existing entries belong to Zaza Lens, rerun with `--replace` after reviewing your config. The installer will not overwrite an unrelated server entry, and it does not grant local image-folder access unless you explicitly add `--allow-images "C:\some\folder"`.

### Uninstall from your assistant

```powershell
node .\bin\cli.mjs uninstall both
```

This removes only Zaza Lens entries and creates backups. It does not delete the cloned source folder or other servers. `--dry-run` previews the change.

## If you get EALLOWGIT

npm 12 blocks Git packages by default, so the older command `npx -y github:89joshuaugwu/zazalens-mcp ...` may fail. You did not break anything. **Use the local clone above** instead of disabling npm's Git dependency guard globally. The published npm v1.4.0 package supports the simpler command `npx -y zazalens-mcp@1.4.0 setup codex`.

## Troubleshooting

- **`node` not recognized:** install an LTS Node.js release, restart your terminal, and check `node --version`.
- **`git` not recognized:** install Git for Windows, or download the public repo ZIP, extract it to a permanent folder, and open PowerShell there.
- **Already configured:** use `--dry-run` and review the existing Zaza Lens entry; `--replace` requires your approval. Never delete other MCP servers.
- **No tools appear:** restart your assistant, open its MCP settings, verify the path to `mcp/stdio.mjs`, and run `node setup/check.mjs` again.
- **No images from your machine:** file-by-path tools are deliberately disabled unless you explicitly authorize an image folder. Text inspection and base64 image tools work without a folder allowlist.
- **Moving the source folder:** the saved absolute entry path becomes invalid. Reinstall from the new stable folder with reviewed `--replace`.

## Claude web is different

Claude web cannot start a program from your PC using the traditional local MCP config. It uses a remotely reachable HTTPS MCP endpoint. The Zaza Lens website contains an **optional endpoint** at `https://zazalens.vercel.app/mcp`, but it is disabled unless explicitly configured. A private pilot may use an owner-controlled bearer token and supported Claude request headers; do not publish that token, and do not enable anonymous access. Before any wider launch, add per-user authentication, abuse protection, rate limits and quotas. Remote MCP cannot access local file paths on a user's computer.

## For the npm package owner

Version 1.4.0 was published to npm under the `buildwithzaza` account. For future versions, follow [NPM_RELEASE_CHECKLIST.md](NPM_RELEASE_CHECKLIST.md): use verified email, 2FA or trusted publishing, package review, prepublish tests, and fresh-client smoke tests. Each new version must be published separately.


## Compatibility expansion (v1.5.0 source preview)

In the development branch, the CLI adds Gemini CLI, Cursor, native GitHub Copilot/VS Code and Windsurf setup and uninstall targets. The current npm v1.4.0 release still supports only Codex and Claude Desktop. Do not advertise npx@1.5.0 before that version has been published and tested. The `both` alias remains Codex + Claude.
