@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo  IV300 Converter v2.4 - Windows Setup Wizard Builder (Inno)
echo ============================================================
echo.

if not exist "target\release\iv300-converter.exe" (
    where cargo >nul 2>nul
    if errorlevel 1 (
        echo ERROR: Rust/Cargo not found. Install from https://rustup.rs/
        pause
        exit /b 1
    )
    echo [1/3] Building target\release\iv300-converter.exe ...
    cargo build --release
    if errorlevel 1 (
        echo ERROR: cargo build --release failed.
        pause
        exit /b 1
    )
) else (
    echo [1/3] Found target\release\iv300-converter.exe
)

set "ISCC="
where iscc >nul 2>nul && for /f "delims=" %%i in ('where iscc') do set "ISCC=%%i"
if "%ISCC%"=="" if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if "%ISCC%"=="" if exist "%LocalAppData%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LocalAppData%\Programs\Inno Setup 6\ISCC.exe"

if "%ISCC%"=="" (
    echo ERROR: Inno Setup 6 not found.
    echo Install it with: winget install JRSoftware.InnoSetup
    pause
    exit /b 1
)

set "COPIED_DOCS=0"
if not exist "LICENSE" if exist "..\LICENSE" (
    echo [2/3] Copying legal docs ^& README from repo root ...
    copy /Y ..\LICENSE LICENSE >nul
    copy /Y ..\TERMS.md TERMS.md >nul
    copy /Y ..\PRIVACY.md PRIVACY.md >nul
    copy /Y ..\README.md README.md >nul
    set "COPIED_DOCS=1"
) else (
    echo [2/3] Using bundled legal docs ^& README
)

if not exist "dist" mkdir "dist"
echo [3/3] Compiling Setup Wizard EXE ...
"%ISCC%" installer.iss
set "EXITCODE=%ERRORLEVEL%"

if "%COPIED_DOCS%"=="1" del /Q LICENSE TERMS.md PRIVACY.md README.md 2>nul

if not "%EXITCODE%"=="0" (
    echo ERROR: Inno Setup build failed.
    pause
    exit /b %EXITCODE%
)

echo.
echo SUCCESS: Created dist\IV300-Converter-v2.4.0-win-x64-Setup.exe
pause
