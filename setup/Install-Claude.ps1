# Safely adds/updates the Zaza Lens local MCP entry in the traditional Windows Claude Desktop JSON config.
# This script backs up an existing config before changing it. It never removes other entries.
param([string]$AllowedImageFolder = '')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$entry = Join-Path $root 'mcp\stdio.mjs'
Write-Host 'Zaza Lens MCP - Claude Desktop setup' -ForegroundColor Green
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Error 'Install Node.js 22 or newer first: https://nodejs.org/'; exit 1 }
& node (Join-Path $root 'setup\check.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Zaza Lens self-test failed. Stopping.' }
$configPath = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
$folder = Split-Path -Parent $configPath
if (-not (Test-Path -LiteralPath $folder)) { New-Item -ItemType Directory -Path $folder -Force | Out-Null }
if (Test-Path -LiteralPath $configPath) {
    $raw = [System.IO.File]::ReadAllText($configPath)
    try { $config = if ($raw.Trim()) { ConvertFrom-Json -InputObject $raw } else { [pscustomobject]@{} } }
    catch { throw 'Claude config JSON is invalid; it was not changed. Open the file and correct it first.' }
    if ($null -eq $config -or $config -isnot [pscustomobject]) { throw 'Claude config must contain a JSON object. Nothing was changed.' }
    $backup = "$configPath.backup-$(Get-Date -Format yyyyMMdd-HHmmss)"
    Copy-Item -LiteralPath $configPath -Destination $backup -ErrorAction Stop
    Write-Host "Saved backup: $backup"
} else { $config = [pscustomobject]@{} }
if ($config.PSObject.Properties['mcpServers']) {
    $servers = $config.mcpServers
    if ($null -eq $servers) { $servers = [pscustomobject]@{}; $config.mcpServers = $servers }
    if ($servers -isnot [pscustomobject]) { throw 'Existing mcpServers is not a JSON object. Nothing was changed.' }
} else {
    $servers = [pscustomobject]@{}
    $config | Add-Member -NotePropertyName mcpServers -NotePropertyValue $servers
}
$server = [pscustomobject]@{ command = 'node'; args = @($entry) }
if ($AllowedImageFolder) {
    $allowed = (Resolve-Path -LiteralPath $AllowedImageFolder).Path
    if (-not (Test-Path -LiteralPath $allowed -PathType Container)) { throw 'AllowedImageFolder must be an existing folder.' }
    $server | Add-Member -NotePropertyName env -NotePropertyValue ([pscustomobject]@{ZAZA_MCP_ALLOWED_DIRS=$allowed})
} else { Write-Host 'File tools are OFF by default; text and base64 image tools will work.' }
if ($servers.PSObject.Properties['zaza-lens']) { $servers.PSObject.Properties.Remove('zaza-lens') }
$servers | Add-Member -NotePropertyName 'zaza-lens' -NotePropertyValue $server
$json = ConvertTo-Json -InputObject $config -Depth 40
[System.IO.File]::WriteAllText($configPath, $json + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Done. Updated: $configPath" -ForegroundColor Green
Write-Host 'Restart Claude Desktop, then check Settings > Desktop app > Manage > Local MCP servers.'
Write-Host 'For a different install type or managed workspace, use the in-app extension settings.'
