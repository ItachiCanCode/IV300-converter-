@echo off
setlocal EnableExtensions
cd /d "%~dp0"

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

if defined PY_EXE goto :launch

echo.
if defined FOUND_PY_NO_TK (
    echo [ERROR] Found Python at:
    echo         "%FOUND_PY_NO_TK%"
    echo         but tkinter ^(Tcl/Tk GUI support^) is not installed.
    echo.
    echo Re-run the Python installer, click Modify, and check "tcl/tk and IDLE".
) else (
    echo [ERROR] Python 3.10+ with tkinter was not found.
    echo ^(Note: Microsoft Store WindowsApps stubs are skipped automatically.^)
    echo.
    echo Install Python 3.10+ from https://www.python.org/downloads/
    echo Make sure "Add python.exe to PATH" and "tcl/tk and IDLE" are checked.
)
echo.
pause
exit /b 1

:launch
for %%I in ("%PY_EXE%") do set "PYW_EXE=%%~dpIpythonw.exe"
if exist "%PYW_EXE%" (
    start "" "%PYW_EXE%" "IV300Converter.pyw"
    exit /b 0
)

"%PY_EXE%" "IV300Converter.pyw"
if errorlevel 1 (
    echo.
    echo [ERROR] IV300 Converter exited with an error.
    pause
    exit /b 1
)
exit /b 0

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
