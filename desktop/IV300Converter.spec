# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec building single-file iv300-converter.exe (Python / PySide6)."""

from pathlib import Path

ROOT = Path(SPECPATH)

_BIN_DIR = ROOT / "assets" / "bin"
_EXTRA_BINARIES = []
if _BIN_DIR.is_dir():
    for _exe in ("ffmpeg.exe", "ffprobe.exe", "ffmpeg", "ffprobe"):
        _cand = _BIN_DIR / _exe
        if _cand.is_file():
            _EXTRA_BINARIES.append((str(_cand), "assets/bin"))

a = Analysis(
    [str(ROOT / "IV300Converter.pyw")],
    pathex=[str(ROOT)],
    binaries=_EXTRA_BINARIES,
    datas=[
        (str(ROOT / "iv300.ico"), "."),
        (str(ROOT / "icon-256.png"), "."),
        (str(ROOT / "LICENSE.rtf"), "."),
        (str(ROOT / "assets" / "sounds"), "assets/sounds"),
        (str(ROOT / "assets" / "docs"), "assets/docs"),
    ],
    hiddenimports=[
        "iv300",
        "iv300.models",
        "iv300.plex",
        "iv300.ffmpeg",
        "iv300.sound",
        "iv300.updater",
        "iv300.theme",
        "iv300.widgets",
        "iv300.window",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "unittest", "pydoc"],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="iv300-converter",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=str(ROOT / "iv300.ico"),
)
