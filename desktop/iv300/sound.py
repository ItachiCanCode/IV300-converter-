"""Zero-dependency UI sound effect player for IV300 Studio."""

from __future__ import annotations

import shutil
import subprocess
import sys
import threading
from pathlib import Path

_VALID_SOUNDS = {
    "startup": "ui_startup.wav",
    "nav": "ui_nav.wav",
    "select": "ui_select.wav",
    "start": "ui_start.wav",
    "back": "ui_back.wav",
    "complete": "ui_complete.wav",
    "error": "ui_error.wav",
}


def _sound_path(key: str) -> Path | None:
    fname = _VALID_SOUNDS.get(key)
    if not fname:
        return None
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    p = base / "assets" / "sounds" / fname
    return p if p.is_file() else None


def play_ui_sound(key: str, enabled: bool = True) -> None:
    if not enabled:
        return
    path = _sound_path(key)
    if path is None:
        return

    if sys.platform == "win32":
        try:
            import winsound

            winsound.PlaySound(
                str(path), winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT
            )
        except Exception:
            pass
        return

    player = None
    if sys.platform == "darwin":
        player = shutil.which("afplay")
    else:
        player = shutil.which("paplay") or shutil.which("aplay")

    if not player:
        return

    def _run() -> None:
        try:
            subprocess.Popen(
                [player, str(path)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                stdin=subprocess.DEVNULL,
            )
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()
