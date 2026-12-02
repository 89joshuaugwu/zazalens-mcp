@echo off
rem npm exec can select this checkout without installing its executable shim.
node "%~dp0bin\cli.mjs" %*
exit /b %ERRORLEVEL%
