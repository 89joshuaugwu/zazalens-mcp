# Running doctor on Windows

From a permanent Zaza Lens MCP clone, use `node .\bin\cli.mjs doctor`. From an ordinary consumer directory, use `npx -y zazalens-mcp@1.5.0 doctor`.

When the current npm project is itself named zazalens-mcp and has the requested version, npm can resolve the project as the requested package before installing any launcher. The checkout contains the JavaScript entry point, but the shell may have no command named zazalens-mcp. The Windows command launcher in this review fixes that checkout case for cmd.exe (including npm's default Windows script shell). Consumers still receive the normal npm-generated launcher. A clean test directory should be outside the clone and its parent npm project.

If the shell reports that *npx* itself is unrecognized, verify `node --version` and `npm --version` in the same terminal. That is a separate Node installation or PATH issue.
