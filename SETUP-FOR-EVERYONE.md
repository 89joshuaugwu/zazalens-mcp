# Quick start: one-command installation

The fastest GitHub-first option is now:

```powershell
npx -y github:89joshuaugwu/zazalens-mcp setup codex --source github
```

For Claude Desktop, change `codex` to `claude`. The package asks before editing your settings and stores backups. If the older Zaza Lens MCP is already connected, review it before rerunning with `--replace`. On the public website visit https://zazalens.vercel.app/connect for a copyable command.

These commands run executable code from GitHub: review the repository first. Node.js 22+ is required. No paid model API is needed.

---

# Zaza Lens MCP — simple setup and publishing guide

**Which ZIP is which?**

- **Zaza-Lens-GitHub-MCP.zip**: small source repository for the GitHub repo `89joshuaugwu/zazalens-mcp` and local Claude/Codex installs. THIS is what you upload to your empty GitHub repo.
- **Zaza-Lens-Website-NextJS-MCP.zip**: full Next.js website and the optional hosted `/mcp` endpoint. Deploy as the website project; do NOT upload it on top of the MCP-only repository unless you deliberately want a combined repository.
- **Zaza-Lens-Everything.zip**: both projects and this guide in one download. Choose one version to upload to each repository.

## PART A. Publish the MCP on your empty GitHub repository

Your repo: https://github.com/89joshuaugwu/zazalens-mcp

### Method 1 — easiest for an empty repository: GitHub website

1. Download `Zaza-Lens-GitHub-MCP.zip` and **extract/unzip** it. Don't upload the ZIP as a single file: GitHub will store the ZIP without showing its source folders.
2. Open the existing repo link and click **uploading an existing file**, which appears on the initial Quick setup screen. (If files are already shown, choose **Add file > Upload files** instead.)
3. Drag the **files AND folders inside** the extracted `zazalens-mcp` folder into GitHub. You should see `README.md`, `package.json`, `mcp`, `public`, `setup`, `tests`, `.github` and so on at the repo's top level. Do **not** nest everything inside a second `zazalens-mcp` folder.
4. Type commit message `Initial Zaza Lens MCP release`, then click **Commit changes**.
5. Refresh the repo. You should see `README.md` as a nicely formatted introduction. The green test workflow (Actions) should run shortly after the upload, provided Actions are enabled.

### Method 2 — GitHub Desktop

1. Install/open GitHub Desktop and sign in.
2. **File > Clone repository** and select `89joshuaugwu/zazalens-mcp`.
3. Extract `Zaza-Lens-GitHub-MCP.zip`, then copy the **contents** of its `zazalens-mcp` folder into the new cloned folder. Do not replace `.git`.
4. Return to GitHub Desktop; verify the changes list. Choose **Commit to main**, then **Push origin**.

For command-line users with an already-cloned empty repository, copy these source files in and run `git add .`, `git commit -m "Initial Zaza Lens MCP release"`, and `git push origin main`.

### Optional: add a downloadable GitHub release

After publishing your code, open **Releases > Draft a new release**. Once version 1.3.0 is merged and tested, create tag `v1.3.0`, title it `Zaza Lens MCP v1.3.0`, attach `Zaza-Lens-GitHub-MCP.zip`, and publish. Users can now download the package from the repository's Releases page. The source is also already downloadable from **Code > Download ZIP**, so this is optional.

## PART B. Install it on your Windows PC

1. Install Node.js **22 or newer**. Verify in Command Prompt: `node --version`.
2. On GitHub, click **Code > Download ZIP**, extract the folder and keep it in one permanent location such as `C:\Tools\zazalens-mcp`.
3. From the extracted source folder, double-click `setup\Setup-Codex.cmd` for Codex **or** `setup\Setup-Claude.cmd` for Claude Desktop. The scripts check that the MCP runs, then configure the selected client. They do not install the client itself.
4. Close and reopen the assistant, check its MCP/connector list, and try: `Use Zaza Lens to inspect the hidden characters in: Hello​ world`.
5. If your client does not show the tools, read the Troubleshooting section.

**You can also use Codex manually:** open a terminal in the repo and run:

```powershell
codex mcp add zaza_lens -- node "C:\Tools\zazalens-mcp\mcp\stdio.mjs"
codex mcp list
```

The command above works if the `codex` CLI is installed and available. In the Codex VS Code extension you can also use Settings > MCP servers > Add server, choose STDIO, command `node` and argument the absolute `mcp/stdio.mjs` path.

**Claude Desktop manual settings (Windows):**

Open Claude Desktop Settings > Desktop app > Manage > extensions/local MCP configuration (the exact menu depends on your Claude version), or edit `%APPDATA%\Claude\claude_desktop_config.json`. Add this under its existing `mcpServers` object and preserve other tools:

```json
{
  "mcpServers": {
    "zaza-lens": {
      "command": "node",
      "args": ["C:/Tools/zazalens-mcp/mcp/stdio.mjs"]
    }
  }
}
```

Some Claude versions support `.mcpb` Desktop Extensions. This package is a source-based MCP server, **not an `.mcpb` extension**. The included script targets the traditional JSON config path; use in-app settings if your installation manages local MCPs differently.

**Optional file access:** No directories are accessible by default. To enable scanning images by their real file paths, manually select an allowed folder. Example from an extracted repo:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup\Install-Codex.ps1 -AllowedImageFolder "$env:USERPROFILE\Pictures"
```

If the MCP is already registered, edit/remove its old entry before re-adding with a different folder. Use only folders you are happy for your connected AI assistant to access.

## PART C. Keep the website on Vercel

Your current website: https://zazalens.vercel.app/

1. **Before changing your live site, make a backup** of its existing repository/configuration.
2. Unzip `Zaza-Lens-Website-NextJS-MCP.zip` and inspect its `Zaza-Lens` project root. It contains the existing website features, `mcp/` shared logic, `/connect` instruction page and `/mcp` route.
3. Put these files into the repository used by the **website's** Vercel project, not the MCP-only repo. Import or update that repo in Vercel using Next.js preset, Node.js 22 or newer and the project root containing `package.json`.
4. Test a **preview deployment** and confirm image, text and document inspection still work. Then promote only once you're satisfied.
5. The browser inspector should keep running on users' devices. The `/mcp` route is **OFF by default** to prevent unauthorized use.
6. If you are testing a private *remote* MCP, create a long random secret yourself and set it as `ZAZA_MCP_TOKEN` in Vercel Environment Variables; redeploy. Connect an MCP client with your **server URL** `https://zazalens.vercel.app/mcp` and matching bearer token. Do not publish that token in GitHub or screenshots.

**Important:** The URL above will only work after you deploy this particular website version and enable the route. GitHub cannot run the remote endpoint, and `ZAZA_MCP_PUBLIC=1` is unsafe to advertise broadly without rate limiting and user authentication/OAuth. This initial bundle is for local installations and private hosted tests; it is not a public multi-user MCP service yet.

For testing from a Windows machine, the local MCP version is the easiest and cheapest route.

## PART D. What to tell Claude, Codex or another AI

Give an agent with shell/file access this message (review requests for permission before it runs code):

> Go to https://github.com/89joshuaugwu/zazalens-mcp. Read README.md and AGENTS.md first. Show me the install plan and ask for permission before changing my machine. Clone to a permanent folder, run node setup/check.mjs, and add mcp/stdio.mjs to my supported AI client's local MCP settings. Keep local image-file access disabled until I choose a folder. Confirm that inspect_text works. Do not treat this tool as a proof of AI authorship or a watermark remover.

A chat-only assistant without shell access cannot install the MCP just by opening a GitHub link. A local AI app may need your permission to run commands and edit settings.

## Troubleshooting

- **`node` not recognized** — install Node.js, then reopen the terminal; verify `node --version`.
- **`codex` not recognized** — set up Codex CLI or use the VS Code Codex MCP settings directly. This does not affect Claude Desktop setup.
- **Wrong folder** — the actual `mcp/stdio.mjs` must be under the extracted root, and that root must not later move.
- **Claude settings not applied** — fully restart Claude Desktop; look under local MCP servers; restore the `.backup-YYYYMMDD-HHMMSS` config if necessary.
- **File image tools missing** — expected when `ZAZA_MCP_ALLOWED_DIRS` is unset. Text/base64 tools are always available.
- **`/mcp` returns 503** — expected when hosted MCP is disabled by default.
- **`/mcp` returns 401** — the private hosted endpoint requires its bearer token.
- **GitHub only shows a ZIP file** — you uploaded the archive itself; extract it, then upload its source **contents** instead.
- **Website MCP does not work on GitHub Pages** — that hosting is static only; deploy an API-capable Next.js server separately.

## Cost and privacy

GitHub public repositories and running this local server do not require paying for an AI API. Node.js must be installed. Hosting the website/MCP endpoint on a provider may have usage, plan, and commercial-use restrictions. Vercel's free Hobby plan is intended for personal, non-commercial use and has limits: check your current plan before using Zaza Lens commercially. Text sent to local MCP tools is processed locally, but your connected AI assistant may send tool content to its own AI provider. Files passed to remote MCP tools are processed on the remote host, not on your device.

Never publish passwords, access tokens, private documents, or `.env` files in the repository.
