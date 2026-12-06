@echo off
setlocal
set "REPO_ROOT=%~dp0.."
if not exist "D:\temp" mkdir "D:\temp"
set "TEMP=D:\temp"
set "TMP=D:\temp"
for %%I in (node.exe) do set "NODE_EXE=%%~$PATH:I"
if not defined NODE_EXE (
  echo Node.js is required to build the desktop frontend.
  exit /b 1
)
set "DESKTOP_BIN=%REPO_ROOT%\apps\desktop\node_modules\.bin"
pushd "%REPO_ROOT%\apps\desktop"
if not exist "%DESKTOP_BIN%\tsc.cmd" (
  echo TypeScript is missing from the desktop app dependencies.
  popd
  exit /b 1
)
if not exist "%DESKTOP_BIN%\vite.cmd" (
  echo Vite is missing from the desktop app dependencies.
  popd
  exit /b 1
)
call "%DESKTOP_BIN%\tsc.cmd" -b
if errorlevel 1 (
  set "BUILD_EXIT=%ERRORLEVEL%"
  popd
  exit /b %BUILD_EXIT%
)
call "%DESKTOP_BIN%\vite.cmd" build
set "BUILD_EXIT=%ERRORLEVEL%"
popd
exit /b %BUILD_EXIT%
