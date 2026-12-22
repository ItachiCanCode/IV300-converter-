@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo  IV300 Converter v2.4 (Native Rust) - MSI Installer Builder
echo ============================================================
echo.

REM 1. Build native Rust release binary if missing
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

REM 2. Locate WiX Toolset v4 CLI
where wix >nul 2>nul
if errorlevel 1 (
    echo [2/3] WiX v4 CLI not found. Installing via dotnet tool...
    where dotnet >nul 2>nul
    if errorlevel 1 (
        echo ERROR: Please install .NET 8 SDK and run:
        echo   dotnet tool install --global wix --version 4.0.6
        echo   wix extension add -g WixToolset.UI.wixext/4.0.6
        pause
        exit /b 1
    )
    dotnet tool install --global wix --version 4.0.6
    wix extension add -g WixToolset.UI.wixext/4.0.6
)

REM 3. Detect architecture and build MSI installer
set "ARCH=x64"
if /I "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
if /I "%PROCESSOR_ARCHITECTURE%"=="x86" set "ARCH=x86"
if not "%~1"=="" set "ARCH=%~1"

if not exist "dist" mkdir "dist"
echo [3/3] Building dist\IV300-Converter-v2.4-win-%ARCH%.msi ...
wix build IV300Converter.wxs -ext WixToolset.UI.wixext -arch %ARCH% -o "dist\IV300-Converter-v2.4-win-%ARCH%.msi"
if errorlevel 1 (
    echo ERROR: WiX build failed. Ensure WixToolset.UI.wixext is installed.
    pause
    exit /b 1
)

echo.
echo SUCCESS: Created dist\IV300-Converter-v2.4-win-%ARCH%.msi
pause
