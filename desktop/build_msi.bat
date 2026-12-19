@echo off
setlocal enabledelayedexpansion

echo ============================================================
echo  IV300 Converter v2.3 - Windows MSI Installer Builder
echo ============================================================
echo.

REM 1. Ensure standalone EXE exists (build it first with build_exe.bat if missing)
if not exist "dist\IV300 Converter.exe" (
    echo [1/3] Building dist\IV300 Converter.exe first...
    call build_exe.bat
    if errorlevel 1 (
        echo ERROR: build_exe.bat failed. Fix errors above and re-run build_msi.bat.
        pause
        exit /b 1
    )
) else (
    echo [1/3] Found dist\IV300 Converter.exe
)

REM 2. Locate WiX Toolset v4 CLI (dotnet tool install --global wix)
where wix >nul 2>nul
if errorlevel 1 (
    echo [2/3] WiX v4 CLI not found. Installing via dotnet tool...
    where dotnet >nul 2>nul
    if errorlevel 1 (
        echo ERROR: Please install .NET 8 SDK and run:
        echo   dotnet tool install --global wix
        echo   wix extension add -g WixToolset.UI.wixext
        pause
        exit /b 1
    )
    dotnet tool install --global wix
    wix extension add -g WixToolset.UI.wixext
)

REM 3. Detect architecture and build genuine Windows MSI installer
set "ARCH=x64"
if /I "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
if /I "%PROCESSOR_ARCHITECTURE%"=="x86" set "ARCH=x86"
if not "%~1"=="" set "ARCH=%~1"

if not exist "dist" mkdir "dist"
echo [3/3] Building dist\IV300-Converter-v2.3-win-%ARCH%.msi ...
wix build IV300Converter.wxs -ext WixToolset.UI.wixext -arch %ARCH% -o "dist\IV300-Converter-v2.3-win-%ARCH%.msi"
if errorlevel 1 (
    echo ERROR: WiX build failed. Ensure WixToolset.UI.wixext is installed:
    echo   wix extension add -g WixToolset.UI.wixext
    pause
    exit /b 1
)

echo.
echo SUCCESS: Created dist\IV300-Converter-v2.3-win-%ARCH%.msi
echo Tip: Sign it with signtool.exe before public distribution to avoid SmartScreen prompts.
pause
