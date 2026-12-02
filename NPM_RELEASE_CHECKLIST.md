# Zaza Lens MCP — npm publishing checklist (owner action)

**No npm package is published by preparing this repository or merging a PR.** The owner controls npm signup, login, 2FA, and the release.

## 1. Create and secure your npm account

1. Sign up at https://www.npmjs.com/signup using your chosen public username. Package metadata can disclose the publishing account's contact email.
2. Verify your email address, then enable two-factor authentication (2FA). Keep credentials private.
3. In a terminal run `npm login` and `npm whoami` — the second command should show your npm username.

## 2. Decide name and license

- Check availability of `zazalens-mcp` at https://www.npmjs.com/package/zazalens-mcp and with `npm view zazalens-mcp version`. A 404 from `npm view` may mean there is no package, but verify in your npm account before publishing.
- The public GitHub repository currently lacks an explicit license. Choose MIT, Apache-2.0, or another license **with the repository owner's approval**, and review bundled notices. Do not publish before making the decision.
- If that unscoped package name is owned by someone else, choose an owner-controlled scoped name such as `@YOUR-USERNAME/zazalens-mcp` and update all references and tests before publishing.

## 3. Validate from a clean clone

```powershell
git clone https://github.com/89joshuaugwu/zazalens-mcp.git
cd .\zazalens-mcp
node --version
node --test tests/*.test.mjs
node setup/check.mjs
npm pack --dry-run
```

Confirm package contents contain `bin/`, `mcp/`, `public/inspector/` engines and required setup assets; **exclude** credentials, `.env` files, private documents, and unnecessary test fixtures. Test the installer on Windows with a clean Codex/Claude config using a temporary test user where practical.

## 4. Publish (only after owner approval)

```powershell
npm whoami
npm publish --dry-run
npm publish --access public
npm view zazalens-mcp@1.4.0 version
```

For unscoped public packages `npm publish` is sufficient; `--access public` is explicit. Follow npm's 2FA/browser prompt. Never paste passwords, recovery codes or publish tokens into chat, GitHub issues, screenshots or project files. For automated later releases, prefer npm trusted publishing from verified GitHub Actions rather than long-lived tokens.

## 5. Verify and announce

Confirm `npm view` returns `1.4.0`, test `npx -y zazalens-mcp@1.4.0 doctor` and `npx -y zazalens-mcp@1.4.0 setup codex --dry-run` on a clean Windows machine. Tag the exact release commit, publish a GitHub Release, and only then enable the copyable npm commands on the website's Connect AI page.

## Future release checks

Perform actual-client smoke tests for Claude Desktop, Codex CLI/extension, and (separately) the private hosted-Claude.ai pilot. Hosted connections require access controls and should not depend on the local npx publishing path.

Official documentation: https://docs.npmjs.com/creating-a-new-npm-user-account/ · https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/ · https://docs.npmjs.com/configuring-two-factor-authentication/
