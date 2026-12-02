# Adds the local Zaza Lens MCP to Codex without changing unrelated MCP servers.
# Optional: .\setup\Install-Codex.ps1 -AllowedImageFolder 'C:\Users\You\Pictures'
param([string]$AllowedImageFolder = '')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$entry = Join-Path $root 'mcp\stdio.mjs'
Write-Host 'Zaza Lens MCP - Codex setup' -ForegroundColor Green
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Error 'Install Node.js 22 or newer first: https://nodejs.org/'; exit 1 }
if (-not (Get-Command codex -ErrorAction SilentlyContinue)) {
    Write-Host 'Codex command not found. Set up the Codex CLI or VS Code extension first.'
    Write-Host "Then enter this MCP command in Codex: node `"$entry`""
    exit 1
}
& node (Join-Path $root 'setup\check.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Zaza Lens self-test failed. Stopping.' }
$previous = (& codex mcp list 2>&1 | Out-String)
if ($previous -match '(?m)^zaza_lens\s') {
    Write-Host 'zaza_lens already exists in Codex. Not overwriting it.' -ForegroundColor Yellow
    Write-Host 'If you need to change its path, remove the old MCP entry using Codex settings, then run setup again.'
    exit 0
}
if ($AllowedImageFolder) {
    $allowed = (Resolve-Path -LiteralPath $AllowedImageFolder).Path
    if (-not (Test-Path -LiteralPath $allowed -PathType Container)) { throw 'AllowedImageFolder must be an existing folder.' }
    Write-Host "Allowing image-file access ONLY in: $allowed"
    & codex mcp add zaza_lens --env "ZAZA_MCP_ALLOWED_DIRS=$allowed" -- node $entry
} else {
    Write-Host 'File tools are OFF by default; text and base64 image tools will work.'
    & codex mcp add zaza_lens -- node $entry
}
if ($LASTEXITCODE -ne 0) { throw 'Codex did not accept the MCP configuration.' }
Write-Host 'Done. Restart Codex or the VS Code Codex extension. Ask: Use Zaza Lens to inspect this text.' -ForegroundColor Green
