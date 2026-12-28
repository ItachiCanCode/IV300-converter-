# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec building single-file iv300-converter.exe (Python / PySide6)."""

from pathlib import Path

ROOT = Path(SPECPATH)

a = Analysis(
    [str(ROOT / "IV300Converter.pyw")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=[
        (str(ROOT / "iv300.ico"), "."),
        (str(ROOT / "icon-256.png"), "."),
    ],
    hiddenimports=[
        "iv300",
        "iv300.models",
        "iv300.plex",
        "iv300.ffmpeg",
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
