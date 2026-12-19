@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ============================================================
echo   IV300 Converter - PyInstaller Windows Build
echo ============================================================
echo.

if not exist "%~dp0IV300Converter.pyw" (
    echo [ERROR] IV300Converter.pyw was not found in "%~dp0".
    echo         Make sure you EXTRACTED all files from IV300-Converter.zip first!
    pause
    exit /b 1
)
if not exist "%~dp0iv300.ico" (
    echo [ERROR] iv300.ico was not found in "%~dp0".
    echo         Make sure you EXTRACTED all files from IV300-Converter.zip first!
    pause
    exit /b 1
)

set "PY_EXE="
set "FOUND_PY_NO_TK="

where py >nul 2>&1
if not errorlevel 1 (
    for /f "delims=" %%E in ('py -3 -c "import sys; print(sys.executable)" 2^>nul') do call :check_py "%%E"
)

for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY_EXE call :check_py "%%P"
)

for %%D in (
    "%LOCALAPPDATA%\Programs\Python\Python314\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python314-arm64\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python313-arm64\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python312-arm64\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python311-arm64\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python314-32\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python313-32\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python312-32\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python311-32\python.exe"
    "%LOCALAPPDATA%\Programs\Python\Python310-32\python.exe"
    "%ProgramFiles%\Python314\python.exe"
    "%ProgramFiles%\Python313\python.exe"
    "%ProgramFiles%\Python312\python.exe"
    "%ProgramFiles%\Python311\python.exe"
    "%ProgramFiles%\Python310\python.exe"
    "%ProgramFiles(x86)%\Python314-32\python.exe"
    "%ProgramFiles(x86)%\Python313-32\python.exe"
    "%ProgramFiles(x86)%\Python312-32\python.exe"
    "%ProgramFiles(x86)%\Python311-32\python.exe"
    "%ProgramFiles(x86)%\Python310-32\python.exe"
    "C:\Python314\python.exe"
    "C:\Python313\python.exe"
    "C:\Python312\python.exe"
    "C:\Python311\python.exe"
    "C:\Python310\python.exe"
) do (
    if not defined PY_EXE call :check_py "%%~D"
)

if not defined PY_EXE (
    if defined FOUND_PY_NO_TK (
        echo [ERROR] Found Python at "%FOUND_PY_NO_TK%", but tkinter is missing.
        echo         Re-run the Python installer and enable "tcl/tk and IDLE".
    ) else (
        echo [ERROR] Python 3.10+ with tkinter was not found.
        echo         Install Python 3.10+ from https://www.python.org/downloads/
    )
    pause
    exit /b 1
)

echo Using Python: "%PY_EXE%"
"%PY_EXE%" --version
echo.

"%PY_EXE%" -m pip --version >nul 2>&1
if errorlevel 1 (
    echo Bootstrapping pip via ensurepip...
    "%PY_EXE%" -m ensurepip --default-pip >nul 2>&1
)

"%PY_EXE%" -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
    echo PyInstaller not found. Installing...
    call :install_pyinstaller
    if errorlevel 1 (
        echo [ERROR] Failed to install PyInstaller. Check your internet connection.
        pause
        exit /b 1
    )
)

echo PyInstaller version:
"%PY_EXE%" -m PyInstaller --version
echo.

"%PY_EXE%" -m py_compile "%~dp0IV300Converter.pyw"
if errorlevel 1 (
    echo [ERROR] Python syntax check failed for IV300Converter.pyw.
    pause
    exit /b 1
)

set "WORK_DIR=%TEMP%\iv300_pyi_build"
if exist "%WORK_DIR%" rmdir /s /q "%WORK_DIR%" >nul 2>&1
mkdir "%WORK_DIR%" >nul 2>&1

if exist "%~dp0dist\IV300 Converter.exe" del /f /q "%~dp0dist\IV300 Converter.exe" >nul 2>&1
if exist "%~dp0build_error.log" del /f /q "%~dp0build_error.log" >nul 2>&1

echo Building standalone Windows executable (--onefile)...
call :run_pyinstaller_onefile
if not errorlevel 1 (
    set "OUT_EXE=%~dp0dist\IV300 Converter.exe"
    goto :build_ok
)

echo.
echo [WARN] First --onefile attempt failed. Upgrading PyInstaller and retrying...
call :install_pyinstaller
timeout /t 2 /nobreak >nul 2>&1
call :run_pyinstaller_onefile
if not errorlevel 1 (
    set "OUT_EXE=%~dp0dist\IV300 Converter.exe"
    goto :build_ok
)

echo.
echo [WARN] --onefile build failed (common if Windows Defender locks single-file bootloaders).
echo        Trying folder-bundle mode (--onedir)...
call :run_pyinstaller_onedir
if not errorlevel 1 (
    set "OUT_EXE=%~dp0dist\IV300 Converter\IV300 Converter.exe"
    goto :build_ok
)

echo.
echo Generating diagnostic log: "%~dp0build_error.log"
"%PY_EXE%" -m PyInstaller --noconfirm --clean --onefile --windowed --noupx --distpath "%~dp0dist" --workpath "%WORK_DIR%\work" --specpath "%WORK_DIR%" --icon="%~dp0iv300.ico" --add-data "%~dp0iv300.ico;." --exclude-module matplotlib --exclude-module numpy --exclude-module pandas --exclude-module scipy --exclude-module PIL --exclude-module unittest --exclude-module pydoc --exclude-module doctest --name "IV300 Converter" "%~dp0IV300Converter.pyw" > "%~dp0build_error.log" 2>&1
echo.
echo [ERROR] PyInstaller build failed. Last lines from build_error.log:
echo ------------------------------------------------------------
"%PY_EXE%" -c "from pathlib import Path; lines=Path('build_error.log').read_text(errors='replace').splitlines(); print('\n'.join(lines[-30:]))"
echo ------------------------------------------------------------
echo Full log saved to: "%~dp0build_error.log"
echo.
echo Common fixes:
echo  1. Temporarily exclude "%~dp0" and "%TEMP%" from Windows Defender real-time scan.
echo  2. Or double-click run_without_building.bat to launch immediately with zero .exe build.
echo.
pause
exit /b 1

:build_ok
echo.
echo [SUCCESS] Built: "%OUT_EXE%"
echo.
pause
endlocal
exit /b 0

:install_pyinstaller
"%PY_EXE%" -m pip install --upgrade pyinstaller
if not errorlevel 1 exit /b 0
echo System site-packages write failed; retrying with --user...
"%PY_EXE%" -m pip install --user --upgrade pyinstaller
exit /b %errorlevel%

:run_pyinstaller_onefile
"%PY_EXE%" -m PyInstaller --noconfirm --clean --onefile --windowed --noupx --distpath "%~dp0dist" --workpath "%WORK_DIR%\work_onefile" --specpath "%WORK_DIR%" --icon="%~dp0iv300.ico" --add-data "%~dp0iv300.ico;." --exclude-module matplotlib --exclude-module numpy --exclude-module pandas --exclude-module scipy --exclude-module PIL --exclude-module unittest --exclude-module pydoc --exclude-module doctest --name "IV300 Converter" "%~dp0IV300Converter.pyw"
exit /b %errorlevel%

:run_pyinstaller_onedir
"%PY_EXE%" -m PyInstaller --noconfirm --clean --onedir --windowed --noupx --distpath "%~dp0dist" --workpath "%WORK_DIR%\work_onedir" --specpath "%WORK_DIR%" --icon="%~dp0iv300.ico" --add-data "%~dp0iv300.ico;." --exclude-module matplotlib --exclude-module numpy --exclude-module pandas --exclude-module scipy --exclude-module PIL --exclude-module unittest --exclude-module pydoc --exclude-module doctest --name "IV300 Converter" "%~dp0IV300Converter.pyw"
exit /b %errorlevel%

:check_py
if defined PY_EXE exit /b 0
set "CANDIDATE=%~1"
if "%CANDIDATE%"=="" exit /b 1
if not exist "%CANDIDATE%" exit /b 1
echo "%CANDIDATE%" | findstr /i "WindowsApps" >nul 2>&1
if not errorlevel 1 exit /b 1
"%CANDIDATE%" -c "import sys" >nul 2>&1
if errorlevel 1 exit /b 1
"%CANDIDATE%" -c "import sys, tkinter" >nul 2>&1
if errorlevel 1 (
    if not defined FOUND_PY_NO_TK set "FOUND_PY_NO_TK=%CANDIDATE%"
    exit /b 1
)
set "PY_EXE=%CANDIDATE%"
exit /b 0
