@echo off
chcp 65001 >nul
setlocal
set "HERE=%~dp0"
"%HERE%..\node.exe" "%HERE%setup.mjs" %*
echo.
pause
