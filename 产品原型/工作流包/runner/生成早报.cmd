@echo off
chcp 65001 >nul
setlocal
set "HERE=%~dp0"

rem ---- 1. 找一个能用的 node ----
set "NODEEXE="
if defined OPENCLI_NODE if exist "%OPENCLI_NODE%" set "NODEEXE=%OPENCLI_NODE%"
if not defined NODEEXE if exist "%HERE%..\..\OpenCLI-zh\node.exe" set "NODEEXE=%HERE%..\..\OpenCLI-zh\node.exe"
if not defined NODEEXE if exist "%LOCALAPPDATA%\OpenCLI-zh\node.exe" set "NODEEXE=%LOCALAPPDATA%\OpenCLI-zh\node.exe"
if not defined NODEEXE goto try_path
goto have_node

:try_path
where node >nul 2>nul
if errorlevel 1 goto no_node
set "NODEEXE=node"

:have_node

rem ---- 2. 定位 runtime（runner 自己也会找，这里只是提前设好环境变量）----
if not defined OPENCLI_RUNTIME if exist "%HERE%..\..\OpenCLI-zh\runtime\dist\src\main.js" set "OPENCLI_RUNTIME=%HERE%..\..\OpenCLI-zh\runtime"
if not defined OPENCLI_RUNTIME if exist "%LOCALAPPDATA%\OpenCLI-zh\runtime\dist\src\main.js" set "OPENCLI_RUNTIME=%LOCALAPPDATA%\OpenCLI-zh\runtime"

rem ---- 3. 跑 ----
"%NODEEXE%" "%HERE%run-hotboard.mjs" --workflow "%HERE%..\workflows\01-hotboard-daily.json" %*
set "RC=%ERRORLEVEL%"
if not defined OPENCLI_NO_PAUSE pause
exit /b %RC%

:no_node
echo [错误] 找不到 node.exe。
echo 请先安装 OpenCLI 中文增强版，安装程序是下面这个文件：
for %%f in ("%HERE%..\..\OpenCLI-zh\setup\*.cmd") do echo     %%~nxf
echo 或者安装 Node.js 20.18.1 以上版本后再运行。
if not defined OPENCLI_NO_PAUSE pause
exit /b 2