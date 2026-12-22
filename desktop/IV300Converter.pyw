#!/usr/bin/env python3
"""
IV300 Converter — H.265/HEVC to H.264/MKV Converter for Sony HT-IV300 Home Theatre.
Single-file desktop application (tkinter + FFmpeg) designed for Windows.
"""

from __future__ import annotations

import base64
import codecs
from collections import deque
import ctypes
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import platform
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.parse
import urllib.request
import webbrowser
import zipfile
import zlib

try:
    import winsound
except ImportError:  # pragma: no cover - non-Windows platforms
    winsound = None  # type: ignore

try:
    import tkinter as tk
    from tkinter import filedialog, messagebox
except ImportError:  # pragma: no cover - allows headless test injection
    tk = None  # type: ignore
    filedialog = None  # type: ignore
    messagebox = None  # type: ignore


APP_NAME = "IV300 Converter"
APP_VERSION = "2.3.1"

# ---------------------------------------------------------------------------
# Unified Black PS3 XMB / Sony Imagination Studio Colour Tokens
# Edit any colour here to tune the entire interface.
# ---------------------------------------------------------------------------
PALETTE = {
    # Pure piano black base & smoked obsidian gloss surfaces
    "window_bg": "#000000",        # Pure XMB piano black canvas
    "panel_bg": "#06070A",         # Deep smoked obsidian panel
    "raised_bg": "#0E1117",        # Elevated obsidian surface
    "gloss_top": "#10141C",        # Piano-black gloss top 20%
    "gloss_bottom": "#030406",     # Deep obsidian gloss bottom
    "vfd_bg": "#000000",           # Recessed VFD black glass cavity
    "vfd_inner": "#020305",        # Deep VFD inner glass
    "vfd_sheen": "#090C12",        # Diagonal obsidian glass sheen

    # Smoked chrome / brushed-silver hairlines & XMB wave ribbons
    "gunmetal_dark": "#151922",    # Hairline dividers & unlit tracks
    "gunmetal": "#212732",         # Subtle card bezels & inactive borders
    "silver_edge": "#434C5C",      # Chrome specular top rim highlight
    "chrome_bright": "#7E8898",    # Crisp brushed-silver glint
    "wave_dark": "#0C1018",        # XMB silk wave outer shadow band
    "wave_mid": "#171D28",         # XMB silk wave translucent body
    "wave_light": "#364052",       # XMB silk wave bright silver crest

    # Silver / white typography
    "text_primary": "#F2F5F8",     # Primary luminous white-silver
    "text_secondary": "#949DA8",   # Secondary platinum silver (WCAG AA on #000000)
    "text_disabled": "#4A525C",    # Inactive / unlit elements

    # Luminous XMB silver-white active states + dark primary CTA ink
    "active_core": "#E8EEF5",      # Active rim, slider fill, XMB underline
    "active_glow": "#FFFFFF",      # Pure luminous white highlight / LED head
    "active_tint": "#141923",      # Selected segment / row smoked tint
    "cta_top": "#F2F5F9",          # Brushed platinum primary CTA top
    "cta_bot": "#BCC6D4",          # Brushed platinum primary CTA bottom
    "cta_hover_top": "#FFFFFF",    # Hover platinum CTA top
    "cta_hover_bot": "#D8E0EB",    # Hover platinum CTA bottom
    "cta_fg": "#050607",           # Crisp dark ink on platinum CTA
    "vfd_digit": "#FFFFFF",        # Pure crisp white VFD readout digits

    # Compatibility key aliases (monochrome black/silver mapping)
    "blue_core": "#E8EEF5",
    "blue_glow": "#FFFFFF",
    "blue_deep": "#3A4250",
    "blue_btn_top": "#F2F5F9",
    "blue_tint": "#141923",

    # Rare warning & active stop controls
    "amber": "#FFB000",            # Rare warnings only
    "stop_fill": "#991B1B",        # Stop action during active batch
    "stop_hover": "#B91C1C",
    "stop_edge": "#EF4444",
}

THEME_PALETTES: dict[str, dict[str, str]] = {
    "sony": dict(PALETTE),
    "apple": {
        **PALETTE,
        "window_bg": "#0A1024",
        "panel_bg": "#14203E",
        "raised_bg": "#1D2D54",
        "gloss_top": "#263B6B",
        "gloss_bottom": "#0D162E",
        "gunmetal_dark": "#22345E",
        "gunmetal": "#3B568A",
        "silver_edge": "#8FB5F0",
        "chrome_bright": "#B8D3FF",
        "wave_dark": "#162652",
        "wave_mid": "#23407E",
        "wave_light": "#60A5FA",
        "text_primary": "#F8FAFC",
        "text_secondary": "#B8C7E0",
        "text_disabled": "#607399",
        "active_core": "#60A5FA",
        "active_glow": "#E0F2FE",
        "active_tint": "#1D325E",
        "cta_top": "#F0F7FF",
        "cta_bot": "#C8DDF8",
        "cta_hover_top": "#FFFFFF",
        "cta_hover_bot": "#DCEBFE",
        "cta_fg": "#071124",
        "blue_core": "#60A5FA",
        "blue_glow": "#E0F2FE",
        "blue_deep": "#2E4A80",
        "blue_btn_top": "#F0F7FF",
        "blue_tint": "#1D325E",
    },
    "dark": {
        **PALETTE,
        "window_bg": "#000000",
        "panel_bg": "#07090D",
        "raised_bg": "#10141B",
        "gloss_top": "#121720",
        "gloss_bottom": "#000000",
        "gunmetal_dark": "#181E28",
        "gunmetal": "#28303F",
        "silver_edge": "#546074",
        "active_core": "#E2E8F0",
        "active_glow": "#FFFFFF",
        "active_tint": "#141A24",
    },
    "light": {
        **PALETTE,
        "window_bg": "#EEF2F7",
        "panel_bg": "#FFFFFF",
        "raised_bg": "#F4F7FB",
        "gloss_top": "#FFFFFF",
        "gloss_bottom": "#E6ECF5",
        "gunmetal_dark": "#D4DCE8",
        "gunmetal": "#BCC8D8",
        "silver_edge": "#94A3B8",
        "chrome_bright": "#475569",
        "wave_dark": "#DCE5F2",
        "wave_mid": "#CBD8EC",
        "wave_light": "#93C5FD",
        "text_primary": "#0F172A",
        "text_secondary": "#475569",
        "text_disabled": "#94A3B8",
        "active_core": "#0284C7",
        "active_glow": "#0369A1",
        "active_tint": "#E0F2FE",
        "cta_top": "#0F172A",
        "cta_bot": "#1E293B",
        "cta_hover_top": "#1E293B",
        "cta_hover_bot": "#334155",
        "cta_fg": "#FFFFFF",
        "blue_core": "#0284C7",
        "blue_glow": "#0369A1",
        "blue_deep": "#BAE6FD",
        "blue_btn_top": "#0F172A",
        "blue_tint": "#E0F2FE",
    },
}

VIDEO_EXTENSIONS = {
    ".mkv", ".mp4", ".m4v", ".mov", ".avi", ".ts", ".m2ts", ".mts",
    ".wmv", ".flv", ".webm", ".mpg", ".mpeg", ".vob",
}
SUBTITLE_EXTENSIONS = {".srt", ".ass", ".ssa", ".vtt"}

# Windows API constants
CREATE_NO_WINDOW = 0x08000000
BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001
DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_USE_IMMERSIVE_DARK_MODE_OLD = 19

FFMPEG_GYAN_URL = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
FFMPEG_BTBN_URL = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip"
FFMPEG_BTBN_ARM64_URL = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-winarm64-gpl.zip"

NVENC_PRESETS = {"Fast": "p2", "Balanced": "p4", "Best": "p6"}
X264_PRESETS = {"Fast": "veryfast", "Balanced": "medium", "Best": "slow"}

AUDIO_FORMATS = {
    "Dolby Digital": {
        "codec": "ac3",
        "layout_51": "5.1",
        "bitrate_51": {"Standard": "448k", "Maximum": "640k"},
        "bitrate_20": {"Standard": "192k", "Maximum": "384k"},
        "strict": False,
    },
    "Dolby Digital Plus": {
        "codec": "eac3",
        "layout_51": "5.1",
        "bitrate_51": {"Standard": "640k", "Maximum": "1024k"},
        "bitrate_20": {"Standard": "256k", "Maximum": "384k"},
        "strict": False,
    },
    "DTS": {
        "codec": "dca",
        "layout_51": "5.1(side)",
        "bitrate_51": {"Standard": "768k", "Maximum": "1536k"},
        "bitrate_20": {"Standard": "256k", "Maximum": "768k"},
        "strict": True,
    },
}

LANG_MAP = {
    "en": ("eng", "English"),
    "eng": ("eng", "English"),
    "english": ("eng", "English"),
    "hi": ("hin", "Hindi"),
    "hin": ("hin", "Hindi"),
    "hindi": ("hin", "Hindi"),
    "es": ("spa", "Spanish"),
    "spa": ("spa", "Spanish"),
    "spanish": ("spa", "Spanish"),
    "fr": ("fra", "French"),
    "fre": ("fra", "French"),
    "fra": ("fra", "French"),
    "french": ("fra", "French"),
    "de": ("deu", "German"),
    "ger": ("deu", "German"),
    "deu": ("deu", "German"),
    "german": ("deu", "German"),
    "ja": ("jpn", "Japanese"),
    "jp": ("jpn", "Japanese"),
    "jpn": ("jpn", "Japanese"),
    "japanese": ("jpn", "Japanese"),
    "ko": ("kor", "Korean"),
    "kor": ("kor", "Korean"),
    "korean": ("kor", "Korean"),
    "zh": ("zho", "Chinese"),
    "chi": ("zho", "Chinese"),
    "zho": ("zho", "Chinese"),
    "chinese": ("zho", "Chinese"),
    "pt": ("por", "Portuguese"),
    "por": ("por", "Portuguese"),
    "portuguese": ("por", "Portuguese"),
    "it": ("ita", "Italian"),
    "ita": ("ita", "Italian"),
    "italian": ("ita", "Italian"),
    "ru": ("rus", "Russian"),
    "rus": ("rus", "Russian"),
    "russian": ("rus", "Russian"),
    "ar": ("ara", "Arabic"),
    "ara": ("ara", "Arabic"),
    "arabic": ("ara", "Arabic"),
    "ta": ("tam", "Tamil"),
    "tam": ("tam", "Tamil"),
    "te": ("tel", "Telugu"),
    "tel": ("tel", "Telugu"),
    "ml": ("mal", "Malayalam"),
    "mal": ("mal", "Malayalam"),
    "nl": ("nld", "Dutch"),
    "nld": ("nld", "Dutch"),
    "dut": ("nld", "Dutch"),
    "pl": ("pol", "Polish"),
    "pol": ("pol", "Polish"),
    "tr": ("tur", "Turkish"),
    "tur": ("tur", "Turkish"),
    "sv": ("swe", "Swedish"),
    "swe": ("swe", "Swedish"),
    "no": ("nor", "Norwegian"),
    "nor": ("nor", "Norwegian"),
    "da": ("dan", "Danish"),
    "dan": ("dan", "Danish"),
    "fi": ("fin", "Finnish"),
    "fin": ("fin", "Finnish"),
}

# Plex filename parser junk token patterns
JUNK_TOKEN_RE = re.compile(
    r"^(?:"
    r"480[pi]|576[pi]|720[pi]|1080[pi]|2160[pi]|4320[pi]|4k|8k|uhd|fhd|hd|"
    r"bluray|blu-ray|bdrip|brrip|bdremux|remux|web-?dl|webrip|web|hdrip|dvdrip|hdtv|pdtv|sdtv|tvrip|cam|ts|telesync|"
    r"x265|h\.?265|hevc|x264|h\.?264|avc|xvid|divx|mpeg2|vc-?1|vp9|av1|"
    r"10bit|10-bit|8bit|8-bit|hi10p?|hdr|hdr10|hdr10\+|hlg|dv|dovi|dolby\.?vision|sdr|3d|hsbs|hou|"
    r"ddp\d?(?:\.\d)?|dd\+?\d?(?:\.\d)?|e-?ac-?3|ac-?3|dolby|"
    r"dts-?hd(?:\.?ma|\.?hra)?|dts-?x|dts-?ma|dts|truehd|atmos|aac\d?(?:\.\d)?|flac|opus|mp3|lpcm|pcm|vorbis|"
    r"7\.1|5\.1|2\.0|2\.1|ch|"
    r"amzn|nf|netflix|dsnp|atvp|hmax|pmtp|hulu|pcok|stan|crav|it|"
    r"proper|repack|rerip|real|extended|unrated|theatrical|internal|multi|dual|hybrid|imax|"
    r"subbed|dubbed|criterion|dc|dir\.?cut|directors\.?cut|uncut|remastered|open\.?matte|"
    r"yts|yify|rarbg|fgt|sparks|geckos|rovers|amiable|ntb|flux|cakes|successfulcrab|tigole|qxr|joy|lama|galaxyrg|pahe"
    r")$",
    re.IGNORECASE,
)

DOTTED_JUNK_PROTECT_RE = re.compile(
    r"\b("
    r"[Hh]\.26[45]|"
    r"(?:DDP?|AAC)\s?\d\.\d|"
    r"[257]\.[01]|"
    r"DTS[\.\-]HD(?:\.MA|\.HRA)?|"
    r"WEB[\.\-]DL|"
    r"Blu[\.\-]Ray|"
    r"Dolby[\.\-]Vision|"
    r"E[\.\-]AC[\.\-]?3|"
    r"HDR10\+"
    r")\b",
    re.IGNORECASE,
)

RELEASE_GROUP_YEAR_RE = re.compile(r"^([\(\[]?(?:19\d\d|20[0-3]\d)[\)\]]?)-[A-Za-z0-9]{2,16}$")
YEAR_TOKEN_RE = re.compile(r"^[\(\[]?(19\d\d|20[0-3]\d)[\)\]]?$")
_SANITIZE_INVALID_RE = re.compile(r'[<>:"/\\|?*]')
_MULTI_SPACE_RE = re.compile(r"\s+")
_BRACKET_TAG_RE = re.compile(r"\[([^\]]+)\]")
_YEAR_ONLY_RE = re.compile(r"(19\d\d|20[0-3]\d)")
_TRAILING_DASH_SPACE_RE = re.compile(r"[\s\-]+$")
_COMPOUND_SPLIT_RE = re.compile(r"[-+]")
_SUB_SPLIT_RE = re.compile(r"[\s._\-\[\]\(\)]+")
_IGNORED_SCAN_DIRS = frozenset({"iv300 library", "$recycle.bin", "system volume information"})

TV_EPISODE_RE = re.compile(
    r"(?:^|[\s._\-\(\[])"
    r"(?:"
    r"[Ss](\d{1,2})[ ._-]?[Ee](\d{1,3})(?:[-Ee]+(\d{1,3}))?|"
    r"(\d{1,2})[xX](\d{2,3})|"
    r"[Ss]eason[ ._]?(\d{1,2})[ ._]+[Ee]pisode[ ._]?(\d{1,3})"
    r")"
    r"(?=$|[\s._\-\)\]])",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Data Models
# ---------------------------------------------------------------------------

@dataclass
class AudioStreamInfo:
    index: int          # global stream index
    audio_index: int    # 0-based audio stream index (0:a:N)
    codec_name: str
    profile: str
    channels: int
    channel_layout: str
    language: str
    title: str
    is_default: bool

    @property
    def is_dts_hd(self) -> bool:
        c = self.codec_name.lower()
        p = self.profile.lower()
        return c == "dts" and any(tag in p for tag in ("hd", "ma", "hra", "dts:x", "express"))

    @property
    def is_truehd(self) -> bool:
        return self.codec_name.lower() == "truehd"

    @property
    def is_compatible_iv300(self) -> bool:
        c = self.codec_name.lower()
        if c in ("ac3", "aac"):
            return True
        if c == "dts" and not self.is_dts_hd:
            return True
        return False

    @property
    def display_label(self) -> str:
        ch = f"{self.channels}ch" if self.channels else "?"
        prof = f" ({self.profile})" if self.profile else ""
        lang = self.language or "und"
        return f"#{self.audio_index} {self.codec_name.upper()}{prof} {ch} [{lang}]"


@dataclass
class SubtitleStreamInfo:
    index: int          # global stream index
    sub_index: int      # 0-based subtitle stream index (0:s:N)
    codec_name: str
    language: str
    title: str
    is_default: bool
    is_forced: bool

    @property
    def is_text(self) -> bool:
        return self.codec_name.lower() in {"subrip", "srt", "ass", "ssa", "mov_text", "webvtt", "text"}

    @property
    def display_label(self) -> str:
        lang = self.language or "und"
        t = f" - {self.title}" if self.title else ""
        return f"Embedded #{self.sub_index}: {self.codec_name} [{lang}]{t}"


@dataclass
class ExternalSubtitleInfo:
    path: Path
    language: str       # ISO 639-2 (e.g. 'eng', 'hin', 'und')
    title: str          # Human-readable title
    is_forced: bool
    is_sdh: bool

    @property
    def display_label(self) -> str:
        return f"External: {self.path.name} [{self.language}]"


@dataclass
class MediaInfo:
    path: Path
    duration: float
    video_codec: str
    width: int
    height: int
    fps: float
    pix_fmt: str
    color_transfer: str
    color_primaries: str
    color_space: str
    bit_depth: int
    is_hdr: bool
    audio_streams: list[AudioStreamInfo] = field(default_factory=list)
    subtitle_streams: list[SubtitleStreamInfo] = field(default_factory=list)

    @property
    def is_hevc(self) -> bool:
        return self.video_codec.lower() in {"hevc", "h265"}


@dataclass
class ConversionSettings:
    # Video
    encoder: str = "NVIDIA NVENC"       # "NVIDIA NVENC" | "CPU x264"
    preset: str = "Balanced"            # "Fast" | "Balanced" | "Best"
    quality: int = 20                   # CQ / CRF (14..30)
    scale_mode: str = "Max 1080p"       # "Max 1080p" | "Always 1080p"
    tonemap_hdr: bool = True

    # Audio
    audio_mode: str = "Convert"         # "Keep original" | "Convert" | "Convert and keep the original"
    audio_format: str = "Dolby Digital" # "Dolby Digital" | "Dolby Digital Plus" | "DTS"
    audio_bitrate: str = "Standard"     # "Standard" | "Maximum"
    upmix_stereo: bool = False
    track_mode_overrides: dict[int, str] = field(default_factory=dict)  # audio_index -> mode

    # Subtitles
    subtitle_mode: str = "Keep + Add external"  # "Keep + Add external" | "Burn in"
    burn_source: str = "auto"           # "auto" | "emb:<idx>" | "ext:<idx>"

    # Output
    save_to_dir: str = ""               # "" = "IV300 Library" next to source
    plex_layout: bool = True
    sfx_enabled: bool = True
    theme_mode: str = "apple"           # "sony" | "apple" | "dark" | "light"


@dataclass
class QueueItem:
    path: Path
    status: str = "Queued"
    progress: float = 0.0
    speed: str = ""
    pipeline: str = ""
    output_path: Path | None = None
    error: str = ""
    info: MediaInfo | None = None
    external_subs: list[ExternalSubtitleInfo] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Windows Platform & Subprocess Helpers
# ---------------------------------------------------------------------------

def is_windows() -> bool:
    return sys.platform.startswith("win")


def subprocess_kwargs(capture_text: bool = True, low_priority: bool = False) -> dict:
    kwargs: dict = {
        "stdin": subprocess.DEVNULL,
    }
    if capture_text:
        kwargs["stdout"] = subprocess.PIPE
        kwargs["stderr"] = subprocess.PIPE
        kwargs["text"] = True
        kwargs["encoding"] = "utf-8"
        kwargs["errors"] = "replace"
    if is_windows():
        flags = CREATE_NO_WINDOW
        if low_priority:
            flags |= BELOW_NORMAL_PRIORITY_CLASS
        kwargs["creationflags"] = flags
    return kwargs


_HW_ENCODER_CACHE: dict[str, tuple[str, ...]] = {}


def detect_available_hw_encoders(ffmpeg_exe: str | None = None) -> tuple[str, ...]:
    """Probe and cache hardware H.264 encoders compiled into FFmpeg (NVENC, QSV, AMF, MF)."""
    exe = ffmpeg_exe or shutil.which("ffmpeg")
    if not exe:
        return ()
    cached = _HW_ENCODER_CACHE.get(exe)
    if cached is not None:
        return cached
    found: list[str] = []
    try:
        res = subprocess.run(
            [exe, "-hide_banner", "-encoders"],
            **subprocess_kwargs(capture_text=True),
            timeout=5,
        )
        if res.returncode == 0 and res.stdout:
            out = res.stdout
            for enc in ("h264_nvenc", "h264_qsv", "h264_amf", "h264_mf", "h264_videotoolbox", "h264_vaapi"):
                if re.search(rf"\b{re.escape(enc)}\b", out):
                    found.append(enc)
    except Exception:
        pass
    result = tuple(found)
    _HW_ENCODER_CACHE[exe] = result
    return result


@dataclass
class SystemProfile:
    cpu_threads: int
    ram_gb: float
    gpu_name: str
    gpu_vram_mb: int
    encode_threads: int
    filter_threads: int
    extra_hw_frames: int
    available_hw_encoders: tuple[str, ...] = ()

    @property
    def summary_text(self) -> str:
        ram_str = f"{self.ram_gb:.0f} GB RAM" if self.ram_gb > 0 else "RAM ?"
        if self.gpu_name and self.gpu_vram_mb:
            gpu_str = f"{self.gpu_name} ({self.gpu_vram_mb // 1024} GB)"
        elif self.gpu_name:
            gpu_str = self.gpu_name
        elif self.available_hw_encoders:
            gpu_labels = {
                "h264_nvenc": "NVENC",
                "h264_qsv": "Intel QSV",
                "h264_amf": "AMD AMF",
                "h264_mf": "Windows MF",
                "h264_videotoolbox": "Apple VideoToolbox",
                "h264_vaapi": "VAAPI",
            }
            gpu_str = " / ".join(gpu_labels.get(e, e) for e in self.available_hw_encoders)
        else:
            gpu_str = "CPU Mode"
        return (
            f"System: {self.cpu_threads}T CPU · {ram_str} · {gpu_str} · "
            f"Filter threads {self.filter_threads} · Encode threads {self.encode_threads}"
        )


def _get_windows_ram_gb() -> float:
    if not is_windows():
        try:
            pages = os.sysconf("SC_PHYS_PAGES")
            page_sz = os.sysconf("SC_PAGE_SIZE")
            return (pages * page_sz) / (1024 ** 3)
        except Exception:
            return 8.0
    try:
        class _MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        mem = _MEMORYSTATUSEX()
        mem.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem)):
            return mem.ullTotalPhys / (1024 ** 3)
    except Exception:
        pass
    return 8.0


def detect_system_profile() -> SystemProfile:
    """Inspect CPU threads, system RAM, and NVIDIA GPU VRAM to tune memory/thread caps."""
    cpu_threads = os.cpu_count() or 8
    ram_gb = _get_windows_ram_gb()
    gpu_name = ""
    gpu_vram_mb = 0

    smi = shutil.which("nvidia-smi")
    if not smi and is_windows():
        candidate = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvidia-smi.exe"
        if candidate.is_file():
            smi = str(candidate)
    if smi:
        try:
            res = subprocess.run(
                [smi, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
                **subprocess_kwargs(capture_text=True),
                timeout=3,
            )
            if res.returncode == 0 and res.stdout.strip():
                line = res.stdout.strip().splitlines()[0]
                parts = [p.strip() for p in line.split(",")]
                if parts:
                    gpu_name = parts[0].replace("NVIDIA GeForce ", "")
                if len(parts) > 1 and parts[1].isdigit():
                    gpu_vram_mb = int(parts[1])
        except Exception:
            pass

    # Leave 2 threads free on 6+ thread CPUs so UI/audio stays responsive across all laptops & PCs
    encode_threads = max(2, cpu_threads - 2) if cpu_threads >= 6 else max(1, cpu_threads - 1)
    # Keep 4K HDR 32-bit float filter memory tight on <= 10 GB RAM laptops/PCs
    filter_threads = 2 if ram_gb <= 10.5 else 4
    # Scale CUDA/QSV surface pool automatically to GPU VRAM (<=4 GB -> 3, 6-8 GB -> 6, >9 GB -> 8)
    if gpu_vram_mb == 0 or gpu_vram_mb <= 4608:
        extra_hw_frames = 3
    elif gpu_vram_mb <= 9216:
        extra_hw_frames = 6
    else:
        extra_hw_frames = 8
    hw_encoders = detect_available_hw_encoders()

    return SystemProfile(
        cpu_threads=cpu_threads,
        ram_gb=ram_gb,
        gpu_name=gpu_name,
        gpu_vram_mb=gpu_vram_mb,
        encode_threads=encode_threads,
        filter_threads=filter_threads,
        extra_hw_frames=extra_hw_frames,
        available_hw_encoders=hw_encoders,
    )


def enable_high_dpi() -> None:
    if not is_windows():
        return
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)  # Per-monitor DPI aware
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def apply_dark_titlebar(window: object) -> None:
    if not is_windows() or window is None:
        return
    try:
        window.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(window.winfo_id())
        value = ctypes.c_int(1)
        for attr in (DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_USE_IMMERSIVE_DARK_MODE_OLD):
            res = ctypes.windll.dwmapi.DwmSetWindowAttribute(
                hwnd, attr, ctypes.byref(value), ctypes.sizeof(value)
            )
            if res == 0:
                break
    except Exception:
        pass


def set_sleep_prevention(prevent: bool) -> None:
    if not is_windows():
        return
    try:
        flags = (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) if prevent else ES_CONTINUOUS
        ctypes.windll.kernel32.SetThreadExecutionState(flags)
    except Exception:
        pass


def open_folder_in_explorer(path: Path) -> None:
    target = path if path.exists() else path.parent
    if not target.exists():
        return
    if is_windows():
        os.startfile(str(target))  # type: ignore[attr-defined]
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(target)], stdin=subprocess.DEVNULL)
    else:
        subprocess.Popen(["xdg-open", str(target)], stdin=subprocess.DEVNULL)


def get_app_data_dir() -> Path:
    if is_windows():
        local_app = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(local_app) / APP_NAME
    return Path.home() / ".local" / "share" / "iv300-converter"


def get_app_base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def show_fatal_error(title: str, message: str, exc: BaseException | None = None) -> Path | None:
    """Persist startup/fatal errors to disk and display a visible dialog even without a console."""
    detail = message.strip()
    if exc is not None:
        tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__)).strip()
        detail = f"{detail}\n\n{tb}" if detail else tb

    log_path: Path | None = None
    try:
        log_dir = get_app_data_dir()
        log_dir.mkdir(parents=True, exist_ok=True)
        log_path = log_dir / "startup_error.log"
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with log_path.open("a", encoding="utf-8") as fh:
            fh.write(f"[{stamp}] {title}\n{detail}\n{'-' * 60}\n")
    except Exception:
        log_path = None

    print(f"[{title}]\n{detail}", file=sys.stderr)

    shown = False
    popup_text = detail
    if log_path is not None:
        popup_text = f"{detail}\n\nLog saved to:\n{log_path}"

    if is_windows():
        try:
            ctypes.windll.user32.MessageBoxW(0, popup_text[:1800], title, 0x10)
            shown = True
        except Exception:
            pass

    if not shown and messagebox is not None:
        try:
            messagebox.showerror(title, popup_text[:1800])
        except Exception:
            pass

    return log_path


# ---------------------------------------------------------------------------
# FFmpeg Discovery & Auto-Download
# ---------------------------------------------------------------------------

def _pair_exists(folder: Path) -> tuple[str, str] | None:
    exe_ext = ".exe" if is_windows() else ""
    for sub in (folder, folder / "bin"):
        ff = sub / f"ffmpeg{exe_ext}"
        fp = sub / f"ffprobe{exe_ext}"
        if ff.is_file() and fp.is_file():
            return str(ff), str(fp)
    return None


def find_ffmpeg() -> tuple[str, str] | None:
    """Locate ffmpeg and ffprobe in AppData, script/exe dir, PATH, and WinGet."""
    # 1. App data folder
    app_ff_dir = get_app_data_dir() / "ffmpeg"
    pair = _pair_exists(app_ff_dir)
    if pair:
        return pair

    # 2. Next to exe or script
    base_dir = get_app_base_dir()
    for candidate in (base_dir, base_dir / "ffmpeg"):
        pair = _pair_exists(candidate)
        if pair:
            return pair

    # 3. PATH
    ff_path = shutil.which("ffmpeg")
    fp_path = shutil.which("ffprobe")
    if ff_path and fp_path:
        return ff_path, fp_path
    if ff_path:
        sibling = Path(ff_path).parent / ("ffprobe.exe" if is_windows() else "ffprobe")
        if sibling.is_file():
            return ff_path, str(sibling)

    # 4. WinGet & standard Windows install folders
    if is_windows():
        local_app = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        links_dir = local_app / "Microsoft" / "WinGet" / "Links"
        pair = _pair_exists(links_dir)
        if pair:
            return pair
        packages_dir = local_app / "Microsoft" / "WinGet" / "Packages"
        if packages_dir.is_dir():
            for pkg in sorted(packages_dir.glob("*FFmpeg*")):
                pair = _pair_exists(pkg)
                if pair:
                    return pair
                for ff in pkg.rglob("ffmpeg.exe"):
                    fp = ff.parent / "ffprobe.exe"
                    if fp.is_file():
                        return str(ff), str(fp)
        prog_files = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        for extra_dir in (Path(r"C:\ffmpeg"), prog_files / "ffmpeg"):
            pair = _pair_exists(extra_dir)
            if pair:
                return pair

    return None


def detect_windows_arch() -> str:
    """Return normalized Windows host architecture: 'arm64', 'x64', or 'x86'."""
    arch = (
        os.environ.get("PROCESSOR_ARCHITEW6432")
        or os.environ.get("PROCESSOR_ARCHITECTURE")
        or platform.machine()
        or ""
    ).strip().lower()
    if "arm64" in arch or "aarch64" in arch:
        return "arm64"
    if "64" in arch or arch in ("amd64", "x86_64"):
        return "x64"
    return "x86"


def download_ffmpeg(
    target_root: Path | None = None,
    progress_cb=None,
    cancel_event: threading.Event | None = None,
) -> tuple[str, str]:
    """Download architecture-matched FFmpeg binaries (x64 or native ARM64) into AppData."""
    dest_dir = (target_root or (get_app_data_dir() / "ffmpeg")) / "bin"
    dest_dir.mkdir(parents=True, exist_ok=True)
    if not is_windows():
        if sys.platform == "darwin":
            raise RuntimeError(
                "macOS detected: install FFmpeg with Homebrew (`brew install ffmpeg`) and re-launch IV300 Converter."
            )
        raise RuntimeError(
            "Linux detected: install FFmpeg with your package manager (e.g. `sudo apt install ffmpeg`) and re-launch IV300 Converter."
        )
    host_arch = detect_windows_arch()
    if host_arch == "x86":
        raise RuntimeError(
            "32-bit (x86) Windows detected: automatic FFmpeg downloads are 64-bit only. "
            "Place 32-bit ffmpeg.exe and ffprobe.exe in the IV300 Converter folder or PATH."
        )
    if host_arch == "arm64":
        urls = [
            ("BtbN ARM64 GPL Build", FFMPEG_BTBN_ARM64_URL),
            ("Gyan.dev Essentials (x64 Prism)", FFMPEG_GYAN_URL),
            ("BtbN GPL Build (x64 Prism)", FFMPEG_BTBN_URL),
        ]
    else:
        urls = [
            ("Gyan.dev Essentials", FFMPEG_GYAN_URL),
            ("BtbN GPL Build", FFMPEG_BTBN_URL),
        ]
    last_err: Exception | None = None

    for label, url in urls:
        if cancel_event and cancel_event.is_set():
            raise InterruptedError("Download cancelled")
        if not str(url).lower().startswith("https://"):
            last_err = RuntimeError(f"Blocked non-HTTPS download URL for {label}")
            continue
        tmp_zip = dest_dir.parent / "ffmpeg_download.zip.part"
        try:
            if progress_cb:
                progress_cb(0.0, f"Connecting to {label}...")
            req = urllib.request.Request(url, headers={"User-Agent": f"IV300Converter/{APP_VERSION}"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                final_url = resp.geturl() or url
                if not str(final_url).lower().startswith("https://"):
                    raise RuntimeError(f"Redirect to non-HTTPS URL blocked for {label}")
                total = int(resp.headers.get("Content-Length") or 0)
                downloaded = 0
                with open(tmp_zip, "wb") as out_f:
                    while True:
                        if cancel_event and cancel_event.is_set():
                            raise InterruptedError("Download cancelled")
                        chunk = resp.read(262144)
                        if not chunk:
                            break
                        out_f.write(chunk)
                        downloaded += len(chunk)
                        if progress_cb and total > 0:
                            pct = min(90.0, (downloaded / total) * 90.0)
                            mb_done = downloaded / (1024 * 1024)
                            mb_tot = total / (1024 * 1024)
                            progress_cb(pct, f"Downloading {label}: {mb_done:.1f} / {mb_tot:.1f} MB")

            if progress_cb:
                progress_cb(92.0, "Verifying & extracting ffmpeg.exe & ffprobe.exe...")

            found_ff = False
            found_fp = False
            with zipfile.ZipFile(tmp_zip, "r") as zf:
                for member in zf.infolist():
                    if member.is_dir():
                        continue
                    name_low = member.filename.replace("\\", "/").lower()
                    target_name = None
                    if name_low.endswith("/ffmpeg.exe") or name_low == "ffmpeg.exe":
                        target_name = "ffmpeg.exe"
                    elif name_low.endswith("/ffprobe.exe") or name_low == "ffprobe.exe":
                        target_name = "ffprobe.exe"
                    if not target_name:
                        continue
                    tmp_bin = dest_dir / f"{target_name}.part"
                    final_bin = dest_dir / target_name
                    try:
                        with zf.open(member) as src, open(tmp_bin, "wb") as dst:
                            shutil.copyfileobj(src, dst)
                        with open(tmp_bin, "rb") as chk:
                            header = chk.read(2)
                        if header != b"MZ" or tmp_bin.stat().st_size < 1024 * 1024:
                            raise RuntimeError(f"Integrity check failed for extracted {target_name}")
                        os.replace(tmp_bin, final_bin)
                    finally:
                        if tmp_bin.exists():
                            try:
                                tmp_bin.unlink()
                            except OSError:
                                pass
                    if target_name == "ffmpeg.exe":
                        found_ff = True
                    else:
                        found_fp = True

            if found_ff and found_fp:
                if progress_cb:
                    progress_cb(100.0, "FFmpeg installed and verified successfully.")
                return str(dest_dir / "ffmpeg.exe"), str(dest_dir / "ffprobe.exe")
            raise RuntimeError(f"Archive from {label} did not contain valid ffmpeg.exe and ffprobe.exe")
        except InterruptedError:
            raise
        except Exception as exc:
            last_err = exc
        finally:
            if tmp_zip.exists():
                try:
                    tmp_zip.unlink()
                except OSError:
                    pass

    raise RuntimeError(f"Failed to download FFmpeg: {last_err}")


# ---------------------------------------------------------------------------
# Pure Logic: Naming, Scaling, Subtitles, Probing, FFmpeg Command Building
# ---------------------------------------------------------------------------

def sanitize_filename(name: str) -> str:
    cleaned = _SANITIZE_INVALID_RE.sub("", name)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip(" .")
    return cleaned or "Untitled"


def _bracket_repl(match: re.Match) -> str:
    inner = match.group(1).strip()
    if _YEAR_ONLY_RE.fullmatch(inner):
        return f" {inner} "
    return " "


def _dot_protect_repl(match: re.Match) -> str:
    return match.group(0).replace(".", "\x00")


def _tokenize_release_name(stem: str) -> list[str]:
    """Split a release filename into normalized tokens while preserving hyphenated words and dotted codecs."""
    s = _BRACKET_TAG_RE.sub(_bracket_repl, stem)
    if "." in s:
        s = DOTTED_JUNK_PROTECT_RE.sub(_dot_protect_repl, s)
        s = s.replace(".", " ")
    if "_" in s:
        s = s.replace("_", " ")
    if "\x00" in s:
        s = s.replace("\x00", ".")

    raw_tokens: list[str] = []
    for tok in s.split():
        ym = RELEASE_GROUP_YEAR_RE.match(tok)
        if ym:
            raw_tokens.append(ym.group(1))
            raw_tokens.append("x265")  # mark boundary as junk so anything trailing stops
        else:
            raw_tokens.append(tok)
    return raw_tokens


def _clean_title_tokens(tokens: list[str]) -> str:
    out = [t for tok in tokens if (t := tok.strip("()[]{}.,-"))]
    joined = _TRAILING_DASH_SPACE_RE.sub("", " ".join(out)).strip()
    return sanitize_filename(joined)


def parse_plex_media_name(filename: str) -> dict:
    """
    Parse a movie or TV filename into Plex-compatible naming components.
    Returns:
      {
        "kind": "movie" | "tv",
        "title": str,
        "year": str | None,
        "season": int | None,
        "episode": int | None,
        "episode_end": int | None,
        "relative_path": Path,
        "flat_filename": str,
      }
    """
    stem = os.path.splitext(os.path.basename(filename))[0]

    # 1. Check TV episode pattern first
    tv_match = TV_EPISODE_RE.search(stem)
    if tv_match:
        if tv_match.group(1) is not None:
            season = int(tv_match.group(1))
            episode = int(tv_match.group(2))
            ep_end = int(tv_match.group(3)) if tv_match.group(3) else None
        elif tv_match.group(4) is not None:
            season = int(tv_match.group(4))
            episode = int(tv_match.group(5))
            ep_end = None
        else:
            season = int(tv_match.group(6))
            episode = int(tv_match.group(7))
            ep_end = None

        prefix = stem[: tv_match.start()]
        tokens = _tokenize_release_name(prefix)

        # Strip junk tokens if any snuck before SxxExx
        pre_junk: list[str] = []
        for tok in tokens:
            if JUNK_TOKEN_RE.match(tok.strip("()[]")):
                break
            pre_junk.append(tok)

        # Check for optional year at end of show name (e.g. "Doctor Who 2005")
        year: str | None = None
        if len(pre_junk) >= 2:
            for idx in range(len(pre_junk) - 1, 0, -1):
                ym = YEAR_TOKEN_RE.match(pre_junk[idx])
                if ym:
                    year = ym.group(1)
                    pre_junk = pre_junk[:idx] + pre_junk[idx + 1 :]
                    break

        show_name = _clean_title_tokens(pre_junk) or "Unknown Show"
        show_folder = f"{show_name} ({year})" if year else show_name
        ep_tag = f"S{season:02d}E{episode:02d}"
        if ep_end and ep_end > episode:
            ep_tag += f"-E{ep_end:02d}"
        ep_filename = f"{show_folder} - {ep_tag}.mkv"
        rel_path = Path(f"{show_folder}/Season {season:02d}/{ep_filename}")
        return {
            "kind": "tv",
            "title": show_name,
            "year": year,
            "season": season,
            "episode": episode,
            "episode_end": ep_end,
            "relative_path": rel_path,
            "flat_filename": ep_filename,
        }

    # 2. Movie parsing: find first junk token, then last year before it
    tokens = _tokenize_release_name(stem)
    pre_junk: list[str] = []
    for tok in tokens:
        cleaned_tok = tok.strip("()[]")
        if JUNK_TOKEN_RE.match(cleaned_tok):
            break
        if "-" in cleaned_tok or "+" in cleaned_tok:
            parts = [p for p in _COMPOUND_SPLIT_RE.split(cleaned_tok) if p]
            if len(parts) >= 2 and any(JUNK_TOKEN_RE.match(p) for p in parts):
                break
        pre_junk.append(tok)

    year: str | None = None
    year_idx: int | None = None
    # Find the LAST year token before first junk token, ensuring at least 1 title token remains
    for idx in range(len(pre_junk) - 1, -1, -1):
        ym = YEAR_TOKEN_RE.match(pre_junk[idx])
        if ym:
            if any(j != idx and t.strip("()[].,-") for j, t in enumerate(pre_junk)):
                year = ym.group(1)
                year_idx = idx
                break

    title_tokens = pre_junk[:year_idx] if year_idx is not None else pre_junk

    title = _clean_title_tokens(title_tokens)
    if not title:
        title = sanitize_filename(stem)

    folder_and_stem = f"{title} ({year})" if year else title
    mkv_name = f"{folder_and_stem}.mkv"
    return {
        "kind": "movie",
        "title": title,
        "year": year,
        "season": None,
        "episode": None,
        "episode_end": None,
        "relative_path": Path(f"{folder_and_stem}/{mkv_name}"),
        "flat_filename": mkv_name,
    }


def resolve_save_root(src_path: Path, save_to_dir: str) -> Path:
    if save_to_dir and save_to_dir.strip():
        return Path(save_to_dir.strip())
    return src_path.parent / "IV300 Library"


def compute_output_path(src_path: Path, save_to_dir: str, plex_layout: bool) -> Path:
    root = resolve_save_root(src_path, save_to_dir)
    if plex_layout:
        parsed = parse_plex_media_name(src_path.name)
        return root / parsed["relative_path"]
    return root / f"{src_path.stem}.mkv"


def parse_fps(rate_str: str) -> float:
    if not rate_str or rate_str in ("0/0", "0"):
        return 24.0
    if "/" in rate_str:
        num_s, den_s = rate_str.split("/", 1)
        try:
            num = float(num_s)
            den = float(den_s)
            if den > 0:
                return num / den
        except ValueError:
            return 24.0
    try:
        val = float(rate_str)
        return val if val > 0 else 24.0
    except ValueError:
        return 24.0


def compute_h264_level(fps: float) -> str:
    return "4.2" if fps > 30.05 else "4.1"


def _round_even(val: float) -> int:
    n = int(round(val / 2.0) * 2)
    return max(2, n)


def compute_target_dimensions(src_w: int, src_h: int, scale_mode: str) -> tuple[int, int, bool]:
    """
    Returns (target_w, target_h, needs_resize).
    Fits inside 1920x1080 without padding, preserving aspect ratio with even dims.
    """
    if src_w <= 0 or src_h <= 0:
        return 1920, 1080, True

    even_src_w = _round_even(src_w)
    even_src_h = _round_even(src_h)

    if scale_mode == "Max 1080p" and src_w <= 1920 and src_h <= 1080:
        return even_src_w, even_src_h, (even_src_w != src_w or even_src_h != src_h)

    scale = min(1920.0 / src_w, 1080.0 / src_h)
    target_w = min(1920, _round_even(src_w * scale))
    target_h = min(1080, _round_even(src_h * scale))
    return target_w, target_h, (target_w != src_w or target_h != src_h)


def detect_subtitle_language_and_flags(sub_path: Path, video_stem: str) -> tuple[str, str, bool, bool]:
    """
    Inspect an external subtitle filename relative to video_stem.
    Returns (iso_639_2, title, is_forced, is_sdh).
    """
    sub_stem = sub_path.stem
    suffix_part = sub_stem[len(video_stem):] if sub_stem.lower().startswith(video_stem.lower()) else sub_stem
    tokens = [t.lower() for t in _SUB_SPLIT_RE.split(suffix_part) if t]

    is_forced = "forced" in tokens
    is_sdh = ("sdh" in tokens) or ("cc" in tokens)

    lang_code = "und"
    lang_name = "External"
    for tok in tokens:
        if tok in LANG_MAP:
            lang_code, lang_name = LANG_MAP[tok]
            break

    title_parts = [lang_name]
    if is_forced:
        title_parts.append("Forced")
    if is_sdh:
        title_parts.append("SDH")
    title = " ".join(title_parts)
    return lang_code, title, is_forced, is_sdh


def find_external_subtitles(video_path: Path) -> list[ExternalSubtitleInfo]:
    parent = video_path.parent
    if not parent.is_dir():
        return []
    vid_stem = video_path.stem
    stem_low = vid_stem.lower()
    stem_len = len(stem_low)
    matched_paths: list[Path] = []
    try:
        with os.scandir(parent) as it:
            for entry in it:
                e_stem, e_ext = os.path.splitext(entry.name)
                if e_ext.lower() not in SUBTITLE_EXTENSIONS:
                    continue
                e_stem_low = e_stem.lower()
                if (
                    e_stem_low == stem_low
                    or (e_stem_low.startswith(stem_low) and e_stem_low[stem_len] in "._- ([")
                ) and entry.is_file():
                    matched_paths.append(Path(entry.path))
    except OSError:
        return []

    matched_paths.sort(key=lambda p: p.name.lower())
    found: list[ExternalSubtitleInfo] = []
    for sub_p in matched_paths:
        lang, title, forced, sdh = detect_subtitle_language_and_flags(sub_p, vid_stem)
        found.append(ExternalSubtitleInfo(
            path=sub_p,
            language=lang,
            title=title,
            is_forced=forced,
            is_sdh=sdh,
        ))
    return found


def detect_and_convert_subtitle_charset(sub_path: Path, temp_dir: Path, idx: int = 0) -> tuple[Path, str]:
    """
    Detect UTF-8, UTF-8-SIG, UTF-16LE/BE (BOM or null-byte heuristic), or CP1252.
    Writes a clean UTF-8 copy into temp_dir if transcoding/BOM-stripping is needed.
    """
    raw = sub_path.read_bytes()
    encoding = "utf-8"
    text: str | None = None

    if raw.startswith(codecs.BOM_UTF16_LE) or raw.startswith(codecs.BOM_UTF16_BE):
        encoding = "utf-16"
        text = raw.decode("utf-16")
    elif raw.startswith(codecs.BOM_UTF8):
        encoding = "utf-8-sig"
        text = raw.decode("utf-8-sig")
    else:
        # Null-byte heuristic for BOM-less UTF-16
        sample = raw[:200]
        if sample and b"\x00" in sample:
            even_nulls = sum(1 for i in range(0, len(sample), 2) if sample[i] == 0)
            odd_nulls = sum(1 for i in range(1, len(sample), 2) if sample[i] == 0)
            if odd_nulls > len(sample) * 0.25:
                encoding = "utf-16-le"
                text = raw.decode("utf-16-le", errors="replace")
            elif even_nulls > len(sample) * 0.25:
                encoding = "utf-16-be"
                text = raw.decode("utf-16-be", errors="replace")

        if text is None:
            try:
                text = raw.decode("utf-8")
                encoding = "utf-8"
                return sub_path, encoding
            except UnicodeDecodeError:
                try:
                    text = raw.decode("cp1252")
                    encoding = "cp1252"
                except UnicodeDecodeError:
                    text = raw.decode("latin-1", errors="replace")
                    encoding = "latin-1"

    out_path = temp_dir / f"sub_{idx}_{sub_path.stem}{sub_path.suffix.lower()}"
    out_path.write_text(text, encoding="utf-8")
    return out_path, encoding


def probe_media(ffprobe_exe: str, video_path: Path) -> MediaInfo:
    cmd = [
        ffprobe_exe,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(video_path),
    ]
    res = subprocess.run(cmd, **subprocess_kwargs(capture_text=True), timeout=15)
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed ({res.returncode}): {res.stderr.strip()}")
    data = json.loads(res.stdout or "{}")
    fmt = data.get("format", {})
    streams = data.get("streams", [])

    duration = 0.0
    try:
        duration = float(fmt.get("duration") or 0.0)
    except (TypeError, ValueError):
        duration = 0.0

    video_stream = None
    audio_streams: list[AudioStreamInfo] = []
    subtitle_streams: list[SubtitleStreamInfo] = []

    a_idx = 0
    s_idx = 0
    for st in streams:
        ctype = st.get("codec_type")
        if ctype == "video" and video_stream is None:
            # Skip attached cover-art pics when picking primary video
            disp = st.get("disposition", {})
            if disp.get("attached_pic"):
                continue
            video_stream = st
        elif ctype == "audio":
            tags = st.get("tags", {}) or {}
            disp = st.get("disposition", {}) or {}
            audio_streams.append(AudioStreamInfo(
                index=int(st.get("index", 0)),
                audio_index=a_idx,
                codec_name=str(st.get("codec_name") or "unknown"),
                profile=str(st.get("profile") or ""),
                channels=int(st.get("channels") or 2),
                channel_layout=str(st.get("channel_layout") or ""),
                language=str(tags.get("language") or "und"),
                title=str(tags.get("title") or ""),
                is_default=bool(disp.get("default", 0)),
            ))
            a_idx += 1
        elif ctype == "subtitle":
            tags = st.get("tags", {}) or {}
            disp = st.get("disposition", {}) or {}
            subtitle_streams.append(SubtitleStreamInfo(
                index=int(st.get("index", 0)),
                sub_index=s_idx,
                codec_name=str(st.get("codec_name") or "unknown"),
                language=str(tags.get("language") or "und"),
                title=str(tags.get("title") or ""),
                is_default=bool(disp.get("default", 0)),
                is_forced=bool(disp.get("forced", 0)),
            ))
            s_idx += 1

    if video_stream is None:
        raise RuntimeError("No video stream found in file.")

    if duration <= 0.0:
        try:
            duration = float(video_stream.get("duration") or 0.0)
        except (TypeError, ValueError):
            duration = 0.0

    pix_fmt = str(video_stream.get("pix_fmt") or "yuv420p")
    bit_depth = 10 if ("10" in pix_fmt or "p010" in pix_fmt) else (12 if "12" in pix_fmt else 8)
    color_trc = str(video_stream.get("color_transfer") or "").lower()
    color_pri = str(video_stream.get("color_primaries") or "").lower()
    color_spc = str(video_stream.get("color_space") or "").lower()
    side_data = video_stream.get("side_data_list") or []
    has_hdr_side = any(
        "mastering display" in str(sd.get("side_data_type", "")).lower()
        or "content light level" in str(sd.get("side_data_type", "")).lower()
        for sd in side_data
    )
    is_hdr = (
        color_trc in {"smpte2084", "arib-std-b67"}
        or color_pri == "bt2020"
        or has_hdr_side
    )

    fps_raw = video_stream.get("avg_frame_rate") or video_stream.get("r_frame_rate") or "24000/1001"
    fps = parse_fps(str(fps_raw))
    if fps <= 1.0 or fps > 240.0:
        fps = parse_fps(str(video_stream.get("r_frame_rate") or "24000/1001"))

    return MediaInfo(
        path=video_path,
        duration=duration,
        video_codec=str(video_stream.get("codec_name") or "unknown"),
        width=int(video_stream.get("width") or 0),
        height=int(video_stream.get("height") or 0),
        fps=fps,
        pix_fmt=pix_fmt,
        color_transfer=color_trc,
        color_primaries=color_pri,
        color_space=color_spc,
        bit_depth=bit_depth,
        is_hdr=is_hdr,
        audio_streams=audio_streams,
        subtitle_streams=subtitle_streams,
    )


def build_cpu_video_filters(
    info: MediaInfo,
    settings: ConversionSettings,
    burn_ass_name: str | None = None,
) -> tuple[str, list[str]]:
    """Build CPU/hybrid -vf filter chain + extra color metadata args."""
    target_w, target_h, needs_resize = compute_target_dimensions(info.width, info.height, settings.scale_mode)
    needs_hdr = info.is_hdr and settings.tonemap_hdr
    filters: list[str] = []
    extra_color_args: list[str] = []

    if needs_resize:
        scale_flag = "bicubic" if settings.preset == "Fast" else "lanczos"
        filters.append(f"scale={target_w}:{target_h}:flags={scale_flag}")

    if needs_hdr:
        tin = info.color_transfer if info.color_transfer in {"smpte2084", "arib-std-b67"} else "smpte2084"
        pin = info.color_primaries if info.color_primaries == "bt2020" else "bt2020"
        min_spc = info.color_space if info.color_space in {"bt2020nc", "bt2020c"} else "bt2020nc"
        filters.extend([
            f"zscale=tin={tin}:pin={pin}:min={min_spc}:t=linear:npl=100",
            "format=gbrpf32le",
            "zscale=p=bt709",
            "tonemap=tonemap=hable:desat=0",
            "zscale=t=bt709:m=bt709:r=tv",
        ])
        extra_color_args = [
            "-colorspace", "bt709",
            "-color_primaries", "bt709",
            "-color_trc", "bt709",
        ]

    if burn_ass_name:
        filters.append(f"subtitles={burn_ass_name}")

    filters.append("format=yuv420p")
    return ",".join(filters), extra_color_args


def _extract_subtitle_to_ass(
    ffmpeg_exe: str,
    src_path: Path,
    stream_spec: str | None,
    ext_sub_path: Path | None,
    dest_ass: Path,
) -> None:
    if ext_sub_path is not None:
        cmd = [ffmpeg_exe, "-y", "-i", str(ext_sub_path), "-c:s", "ass", str(dest_ass)]
    else:
        cmd = [ffmpeg_exe, "-y", "-i", str(src_path), "-map", f"0:{stream_spec}", "-c:s", "ass", str(dest_ass)]
    res = subprocess.run(cmd, **subprocess_kwargs(capture_text=True))
    if res.returncode != 0 or not dest_ass.is_file():
        raise RuntimeError(f"Failed to prepare burn.ass subtitle: {res.stderr[-400:]}")


@dataclass
class StreamPlan:
    extra_inputs: list[str]
    stream_args: list[str]
    needs_strict_minus_2: bool
    has_burn_in: bool
    burn_ass_name: str | None
    pure_copy_other_streams: bool


def build_audio_and_sub_plan(
    ffmpeg_exe: str,
    info: MediaInfo,
    settings: ConversionSettings,
    ext_subs: list[ExternalSubtitleInfo],
    temp_dir: Path,
) -> StreamPlan:
    """
    Determine exact FFmpeg input/map/codec/filter/metadata/disposition arguments
    for audio, subtitles, chapters, and attachments.
    """
    extra_inputs: list[str] = []
    args: list[str] = []
    needs_strict = False
    has_burn_in = False
    burn_ass_name: str | None = None

    # Determine if burning a subtitle is requested & available
    if settings.subtitle_mode == "Burn in":
        burn_target_emb: SubtitleStreamInfo | None = None
        burn_target_ext: ExternalSubtitleInfo | None = None
        sel = settings.burn_source or "auto"
        if sel.startswith("ext:"):
            idx = int(sel.split(":", 1)[1])
            if 0 <= idx < len(ext_subs):
                burn_target_ext = ext_subs[idx]
        elif sel.startswith("emb:"):
            idx = int(sel.split(":", 1)[1])
            for s in info.subtitle_streams:
                if s.sub_index == idx and s.is_text:
                    burn_target_emb = s
                    break
        if burn_target_emb is None and burn_target_ext is None:
            # Auto-pick first external subtitle, else first embedded text subtitle
            if ext_subs:
                burn_target_ext = ext_subs[0]
            else:
                for s in info.subtitle_streams:
                    if s.is_text:
                        burn_target_emb = s
                        break

        if burn_target_ext is not None or burn_target_emb is not None:
            dest_ass = temp_dir / "burn.ass"
            if burn_target_ext is not None:
                utf8_sub, _ = detect_and_convert_subtitle_charset(burn_target_ext.path, temp_dir, idx=999)
                _extract_subtitle_to_ass(ffmpeg_exe, info.path, None, utf8_sub, dest_ass)
            else:
                _extract_subtitle_to_ass(ffmpeg_exe, info.path, f"s:{burn_target_emb.sub_index}", None, dest_ass)
            has_burn_in = True
            burn_ass_name = "burn.ass"

    # Check if we can use the strict `-map 0 -c copy` pure passthrough for non-video streams
    has_mov_text = any(s.codec_name.lower() == "mov_text" for s in info.subtitle_streams)
    any_audio_override_convert = any(
        settings.track_mode_overrides.get(a.audio_index, settings.audio_mode) != "Keep original"
        for a in info.audio_streams
    )
    all_audio_keep = (
        settings.audio_mode == "Keep original"
        and not any_audio_override_convert
        and not settings.upmix_stereo
    )
    if all_audio_keep and not has_mov_text and not ext_subs and not has_burn_in:
        return StreamPlan(
            extra_inputs=[],
            stream_args=["-map", "0", "-c", "copy"],
            needs_strict_minus_2=False,
            has_burn_in=False,
            burn_ass_name=None,
            pure_copy_other_streams=True,
        )

    # Explicit mapping path
    args.extend(["-map", "0:v:0"])

    fmt_spec = AUDIO_FORMATS[settings.audio_format]
    target_codec = fmt_spec["codec"]
    layout_51 = fmt_spec["layout_51"]

    # Map Audio Streams
    out_a = 0
    for a in info.audio_streams:
        mode = settings.track_mode_overrides.get(a.audio_index, settings.audio_mode)
        upmix_this = settings.upmix_stereo and a.channels == 2 and mode != "Keep original"
        # Compatible check: AC3, core DTS, AAC are always compatible; E-AC3 only if target is Dolby Digital Plus
        already_compat = a.is_compatible_iv300 or (a.codec_name.lower() == "eac3" and target_codec == "eac3")

        def _emit_converted(out_idx: int, make_default: bool | None) -> None:
            nonlocal needs_strict
            if a.is_dts_hd:
                # Extract core DTS bitstream without re-encoding
                args.extend([
                    "-map", f"0:a:{a.audio_index}",
                    f"-c:a:{out_idx}", "copy",
                    f"-bsf:a:{out_idx}", "dca_core",
                ])
                if make_default is True:
                    args.extend([f"-disposition:a:{out_idx}", "default"])
                elif make_default is False:
                    args.extend([f"-disposition:a:{out_idx}", "0"])
                return

            if target_codec == "dca":
                needs_strict = True

            out_is_51 = upmix_this or a.channels > 2
            bitrate = (
                fmt_spec["bitrate_51"][settings.audio_bitrate]
                if out_is_51
                else fmt_spec["bitrate_20"][settings.audio_bitrate]
            )

            args.extend([
                "-map", f"0:a:{a.audio_index}",
                f"-c:a:{out_idx}", target_codec,
                f"-b:a:{out_idx}", bitrate,
            ])

            # Audio filter chain (no 'ocl' option used anywhere - FFmpeg 9 safe)
            if upmix_this:
                af = f"aresample,aformat=channel_layouts=stereo,surround,aformat=channel_layouts={layout_51}"
                args.extend([f"-filter:a:{out_idx}", af])
            elif a.channels > 6 or (a.channels not in (1, 2, 6)) or (a.channels == 6 and target_codec == "dca"):
                af = f"aresample,aformat=channel_layouts={layout_51}"
                args.extend([f"-filter:a:{out_idx}", af])

            if a.language and a.language != "und":
                args.extend([f"-metadata:s:a:{out_idx}", f"language={a.language}"])
            if a.title:
                args.extend([f"-metadata:s:a:{out_idx}", f"title={a.title}"])
            if make_default is True:
                args.extend([f"-disposition:a:{out_idx}", "default"])
            elif make_default is False:
                args.extend([f"-disposition:a:{out_idx}", "0"])

        def _emit_copy(out_idx: int, clear_default: bool = False) -> None:
            args.extend(["-map", f"0:a:{a.audio_index}", f"-c:a:{out_idx}", "copy"])
            if clear_default:
                args.extend([f"-disposition:a:{out_idx}", "0"])

        if mode == "Keep original":
            _emit_copy(out_a)
            out_a += 1
        elif mode == "Convert":
            if already_compat and not upmix_this:
                _emit_copy(out_a)
            else:
                _emit_converted(out_a, make_default=None)
            out_a += 1
        elif mode == "Convert and keep the original":
            if already_compat and not upmix_this:
                _emit_copy(out_a)
                out_a += 1
            else:
                # Converted track FIRST and set as default
                _emit_converted(out_a, make_default=True)
                out_a += 1
                # Original track SECOND with default flag cleared
                _emit_copy(out_a, clear_default=True)
                out_a += 1

    # Map Embedded Subtitles (convert mov_text -> srt; copy others)
    out_s = 0
    for s in info.subtitle_streams:
        args.extend(["-map", f"0:s:{s.sub_index}"])
        if s.codec_name.lower() == "mov_text":
            args.extend([f"-c:s:{out_s}", "srt"])
        else:
            args.extend([f"-c:s:{out_s}", "copy"])
        out_s += 1

    # Add External Subtitles (unless subtitle_mode is Burn in without keeping? Keep external subs added when in Keep + Add external!)
    if settings.subtitle_mode == "Keep + Add external":
        for i, ext in enumerate(ext_subs):
            utf8_path, _ = detect_and_convert_subtitle_charset(ext.path, temp_dir, idx=i)
            input_idx = 1 + len(extra_inputs)
            extra_inputs.append(str(utf8_path))
            args.extend(["-map", f"{input_idx}:0"])
            # MKV natively stores srt/ass/vtt; copy works cleanly
            args.extend([f"-c:s:{out_s}", "copy"])
            args.extend([f"-metadata:s:s:{out_s}", f"language={ext.language}"])
            args.extend([f"-metadata:s:s:{out_s}", f"title={ext.title}"])
            if ext.is_forced:
                args.extend([f"-disposition:s:{out_s}", "forced"])
            elif ext.is_sdh:
                args.extend([f"-disposition:s:{out_s}", "hearing_impaired"])
            out_s += 1

    # Preserve attachments (fonts for ASS), chapters, global metadata
    args.extend(["-map", "0:t?", "-c:t", "copy", "-map_chapters", "0", "-map_metadata", "0"])

    return StreamPlan(
        extra_inputs=extra_inputs,
        stream_args=args,
        needs_strict_minus_2=needs_strict,
        has_burn_in=has_burn_in,
        burn_ass_name=burn_ass_name,
        pure_copy_other_streams=False,
    )


def build_pipeline_attempts(
    ffmpeg_exe: str,
    info: MediaInfo,
    settings: ConversionSettings,
    plan: StreamPlan,
    temp_dir: Path,
    out_part_path: Path,
    profile: SystemProfile | None = None,
) -> list[tuple[str, list[str], str | None]]:
    """
    Return ordered list of (pipeline_display_name, cmd, cwd).
    Universally tuned for every laptop & PC (Windows x64/ARM64/x86, macOS, Linux):
      - Caps -filter_threads (2 on <=10 GB RAM) to prevent 4K HDR 32-bit float paging
      - Caps -threads (cpu - 2 on 6+ thread CPUs) to keep UI/audio responsive
      - Caps -extra_hw_frames (3 on <=4 GB VRAM) on full-GPU CUDA/QSV paths
      - Enforces HT-IV300 H.264 High@L4.1/4.2 DPB compliance (-dpb_size 4 on NVENC, -refs 4 on x264)
    """
    prof = profile or SystemProfile(
        cpu_threads=os.cpu_count() or 8, ram_gb=8.0, gpu_name="", gpu_vram_mb=0,
        encode_threads=6, filter_threads=2, extra_hw_frames=3,
    )
    avail_hw = set(prof.available_hw_encoders) if prof.available_hw_encoders else set(detect_available_hw_encoders(ffmpeg_exe))
    level = compute_h264_level(info.fps)
    target_w, target_h, needs_resize = compute_target_dimensions(info.width, info.height, settings.scale_mode)
    needs_hdr = info.is_hdr and settings.tonemap_hdr
    nvenc_preset = NVENC_PRESETS.get(settings.preset, "p4")
    x264_preset = X264_PRESETS.get(settings.preset, "medium")
    mux_queue_size = "2048" if prof.ram_gb > 10.5 else "1024"
    input_queue_size = "1024" if prof.ram_gb > 10.5 else "512"

    cpu_vf, extra_color_args = build_cpu_video_filters(info, settings, plan.burn_ass_name)
    cwd = str(temp_dir) if plan.has_burn_in else None

    def _assemble(
        hwaccel_args: list[str],
        vf_str: str,
        vcodec_args: list[str],
        include_pix_fmt: bool,
        use_filter_threads: bool,
    ) -> list[str]:
        cmd = [ffmpeg_exe, "-y", "-nostdin", "-hide_banner", "-progress", "pipe:1", "-nostats"]
        if use_filter_threads:
            cmd.extend(["-filter_threads", str(prof.filter_threads)])
        cmd.extend(hwaccel_args)
        cmd.extend(["-thread_queue_size", input_queue_size, "-i", str(info.path)])
        for ei in plan.extra_inputs:
            cmd.extend(["-i", ei])
        cmd.extend(plan.stream_args)
        if vf_str:
            cmd.extend(["-vf", vf_str])
        cmd.extend(vcodec_args)
        if include_pix_fmt:
            cmd.extend(["-pix_fmt", "yuv420p"])
        cmd.extend(extra_color_args)
        if plan.needs_strict_minus_2:
            cmd.extend(["-strict", "-2"])
        cmd.extend(["-max_muxing_queue_size", mux_queue_size, "-f", "matroska", str(out_part_path)])
        return cmd

    attempts: list[tuple[str, list[str], str | None]] = []

    if settings.encoder == "NVIDIA NVENC":
        nvenc_base = [
            "-c:v", "h264_nvenc",
            "-preset", nvenc_preset,
            "-rc", "vbr",
            "-cq", str(settings.quality),
            "-b:v", "0",
            "-profile:v", "high",
            "-level:v", level,
            "-bf", "2",
            "-dpb_size", "4",
        ]
        if settings.preset == "Fast":
            nvenc_base.extend(["-multipass", "disabled"])
        elif settings.preset == "Balanced":
            nvenc_base.extend(["-multipass", "disabled", "-rc-lookahead", "8"])
        else:
            nvenc_base.extend(["-multipass", "qres", "-spatial-aq", "1", "-aq-strength", "8", "-rc-lookahead", "16"])

        # 1. GPU FAST PATH (only when no subtitle burn-in and no HDR tone-map)
        if not needs_hdr and not plan.has_burn_in:
            interp = "bilinear" if settings.preset == "Fast" else "lanczos"
            if needs_resize:
                scale_cuda = f"scale_cuda={target_w}:{target_h}:format=nv12:interp_algo={interp}"
            else:
                scale_cuda = f"scale_cuda=format=nv12:interp_algo={interp}"
            attempts.append((
                "GPU FAST PATH",
                _assemble(
                    ["-hwaccel", "cuda", "-hwaccel_output_format", "cuda", "-extra_hw_frames", str(prof.extra_hw_frames)],
                    scale_cuda,
                    nvenc_base,
                    include_pix_fmt=False,  # CRITICAL: no -pix_fmt on full-GPU path
                    use_filter_threads=False,
                ),
                None,
            ))

        # 2. GPU (CUDA decode -> CPU filters -> NVENC)
        attempts.append((
            "GPU",
            _assemble(["-hwaccel", "cuda"], cpu_vf, nvenc_base, include_pix_fmt=True, use_filter_threads=True),
            cwd,
        ))

        # 3. GPU - SW DECODE (CPU decode -> CPU filters -> NVENC)
        attempts.append((
            "GPU - SW DECODE",
            _assemble(["-threads", str(prof.encode_threads)], cpu_vf, nvenc_base, include_pix_fmt=True, use_filter_threads=True),
            cwd,
        ))

        # 3b. Intel QuickSync hardware fallback when compiled into FFmpeg
        if "h264_qsv" in avail_hw:
            qsv_preset = {"Fast": "veryfast", "Balanced": "medium", "Best": "slow"}.get(settings.preset, "medium")
            qsv_base = [
                "-c:v", "h264_qsv",
                "-preset", qsv_preset,
                "-global_quality", str(settings.quality),
                "-look_ahead", "0" if settings.preset == "Fast" else "1",
                "-profile:v", "high",
                "-level:v", level,
                "-bf", "2",
            ]
            if not needs_hdr and not plan.has_burn_in:
                scale_qsv = (
                    f"scale_qsv=w={target_w}:h={target_h}:format=nv12"
                    if needs_resize
                    else "scale_qsv=format=nv12"
                )
                attempts.append((
                    "QSV GPU FAST",
                    _assemble(
                        ["-hwaccel", "qsv", "-hwaccel_output_format", "qsv", "-extra_hw_frames", str(prof.extra_hw_frames)],
                        scale_qsv,
                        qsv_base,
                        include_pix_fmt=False,
                        use_filter_threads=False,
                    ),
                    None,
                ))
            attempts.append((
                "QSV GPU",
                _assemble(["-hwaccel", "qsv"], cpu_vf, qsv_base, include_pix_fmt=True, use_filter_threads=True),
                cwd,
            ))

        # 3c. AMD AMF hardware fallback when compiled into FFmpeg
        if "h264_amf" in avail_hw:
            amf_quality = {"Fast": "speed", "Balanced": "balanced", "Best": "quality"}.get(settings.preset, "balanced")
            amf_base = [
                "-c:v", "h264_amf",
                "-quality", amf_quality,
                "-rc", "cqp",
                "-qp_i", str(settings.quality),
                "-qp_p", str(settings.quality),
                "-profile:v", "high",
                "-level", level.replace(".", ""),
                "-bf", "2",
            ]
            amf_hwaccel = ["-hwaccel", "d3d11va"] if is_windows() else []
            attempts.append((
                "AMF GPU",
                _assemble(amf_hwaccel, cpu_vf, amf_base, include_pix_fmt=True, use_filter_threads=True),
                cwd,
            ))

        # 3d. Windows Media Foundation hardware fallback (ARM64 Snapdragon X / integrated GPUs)
        if is_windows() and "h264_mf" in avail_hw:
            mf_bitrate = "14M" if settings.preset == "Best" else ("10M" if settings.preset == "Balanced" else "7M")
            mf_base = [
                "-c:v", "h264_mf",
                "-rate_control", "vbr",
                "-b:v", mf_bitrate,
                "-maxrate", "20M",
                "-profile:v", "high",
            ]
            attempts.append((
                "MF GPU",
                _assemble([], cpu_vf, mf_base, include_pix_fmt=True, use_filter_threads=True),
                cwd,
            ))

        # 3e. macOS VideoToolbox hardware fallback (Apple Silicon & Intel Macs)
        if sys.platform == "darwin" and "h264_videotoolbox" in avail_hw:
            vt_bitrate = "14M" if settings.preset == "Best" else ("10M" if settings.preset == "Balanced" else "7M")
            vt_base = [
                "-c:v", "h264_videotoolbox",
                "-b:v", vt_bitrate,
                "-maxrate", "20M",
                "-profile:v", "high",
                "-level", level,
            ]
            attempts.append((
                "Apple VideoToolbox",
                _assemble([], cpu_vf, vt_base, include_pix_fmt=True, use_filter_threads=True),
                cwd,
            ))

        # 4. CPU fallback (x264 with crf = quality + 2)
        x264_fallback = [
            "-c:v", "libx264",
            "-preset", x264_preset,
            "-crf", str(min(51, settings.quality + 2)),
            "-threads", str(prof.encode_threads),
            "-profile:v", "high",
            "-level:v", level,
            "-refs", "4",
        ]
        attempts.append((
            "CPU",
            _assemble([], cpu_vf, x264_fallback, include_pix_fmt=True, use_filter_threads=True),
            cwd,
        ))
    else:
        x264_base = [
            "-c:v", "libx264",
            "-preset", x264_preset,
            "-crf", str(settings.quality),
            "-threads", str(prof.encode_threads),
            "-profile:v", "high",
            "-level:v", level,
            "-refs", "4",
        ]
        # 1. GPU decode -> CPU x264
        attempts.append((
            "GPU",
            _assemble(["-hwaccel", "cuda"], cpu_vf, x264_base, include_pix_fmt=True, use_filter_threads=True),
            cwd,
        ))
        # 2. Pure CPU x264
        attempts.append((
            "CPU",
            _assemble([], cpu_vf, x264_base, include_pix_fmt=True, use_filter_threads=True),
            cwd,
        ))

    return attempts


def parse_ffmpeg_progress_kv(
    kv: dict[str, str],
    total_duration: float,
) -> tuple[float | None, str | None, float | None]:
    """Parse an FFmpeg -progress block dict into (percent, speed, out_time_seconds)."""
    out_s: float | None = None
    if "out_time_us" in kv:
        try:
            out_s = max(0.0, int(kv["out_time_us"]) / 1_000_000.0)
        except ValueError:
            pass
    elif "out_time_ms" in kv:
        try:
            out_s = max(0.0, int(kv["out_time_ms"]) / 1_000_000.0)
        except ValueError:
            pass
    elif "out_time" in kv:
        parts = kv["out_time"].split(":")
        if len(parts) == 3:
            try:
                out_s = int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
            except ValueError:
                pass

    pct: float | None = None
    if out_s is not None and total_duration > 0:
        pct = max(0.0, min(99.9, (out_s / total_duration) * 100.0))
    if kv.get("progress") == "end":
        pct = 100.0

    speed = kv.get("speed")
    if speed:
        speed = speed.strip()
        if speed in ("N/A", "0x"):
            speed = None

    return pct, speed, out_s


def ensure_output_parent_tracked(out_path: Path, created_dirs: list[Path]) -> None:
    """Create missing parent directories and record each newly created dir for cleanup."""
    missing: list[Path] = []
    cur = out_path.parent
    while cur and not cur.exists():
        missing.append(cur)
        if cur.parent == cur:
            break
        cur = cur.parent
    for d in reversed(missing):
        d.mkdir(exist_ok=True)
        created_dirs.append(d)


def cleanup_failed_job(part_path: Path | None, created_dirs: list[Path]) -> None:
    """Remove partial output file and any empty directories created for this job."""
    if part_path is not None and part_path.exists():
        try:
            part_path.unlink()
        except OSError:
            pass
    for d in reversed(created_dirs):
        try:
            if d.is_dir() and not any(d.iterdir()):
                d.rmdir()
        except OSError:
            pass


def format_eta(seconds: float) -> str:
    if seconds <= 0 or math.isinf(seconds) or math.isnan(seconds):
        return "--:--"
    sec = int(round(seconds))
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def format_byte_size(num_bytes: int | float) -> str:
    b = max(0.0, float(num_bytes))
    if b >= 1024 ** 3:
        return f"{b / (1024 ** 3):.2f} GB"
    if b >= 1024 ** 2:
        return f"{b / (1024 ** 2):.1f} MB"
    if b >= 1024:
        return f"{round(b / 1024)} KB"
    return f"{int(round(b))} B"


def estimate_output_size_bytes(info: MediaInfo | None, settings: ConversionSettings) -> int:
    """Estimate converted H.264 + audio output size in bytes for queue planning."""
    if info is None or info.duration <= 0:
        return 0
    src_w = max(2, info.width or 1920)
    src_h = max(2, info.height or 1080)
    if settings.scale_mode == "Max 1080p" and src_w <= 1920 and src_h <= 1080:
        out_w, out_h = src_w, src_h
    else:
        scale = min(1920.0 / src_w, 1080.0 / src_h)
        out_w = max(2, min(1920, int(round(src_w * scale))))
        out_h = max(2, min(1080, int(round(src_h * scale))))
    pixels = max(640 * 360, out_w * out_h)
    pixel_ratio = pixels / (1920.0 * 1080.0)
    fps = max(23.976, min(120.0, float(info.fps or 24.0)))
    fps_factor = 1.0 + ((fps / 24.0) - 1.0) * 0.48
    cq = max(14, min(30, int(settings.quality)))
    cq_delta = (20 - cq) / 6.0
    preset_factor = {"Fast": 1.15, "Balanced": 1.0, "Best": 0.94}.get(settings.preset, 1.0)
    video_bps = max(1_200_000.0, min(28_000_000.0, 5_800_000.0 * pixel_ratio * fps_factor * preset_factor * (2.0 ** (cq_delta * 0.55))))

    if settings.audio_mode == "Keep original":
        audio_bps = 448_000.0
    else:
        is_max = settings.audio_bitrate == "Maximum"
        if settings.audio_format == "DTS":
            audio_bps = 1_509_000.0 if is_max else 768_000.0
        elif settings.audio_format == "Dolby Digital Plus":
            audio_bps = 640_000.0 if is_max else 384_000.0
        else:
            audio_bps = 640_000.0 if is_max else 448_000.0
        if settings.audio_mode == "Convert and keep the original":
            audio_bps += 384_000.0
    total_bytes = ((video_bps + audio_bps) / 8.0) * float(info.duration) * 1.03
    return max(0, int(round(total_bytes)))


# ---------------------------------------------------------------------------
# Conversion Worker
# ---------------------------------------------------------------------------

class ConversionCancelled(Exception):
    pass


def convert_single_file(
    ffmpeg_exe: str,
    ffprobe_exe: str,
    item: QueueItem,
    settings: ConversionSettings,
    stop_event: threading.Event,
    log_cb,
    progress_cb,
    process_holder: dict | None = None,
    profile: SystemProfile | None = None,
    skip_gpu_attempts: bool = False,
) -> tuple[str, Path | None]:
    """
    Convert one QueueItem end-to-end with fallback chain and atomic .part rename.
    Returns (final_status, output_path).
    """
    src_path = item.path
    if not src_path.is_file():
        return "Error: Source missing", None

    info = item.info or probe_media(ffprobe_exe, src_path)
    item.info = info

    if not info.is_hevc:
        log_cb(f"[SKIP] {src_path.name} — video codec is {info.video_codec.upper()}, not HEVC.")
        return f"Skipped ({info.video_codec.upper()})", None

    out_path = compute_output_path(src_path, settings.save_to_dir, settings.plex_layout)
    item.output_path = out_path

    if out_path.exists():
        log_cb(f"[SKIP] {src_path.name} — output already exists: {out_path}")
        return "Skipped (Exists)", out_path

    ext_subs = item.external_subs or find_external_subtitles(src_path)
    item.external_subs = ext_subs

    created_dirs: list[Path] = []
    part_path = out_path.with_name(out_path.name + ".part")

    try:
        ensure_output_parent_tracked(out_path, created_dirs)
        if part_path.exists():
            part_path.unlink()

        with tempfile.TemporaryDirectory(prefix="iv300_") as tmp_str:
            temp_dir = Path(tmp_str)
            plan = build_audio_and_sub_plan(ffmpeg_exe, info, settings, ext_subs, temp_dir)
            attempts = build_pipeline_attempts(ffmpeg_exe, info, settings, plan, temp_dir, part_path, profile=profile)
            if skip_gpu_attempts:
                cpu_only = [a for a in attempts if a[0] == "CPU"]
                if cpu_only:
                    attempts = cpu_only

            last_err = ""
            for idx, (pipeline_name, cmd, cwd) in enumerate(attempts):
                if stop_event.is_set():
                    raise ConversionCancelled()

                if part_path.exists():
                    try:
                        part_path.unlink()
                    except OSError:
                        pass

                item.pipeline = pipeline_name
                log_cb(f"[TRY] {src_path.name} via {pipeline_name}")
                log_cb(f"      CMD: {' '.join(cmd)}")
                progress_cb(0.0, "", pipeline_name)

                kw = subprocess_kwargs(capture_text=True, low_priority=True)
                if cwd:
                    kw["cwd"] = cwd

                with subprocess.Popen(cmd, **kw) as proc:
                    if process_holder is not None:
                        process_holder["proc"] = proc

                    stderr_lines: deque[str] = deque(maxlen=60)

                    def _drain_stderr():
                        assert proc.stderr is not None
                        for line in proc.stderr:
                            stderr_lines.append(line.rstrip("\r\n"))

                    t_err = threading.Thread(target=_drain_stderr, daemon=True)
                    t_err.start()

                    kv_buf: dict[str, str] = {}
                    assert proc.stdout is not None
                    while True:
                        if stop_event.is_set():
                            try:
                                proc.terminate()
                            except Exception:
                                pass
                            break
                        line = proc.stdout.readline()
                        if not line:
                            break
                        line = line.strip()
                        if "=" in line:
                            k, v = line.split("=", 1)
                            kv_buf[k] = v
                            if k == "progress":
                                pct, spd, _ = parse_ffmpeg_progress_kv(kv_buf, info.duration)
                                progress_cb(pct, spd or "", pipeline_name)
                                kv_buf.clear()

                    try:
                        ret = proc.wait(timeout=4.0 if stop_event.is_set() else None)
                    except subprocess.TimeoutExpired:
                        try:
                            proc.kill()
                        except Exception:
                            pass
                        ret = proc.wait()
                    t_err.join(timeout=2.0)
                    if process_holder is not None:
                        process_holder["proc"] = None

                if stop_event.is_set():
                    raise ConversionCancelled()

                if ret == 0 and part_path.is_file() and part_path.stat().st_size > 0:
                    os.replace(part_path, out_path)
                    log_cb(f"[DONE] {src_path.name} -> {out_path} ({pipeline_name})")
                    progress_cb(100.0, "", pipeline_name)
                    return "Done", out_path

                tail = "\n".join(list(stderr_lines)[-8:])
                last_err = tail or f"FFmpeg exited with code {ret}"
                log_cb(f"[FALLBACK] {pipeline_name} failed (exit {ret})." + (
                    " Trying next pipeline..." if idx + 1 < len(attempts) else ""
                ))
                if tail:
                    log_cb(f"           {tail.splitlines()[-1]}")

            raise RuntimeError(f"All pipelines failed. Last error:\n{last_err}")

    except ConversionCancelled:
        cleanup_failed_job(part_path, created_dirs)
        log_cb(f"[STOPPED] Cleaned up partial output for {src_path.name}")
        return "Stopped", None
    except Exception as exc:
        cleanup_failed_job(part_path, created_dirs)
        log_cb(f"[ERROR] {src_path.name}: {exc}")
        return "Error", None


# ---------------------------------------------------------------------------
# Custom Black Sony PS3 XMB Crystalline Canvas Widgets
# NOTE: Uses only create_polygon / create_oval / create_text so headless
# tkinter stubs work cleanly alongside full Windows Tk.
# ---------------------------------------------------------------------------

def _rect_points(x1: float, y1: float, x2: float, y2: float) -> list[float]:
    return [x1, y1, x2, y1, x2, y2, x1, y2]


def _chamfer_rect_points(x1: float, y1: float, x2: float, y2: float, c: float = 3.0) -> list[float]:
    c = max(0.0, min(c, (x2 - x1) / 3.0, (y2 - y1) / 3.0))
    if c <= 0.5:
        return _rect_points(x1, y1, x2, y2)
    return [
        x1 + c, y1,
        x2 - c, y1,
        x2, y1 + c,
        x2, y2 - c,
        x2 - c, y2,
        x1 + c, y2,
        x1, y2 - c,
        x1, y1 + c,
    ]


def _diamond_points(cx: float, cy: float, r: float) -> list[float]:
    return [cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy]


def _star4_points(cx: float, cy: float, r_outer: float) -> list[float]:
    r_inner = r_outer * 0.24
    return [
        cx, cy - r_outer,
        cx + r_inner, cy - r_inner,
        cx + r_outer, cy,
        cx + r_inner, cy + r_inner,
        cx, cy + r_outer,
        cx - r_inner, cy + r_inner,
        cx - r_outer, cy,
        cx - r_inner, cy - r_inner,
    ]


def _draw_crystal_facets(canvas, w: float, h: float, dense: bool = False) -> None:
    """Paint soft layered black obsidian crystal planes and delicate 4-pt star glints."""
    # Gentle low-contrast obsidian quartz planes matching CrystalBackdrop.tsx without cutting text
    shards = [
        ([0, 0, w * 0.28, 0, w * 0.14, h, 0, h], "#030407"),
        ([w * 0.66, 0, w, 0, w, h, w * 0.80, h], "#04060A"),
    ]
    if dense:
        shards.append(([w * 0.42, 0, w * 0.72, 0, w * 0.56, h, w * 0.30, h], "#030408"))
    for pts, fill_c in shards:
        canvas.create_polygon(pts, fill=fill_c, outline="")

    sparkles = [
        (w * 0.06, h * 0.24, 3.0, "#4B5466"),
        (w * 0.94, h * 0.24, 3.4, "#8D97A8"),
    ]
    if dense:
        sparkles.extend([
            (w * 0.14, h * 0.78, 2.8, "#3F4859"),
            (w * 0.86, h * 0.76, 3.2, "#6E798E"),
        ])
    for sx, sy, sr, col in sparkles:
        canvas.create_polygon(_star4_points(sx, sy, sr), fill=col, outline="")


def _xmb_wave_ribbon(
    canvas,
    w: float,
    y_center: float,
    amp: float,
    thickness: float,
    phase: float = 0.0,
    fill: str = "",
    tags: str | None = None,
) -> None:
    """Render a smooth PS3 XMB silk wave ribbon polygon across width w."""
    steps = 18
    inv_steps = 1.0 / steps
    pi = math.pi
    k1 = pi * 2.1
    k2 = pi * 1.1
    k3 = pi * 1.6
    p07 = phase * 0.7
    amp45 = amp * 0.45
    top_pts: list[float] = []
    bot_pairs: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i * inv_steps
        x = t * w
        y_off = math.sin(t * k1 + phase) * amp + math.cos(t * k2 - phase) * amp45
        half_t = thickness * (0.55 + 0.45 * math.sin(t * k3 + p07)) * 0.5
        yc = y_center + y_off
        top_pts.extend((x, yc - half_t))
        bot_pairs.append((x, yc + half_t))
    for bx, by in reversed(bot_pairs):
        top_pts.extend((bx, by))
    kw: dict = {"fill": fill or PALETTE["wave_mid"], "outline": "", "smooth": True}
    if tags:
        kw["tags"] = tags
    canvas.create_polygon(top_pts, **kw)


def _draw_piano_gloss(canvas, x1: float, y1: float, x2: float, y2: float) -> None:
    """Paint smoked obsidian piano-black gloss and top chrome specular rim."""
    h = max(4.0, y2 - y1)
    y_20 = y1 + h * 0.20
    y_55 = y1 + h * 0.55
    canvas.create_polygon(_rect_points(x1, y1, x2, y_20), fill=PALETTE["gloss_top"], outline="")
    canvas.create_polygon(_rect_points(x1, y_20, x2, y_55), fill=PALETTE["panel_bg"], outline="")
    canvas.create_polygon(_rect_points(x1, y_55, x2, y2), fill=PALETTE["gloss_bottom"], outline="")
    canvas.create_polygon(_rect_points(x1 + 1, y1, x2 - 1, y1 + 1), fill=PALETTE["silver_edge"], outline="")


def _tracked_caps(text: str) -> str:
    """Crisp tracked ALL-CAPS formatting."""
    return text.upper()


# ---------------------------------------------------------------------------
# Embedded PS5 UI Sound Effects Engine (22.05 kHz Normalized PCM WAV)
# ---------------------------------------------------------------------------
_PS5_SFX_ZLIB_B64: dict[str, str] = {
    'nav': (
        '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'
        'H0d+3hh+Kfptwuq0Jzm9SgqNbWk99U6bHIfJLsRjg1djnzyfI2Avrdc/7pUu+Y4n7Y/qOd1lrVndRK1Sb1Tf0Yy0WqOL1ve3d3PcCb29'
        '6O7gedyzh6eHR6zrWic/e6LjVKvIKuOSkm25J9LVP8f/0EU8+7IxrNeHAe/Pv+/50f6zX3hC1Pr4sJT22akFN8u9xS5cA3Ub3TG7Fo7/'
        'OHd3rXQ96RriIjulGE7a/26bqntqJWoOqbepiMpNdVuVpt6vfWXdV59vd8pQ33k4kJnh3t7jnHs/twYuTo717JZbe6lc6GzTkdLYPPfM'
        'A0kFscbI2G/Fn60+DQqLDFvzufM3j8jnP1r83J/eJbdOSVejD9mrHGf90M7RaZdrkIfomeAV5+XrFY4pnuyS6Khz6GJ7V3fd6qPmEnIv'
        'Vk1U99KEaP+wbmXjaetmb2PY6HjNaYZzDyCjDKcdru9rdVm5lpaZlRU9i/bl2GeUJy2M3xSzJHL094HhPcOnft8euT9mYXxpkjJjfo6m'
        '6En5UnMa+amYpp1tc8rOYLjvuM9pq1Oi412DlUOe7Vebt9Z3tdHqgaq6ysWKNoqVijbKDaq6mnpW03SnwUcJDhsdNzt1cu7iPN9J7Zhh'
        'r7CdiJnvxTNpQNX2krS8MVmBqXcS5diK6MLIqgh1pCZKG6ONy0nckfom6+/85aV7jfvZYMUmbX19B4ddTszlgNsI9zXub91Gu+537omu'
        'l+q76PZrg9WTlEbBXnjM5/G3hWzFaFV9jY+Vt66xPtN2qP0SB8EQ7VBsH2Qn2SRZOagz+X5ssWla+Y6ir7mNs/zTriR9THgYtza2dez3'
        '2KD4DYlnk/ukL8uumV9SnFXx1nyM8IpK9Q7rgfpVdmb7Zw5fHNo5GOw32D63OWA9TjtSPUN5VZjFH+XacKM4Ne8nXFNsV23T3LR6p4vT'
        'n7LzdBAdlhm6GAY4xNit1i+3zlU/FrqTheYVFYuK7+c1yLZLv5b8IvF+/IK4fnFc/MYEu6QmqbUyt+aMKZxctsF4QN7Oe6q9rS/oL9mn'
        'GBY69XNe4Mw5/3LsZZhu3842VLfRqpemnmqowkNQ80e4k5wTX8V3UCQoT6t3a3tZ29ps1G+ydbKrZbfFNki/TJerjVcFCe2JIB6qtC79'
        'UpCZ0zqLpK9JOZC05Kf255yfW5OmpWjSu2SV5OQUtCo9UplnDiQuwj+ql9pOut/0uIddb7ufth/1bW3WWu/XTkfN7wpu/AdaSXaS7UQi'
        '72gRN1/wV1J1meaa1ShdlM1bfU3bmraH9INt7lj/od2rai+sIf+IO6sGlvkVDcq7mP1XhiatSYpv8tekMcn3U96nTcx8+mth/uriF+Xd'
        'Tcflt9xdZXttZ90l1DHc/rjDJYc+DjPt7e0W6s/ojlhN0KxSHVKU8ZewnwTRGnQudcd+M1qIVoxVMWwZJ62OWNvqauo+WSdaDdCOVscp'
        'OP4tGyK+rXIsX1DcssAtd1i2b+aa9IVpirQuaXXTr2fcy+qVMzD/bdHwsqZVgviEdeFDlLM0l6x2I5OZ+gP61vq5Ns11V6yyNXq1p7K/'
        '8IQbTweRe2wR28/8kH9tbgvPK7YpA9UHNO+0EVZzrc9aL7d+brVdy9SRyoHCfNpTpubTlQ3LYoq+53vkhmOHyMiYmLEhY2xmXFbSr7l5'
        'WwpNJbsrxprayhKdrrimXm+VoDuvr7K9b5dld9GuyPaHfrjNBeswbZo6WemgmMaX0pfEhlxgp1gFu0yO0i9cI+G4Qquqox6gaaDdqz2H'
        'jW6cRlJ1UiqFAzRPLjH7GDtWzC39VRRdUJy3JvdezoCcCTn1c4fmmfO9ijaU9ClvV9XNHCxPpV2FVGUX7EtXrG/qhtuMBq//oeti/Uvb'
        'TbNXFaewFxZwjagNac2+yY9kSd7OJpHp9CyXw9dULFGuUk1We2o2adZo2mh2qKfi90uAkjEsVPQz7akUyw6W7Cp6VNA/f24eyTPkPc8r'
        'yN9b+La4dZlzpdpkkJyIgY9UDFJv1863jtRF2MzVb9b31q+zWaarbX1Cm6v+TbVVkcQv4PyoQNqxV/Jm+ZZcn8WxCGKkXvxE4bTiMLZb'
        'vTpYXUd9W/VRuVmRyZfTT2ydRM0XqkZXBJT1KnlXtKnwUcGkgjUFQqGmaEKxT2m78pWV+cY1ojM7QtVCXaUjFCRfe9eqtnVr6yQrGysb'
        '7T11K9VmRTzfmbtJhrEgebaULYaJP7FfO6ICHGlBR3Ab+H+EI4pRyhxlK5W96pmySpEoTONv0RfsnDTdXM/oWFlS5lG6rji4aGBhXMGP'
        'gt6FA4tuFe8ofVvuW/XZtFSyJSc5B0WwqrEmRutrXWG9SLdAV1u30HqqlYf2jtpGNVzxgffnrpIxbKS8TbKXvokmcbRkJZfLXiSYruVC'
        '+SjwzxTlR2W0cqcyR1EpPORdue6kr9xQNBrLK4WKxmVhJaeLPxcNLhpedKtoQfGZEv+ysnLHqqGmBHESC6e/CbOUA9UFmiZWjtaHrE9b'
        '/259xGqN1k7zl+qW4itfSZuQI3IzqbW40lzXXNO80mwrJovhUpHsQ/rTrdxz/qEwX8Ep2yhrKu8oCoVEfiWXRpqzudIO82XEb1ZxqWx9'
        '6d6SquLs4m4lhtLpZUIFrWpk2iKmy0F0L39JcUY1RfNVa7R6Ze2uc9JdsS61itdu0pSqhigvCiK3nHLkvLxdOiyWmI+bj5i/mZeJ3aXB'
        '8m72klRSF95GCBP6KXYo1ipqK/YJJ/j1nIFuYvGSpzjflFz1d+XAilXlqWWHyq6Vqcovlx+reFXZxJhoOiNulreTZVxPQaHconqkvqXp'
        'pT2j3aRtpT2qOauerapQrBTecy50A9PIn8VPZm/zTdN502dTS3Ocebs4URoq92C/of9W3EduCH+VD+P/4Tvwx7ko+pXcYevloYhfakoy'
        'vqkqrmxWGVpxsSK+Ynhl/aohxtumzmKhdIK1p5ncYOGSIlOZobqkbqqZoZmkYerx6iWqecouClvhLbeV9idNWX15oLRTLDMfMP9hnm6+'
        'YW4M/N2Uzsub2CjSln6l/bhLXAL3grvAteZO0kLCEQ1jkihyor95tanYeM643XjGmGjsbko07TJPEmdKf8sPGKVduCX8ZmGz4g9lqrKZ'
        'aqJqsEoEfn4oFAqZf8/toc1IqXxXuit+MTc0h5vOmq6ZkkzdzK/MvcRMMUQKkkvle6wvSSTd6R56jW6lg+kvMoG8Yt5srPyPlC42FteZ'
        'S00LTR6mcqNgmmwqNX00h4oZkisbTnbQW1wUf104pGisvKzMU5qUn5RTEFujaCT48L6cPfUgDTFvB6VMcZhYYL6D7A+Zf5iHiSXifmm6'
        '3IGJ7CmZTDNoJ245t5VbyXXmkuhU+ppYk35spfwc+a8SrcU35lvmT2Yi9sPU9pfKpSPyDNaeeFEz/c5t5xsIVwWj4K7QK+KF6UIe34lf'
        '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'
    ),
    'select': (
        'eNosfAVclOn3/fPGBDDA0D0MQ4eN3d0d2O2q6yprsHbrKmL7dV111VVXXWXttbtdE5ESkO4cYJh663/g/9v3Qwwz8zzPvffcc859wR0z'
        'eMCAd7MJiek9of8Pi1do1YQQCpduAiH9/iGEJmoyd9aKWefxmqb/JEmUBImTLJJJMkh1Uq1UJZVJhbjK8H0jnlORANKBDCLjySyynGwn'
        'R8kV8oaUEprSUB2pgbhaUSqqlnwlN/FsDOmJV4cROUmWTkkLpSipSDwqThajRFvRLFgFtRghRot98JPl4j7xtHhdzBK10lopWQoh8aSe'
        'TKGuUQWUkm5Fj6eX0zvpv+kPdA5dRRtoPb5bT3vRT6mVVCj1L/YxSh+k09IIKUtcKCrF60Iv4R4/grfhc7n/uPdcMSfjNXwHfhy/k7/F'
        'v+Lz+U7CZ2Gl6CCdk2JIKKWn1tKf6GBmN1PHdGXXsB/YYNkK2XnZbdld2TFZT9m/rAu7hkmh3egYKpF4k0NSFc4+VdjPP+KyrIKlq+Wk'
        'OdJcYco2Saau5k3ml2Yvy05Lo2WM9YV1CfcDv11IFFMkB2oefYN5zf4u6yFPly9RNChmKh8pXW3m2Zy1eWZz0aabTbzyuuKN/IVsN9uR'
        'MVB5pF6qF58Iq/genI+1zPw/U1+jtrGP4VxDrwbvhuiGjQ1lDdMMesOJxvFGP5PC3N5y37qE7yZ6EpFqYNJl2xSVSldbbzu1qkb1r/08'
        'B4vDD47nHe867nS0OOjtt6uMthNsjij+kf3OnKTypH7iQf6Mdbd5j/GU4U79d71f7V/Vf1Q5Vxkrw6v2VYVXC9WOtYP0O+te1HcweBtj'
        'zRR3RGhJBJqTZSlj7GbZBzq+UXdznu0ywNXZLdttpftD9xvuY903uvm69nOOVBfZz7G7o3SR/83EUUMkhfCPNcasNJ5r6FJnqbGpXlrZ'
        'tmJ+eevyjeW+FW8rNlcur7qG3cbpT9RNaLjduM08lYsSdVR/domij22CaoEDpf7FqdA52nW822j3cI8Uj9Ge8z3feSx1P+162Xm3WuYQ'
        'ZddPeV62ghlJvRFl/GjLJSMxdKgbX/O08kF5r7IepXdK7pVElX4pPVp2qjyzokXVseretRPrlIZQ0y/WLGEh5Se7rPxg95PDJfUJ5wGu'
        'iW5V7i08h3u5eK/xvu193tvitcFzqPsrlyFOjx0+2F1VpsrmMMHUK9GeD7b0Nv7YcFD/sFpXqcc+oSVvihuKZ5Z8L1lTur7sTbm5gq/s'
        'XO1R+6wuzWA0BXDHxfX0dPlZm3DVaIdf1HucJ7qmuQ33SPYc433GZ53vK9+ffef63Pe65NHJbYPzBsflqhM2Nool7B9UgjiBM5umGe7o'
        'g6tzypnSK0VcgWPBu3xr/oyCioLkQsfivSW2ZSfKr1TeqBlQH2kMt0aJ8+gX8tO2T+3HqLc4H3Xd7t7R84qX5N3ad6ZflGaE5pxfa99W'
        '3jUei90OOf/s2F210sZT8Zh1osMkL97OUtS4pr665nxladmFEpdipujnwv6FvxZWFu4ualdcXfylRF32sbx9VZvac/VrjZusj8Qq+ps8'
        '1vak/UR1vnOM230PD+8BvoM0Bv+xAX11J3X1AXO00ZqPPqFeru43ncc4qlVm5VdZe1onplrWNobUfajaV/awaGu+Lvfq98Lsddkbsquz'
        'K7+PzK3I+61gd1Hr0uSKgNrTDX3NGmE4vUzRTtVKvdpllruf1wafdX7d/K9raZ0i8K/AbYEndXrtAw3nk+K51q3SaZ6D2o5WCqyVeiDO'
        '5pJM0Ybf9XbVd8pTS1YU7Szomh+fNz9vcd7avE95G/M3FfxVWFm0rsRa1ruK0n9suGFK5QaT2+wT5VDVCsdbzsS9lZfC96pGHhAaaB+8'
        'LUQbei/kTLBXUGfdO/9bvpRXlNv/nMrsH9k0skXSJeuBxiX6dpWNxf3zJ39vl3km/XLqwpTPX61fb6YYUu+n+2Sqvl/Jqy76WG5Tu9HQ'
        'yqojgizB7i/1LLenXpf9DNq7gaZgU+j88KiILhGZ4Wz48dBfgs/r9vh38T3jed11mbqFqlHxgTkn9eFuG1fVr6g5UcGU3i68m6fLkbJ+'
        'yBz97ZcMm4zADPtvv2R2yx6UY8hrVVRXWlZZXas0bDD/IMyj+yiS7eaqK1xneY3yO6SdFvgq+Floj3BVxIAI54jl4XPD7oUsCToS0FIT'
        '6v3cLVd92i5SvoPYcdcbF+j7Vm4oCSxomTM3Mzmt7Gvul21JXz9//fwk6UnyoVS3b6rvi/OXlORV9qs7YvzOjaSK5XtUnJPa45aPrbYk'
        'kAptHT4pIhPX0oiN4ZZQnxD7oKSAbv5+vnGeI1yrHcfbLZOvpLbwGabtDcdqDZV7ysYVLy94mdvl+9fMtIyY9IS0RWk+6SsylmV6fh+Z'
        'l18YX9q10qVW3hBsmsy9k3ayG232O8S5yDyH+Nb4m3W9g5+EnAvVhrUNU4VdDzWFVAdPCmqlG+//wmewxzDnAtUyRTY1k/cwTa2vrX5V'
        '/qD4TP7174rMf9PSv275Uvv5z8/rkuKTo1PfZrDf3+VfLfm7cos+pnGy9ZTUSvbWdq6add/gc1T7PYgJ847oHnkqMizSHD4sbGfI66AK'
        'XbJ2gmaiT6bHRxc3xzKbiWyReMXi3ditLq26qGJBWesSj6Ls/AO5Q773yNr5bUvGvIzIb3WZE79fzGtfxJWeq/SpnV2/vvFfs4Y3SN3Z'
        'UqXe3tsl0vOOb5w2JnBM8JqQhpDUkGUhpuC9wfbBC4I6Bx4IqNFs8CEeb5zMdpWyJMnOmmPopO9ddaCsRXFm/saclllp6a9SWievSTJ9'
        'vp70Irko1SYzM6ey0LdcVvOgvoXpTy6MmFhn2zWOGrcb3kR7MEgZNitifeThyMsRuvCQ0PDggdjjhf97v+k+XT03u352TLB9zRrFZZZ9'
        'hh/0xqqxFbPL3pe0Ku5b6JB/PWdy9pjM5xltMk5mjMhszJ6RN7CoS1lo1d3a6vpzjaPNgVycuJOOUnRW7XXKc7/uk+yfoXsYdCz43+DZ'
        'wY+DOgYlBT5FFw8MDNTptJJvnudll5f2IxRWYsN9aJxet7N6YEV06dCi0PwX370y16fFfe32pVvSzqS2yQNT//x2J8dS6F6eVz2sfo5x'
        'jLWTuJbupLiiOuC8y1OjMepKQ3aEZ0c8iDgUfjP0fnByYE/dfe0k/1Iw4H2vru6XnbqrpstHkk1W98bdYIjtFell40pvFpcWfsqfl1uY'
        '/UPm7xmX0g3pZ77NzWbzAouWlf1eNVE/oOFi4wdTpFUrHCL/sNttvjtsdb3iVesXGdA5cGDQ9KCCQJfAhbquukm6K7o/dGrdOW1LzSrv'
        'KW5jHN8r+9IRfIqxS/3cmoGVp8ocS+wK9+V+znLLeJcSkrwqaXJS5RdDyvBvc3KeFopl2dUr6icZb1sihBKySnbYNlKtdP/o4x7wa3BC'
        'mD68KPxNmEcoFfxBZxuw3j9Ws84vwpfzuu2+w3mR/QFFf8pkHdx4Rd+3+nVFTdm+0oklXJFT4eG8F9/Ds3y+SemOGQu+2WVn5/5U1Lp8'
        'XfWwuhhDhTHAMog7JJwjZ9g9NiaHOMSk0qwPOB+4Kmhg0CzUZmRAmvapNk9bok3TVgAXbt4qN0fHC0oDdYzLaYyo21Z9tCKs7Hzx84I9'
        'uVzWtIwXKVe/fPm897PPl6iUXzIefV9W2Kn8WI17Q5FxsvWrcJSqREdNVA93X+dL66aGjAq/HHE9Ymb4qNDfguoDHvhP1sz0G+MreDt5'
        'zXDf4rzY/meFkiq2zmv8qF9ezVaeKj9d9qx0d8nroq4Fw3OHZL/+NjIjLz0vwyfrTs6SwrCyhCo/vWvD3cYiU7LlDNdP7E8vUdjYb3D+'
        'x+MXdJRHoCkwNjBOtycgRztDq9G21l7V9gzI0BZo2vjMcq9UZ9gGsD8Ls0xZ9ftrbaqXV1wsrS6SF7zPeZO5MO1R8m9JkUmTv5z9Gp7e'
        'OtupoLbUWJWvH2V4berDPRLn01/kU1Tvncd6Kf03BX4L8QzPCyfhuSFtgqwB87UD/LtpooE9zjvTc6BbgJq3eck8EYLNtg3VNe2qblYk'
        'l+eXTS0dVWxfuCjv+PcvmQczUtLTMiZkfc7JLggpPV35qnZAw5HG5aZgyyruuriQ/k9usNvmFOtx2ne19qUuM9Aj6FjgLl2LAA3qM0eb'
        'on2pfeR/0y/X+657L6eXtnnMWWGR2djgpc+p6lHRpcyrZHjhqdzdWZnp9SkNyV+/2CSHpTAZvt8XFfxc6lN1VZ9iWGFewa0W29FuijTV'
        'V+fdnq4ax0CX0D3h7hGa8EGhk4PnB44PWO1v9FP5zfSlfKZ5rnT9x3GR7Tv2qnjePK7h19ru1cmVCRWDyrnS1JL2xQ8LTuU+yXbMup25'
        'Kavt98TcHwudy45VjdEX1ysbI00zLeu4jcJQsoqtt3nsWOTa36vW11XrpVupWxvQWpvgv9b/qP92/xn+8f6n/M9qyn3iPHyd96ly5bZU'
        'L05jHFX/b+3+6qDKudCOzgWq3E1ZFekhqd++TkqZlDb326DvOfnVJTWVbfSXG/423rB0EHypubK2tn85XnXb4rNRGxA0MeSn0B9Dh4WM'
        'DqoIyPQfoInyi/b94i15JrjPdQl2zLOpZfKFeeb3DYyeVJdVnC3PLYsqqythiu8XxOZtzdF9/yn7Sfb0nN75TsW9yvtW5+tVhk9GO0u5'
        '9QL/TTRSjbJ42zGOrq6/ef7qO8efDugdcFdb46/1j9Ok+/3it8QvwU/nd8vH3quP2w31Abv/ZJlSb+vaxld1dTVxVaTiUKlLcRx6alC2'
        '17draWdT3dPupk/NVOdcKvivNLMqrO6Wwc+8m3OXXtL75Sq7XmrivsSnxj82MDd4UOiW0CUhq4JG6uZr0zW/+Jl8xnjv8pzj/pPLBMeW'
        'tjtZvfjJEtLoX/eyenmld0V0+Yiy9JKGotDCRfkluftyTn+v/H44d3dBYMnN8t7Vhfr5hvWmgxYb7hnfRzpD95AT2wCH086zPLb58H4d'
        '/N/4y7XO2qX+ozSb/Kb7EU0HzQi/kz4/e/3rzjlX2BcqDFQWf9v83uBS97haXWktO1dysDAjt0f23m/n01enkbSTaVLGl+wd+V4l0yo2'
        '1XypjzRRmATiqfcytV2uWu1e6D3ff29gdciesAlhutAbwTFB13QntBGaHr4fvdt7vXR3dznoYLDpKZOTEdbLhn76KZg0vpR3K0ss2V38'
        'W9HAwsH5nXJffX/2PT1nUV77gqdFE8p2VK3RJzYYG4PN16ythRHSNMqFVSmzVQ+cTrnd8Bzns8bPrBnm/1XTTxOtuayhgbpcP1e/Qb6F'
        '3sTzs0u5QwE8n17aZU1ofFLnWPuhii9fUXKlYEbukuzP3zqmr02NTj2Z1vlbl+y2uUzhx1K36uK65MbhFg2Yb5g8yfYHxwRXD+9D/hmB'
        'gSFOoV1Ci0M8QqYEBeqq/KM193zPex/0YF3/UMfY37IpZEdL9y1s4+S6JTUvKx+Vi2XGstyyU6UTit0KP+QvzP89/4/8KQUj4Zb7VGRW'
        'ldf8ULfIEG8qt4zjdvIHxHfUH7JDNmfsS50i3LO8nHw/+pb6DvJz1oiaWf5T/N39jZrTQEY/n0merm5jnHJUrRU1xIPbbmzbMETfuzqi'
        'IqLUvuhi3qvshoxJaUdSF6YVpe//lprlkDulcFyZf/X1urXGndxoMp0tVpyw+0U92L2tb1DArqDEEFlYpzDHUEvQbR2vTfTXaW76tPFc'
        '7hrt1MYh0fZ/cpZeIzhathte1J6v9C4/UTatvKB8Tvm4Ms9Sn5J1xV2LpxafLjGWXap8W92+9qNejioVYQqN5tsKGrG11JckU1vYrcpW'
        '9gucurmud2vprvaY5HnMy+J9ynexJsf/gFalXatx8Pvs0917uMcdZ4PqqvwAKbXebxxQ96E6rHJqWdei9JyR3wpS+iRv+lL9xZisTu2Y'
        'cTJLm9uqsE/ZXzWexslCG2aZYoqdDby5h0+R9nrIjcjgVpGtz7eMjnwTOjF4W2B4wHe/nV6nXMc4vrGJYSdJu7gt5i6N6frllUtKJhX+'
        'ryCtMKrkQZm54mnV8OrFVVMqF1d2r96r5xv6Yn6PMT02jTcHWw5af+Lni4nSNOms8I3bwP0nZFMb5Jttz9j/6thG3VU9Sp3o5O5W7RWn'
        'cQ+YF7BaGwJmuge25Xwo74HuPuovCoOYbRrRcFU/q+ZBxfTiHTnh6X2SSt4teTvxvzkf3JLeJ/dKyUid+e1t7uayPvXV3Fy2wHab4zfn'
        'Vu5TfQp0yyN/aFvQfnj7y21uR0mhN4KSdA8DLmtpjZ/nfse5co1011pm5k3mxsY676qdxcdzJ2Z/zh6Y/750dXVtbfvauCrXCoeKWdV8'
        'fStLL/EoOSxN5gdbFpkt1mdSf9ZeLmOzxBxzkmG1od40TlwiS7AV7bJtfpP3lAUpAx3HeiZpw0O2hJ4MDtcN8n+mIQHtgjoG3wiQPD+o'
        '2pIEY2Dd7trdtX/UxFRY85+nFb3/+2X4i6zX8z/O/ToybWyaberI1JhvqwsW1BYKg2yDnJ+4nnCNdlvi1VNHtXzZKaRnRs8tXXa1GRJ2'
        'TLcyYH/gv8FcYAffMY5p5JHhWjVf2VAdoO9au7p8Rl5F2rYvzl8Ts9iyHg0HLVmW7Y12+g3VE/WR5pH0VtvB9nE2rtRT83xDSaMHv5+x'
        'VXZR5JBdpvBaz6rGWn/LJaa/HW3va1NGp4q81EHx0TlL0zY0LtwjpMrf0eepd7z/15DQKGVUbdAUz0ybe0KBMbEx3HTNlNrQrbzy27x3'
        '1sc977s/DH++9W3Z+43vzW/7vLF955wytYg3blIkOod6TvOa6D1M82fIzLYre9QO6DfIr09Ax4xI/6CEgCTdwaBWget8u6ozSH79nHL/'
        'ksmlGeXvy7OKhKz45JgPcR8Sv+7JzancY9htWtjoUTenxqnOy+LIBjgscDnnPE11G3g9IrrRpYoElWi3TfbQmls7qNy2fG5NslEtmslC'
        '6Zp1sXGtUSaobSI9zDrn8KywK0E6rdmvk3Z38PqI+MhHIUt8/lE9E+Mbv9V1qt/ecK8us6I+Z9WXwNcdn/7ztMvrPz9+S1anCF9efZ6Z'
        'lJbmVvilfjQt2G917e++0v2u5yj/6IjtHVb2etuvZ5/eXda09g7bEmgf2D5oZGCdn+g8nd3cOLzifNG6QqHoWXHHwurstamKJK/P21OO'
        '5PpXzTdq+HN8soU1xZns+OfMv3Z71b+rt9oVMxHCbutMvj3VQy4pAmW9xLHGP/T/1YYY7nH/Y3TKRMUuJla047PEn+SP1J29zf4XtEv8'
        'JM9Y9zgPR9+lAdODNusifSod/2If8C6WHHOWJdsc1JBeNjv7WFLIf+o3hv+6f1779XhK26+HvyxL9sgIL9xdd5i8Va13fe6x1zPQm/a/'
        'GHq9zd3Oiu5XurRtNyx8u3aAT6GXnc8ln7ee19T/sB7mKTX7ykPK21dmVF2rzC05l3s3Y1/q4IyLeUsrrxr+sGyyxBnXNqxvuGE6JR1R'
        'Pndc5vynYycbA60l16iZcr3tLNUYm1BaMDN1AdX3a/4z6PjBVCb1QnxodbO05ceyvR3tvEN1a4J/DfyiueL92uugb442OPCDtp3XB/vl'
        'lIPpmD6pprS2Wn+t5lyp7/ejyZnv579z+5SQ8jHTmOObF5arzanI/VKyqZ4lKXYdXIrcrrslugV4+mrOh6xq9a59x45P2sojarSN3i5e'
        'bbxb+LT3Ouv8k7IH/1l/oWxU8aCSZ2Vjym1KnuSu+HY3jfnWOW98xTTDZ66PNEFcw/1k6cGtpfbYpDs+c6p1+KgMpYcJb7hnwiXKXhYs'
        'e0raWRT1l2p+1DsYBf4g7SQLZrWUq7hRiKUybb64rPM5rRnkt99rjvsht44e67yX+Ok0f3kvcz6k6CesN04z5Bk+GY7Wva0Yn787/ffP'
        '4987f8hNCk7vll3zvTJ7QHZRTnTJgroo8avNUeflHnZeVZ4HveL9HgapWlxtO6Ld65b5IW80yZ4z3E649nJr7VbsFGP7QOrdmFytq+xe'
        '9Wd15+odFU+KHfL+yNqU6Z3zsXhTbZzpifWaZbhpknGd+apwlz1s56VmnHwcOih30kOJA+0mF5V7lJFslDDceK+unX5rvdnkLVZQf1Pj'
        'xGfW9tYEsVreRl3mcd1Xrgny3eZ5022fm79nrc8+v6HeHZyjlA7SL+bWjSMMWw0XGibrU8pP5OWl9/j66GtBetT37vl3CyYV8Plcwc8l'
        'w6v/NQl0jGqdE3Epd3ZwneG52P9MyLSonq3Gt1wd7qCr9p7k3s8tyt3Zvdjpmc0dqZ3xKbhUWa6reF6pqtpafqYoJq8od1fR6iqzIZHb'
        'J0UTIrUVZvO+YhH9QPk/1UBVP+V++rrwH3ecrxe3UjV0DRUm/mFmDXvq+za+sE4i85glzG3qk9RFukAa2Tl2w5xneNz1jHFPdX6iXufk'
        '6/ra/bZHT/cezkrVFnaB8NY8xZRk8jNpG/IqxxY+yXJJXwQvseXbie/B+e8KsgsOFnYrPV9TaZ7DPLfr5TTC9aXbXffBnn/5JIBvxoS1'
        'De2p+9FnuNsfTsPU7dVu6msOUXYtZG+Ex8aQ+m96Xf3ahrP1s2vDKieXLih2KYkv/17zyXDbcp77x1pnFsyPuHNEIY+wzbAbaqeyeSO7'
        'Qm+ncuhhsovyBbJplInbZTrQyBpFkz0XIYYRFdku9hF6iKtpd5tdjgaXFLcUt2euXVyGOR91LnOJczvkdth5o2qC7J40gk+1/mBdYfEy'
        'aRoyqi+UvsufmDMvJy3vTGH34o7FU4v+LZpc6l41rr7B0p8eZJNj3139xqml613P6xqvoDchUki74D0Bz3x5jzGuvs5f1bkOQ2zNtIKb'
        'ZvhWG1rtXfW8cm1ldsX18velHUp6lJ6tLK8rMA3gY0VW0ourpcNkKf2LTFTq7C7bSop17F9UFWlBr2DOMPdpPXkiUFYPU1HjW+Mqyy7+'
        'mXCC78ZZrK3h218yWcpL9sec9C73XH50jnI+6/LYLdTjtbvGdZfjaFsnWba0k1NY/mcKaczX51TcLcrOXfZ94/f3OcfzvAp/Lg4q/als'
        'R8X/ag4YpvOtWKNNrP15x1VOY1yOuG3wnOyzzG+55oTfMm+D20TnJepax4eOCxza2x2Tx1PjeJXJXM/pf9ev0XesPV+1sXxTqVgaV9FY'
        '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'
        '//Fj/o+ffwPKiBqJ'
    ),
    'back': (
        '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'
        'nz/a/2b8v4/5///5P533/86f/wcc1RxF'
    ),
    'start': (
        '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'
        '0+bvNs7Z3D2dPsZdgc4hq/G+YlB2SCHymu3zUF3s/zxwQvDrkMuhcWGjwnzC5oVmhDQFdQ/M8B+r7ucz2uu0Uq0gZV1khDRe9lumlc9V'
        'tvVq5fOPeqZ/p8AXQY+Cg0NeBj8Nqgxo7XfWu4dikPgD8oZb5g6y5xoaGkfX7C4/W/xfYf6fkD+X/gwv5IoulUHVRH0H3VZzpmOqewXz'
        'DMDhDMEWwUZ4C7iSvefp7FpiXWpYx0/65cqwsv3F7N+bf/cWvSgJqzhX01qzwtjLsYp6A+UKlykm+e4IvBW6N6JH1J+o+KgJERdCsaBs'
        'tdwrRtZZeFGwBqDpfp6tZCZRQ9AkThUwPcC+yBlhpGyP6onv8oDjwXTo1fCJEe0iOoavCGWD6vx7+c5VjZN1EXVCJ0FNbCHVwZ1CHHYu'
        'c/yxn7fn2Ps7FE6BS0SgpMLNur94FlPlVCDtTf+mJlPPPFq3tzuWbEbEutKcnR2d7P1sPa3tLAFmwvjLsEvfWqdvuqVZ2DihYX89UP+x'
        'zlC3on5xg7Exv6mVHjZ1sH5yrCSH0GrgPZyI9RU5JMHyfxXHlUXKVcrVCpvMJbkmisXPI63hQHAHt41NZ++xEJAERfPMpoM0RNVTfTHI'
        'EV4Xsz1xb+re5kfST7dc1dI/fX8zJGVzvDgKDNmkvqf4JPSCf9CBRA/bWNNG/UOtUrtO+0NHGj6aGdtk12t3Eb2OWw1ehCxQe2gdkMW4'
        '3VOcEZYxuqT66oo/ReLfBT8WZzd+Gvuh4V3muzPvP32EvibltMprLFSXj6192USaKh2TPc24SfAXdKawv3imxC5xSOZJ7onrRC5hojAT'
        'X4jfx1cKH4jWS7Jk+5RPvQP9XgROC8Uj18YUxVcmzU3d3AxpgafPT2+dvrxFx+ZX0i6n/JOUHY/EhkclhytCSgMuqLt7/1R0lt4VitER'
        '0B0WoWYQevtyS7IxTNdRc6g+phar7ldZXZ5fFlB2o3RV6dbSD6URZYfLoPKZ5VfKH5SvLbeUeZV5Si4Wq4qWFWb/GfCby/PNu51bmZuZ'
        '1+v3iYKHRTfLBlS/a/ilH2lLdrcDUjGp7Kr3rQBl2NuoPXFrEjckb0r5N4VM3pI0J6E2lo5iwxWh84PaBRzxO6vurc5Sc376gM3B28N0'
        'kTtiZYmzUmY0K2yxrWX/VnCrn+kHmoekZiZ0jqZD3Ooliov4M6CKHGedpRPXn65MLr37t18B9fvC75Q/Wwtm/n1VnFEGV56qbqzNre/Z'
        '6KeZpBFrFI2H6s/Vdqk+WdFQGl58ojDjz9b8Xnnnct/mXszr8ftZwZ+iQ2XFVefrX2i9zTscWncIhwse4Y2SPYrPXsd8G/y+B4wI2h68'
        'MiQ29H5oRNiksNNhdWFAeEJ4z/Bx4YvCd4XvCV8Z3iccCr8Xlhp2OrQgBAlJCB4aNC1wYcBa/718fA9883003grvMC+p6rNiiHyjdIq4'
        'FmeRn9Bgbi91nthgn2LurR+seVw3uHp8hb3Uq+RrUbuiVkX6osElgWWrK8KqBXXCRkfTF30v01SL0uZr32rvap9g+2X5ZRpnOK4tasTr'
        'l9akVc2sGFBOlk0tv15RVqWt/d24UL/Hkuz6H+nGC6URXj/V+sCo0JXhVMTCSDCyksf36cHjA6LUX7wWKhZI/4pK8RNYBDYfO4FvEcml'
        '8YqPXnfVjwLvhc6P/BhzIv5hYkDyzeT+ycKkH/G/Y7wjb4a89z/pnSbPEZ4R3ON6UpMIb8cM63BzvTHK6DS0M2qNH0wvzd8tt6yTbF9s'
        'DbZMG27zsl7jJ9qpf6rtq8mu71GbVTWnolVZn5KXRWv/3ilsWRhZuKRQ9TewaFGxvLSmzFzRsvpSbXDDa81kncNw37zI1sEZTnpTcexQ'
        'cI7gIHZT9ER6VjHSS+MT6ZcSAAStC34b8jh0alhuGB7eNXwQX5PB4XPDH4c3i2iIyIt0RmXEmGI/xN9IXJTcP7UmLaC5X4sNLdq16NB8'
        'TZos5UXC6Zii8FVBR317K4qEHeBz9BjXJotBF9TI1RyojCqfULq7ZE5JVUlD6bzyzpVe1YLaR3XW+hcNpob1DePrr9a2rParOFOSVfgs'
        '/+XP+m9rv7z/WPw+513Bu4b3ap7zPs/xzg8vKqhIb/hu2OkYSRfCdaKpyl7qvkHLwl5GKmL2xw6Lmxani5XGEtE/o7Iiv0ekRUARwyOG'
        'R36LKoiZGB+ZlJg6q/mmlivbJLef1DG4c68u77tM7zK885KO/7br3Nq7Rd+UlPhjkQ3BTrVSNV6Sjx4H79ASMsdOmRcaOmr7Nz6sC695'
        'W3mlfGnpmOIOf5sVxP0emnfrV9jPzJwd309+M2cfyJ6YvSz7VXbvb+h3LKf9j90/nb8m5Bny9/xpXYgXFRW/Lf1aLqgaW4PXVzYiuiPG'
        'udbnzlWeEdw2gUL0WH7R50DgxPDaGDzpUVpBemybh+1OdnjWUd7pWcebHRTt8bZXWwnTuzfbklKWuDC+e+zB6K5RGZHWCDByYqQ8qjzq'
        'evSAmM8x2TEjYrpF74rEw0uCi/1J7ynyFOFu6Ay1wDHKOLuxpOpJScuCK7n3ciqyNV+KPxd/PvolOfvQ98U/D+TZ/2QUPS59WTG+elst'
        'WVdfH9lQX59Ub6pdWPOuiqxoV55Xml8yvuRiyYnSCeUFleJaU8NC3VzzD8diT1cgBcUkV5Ra3+uBP0OXRI6I2RcXngAk9knEEwckDIln'
        'Y4/HBEafixwUIQtXhY0OLQk5G7I/5HaIM6R36OHQr6FNoc7QotD9oVhoWkirYHPg7IAPfmW+v72vqZYq2sq04nvCNVgXRAnbgW/sXXqJ'
        'pw0pcX2377Omm/WG57rDTXsa39e3qDPWENVjq8Oqe1UXVOfV+Nadrh/SGNfEaL/qVxhrTXJLuaWntZu13pJoCTNnGX0NPXRTmhY2/lsf'
        'WeeuGVrTtuZNjaG2qX6r5otunynHNprwoV3AM6SdaKKMUFq8Y9SH/Xr7d/ff7Ber7uHDqtYqPklDxZn4CvSRYCGsg/xhgeAx4oXLxKtk'
        'XVWdfDsGBIU8CC+LmhLbO35KwrEEOn5nXLeY5pHbQ9MC1/ueUN6XFGHpMMB1ocTkLOd0u9o23/qP9Y/1g81j3+iEifXkZ/cLTxdqOJXn'
        'eeWOIyHXIvssi4/xkFbReLx2atXGcleJu2jn3+OFfQpPF274W1/0pKS2bGxlRE1EfQtNH90M4xRLS3u5cxC5xbODHsiauRVgIzRc8Arp'
        'gn3A54p8JHpplvykcppXio/Gd7bfH380MCIoOJgMvhWSHnohtDJUHdYhbHrYpbDiMP/w0eE7w2+H3w0/wG+DmrDQML/Q+8FlgZf9AbXW'
        'a7ZiqcQP3wW/ZsvdIucUi05fpelW36LmWWVl+YOyoLKYssyyl+XNK6HqsprXdQsaKhuVTbqmqdql2hjtsqZJGmdDj/rZteurz1Zqyy+V'
        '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'
        'AgbyKcw='
    ),
    'complete': (
        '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'
    ),
    'error': (
        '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'
        'XBHsE6wWLBBMG5SBpMCXwNPAdSSi/YGDcH2nwG/+QPpgneCM4O0g8jGcfAWgMLW1xMqANf3Ko8Q1sUg2IRnoK7qV9VSyQ6F6alybontc'
        'U1zE3dN91Z3f09+z3fPSo3lTe9N7w72q96lnt2ecp44nm+eL+wKUuZqbu353VXG90Pvo37WW2n5VV2spM9hFmoI2h1Nlsq04gt4eZxvW'
        'QKT1QSY3Zhm5jXvwf22CJYMZgxmCscEfoMElg82Q+9ZhtrFGc2OtkWhUNleia+pZe4DHyfYXuxHfxi1eDVnhpoiVjdCPF2SyzEjKglv7'
        'kEmo91qyBRnhDHmImmcAVsfQ3fQDzQasLmd3WJhSGBraFUgNobQF1LeeUkdpjGvtoa6DwFYh1lqMY6YyFmhui2eUA44jlQR2gS1lA8Dl'
        'adlneoFuASt0ob/QwjQD9VKF+kgQGPhIXpKb5DzZiaTyGxlKmpLiJDUJyGtA5RBg2SPPwRGWEF/5Tt4fGmbYJ7GuCtiZrVYzaMEaM878'
        'aKwyfkVf2sHnwQsYd4MJwUzwy78ZJ9GhxcExl81UUI49VoTdxb5ql+HHeDlxVlRFCqtMTpCK9CStwW6zjgpTN6oVtUdQYFuf4HK5R7k/'
        'uKt65npueqQns7eot4K3kvdn7w9e23PNMxO6ex26ewSJcZB+XSur7VILq1vgKdbBA8+lGh1J3slW8hTwOJcH7O72PfDvHaiWz1hsVMNs'
        'DwaHBKugku8DRwLLAuMDPQPtAy0DneDoFwcOBz4HcgU7BbcEPwfjjNUGM/uaX82eVoI1DmlyK68qXonJ6KObpDcNBz+UUo4rVdSTagnk'
        'io9aQb2HvkY/D95mrtC7lIqLunzQ4af6aX2HPlcfrDfQ8+k2svFyrb2WTXsM559PPQXeSWDjWWq2Fd7vLZnl/Az3lJwj28uyUMiPSGZL'
        'oD1V4AcT+Rm4uMG8OS/Ds/JIrnFpqzycZ+AFeGXejHdFSp7El/L1/E++nx/np3Cc5Ef5AX4Q7v8cPw/fnsjTipJQ6IFintgn7gkJjQ79'
        'znYfORmstFZukJvkerkUmJ2NY45cJlfKeHlQ3pJfZDhw0oKMQNbdAuzsx7GFbCRLkTlWws/vh/4+ArYsEosEWJbWp61pNySfRfQAfQmH'
        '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'
        '/9//Aj2PdM4='
    ),
    'startup': (
        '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'
        '4/AbwHgAH1zqHun4ZRllsugd2ptavz7HeMN8wvbBNd0fCL5A5oLXcAHcCTyLkI7/D/9veHN8wvXHvsetgdpCRRAdf45QT/pOlOFPhLkk'
        'BecFpobti+6/5B7gYjuKbKn2Z/Y9DobH6XsVhIA0HC3cnz/IQ6lVVA2lnNyDNAvfF8rG/cWMRlLCxDw09Da0DjUDZHAOtBWfiBcTIIIJ'
        'GwCWodpgf6/cgbO7zOcNr3VB7XrtREO+eYKN4vzr3RTqBtKgLFI/yh14AK0LXUJ9QVvG6ESfCB8ge8j5lHsUCP4dnvjx1IVwGfEZoY5w'
        'D/sZmRhc4/vkbGNbbTlu/KC7pdtpyDbsMK21zXQu9pQFNwJDsByoGn8MH4dvi98P8cGJwDpgLHImkBoYE7weikH3Y/bjBuNzSJZwHfdS'
        '79L2w/+bs7dQPYAPNfhvezT241aSrd76woZ3prtmeJqCP4GP2G/4NUQrMUhqpMSHt9xTEoucSviDfQpWg3fDdd8LXgIfg2KsBTwMnsBs'
        'BHDIB/9Z73R3lOON9bHZbXxvOGLYZQItq2wNrp++n0EY48XlEgspWdRGODfc4ZspeNJuggf/HjcdMxT4ivkG/sb1wx8j4MgzYCe1kJ5M'
        '91GnwFvCJCIEK4PTfXlOmjUvbLRDtV7NE61Jv95UZ5nknOPbGTyJDgS740j4AoKfsILwFt8e/xA3FxSDzaAb8xmsxCbh5ocr5MFfIdrD'
        'k4GHdmPvY/ahmsAqfzuv1fnbYXI0Ok67enqafGNDU9G9oBK/lxRON8ow8l1yMTmH1IHgx+YBm9GIkDzwJXg8uCSUjHRALgI3sH1wZeGu'
        'wkAQri04G50euu9b7FE4v1tTLVTz+//r7MzjbK7i/3/OZ7nLDNMQ2bNLsq9J9iWJkCZRSbYsSWiIJEv2hAhJkghJ1pAsIfuSkCZLtiTb'
        'GDPjLp/lnN/zzvf3+P1+f//6PO6d27ifz+ec9/v92uZOuhPNrJpV5P6g3PbRbu7T4obR2l4SrBGelNww357kX/PVz1ck6ZWkzaTBzaGy'
        '+M+V4Tmh2uG3kz4K9w+3Cu20TWu5iPv/eR1j8dxKOe9kPZ416d6du9fv1csum1uKtWZ6lcQIqlbdOmOus5S11FgpDH3N6+/P9150u3vN'
        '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'
    ),
}
_PS5_SFX_CACHE: dict[str, bytes] = {}
_PS5_SFX_PATHS: dict[str, str] = {}
_PS5_SFX_LOCK = threading.Lock()
_SFX_ENABLED: bool = True
_LAST_NAV_SFX_TS: float = 0.0
_LAST_SFX_ERROR: str = ""


def is_ps5_sfx_enabled() -> bool:
    return _SFX_ENABLED


def set_ps5_sfx_enabled(enabled: bool) -> None:
    global _SFX_ENABLED
    _SFX_ENABLED = bool(enabled)
    if not _SFX_ENABLED and winsound is not None:
        try:
            winsound.PlaySound(None, 0)
        except Exception:
            pass


def _get_ps5_wav_bytes(event: str) -> bytes | None:
    cached = _PS5_SFX_CACHE.get(event)
    if cached is not None:
        return cached
    payload = _PS5_SFX_ZLIB_B64.get(event)
    if not payload:
        return None
    with _PS5_SFX_LOCK:
        cached = _PS5_SFX_CACHE.get(event)
        if cached is None:
            cached = zlib.decompress(base64.b64decode(payload))
            _PS5_SFX_CACHE[event] = cached
        return cached


def _get_ps5_wav_path(event: str) -> str | None:
    """
    Materialize embedded WAV bytes cleanly onto disk once so Windows winsound
    can play asynchronously via SND_FILENAME | SND_ASYNC.
    (CPython forbids SND_MEMORY | SND_ASYNC and raises RuntimeError.)
    """
    cached_path = _PS5_SFX_PATHS.get(event)
    if cached_path and os.path.isfile(cached_path):
        return cached_path
    wav_bytes = _get_ps5_wav_bytes(event)
    if not wav_bytes:
        return None
    with _PS5_SFX_LOCK:
        cached_path = _PS5_SFX_PATHS.get(event)
        if cached_path and os.path.isfile(cached_path):
            return cached_path
        for base_dir in (get_app_data_dir() / "sfx", Path(tempfile.gettempdir()) / "iv300_sfx"):
            try:
                base_dir.mkdir(parents=True, exist_ok=True)
                target = base_dir / f"{event}.wav"
                if not target.is_file() or target.stat().st_size != len(wav_bytes):
                    tmp = base_dir / f"{event}.wav.tmp"
                    tmp.write_bytes(wav_bytes)
                    os.replace(tmp, target)
                path_str = str(target)
                _PS5_SFX_PATHS[event] = path_str
                return path_str
            except OSError:
                continue
    return None


def _prewarm_ps5_sfx() -> None:
    for ev in _PS5_SFX_ZLIB_B64:
        try:
            _get_ps5_wav_bytes(ev)
            _get_ps5_wav_path(ev)
        except Exception:
            pass


def _play_memory_sync_worker(wav_bytes: bytes) -> None:
    global _LAST_SFX_ERROR
    if winsound is None:
        return
    try:
        flags = getattr(winsound, "SND_MEMORY", 0x0004) | getattr(winsound, "SND_NODEFAULT", 0x0002)
        winsound.PlaySound(wav_bytes, flags)
    except Exception as exc:
        _LAST_SFX_ERROR = str(exc)


def play_ps5_sfx(event: str) -> None:
    global _LAST_NAV_SFX_TS, _LAST_SFX_ERROR
    if not _SFX_ENABLED or winsound is None:
        return
    if event == "nav":
        now = time.monotonic()
        if (now - _LAST_NAV_SFX_TS) < 0.045:
            return
        _LAST_NAV_SFX_TS = now
    try:
        wav_path = _get_ps5_wav_path(event)
        if wav_path:
            flags = (
                getattr(winsound, "SND_FILENAME", 0x00020000)
                | getattr(winsound, "SND_ASYNC", 0x0001)
                | getattr(winsound, "SND_NODEFAULT", 0x0002)
            )
            winsound.PlaySound(wav_path, flags)
            return
        wav_bytes = _get_ps5_wav_bytes(event)
        if wav_bytes:
            # Never pass SND_MEMORY | SND_ASYNC to winsound.PlaySound; run synchronous playback off-thread.
            threading.Thread(target=_play_memory_sync_worker, args=(wav_bytes,), daemon=True).start()
    except Exception as exc:
        _LAST_SFX_ERROR = str(exc)
        wav_bytes = _get_ps5_wav_bytes(event)
        if wav_bytes:
            threading.Thread(target=_play_memory_sync_worker, args=(wav_bytes,), daemon=True).start()


if tk is not None:

    class HardwareHeaderStrip(tk.Canvas):
        """
        Brushed smoked-obsidian Sony top rail matching the browser header strip:
        1px top specular chrome filament, subtle obsidian facets, clean title
        lockup, interactive PS5 SFX button, and luminous status dot.
        """
        def __init__(self, parent, height: int = 50, on_toggle_sfx=None):
            super().__init__(
                parent,
                height=height,
                bg=PALETTE["window_bg"],
                highlightthickness=0,
                bd=0,
            )
            self._height = height
            self._powered = True
            self._converting = False
            self._sfx_on = is_ps5_sfx_enabled()
            self._sfx_hover = False
            self._on_toggle_sfx = on_toggle_sfx
            self._static_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Motion>", self._on_motion)
            self.bind("<Leave>", lambda _e: self._set_sfx_hover(False))
            self.bind("<Button-1>", self._on_click)
            self._draw(force_static=True)

        def _sfx_pill_box(self, w: float, h: float) -> tuple[float, float, float, float]:
            bw, bh = 108.0, 26.0
            x2 = w - 104.0
            x1 = x2 - bw
            y1 = (h - bh) / 2.0 + 1.0
            return x1, y1, x2, y1 + bh

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._static_size:
                self._draw(force_static=True)

        def _set_sfx_hover(self, val: bool) -> None:
            if self._sfx_hover != val:
                self._sfx_hover = val
                self.configure(cursor="hand2" if val else "")
                self._draw(force_static=False)

        def _on_motion(self, event) -> None:
            w = max(self.winfo_width(), 640)
            h = max(self.winfo_height(), self._height)
            x1, y1, x2, y2 = self._sfx_pill_box(w, h)
            inside = (x1 <= getattr(event, "x", -1) <= x2 and y1 <= getattr(event, "y", -1) <= y2)
            self._set_sfx_hover(inside)

        def _on_click(self, event) -> None:
            w = max(self.winfo_width(), 640)
            h = max(self.winfo_height(), self._height)
            x1, y1, x2, y2 = self._sfx_pill_box(w, h)
            if x1 <= getattr(event, "x", -1) <= x2 and y1 <= getattr(event, "y", -1) <= y2:
                if self._on_toggle_sfx:
                    self._on_toggle_sfx()

        def set_sfx_state(self, enabled: bool) -> None:
            if self._sfx_on != enabled:
                self._sfx_on = enabled
                self._draw(force_static=False)

        def set_converting(self, active: bool) -> None:
            if self._converting != active:
                self._converting = active
                self._draw(force_static=False)

        def _draw(self, force_static: bool = False) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            w = max(self.winfo_width(), 640)
            h = max(self.winfo_height(), self._height)
            cur_sz = (w, h)

            if force_static or self._static_size != cur_sz:
                self._static_size = cur_sz
                self.delete("all")
                _draw_piano_gloss(self, 0, 0, w, h)
                _draw_crystal_facets(self, w, h, dense=False)
                _xmb_wave_ribbon(self, w, h * 0.62, amp=4.0, thickness=8.0, phase=0.5, fill=PALETTE["wave_dark"])
                _xmb_wave_ribbon(self, w, h * 0.56, amp=3.0, thickness=1.8, phase=1.1, fill=PALETTE["wave_mid"])

                self.create_polygon(_rect_points(0, 0, w, 1), fill=PALETTE["gunmetal"], outline="")
                self.create_polygon(_rect_points(w * 0.16, 0, w * 0.84, 1), fill=PALETTE["active_core"], outline="")
                self.create_polygon(_rect_points(0, h - 1, w, h), fill=PALETTE["gunmetal_dark"], outline="")

                cy = h / 2.0 + 1
                self.create_text(
                    20, cy, anchor="w",
                    text="IV300 CONVERTER",
                    fill=PALETTE["active_glow"],
                    font=("Segoe UI Light", 12) if sys.platform.startswith("win") else ("Segoe UI", 12),
                )
                self.create_text(
                    188, cy, anchor="w",
                    text="·   SONY HT-IV300   ·   H.264 HIGH@L4.1",
                    fill=PALETTE["text_secondary"],
                    font=("Segoe UI", 8),
                )
            else:
                self.delete("dyn")

            cy = h / 2.0 + 1
            x1, y1, x2, y2 = self._sfx_pill_box(w, h)
            rim = PALETTE["active_glow"] if self._sfx_hover else (PALETTE["active_core"] if self._sfx_on else PALETTE["gunmetal"])
            bg = "#141923" if self._sfx_on else "#07090D"
            self.create_polygon(_chamfer_rect_points(x1, y1, x2, y2, 1.5), fill=bg, outline=rim, width=1, tags="dyn")
            lbl_sfx = "PS5 SFX: ON" if self._sfx_on else "PS5 SFX: OFF"
            fg_sfx = PALETTE["active_glow"] if self._sfx_on else PALETTE["text_secondary"]
            self.create_text((x1 + x2) / 2.0, (y1 + y2) / 2.0, text=lbl_sfx, fill=fg_sfx, font=("Consolas", 8), tags="dyn")

            dot_x = w - 20
            dot_col = PALETTE["active_glow"] if self._converting else PALETTE["text_secondary"]
            self.create_oval(dot_x - 3, cy - 3, dot_x + 3, cy + 3, fill=dot_col, outline="", tags="dyn")
            right_label = "ENCODING" if self._converting else "PS3 XMB"
            self.create_text(
                dot_x - 10, cy, anchor="e",
                text=right_label,
                fill=PALETTE["active_glow"] if self._converting else PALETTE["text_secondary"],
                font=("Segoe UI", 8),
                tags="dyn",
            )


    class CanvasButton(tk.Canvas):
        """
        Sony black-edition hardware button: brushed platinum-silver metallic primary
        CTA with dark crisp text, or smoked obsidian chrome-rimmed secondary control.
        """
        def __init__(
            self,
            parent,
            text: str,
            command=None,
            accent: bool = False,
            danger: bool = False,
            width: int = 110,
            height: int = 30,
            icon_kind: str = "",
            parent_bg: str | None = None,
            sfx: str = "select",
        ):
            bg_c = parent_bg or PALETTE["panel_bg"]
            super().__init__(
                parent,
                width=width,
                height=height,
                bg=bg_c,
                highlightthickness=0,
                bd=0,
                cursor="hand2",
            )
            self._text = text
            self._command = command
            self._accent = accent
            self._danger = danger
            self._width = width
            self._height = height
            self._icon_kind = icon_kind
            self._sfx = sfx
            self._hover = False
            self._pressed = False
            self._disabled = False
            self._last_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Enter>", lambda _e: self._set_hover(True))
            self.bind("<Leave>", lambda _e: self._set_state(False, False))
            self.bind("<ButtonPress-1>", lambda _e: self._set_pressed(True))
            self.bind("<ButtonRelease-1>", self._on_release)
            self._draw()

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def set_text(self, text: str) -> None:
            if self._text != text:
                self._text = text
                self._draw()

        def set_accent(self, accent: bool, danger: bool = False) -> None:
            if self._accent != accent or self._danger != danger:
                self._accent = accent
                self._danger = danger
                self._draw()

        def set_disabled(self, disabled: bool) -> None:
            if self._disabled != disabled:
                self._disabled = disabled
                self.configure(cursor="" if disabled else "hand2")
                self._draw()

        def _set_hover(self, val: bool) -> None:
            if self._hover != val:
                self._hover = val
                self._draw()

        def _set_pressed(self, val: bool) -> None:
            if not self._disabled and self._pressed != val:
                self._pressed = val
                self._draw()

        def _set_state(self, hover: bool, pressed: bool) -> None:
            if self._hover != hover or self._pressed != pressed:
                self._hover = hover
                self._pressed = pressed
                self._draw()

        def _on_release(self, event) -> None:
            was_pressed = self._pressed
            if was_pressed:
                self._pressed = False
                self._draw()
            if was_pressed and not self._disabled and self._command:
                w = max(self.winfo_width(), self._width)
                h = max(self.winfo_height(), self._height)
                if 0 <= event.x <= w and 0 <= event.y <= h:
                    if self._sfx:
                        play_ps5_sfx(self._sfx)
                    self._command()

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            w = max(self.winfo_width(), self._width)
            h = max(self.winfo_height(), self._height)
            chamfer = 3.0 if self._accent else 1.5

            if self._disabled:
                pts = _chamfer_rect_points(1, 1, w - 1, h - 1, chamfer)
                self.create_polygon(pts, fill=PALETTE["panel_bg"], outline=PALETTE["gunmetal_dark"], width=1)
                self.create_text(w / 2.0, h / 2.0, text=_tracked_caps(self._text), fill=PALETTE["text_disabled"], font=("Segoe UI", 8))
                return

            if self._danger:
                top_c = PALETTE["stop_hover"] if self._hover else PALETTE["stop_fill"]
                bot_c = "#6E1414" if not self._pressed else "#581010"
                outline_c = PALETTE["stop_edge"] if self._hover else "#B91C1C"
                fg = PALETTE["text_primary"]
            elif self._accent:
                if self._pressed:
                    top_c, bot_c = "#AEB8C5", "#8D97A5"
                elif self._hover:
                    top_c, bot_c = PALETTE["cta_hover_top"], PALETTE["cta_hover_bot"]
                else:
                    top_c, bot_c = PALETTE["cta_top"], PALETTE["cta_bot"]
                outline_c = PALETTE["active_glow"] if self._hover else PALETTE["active_core"]
                fg = PALETTE["cta_fg"]
            else:
                if self._pressed:
                    top_c, bot_c = PALETTE["gloss_bottom"], PALETTE["window_bg"]
                elif self._hover:
                    top_c, bot_c = "#1C2029", "#0E1117"
                else:
                    top_c, bot_c = PALETTE["gloss_top"], PALETTE["panel_bg"]
                outline_c = PALETTE["active_core"] if self._hover else PALETTE["gunmetal"]
                fg = PALETTE["active_glow"] if self._hover else PALETTE["text_secondary"]

            if self._hover and not self._danger:
                halo_pts = _chamfer_rect_points(0, 0, w, h, chamfer)
                self.create_polygon(halo_pts, fill="", outline=PALETTE["chrome_bright"], width=1)

            mid_y = h * 0.48
            top_pts = _chamfer_rect_points(1, 1, w - 1, mid_y + 1, chamfer)
            bot_pts = _chamfer_rect_points(1, mid_y - 1, w - 1, h - 1, chamfer)
            self.create_polygon(bot_pts, fill=bot_c, outline="")
            self.create_polygon(top_pts, fill=top_c, outline="")

            outer_pts = _chamfer_rect_points(1, 1, w - 1, h - 1, chamfer)
            self.create_polygon(outer_pts, fill="", outline=outline_c, width=1)

            if not self._pressed:
                hi_col = PALETTE["active_glow"] if (self._accent or self._hover) else PALETTE["silver_edge"]
                self.create_polygon(_rect_points(2 + chamfer, 2, w - 2 - chamfer, 3), fill=hi_col, outline="")

            label_x = w / 2.0
            if self._icon_kind == "play":
                ix = w / 2.0 - 26
                iy = h / 2.0
                self.create_polygon([ix - 3, iy - 4, ix + 4, iy, ix - 3, iy + 4], fill=fg, outline="")
                label_x += 6
            elif self._icon_kind == "stop":
                ix = w / 2.0 - 24
                iy = h / 2.0
                self.create_polygon(_rect_points(ix - 4, iy - 4, ix + 4, iy + 4), fill=fg, outline="")
                label_x += 6

            self.create_text(label_x, h / 2.0, text=_tracked_caps(self._text), fill=fg, font=("Segoe UI", 8))


    # Alias kept for any internal references
    CanvasPillButton = CanvasButton


    class CanvasTabBar(tk.Canvas):
        """
        Full-width Open Sony PS3 XMB Cross-Media Bar Strip matching the browser preview:
        Centered XMB icons floating across a translucent flowing silk ribbon + thin
        horizon rail, with smooth focus-aura glide and clean bottom filament.
        """
        def __init__(self, parent, tabs: list[str], on_select, height: int = 84):
            super().__init__(
                parent,
                height=height,
                bg=PALETTE["window_bg"],
                highlightthickness=0,
                bd=0,
                cursor="hand2",
            )
            self._tabs = tabs
            self._on_select = on_select
            self._active = tabs[0] if tabs else ""
            self._hover: str | None = None
            self._height = height
            self._focus_pos: float = float(tabs.index(self._active)) if self._active in tabs else 0.0
            self._wave_phase = 0.2
            self._anim_job = None
            self._wave_job = None
            self._converting = False
            self._closed = False
            self._static_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Motion>", self._on_motion)
            self.bind("<Leave>", lambda _e: self._set_hover(None))
            self.bind("<Button-1>", self._on_click)
            self.bind("<Destroy>", lambda _e: self.cancel_timers())
            self._draw(force_static=True)
            if hasattr(self, "after"):
                try:
                    self._wave_job = self.after(95, self._tick_wave)
                except Exception:
                    pass

        def cancel_timers(self) -> None:
            self._closed = True
            for attr in ("_anim_job", "_wave_job"):
                job = getattr(self, attr, None)
                if job and hasattr(self, "after_cancel"):
                    try:
                        self.after_cancel(job)
                    except Exception:
                        pass
                setattr(self, attr, None)

        def set_converting(self, active: bool) -> None:
            self._converting = active

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._static_size:
                self._draw(force_static=True)

        def _tick_wave(self) -> None:
            if self._closed:
                return
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            # Pause redraws when window is minimized/iconic to keep background CPU near 0%
            is_iconic = False
            if hasattr(self, "winfo_toplevel"):
                try:
                    is_iconic = (self.winfo_toplevel().state() == "iconic")
                except Exception:
                    pass
            is_gliding = self._anim_job is not None
            interval = 450 if is_iconic else (42 if (self._converting or is_gliding) else 110)
            if not is_iconic:
                step = 0.055 if (self._converting or is_gliding) else 0.045
                self._wave_phase = (self._wave_phase + step) % (math.pi * 2.0)
            try:
                if not is_iconic and not is_gliding:
                    self._draw(force_static=False)
                self._wave_job = self.after(interval, self._tick_wave)
            except Exception:
                self._wave_job = None

        def _layout_bounds(self, w: float) -> tuple[float, float]:
            band_w = min(max(320.0, w - 40.0), 580.0)
            x0 = (w - band_w) / 2.0
            return x0, band_w / max(1, len(self._tabs))

        def set_active(self, name: str) -> None:
            if name in self._tabs and self._active != name:
                self._active = name
                self._animate_focus()

        def _animate_focus(self) -> None:
            if self._closed:
                return
            if hasattr(self, "winfo_exists") and not self.winfo_exists():
                return
            if self._active not in self._tabs:
                try:
                    self._draw(force_static=False)
                except Exception:
                    pass
                return
            target = float(self._tabs.index(self._active))
            diff = target - self._focus_pos
            if abs(diff) < 0.012 or not hasattr(self, "after"):
                self._focus_pos = target
                self._anim_job = None
                try:
                    self._draw(force_static=False)
                except Exception:
                    pass
                return
            self._focus_pos += diff * 0.28
            try:
                self._draw(force_static=False)
                if self._anim_job and hasattr(self, "after_cancel"):
                    self.after_cancel(self._anim_job)
                self._anim_job = self.after(16, self._animate_focus)
            except Exception:
                self._focus_pos = target
                self._anim_job = None

        def _tab_at(self, x: float) -> str | None:
            w = max(self.winfo_width(), 520)
            x0, seg_w = self._layout_bounds(w)
            idx = int((x - x0) // seg_w)
            if 0 <= idx < len(self._tabs):
                return self._tabs[idx]
            return None

        def _set_hover(self, name: str | None) -> None:
            if self._hover != name:
                self._hover = name
                self._draw(force_static=False)

        def _on_motion(self, event) -> None:
            self._set_hover(self._tab_at(event.x))

        def _on_click(self, event) -> None:
            name = self._tab_at(event.x)
            if name and self._on_select:
                if name != self._active:
                    play_ps5_sfx("nav")
                self._on_select(name)

        def _draw_xmb_icon(self, name: str, cx: float, cy: float, fg: str, scale: float) -> None:
            """Draw iconic Sony PS3 XMB monochrome silhouettes (polygons/ovals only)."""
            r = 14.0 * scale
            if name == "Video":
                self.create_polygon(_rect_points(cx - r * 0.78, cy - r * 0.90, cx + r * 0.78, cy + r * 0.90), fill="", outline=fg, width=1, tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.40, cy - r * 0.90, cx + r * 0.40, cy + r * 0.90), fill="", outline=fg, width=1, tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.40, cy - r * 0.06, cx + r * 0.40, cy + r * 0.06), fill=fg, outline="", tags="dyn")
                for sy in (-0.65, -0.22, 0.22, 0.65):
                    for sx in (-0.64, 0.48):
                        self.create_polygon(
                            _rect_points(cx + r * sx, cy + r * sy - r * 0.10, cx + r * (sx + 0.16), cy + r * sy + r * 0.10),
                            fill=fg, outline="", tags="dyn",
                        )
            elif name == "Audio":
                self.create_oval(cx - r * 0.56, cy + r * 0.18, cx + r * 0.10, cy + r * 0.76, fill=fg, outline="", tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.04, cy - r * 0.80, cx + r * 0.10, cy + r * 0.48), fill=fg, outline="", tags="dyn")
                self.create_polygon([cx + r * 0.04, cy - r * 0.80, cx + r * 0.68, cy - r * 0.46, cx + r * 0.54, cy - r * 0.12, cx + r * 0.04, cy - r * 0.44], fill=fg, outline="", tags="dyn")
            elif name == "Subtitles":
                self.create_polygon(_rect_points(cx - r * 0.95, cy - r * 0.68, cx + r * 0.95, cy + r * 0.54), fill="", outline=fg, width=1, tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.58, cy + r * 0.04, cx + r * 0.58, cy + r * 0.18), fill=fg, outline="", tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.40, cy + r * 0.28, cx + r * 0.40, cy + r * 0.42), fill=fg, outline="", tags="dyn")
                self.create_polygon(_rect_points(cx - r * 0.36, cy + r * 0.66, cx + r * 0.36, cy + r * 0.78), fill=fg, outline="", tags="dyn")
            else:
                self.create_oval(cx - r * 0.82, cy - r * 0.82, cx + r * 0.82, cy + r * 0.82, fill="", outline=fg, width=1, tags="dyn")
                self.create_oval(cx - r * 0.24, cy - r * 0.24, cx + r * 0.24, cy + r * 0.24, fill="", outline=fg, width=1, tags="dyn")
                self.create_polygon([cx - r * 0.65, cy - r * 0.15, cx - r * 0.15, cy - r * 0.65, cx - r * 0.04, cy - r * 0.48, cx - r * 0.48, cy - r * 0.04], fill=fg, outline="", tags="dyn")

        def _draw(self, force_static: bool = False) -> None:
            if self._closed:
                return
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            w = max(self.winfo_width(), 520)
            h = max(self.winfo_height(), self._height)
            cur_sz = (w, h)
            icon_y = 38.0
            label_y = h - 22.0

            if force_static or self._static_size != cur_sz:
                self._static_size = cur_sz
                self.delete("all")
                self.create_polygon(_rect_points(0, 0, w, h), fill=PALETTE["window_bg"], outline="")
                _draw_crystal_facets(self, w, h, dense=True)
                # Subtle horizon rail through icon centers (matches browser preview)
                self.create_polygon(_rect_points(w * 0.06, icon_y, w * 0.94, icon_y + 1), fill="#171C26", outline="")
                self.create_polygon(_rect_points(w * 0.22, icon_y, w * 0.78, icon_y + 1), fill="#2C3545", outline="")
            else:
                self.delete("dyn")

            _xmb_wave_ribbon(self, w, h * 0.50, amp=8.5, thickness=22.0, phase=self._wave_phase, fill=PALETTE["wave_dark"], tags="dyn")
            _xmb_wave_ribbon(self, w, h * 0.45, amp=6.0, thickness=6.5, phase=self._wave_phase + 0.8, fill=PALETTE["wave_mid"], tags="dyn")
            _xmb_wave_ribbon(self, w, h * 0.42, amp=5.2, thickness=1.5, phase=self._wave_phase + 0.8, fill="#30394B", tags="dyn")

            x0, seg_w = self._layout_bounds(w)
            focus_cx = x0 + (self._focus_pos + 0.5) * seg_w

            # Flowing circular focus aura + bottom light filament cleanly below label
            self.create_oval(
                focus_cx - 28, icon_y - 28, focus_cx + 28, icon_y + 28,
                fill="#111622", outline="#BAC4D4", width=1, tags="dyn",
            )
            self.create_polygon(
                _rect_points(focus_cx - 24, h - 6, focus_cx + 24, h - 4),
                fill=PALETTE["active_glow"], outline="", tags="dyn",
            )

            for i, name in enumerate(self._tabs):
                cx = x0 + (i + 0.5) * seg_w
                dist = abs(i - self._focus_pos)
                is_hov = (name == self._hover)

                if dist < 0.35:
                    fg = PALETTE["active_glow"]
                    scale = 1.16 - 0.12 * dist
                elif is_hov:
                    fg = PALETTE["text_primary"]
                    scale = 1.05
                else:
                    fg = PALETTE["text_secondary"]
                    scale = 0.94

                self._draw_xmb_icon(name, cx, icon_y, fg, scale)
                self.create_text(cx, label_y, text=_tracked_caps(name), fill=fg, font=("Segoe UI", 8), tags="dyn")


    class CanvasCheckbox(tk.Canvas):
        """Obsidian crystal checkbox matching the browser preview (replaces native Win95 Checkbutton)."""
        def __init__(self, parent, text: str, variable: tk.BooleanVar, command=None, parent_bg: str | None = None, height: int = 24):
            bg_c = parent_bg or PALETTE["panel_bg"]
            super().__init__(parent, height=height, bg=bg_c, highlightthickness=0, bd=0, cursor="hand2")
            self._text = text
            self._var = variable
            self._command = command
            self._height = height
            self._hover = False
            self._last_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Enter>", lambda _e: self._set_hover(True))
            self.bind("<Leave>", lambda _e: self._set_hover(False))
            self.bind("<Button-1>", self._on_click)
            self._var.trace_add("write", lambda *_: self._draw())
            self._draw()

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def _set_hover(self, val: bool) -> None:
            if self._hover != val:
                self._hover = val
                self._draw()

        def _on_click(self, _event=None) -> None:
            nxt = not bool(self._var.get())
            play_ps5_sfx("select")
            self._var.set(nxt)
            if self._command:
                self._command(nxt)

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            h = max(self.winfo_height(), self._height)
            cy = h / 2.0
            checked = bool(self._var.get())
            x1, y1, x2, y2 = 2.0, cy - 7.0, 16.0, cy + 7.0
            fill_c = "#171D28" if checked else "#040508"
            out_c = PALETTE["active_glow"] if (checked or self._hover) else "#363E4D"
            self.create_polygon(_chamfer_rect_points(x1, y1, x2, y2, 1.5), fill=fill_c, outline=out_c, width=1)
            if checked:
                # Crisp white platinum checkmark polygon inside crystal box
                self.create_polygon(
                    [5.0, cy, 7.8, cy + 3.0, 13.2, cy - 3.2, 12.2, cy - 4.2, 7.8, cy + 1.0, 6.0, cy - 1.0],
                    fill=PALETTE["active_glow"], outline="",
                )
            fg = PALETTE["text_primary"] if (checked or self._hover) else PALETTE["text_secondary"]
            self.create_text(24.0, cy, anchor="w", text=self._text, fill=fg, font=("Segoe UI", 9))


    class CanvasDropdown(tk.Canvas):
        """Obsidian crystal selector matching the dark PS3 XMB styling (keeps Tk menu compatibility)."""
        def __init__(self, parent, variable: tk.StringVar, choices: list[tuple[str, str]] | None = None, on_pick=None, height: int = 30, parent_bg: str | None = None):
            bg_c = parent_bg or PALETTE["panel_bg"]
            super().__init__(parent, height=height, bg=bg_c, highlightthickness=0, bd=0, cursor="hand2")
            self._var = variable
            self._height = height
            self._on_pick = on_pick
            self._hover = False
            self._last_size: tuple[int, int] | None = None
            self._menu = tk.Menu(
                self, tearoff=0,
                bg="#090B10", fg=PALETTE["text_primary"],
                activebackground="#19202D", activeforeground=PALETTE["active_glow"],
                font=("Consolas", 8),
            ) if hasattr(tk, "Menu") else None
            self._choices: list[tuple[str, str]] = []
            self.set_choices(choices or [(str(variable.get()), str(variable.get()))])
            self.bind("<Configure>", self._on_configure)
            self.bind("<Enter>", lambda _e: self._set_hover(True))
            self.bind("<Leave>", lambda _e: self._set_hover(False))
            self.bind("<Button-1>", self._open_menu)
            self._var.trace_add("write", lambda *_: self._draw())
            self._draw()

        def set_choices(self, choices: list[tuple[str, str]]) -> None:
            self._choices = list(choices)
            if self._menu is not None:
                self._menu.delete(0, "end")
                for label, val in self._choices:
                    self._menu.add_command(
                        label=label,
                        command=lambda l=label, v=val: self._pick(l, v),
                    )

        def _pick(self, label: str, val: str) -> None:
            play_ps5_sfx("select")
            self._var.set(label)
            if self._on_pick:
                self._on_pick(val, label)

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def _set_hover(self, val: bool) -> None:
            if self._hover != val:
                self._hover = val
                self._draw()

        def _open_menu(self, event=None) -> None:
            if self._menu is not None and hasattr(self._menu, "tk_popup") and hasattr(self, "winfo_rootx"):
                try:
                    play_ps5_sfx("nav")
                    rx = self.winfo_rootx()
                    ry = self.winfo_rooty() + max(self.winfo_height(), self._height)
                    self._menu.tk_popup(rx, ry)
                except Exception:
                    pass

        def __getitem__(self, key):
            if key == "menu":
                return self._menu
            return super().__getitem__(key)

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            w = max(self.winfo_width(), 160)
            h = max(self.winfo_height(), self._height)
            rim = PALETTE["active_core"] if self._hover else PALETTE["gunmetal"]
            bg = "#0E121A" if self._hover else "#05070B"
            self.create_polygon(_chamfer_rect_points(0, 0, w - 1, h - 1, 1.5), fill=bg, outline=rim, width=1)
            self.create_polygon(_rect_points(2, 1, w - 3, 2), fill=PALETTE["silver_edge"] if self._hover else PALETTE["gunmetal_dark"], outline="")
            self.create_text(10, h / 2.0, anchor="w", text=str(self._var.get()), fill=PALETTE["text_primary"], font=("Consolas", 8))
            cx, cy = w - 14.0, h / 2.0
            self.create_polygon([cx - 4, cy - 2, cx + 4, cy - 2, cx, cy + 3], fill=PALETTE["active_core"], outline="")


    class CanvasScrollbar(tk.Canvas):
        """Sleek pure-black obsidian vertical scrollbar replacing jarring white Win32 Scrollbar."""
        def __init__(self, parent, command=None, width: int = 10):
            super().__init__(parent, width=width, bg=PALETTE["window_bg"], highlightthickness=0, bd=0, cursor="hand2")
            self._command = command
            self._width = width
            self._first = 0.0
            self._last = 1.0
            self._hover = False
            self._dragging = False
            self._last_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Enter>", lambda _e: self._set_hover(True))
            self.bind("<Leave>", lambda _e: self._set_hover(False))
            self.bind("<ButtonPress-1>", self._on_drag)
            self.bind("<B1-Motion>", self._on_drag)
            self.bind("<ButtonRelease-1>", lambda _e: setattr(self, "_dragging", False))
            self._draw()

        def set(self, first, last) -> None:
            try:
                f = max(0.0, min(1.0, float(first)))
                l = max(f, min(1.0, float(last)))
            except Exception:
                return
            if abs(f - self._first) > 0.002 or abs(l - self._last) > 0.002:
                self._first, self._last = f, l
                self._draw()

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def _set_hover(self, val: bool) -> None:
            if self._hover != val:
                self._hover = val
                self._draw()

        def _on_drag(self, event) -> None:
            self._dragging = True
            h = max(self.winfo_height(), 40)
            span = max(0.05, self._last - self._first)
            if span >= 0.99 or not self._command:
                return
            target = min(max(0.0, (getattr(event, "y", 0) / h) - span * 0.5), 1.0 - span)
            self._command("moveto", target)

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            w = max(self.winfo_width(), self._width)
            h = max(self.winfo_height(), 40)
            self.create_polygon(_rect_points(0, 0, w, h), fill="#030407", outline="")
            span = self._last - self._first
            if span < 0.995:
                y1 = max(2.0, self._first * h)
                y2 = min(h - 2.0, max(y1 + 22.0, self._last * h))
                thumb_col = PALETTE["chrome_bright"] if (self._hover or self._dragging) else "#2B3240"
                self.create_polygon(_rect_points(2, y1, w - 2, y2), fill=thumb_col, outline="")


    class CanvasSegmented(tk.Canvas):
        """
        Joined black-obsidian segments: #020305 track, 1px hairline dividers,
        #161B24 selected obsidian glass with crisp #E8EEF5 rim and white top glint.
        """
        def __init__(self, parent, options: list[str], variable: tk.StringVar, command=None, height: int = 30):
            super().__init__(
                parent,
                height=height,
                bg=PALETTE["panel_bg"],
                highlightthickness=0,
                bd=0,
                cursor="hand2",
            )
            self._seg_options = options
            self._var = variable
            self._command = command
            self._height = height
            self._hover_idx: int | None = None
            self._last_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Motion>", self._on_motion)
            self.bind("<Leave>", lambda _e: self._set_hover(None))
            self.bind("<Button-1>", self._on_click)
            self._var.trace_add("write", lambda *_: self._draw())
            self._draw()

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def _set_hover(self, idx: int | None) -> None:
            if self._hover_idx != idx:
                self._hover_idx = idx
                self._draw()

        def _on_motion(self, event) -> None:
            w = max(self.winfo_width(), 100)
            seg_w = w / max(1, len(self._seg_options))
            idx = min(len(self._seg_options) - 1, max(0, int(event.x // seg_w)))
            self._set_hover(idx)

        def _on_click(self, event) -> None:
            w = max(self.winfo_width(), 100)
            seg_w = w / max(1, len(self._seg_options))
            idx = min(len(self._seg_options) - 1, max(0, int(event.x // seg_w)))
            chosen = self._seg_options[idx]
            if self._var.get() != chosen:
                play_ps5_sfx("select")
                self._var.set(chosen)
                if self._command:
                    self._command(chosen)

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            w = max(self.winfo_width(), 240)
            h = max(self.winfo_height(), self._height)

            self.create_polygon(_rect_points(0, 0, w - 1, h - 1), fill="#020305", outline=PALETTE["gunmetal"], width=1)

            n = max(1, len(self._seg_options))
            seg_w = (w - 2) / n
            current = self._var.get()

            for i, opt in enumerate(self._seg_options):
                x1 = 1 + i * seg_w
                x2 = x1 + seg_w
                is_sel = (opt == current)
                is_hov = (i == self._hover_idx)

                if is_sel:
                    self.create_polygon(
                        _rect_points(x1, 1, x2, h - 2),
                        fill="#161B24",
                        outline=PALETTE["active_core"],
                        width=1,
                    )
                    self.create_polygon(_rect_points(x1 + 1, 1, x2 - 1, 2), fill=PALETTE["active_glow"], outline="")
                    fg = PALETTE["active_glow"]
                else:
                    if is_hov:
                        self.create_polygon(_rect_points(x1, 1, x2, h - 2), fill="#0D1016", outline="")
                    elif i > 0:
                        self.create_polygon(_rect_points(x1, 2, x1 + 1, h - 2), fill=PALETTE["gunmetal_dark"], outline="")
                    fg = PALETTE["text_primary"] if is_hov else PALETTE["text_secondary"]

                self.create_text((x1 + x2) / 2.0, h / 2.0, text=_tracked_caps(opt), fill=fg, font=("Segoe UI", 8))


    class CanvasSlider(tk.Canvas):
        """
        Browser-matched SmoothQualitySlider: 3px recessed groove, glowing platinum
        track fill, machined vertical brushed-chrome fader dial, and clickable
        calibrated scale ticks (14, 18, 20, 24, 28, 30).
        """
        TICKS = (14, 18, 20, 24, 28, 30)

        def __init__(
            self,
            parent,
            variable: tk.IntVar,
            min_val: int = 14,
            max_val: int = 30,
            command=None,
            height: int = 44,
        ):
            super().__init__(
                parent,
                height=height,
                bg=PALETTE["panel_bg"],
                highlightthickness=0,
                bd=0,
                cursor="hand2",
                takefocus=1,
            )
            self._var = variable
            self._min = min_val
            self._max = max_val
            self._command = command
            self._height = height
            self._hover = False
            self._dragging = False
            self._closed = False
            self._display_val: float = float(variable.get())
            self._anim_job = None
            self._last_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self.bind("<Enter>", lambda _e: self._set_hover(True))
            self.bind("<Leave>", lambda _e: self._set_hover(False))
            self.bind("<Button-1>", self._on_press)
            self.bind("<B1-Motion>", self._on_drag)
            self.bind("<ButtonRelease-1>", self._on_release)
            self.bind("<Left>", lambda _e: self._nudge(-1))
            self.bind("<Down>", lambda _e: self._nudge(-1))
            self.bind("<Right>", lambda _e: self._nudge(1))
            self.bind("<Up>", lambda _e: self._nudge(1))
            self.bind("<Destroy>", lambda _e: self.cancel_timers())
            self._var.trace_add("write", self._on_var_write)
            self._draw()

        def cancel_timers(self) -> None:
            self._closed = True
            if self._anim_job and hasattr(self, "after_cancel"):
                try:
                    self.after_cancel(self._anim_job)
                except Exception:
                    pass
            self._anim_job = None

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._last_size:
                self._last_size = sz
                self._draw()

        def _set_hover(self, val: bool) -> None:
            if self._hover != val:
                self._hover = val
                self._draw()

        def _nudge(self, delta: int) -> str:
            cur = int(self._var.get())
            nxt = max(self._min, min(self._max, cur + delta))
            if nxt != cur:
                play_ps5_sfx("nav")
                self._var.set(nxt)
                if self._command:
                    self._command(nxt)
            return "break"

        def _on_var_write(self, *_) -> None:
            if not self._dragging:
                self._animate_to_var()

        def _animate_to_var(self) -> None:
            if self._closed:
                return
            if hasattr(self, "winfo_exists") and not self.winfo_exists():
                return
            target = float(self._var.get())
            diff = target - self._display_val
            if abs(diff) < 0.02 or not hasattr(self, "after"):
                self._display_val = target
                self._anim_job = None
                try:
                    self._draw()
                except Exception:
                    pass
                return
            self._display_val += diff * 0.30
            try:
                self._draw()
                if self._anim_job and hasattr(self, "after_cancel"):
                    self.after_cancel(self._anim_job)
                self._anim_job = self.after(16, self._animate_to_var)
            except Exception:
                self._display_val = target
                self._anim_job = None

        def _on_press(self, event) -> None:
            try:
                self.focus_set()
            except Exception:
                pass
            # If clicking directly on lower scale ticks row (y >= 26), snap cleanly to nearest printed tick
            if getattr(event, "y", 0) >= 26:
                w = max(self.winfo_width(), 120)
                pad = 12
                usable = max(10, w - 2 * pad)
                ratio = min(1.0, max(0.0, (event.x - pad) / usable))
                approx = self._min + ratio * (self._max - self._min)
                nearest = min(self.TICKS, key=lambda t: abs(t - approx))
                if abs(nearest - approx) <= 1.2:
                    if nearest != self._var.get():
                        play_ps5_sfx("nav")
                        self._var.set(nearest)
                        if self._command:
                            self._command(nearest)
                    self._animate_to_var()
                    return
            self._on_drag(event)

        def _on_drag(self, event) -> None:
            self._dragging = True
            w = max(self.winfo_width(), 120)
            pad = 12
            usable = max(10, w - 2 * pad)
            ratio = min(1.0, max(0.0, (event.x - pad) / usable))
            self._display_val = self._min + ratio * (self._max - self._min)
            val = int(round(self._display_val))
            if val != self._var.get():
                play_ps5_sfx("nav")
                self._var.set(val)
                if self._command:
                    self._command(val)
            self._draw()

        def _on_release(self, _event) -> None:
            if self._dragging:
                self._dragging = False
                self._animate_to_var()

        def _draw(self) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            self.delete("all")
            w = max(self.winfo_width(), 240)
            pad = 12
            cy = 14.0

            self.create_polygon(_rect_points(pad, cy - 1.5, w - pad, cy + 1.5), fill="#141820", outline=PALETTE["gunmetal_dark"], width=1)

            ratio = (self._display_val - self._min) / max(1, (self._max - self._min))
            ratio = min(1.0, max(0.0, ratio))
            kx = pad + ratio * (w - 2 * pad)

            if kx > pad + 2:
                self.create_polygon(_rect_points(pad, cy - 1.5, kx, cy + 1.5), fill=PALETTE["active_core"], outline="")
                if self._hover:
                    self.create_polygon(_rect_points(pad, cy - 2.5, kx, cy - 1.5), fill="#6C7789", outline="")

            kw, kh = 6, 9
            self.create_polygon(
                _rect_points(kx - kw, cy - kh, kx + kw, cy + kh),
                fill="#2B313B",
                outline=PALETTE["active_glow"] if self._hover else PALETTE["active_core"],
                width=1,
            )
            self.create_polygon(
                _rect_points(kx - kw + 1, cy - kh + 1, kx + kw - 1, cy - kh + 2),
                fill=PALETTE["active_glow"], outline="",
            )
            self.create_polygon(
                _rect_points(kx - 1, cy - kh + 4, kx + 1, cy + kh - 4),
                fill=PALETTE["active_glow"], outline="",
            )

            # Calibrated scale ticks beneath track (matches SmoothQualitySlider)
            cur_int = int(round(self._display_val))
            for tick in self.TICKS:
                if self._min <= tick <= self._max:
                    tr = (tick - self._min) / max(1, (self._max - self._min))
                    tx = pad + tr * (w - 2 * pad)
                    is_cur = (tick == cur_int)
                    self.create_text(
                        tx, 35, text=str(tick),
                        fill=PALETTE["active_glow"] if is_cur else "#7C8694",
                        font=("Consolas", 8),
                    )


    class CanvasProgressBar(tk.Canvas):
        """
        Precision monochrome silver-white progress groove or segmented LED-block readout.
        """
        def __init__(
            self,
            parent,
            height: int = 6,
            fill_color: str = PALETTE["active_core"],
            segmented: bool = False,
            parent_bg: str | None = None,
        ):
            super().__init__(
                parent,
                height=height,
                bg=parent_bg or PALETTE["panel_bg"],
                highlightthickness=0,
                bd=0,
            )
            self._pct = 0.0
            self._fill = fill_color
            self._height = height
            self._segmented = segmented
            self._static_size: tuple[int, int] | None = None
            self.bind("<Configure>", self._on_configure)
            self._draw(force_static=True)

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._static_size:
                self._draw(force_static=True)

        def set_progress(self, pct: float, fill_color: str | None = None) -> None:
            new_pct = max(0.0, min(100.0, pct))
            new_fill = fill_color or self._fill
            if abs(new_pct - self._pct) >= 0.05 or new_fill != self._fill or (new_pct in (0.0, 100.0) and new_pct != self._pct):
                self._pct = new_pct
                self._fill = new_fill
                self._draw(force_static=False)

        def _draw(self, force_static: bool = False) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            w = max(self.winfo_width(), 120)
            h = max(self.winfo_height(), self._height)
            cur_sz = (w, h)

            if force_static or self._static_size != cur_sz:
                self._static_size = cur_sz
                self.delete("all")
                self.create_polygon(
                    _rect_points(0, 0, w - 1, h - 1),
                    fill=PALETTE["window_bg"],
                    outline=PALETTE["gunmetal_dark"],
                    width=1,
                )
                if self._segmented:
                    n_blocks = max(18, min(48, int(w // 12)))
                    gap = 2.0
                    inner_w = max(10.0, w - 4.0)
                    bw = (inner_w - gap * (n_blocks - 1)) / n_blocks
                    for i in range(n_blocks):
                        bx1 = 2.0 + i * (bw + gap)
                        self.create_polygon(
                            _rect_points(bx1, 1, bx1 + bw, h - 2),
                            fill=PALETTE["raised_bg"],
                            outline="",
                        )
            else:
                self.delete("dyn")

            if self._segmented:
                n_blocks = max(18, min(48, int(w // 12)))
                gap = 2.0
                inner_w = max(10.0, w - 4.0)
                bw = (inner_w - gap * (n_blocks - 1)) / n_blocks
                lit_count = int(round((self._pct / 100.0) * n_blocks)) if self._pct > 0 else 0
                for i in range(lit_count):
                    bx1 = 2.0 + i * (bw + gap)
                    is_head = (i == lit_count - 1 and self._pct < 100.0)
                    col = PALETTE["active_glow"] if is_head else self._fill
                    self.create_polygon(_rect_points(bx1, 1, bx1 + bw, h - 2), fill=col, outline="", tags="dyn")
                return

            if self._pct > 0.3:
                fw = max(4.0, (self._pct / 100.0) * (w - 2))
                fx2 = min(w - 2, 1.0 + fw)
                self.create_polygon(_rect_points(1, 1, fx2, h - 2), fill=self._fill, outline="", tags="dyn")
                lead_x1 = max(1.0, fx2 - 3.0)
                self.create_polygon(_rect_points(lead_x1, 1, fx2, h - 2), fill=PALETTE["active_glow"], outline="", tags="dyn")


    class VFDDisplay(tk.Canvas):
        """
        Pure-black crystal Sony HT-IV300 VFD display matching VfdPanel.tsx:
        Smooth obsidian sheen + gently flowing silk ribbon inside the glass,
        clear two-column readout (status/channel lamps + framed digital readout),
        and bottom silk filament + 32-block LED meter.
        """
        CHANNELS = ["L", "C", "R", "LS", "LFE", "RS"]
        LED_BLOCKS = 32

        def __init__(self, parent, height: int = 148):
            super().__init__(
                parent,
                height=height,
                bg=PALETTE["panel_bg"],
                highlightthickness=0,
                bd=0,
            )
            self._height = height
            self._pct = 0.0
            self._file_idx = 0
            self._file_total = 0
            self._pipeline = "STANDBY"
            self._speed = "--"
            self._active = False
            self._tick = 0
            self._sweep_pos = 0.0
            self._wave_phase = 0.4
            self._sweep_job = None
            self._closed = False
            self._static_size: tuple[int, int] | None = None
            self._step_counter = 0
            self._last_state_key: tuple | None = None
            self._last_draw_ts = 0.0
            self.bind("<Configure>", self._on_configure)
            self.bind("<Destroy>", lambda _e: self.cancel_timers())
            self._draw(force_static=True)
            self._run_startup_sweep()

        def cancel_timers(self) -> None:
            self._closed = True
            if self._sweep_job and hasattr(self, "after_cancel"):
                try:
                    self.after_cancel(self._sweep_job)
                except Exception:
                    pass
            self._sweep_job = None

        def _on_configure(self, event) -> None:
            sz = (getattr(event, "width", 0), getattr(event, "height", 0))
            if sz != self._static_size:
                self._draw(force_static=True)

        def _run_startup_sweep(self) -> None:
            if self._closed:
                return
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            if self._sweep_pos < 1.0:
                self._sweep_pos = min(1.0, self._sweep_pos + 0.14)
                try:
                    self._draw(force_static=False)
                except Exception:
                    return
                if hasattr(self, "after"):
                    try:
                        self._sweep_job = self.after(24, self._run_startup_sweep)
                    except Exception:
                        self._sweep_pos = 1.0

        def update_state(
            self,
            pct: float = 0.0,
            file_idx: int = 0,
            file_total: int = 0,
            pipeline: str = "STANDBY",
            speed: str = "--",
            active: bool = False,
        ) -> None:
            clamped_pct = max(0.0, min(100.0, pct))
            norm_pipe = pipeline or "STANDBY"
            norm_spd = speed or "--"
            state_key = (round(clamped_pct, 1), file_idx, file_total, norm_pipe, norm_spd, active)
            if state_key == self._last_state_key:
                return
            self._last_state_key = state_key
            self._pct = clamped_pct
            self._file_idx = file_idx
            self._file_total = file_total
            self._pipeline = norm_pipe
            self._speed = norm_spd
            self._active = active
            self._draw(force_static=False)

        def step_animation(self) -> None:
            if self._active and not self._closed:
                if (time.monotonic() - self._last_draw_ts) < 0.10:
                    return
                self._step_counter += 1
                if self._step_counter % 2 == 0:
                    self._tick = (self._tick + 1) % 6
                self._wave_phase = (self._wave_phase + 0.10) % (math.pi * 2.0)
                self._draw(force_static=False)

        def _draw(self, force_static: bool = False) -> None:
            if hasattr(self, "winfo_exists"):
                try:
                    if not self.winfo_exists():
                        return
                except Exception:
                    return
            w = max(self.winfo_width(), 440)
            h = max(self.winfo_height(), self._height)
            cur_sz = (w, h)
            split_x = max(296.0, w - 172.0)
            track_x1, track_x2 = 18.0, w - 18.0
            track_w = max(40.0, track_x2 - track_x1)
            gap = 2.0
            bw = (track_w - gap * (self.LED_BLOCKS - 1)) / self.LED_BLOCKS
            lamp_x0 = 18
            lamp_y1, lamp_y2 = 70, 93

            if force_static or self._static_size != cur_sz:
                self._static_size = cur_sz
                self.delete("all")

                bezel_pts = _chamfer_rect_points(1, 1, w - 1, h - 1, 5.0)
                self.create_polygon(bezel_pts, fill="#020304", outline=PALETTE["gunmetal"], width=1)
                self.create_polygon(_rect_points(6, 1, w - 6, 2), fill=PALETTE["silver_edge"], outline="")

                inner_pts = _chamfer_rect_points(3, 3, w - 3, h - 3, 4.0)
                self.create_polygon(inner_pts, fill="#010203", outline=PALETTE["gunmetal_dark"], width=1)

                # Smooth low-contrast diagonal crystal sheen without colliding triangles over text
                self.create_polygon([4, 4, w * 0.28, 4, w * 0.14, h - 4, 4, h - 4], fill="#05070B", outline="")
                self.create_polygon([w * 0.72, 4, w - 4, 4, w - 4, h * 0.78, w * 0.84, h - 4], fill="#05070C", outline="")

                self.create_text(
                    18, 20, anchor="w",
                    text="USB 5.1CH PLAYBACK",
                    fill=PALETTE["text_secondary"],
                    font=("Segoe UI", 8),
                )
                self.create_polygon(_rect_points(18, 60, split_x - 16, 61), fill=PALETTE["gunmetal_dark"], outline="")
                self.create_polygon(_rect_points(18, 105, w - 18, 106), fill=PALETTE["gunmetal_dark"], outline="")

                # Unlit channel lamp sockets cached statically
                for i, ch in enumerate(self.CHANNELS):
                    lx1 = lamp_x0 + i * 44
                    lx2 = lx1 + 38
                    self.create_polygon(_rect_points(lx1, lamp_y1, lx2, lamp_y2), fill="#07080B", outline="#181C24", width=1)
                    self.create_text((lx1 + lx2) / 2.0, (lamp_y1 + lamp_y2) / 2.0, text=ch, fill=PALETTE["text_disabled"], font=("Consolas", 8))

                # Unlit progress filament groove + 32 unlit LED blocks cached statically
                self.create_polygon(_rect_points(track_x1, 115, track_x2, 117), fill="#101319", outline="")
                for idx in range(self.LED_BLOCKS):
                    bx1 = track_x1 + idx * (bw + gap)
                    self.create_polygon(_rect_points(bx1, 124, bx1 + bw, 129), fill="#101319", outline="")
            else:
                self.delete("dyn")

            _xmb_wave_ribbon(self, w - 10, h * 0.65, amp=5.5, thickness=9.0, phase=self._wave_phase, fill="#0A0E15", tags="dyn")
            _xmb_wave_ribbon(self, w - 10, h * 0.69, amp=4.0, thickness=1.8, phase=self._wave_phase + 0.3, fill="#1B2230", tags="dyn")

            file_str = (
                f"FILE {self._file_idx}/{self._file_total} · H.264"
                if self._file_total > 0 else "READY FOR QUEUE"
            )
            self.create_text(
                split_x - 16, 43, anchor="e",
                text=file_str,
                fill=PALETTE["text_secondary"],
                font=("Consolas", 8),
                tags="dyn",
            )
            if self._active:
                pipe_color = PALETTE["amber"] if self._pipeline.upper() == "CPU" else PALETTE["active_glow"]
            else:
                pipe_color = PALETTE["text_secondary"]

            self.create_text(
                18, 43, anchor="w",
                text=self._pipeline.upper(),
                fill=pipe_color,
                font=("Consolas", 14),
                tags="dyn",
            )

            if self._active:
                for i, ch in enumerate(self.CHANNELS):
                    lit = (i == self._tick) or (i == (self._tick + 1) % 6) or (ch in ("L", "C", "R") and self._tick % 2 == 0)
                    if lit:
                        lx1 = lamp_x0 + i * 44
                        lx2 = lx1 + 38
                        self.create_polygon(_rect_points(lx1, lamp_y1, lx2, lamp_y2), fill="#161B24", outline=PALETTE["active_glow"], width=1, tags="dyn")
                        self.create_text((lx1 + lx2) / 2.0, (lamp_y1 + lamp_y2) / 2.0, text=ch, fill=PALETTE["active_glow"], font=("Consolas", 8), tags="dyn")

            box_x1, box_y1, box_x2, box_y2 = w - 156, 16, w - 18, 70
            self.create_polygon(
                _rect_points(box_x1, box_y1, box_x2, box_y2),
                fill="#101319" if self._active else "#040507",
                outline="#7E8898" if self._active else "#181C24",
                width=1,
                tags="dyn",
            )
            pct_str = f"{self._pct:5.1f}%" if (self._active or self._pct > 0) else "0.0%"
            self.create_text(
                box_x2 - 12, (box_y1 + box_y2) / 2.0, anchor="e",
                text=pct_str.strip(),
                fill=PALETTE["vfd_digit"] if self._active else PALETTE["text_secondary"],
                font=("Consolas", 21),
                tags="dyn",
            )
            spd_str = f"SPD {self._speed}" if self._speed and self._speed != "--" else "SPD --"
            self.create_text(
                box_x2, 86, anchor="e",
                text=spd_str,
                fill=PALETTE["active_core"],
                font=("Consolas", 9),
                tags="dyn",
            )

            if self._active or self._pct > 0.2:
                fw = max(3.0, (self._pct / 100.0) * track_w)
                self.create_polygon(_rect_points(track_x1, 115, min(track_x2, track_x1 + fw), 117), fill=PALETTE["active_glow"], outline="", tags="dyn")

            lit_blocks = max(1, int(round((self._pct / 100.0) * self.LED_BLOCKS))) if (self._active or self._pct > 0) else 0
            for idx in range(lit_blocks):
                bx1 = track_x1 + idx * (bw + gap)
                col = PALETTE["active_glow"] if (idx == lit_blocks - 1 and self._active) else "#BFC8D4"
                self.create_polygon(_rect_points(bx1, 124, bx1 + bw, 129), fill=col, outline="", tags="dyn")

            if 0.0 < self._sweep_pos < 1.0:
                sx = 6 + self._sweep_pos * (w - 12)
                self.create_polygon(_rect_points(max(6, sx - 24), 5, min(w - 6, sx), h - 5), fill="#161B24", outline="", tags="dyn")
                self.create_polygon(_rect_points(max(6, sx - 3), 5, min(w - 6, sx), h - 5), fill=PALETTE["active_glow"], outline="", tags="dyn")

            self._last_draw_ts = time.monotonic()


# ---------------------------------------------------------------------------
# Main Tkinter Application
# ---------------------------------------------------------------------------

class IV300ConverterApp:
    def __init__(self, root):
        self.root = root
        self.settings = ConversionSettings()
        self.system_profile = detect_system_profile()
        self.items: list[QueueItem] = []
        self.logs: list[str] = []
        self.ui_queue: queue.Queue = queue.Queue()
        self.stop_event = threading.Event()
        self.worker_thread: threading.Thread | None = None
        self.active_proc_holder: dict = {"proc": None}
        self.is_running = False
        self.ffmpeg_pair: tuple[str, str] | None = find_ffmpeg()
        self._closed = False
        self._poll_job = None
        self._vfd_anim_job = None
        self._startup_sfx_job = None
        self._ffmpeg_prompt_job = None
        self._row_cache: list[str] = []

        threading.Thread(target=_prewarm_ps5_sfx, daemon=True).start()
        self._configure_window()
        self._init_vars()
        set_ps5_sfx_enabled(self.settings.sfx_enabled)
        self._build_ui()
        self._refresh_save_to_label()
        self._refresh_plex_preview()
        self._refresh_video_spec_summary()
        self._poll_ui_queue()

        if hasattr(self.root, "protocol"):
            self.root.protocol("WM_DELETE_WINDOW", self._on_close)

        if hasattr(self.root, "after"):
            self._startup_sfx_job = self.root.after(180, lambda: play_ps5_sfx("startup"))

        if self.ffmpeg_pair is None and hasattr(self.root, "after"):
            self._ffmpeg_prompt_job = self.root.after(250, self._prompt_ffmpeg_download)

        for meth in ("update_idletasks", "deiconify", "lift", "focus_force"):
            fn = getattr(self.root, meth, None)
            if callable(fn):
                try:
                    fn()
                except Exception:
                    pass

    def _configure_window(self) -> None:
        self.root.title(f"{APP_NAME} — Sony HT-IV300")
        self.root.configure(bg=PALETTE["window_bg"])
        try:
            screen_w = self.root.winfo_screenwidth()
            screen_h = self.root.winfo_screenheight()
        except Exception:
            screen_w, screen_h = 1440, 900

        # Safe HiDPI scaling hint for macOS Retina & Linux HiDPI displays
        if not is_windows():
            try:
                px_per_inch = float(self.root.winfo_fpixels("1i"))
                scale = max(1.0, min(2.2, px_per_inch / 72.0 if sys.platform == "darwin" else px_per_inch / 96.0))
                if scale > 1.1:
                    self.root.tk.call("tk", "scaling", scale)
            except Exception:
                pass

        max_w = max(640, screen_w - 32)
        max_h = max(440, screen_h - 56)
        win_w = min(1160, max_w, max(880, screen_w - 64))
        win_h = min(840, max_h, max(620, screen_h - 56))
        x = max(8, (screen_w - win_w) // 2)
        y = max(8, (screen_h - win_h) // 2)
        self.root.geometry(f"{win_w}x{win_h}+{x}+{y}")
        self.root.minsize(min(760, win_w), min(540, win_h))

        # Set icon if present next to script/exe or inside PyInstaller _MEIPASS bundle
        ico_candidates = [get_app_base_dir() / "iv300.ico"]
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            ico_candidates.append(Path(meipass) / "iv300.ico")
        for ico_path in ico_candidates:
            if ico_path.is_file():
                try:
                    self.root.iconbitmap(str(ico_path))
                    break
                except Exception:
                    pass
        apply_dark_titlebar(self.root)

    def _init_vars(self) -> None:
        self.v_encoder = tk.StringVar(value=self.settings.encoder)
        self.v_preset = tk.StringVar(value=self.settings.preset)
        self.v_quality = tk.IntVar(value=self.settings.quality)
        self.v_scale_mode = tk.StringVar(value=self.settings.scale_mode)
        self.v_tonemap = tk.BooleanVar(value=self.settings.tonemap_hdr)

        self.v_audio_mode = tk.StringVar(value=self.settings.audio_mode)
        self.v_audio_fmt = tk.StringVar(value=self.settings.audio_format)
        self.v_audio_br = tk.StringVar(value=self.settings.audio_bitrate)
        self.v_upmix = tk.BooleanVar(value=self.settings.upmix_stereo)

        self.v_sub_mode = tk.StringVar(value=self.settings.subtitle_mode)
        self.v_burn_source = tk.StringVar(value="Auto (first external or embedded text)")

        self.v_save_to = tk.StringVar(value=self.settings.save_to_dir)
        self.v_plex_layout = tk.BooleanVar(value=self.settings.plex_layout)

        for v in (self.v_scale_mode, self.v_audio_mode, self.v_audio_fmt, self.v_audio_br, self.v_upmix):
            if hasattr(v, "trace_add"):
                try:
                    v.trace_add("write", lambda *_: self._update_vfd_meta())
                except Exception:
                    pass
        for v in (self.v_encoder, self.v_preset, self.v_quality, self.v_scale_mode, self.v_tonemap):
            if hasattr(v, "trace_add"):
                try:
                    v.trace_add("write", lambda *_: self._refresh_video_spec_summary())
                except Exception:
                    pass
        for v in (self.v_save_to, self.v_plex_layout):
            if hasattr(v, "trace_add"):
                try:
                    v.trace_add("write", lambda *_: self._refresh_plex_preview())
                except Exception:
                    pass

    def _sync_settings_from_vars(self) -> None:
        self.settings.encoder = self.v_encoder.get()
        self.settings.preset = self.v_preset.get()
        self.settings.quality = self.v_quality.get()
        self.settings.scale_mode = self.v_scale_mode.get()
        self.settings.tonemap_hdr = self.v_tonemap.get()

        self.settings.audio_mode = self.v_audio_mode.get()
        self.settings.audio_format = self.v_audio_fmt.get()
        self.settings.audio_bitrate = self.v_audio_br.get()
        self.settings.upmix_stereo = self.v_upmix.get()

        self.settings.subtitle_mode = self.v_sub_mode.get()
        self.settings.save_to_dir = self.v_save_to.get()
        self.settings.plex_layout = self.v_plex_layout.get()

    def _update_vfd_meta(self) -> None:
        if not hasattr(self, "lbl_vfd_meta"):
            return
        scale_str = "1920x1080 FIXED" if self.v_scale_mode.get() == "Always 1080p" else "1080P MAX · HIGH@L4.1"
        amode = self.v_audio_mode.get()
        if amode == "Keep original":
            aud_str = "AUDIO PASSTHROUGH"
        else:
            upmix = " · UPMIX 5.1" if self.v_upmix.get() else ""
            aud_str = f"{self.v_audio_fmt.get().upper()} ({self.v_audio_br.get().upper()}){upmix}"
        self.lbl_vfd_meta.configure(text=f"HT-IV300 DISPLAY  ·  {scale_str}  ·  {aud_str}")

    def _cycle_tab(self, step: int) -> None:
        tabs = ["Video", "Audio", "Subtitles", "Output"]
        if self.active_tab not in tabs:
            return
        nxt = tabs[(tabs.index(self.active_tab) + step) % len(tabs)]
        if nxt != self.active_tab:
            play_ps5_sfx("nav")
            self._select_tab(nxt)

    def _refresh_video_spec_summary(self) -> None:
        if not hasattr(self, "lbl_video_spec"):
            return
        enc = self.v_encoder.get()
        pre = self.v_preset.get()
        q = int(self.v_quality.get())
        scale_txt = "1920x1080 Fixed (Lanczos)" if self.v_scale_mode.get() == "Always 1080p" else "1080p Max (Lanczos)"
        tm_txt = "Hable HDR->SDR (BT.709)" if self.v_tonemap.get() else "Direct 8-bit yuv420p"
        if enc == "NVIDIA NVENC":
            nv_pre = {"Fast": "p2", "Balanced": "p4", "Best": "p6"}.get(pre, "p4")
            chain = "01 GPU FAST -> 02 GPU -> 03 GPU SW -> 04 CPU x264"
            primary = f"h264_nvenc · {nv_pre} · CQ {q} (CPU fallback CRF {q + 2})"
        else:
            x_pre = {"Fast": "veryfast", "Balanced": "medium", "Best": "slow"}.get(pre, "medium")
            chain = "01 CPU x264 (libx264 High@L4.1)"
            primary = f"libx264 · {x_pre} · CRF {q}"
        self.lbl_video_spec.configure(
            text=(
                f"PRIMARY   {primary}\n"
                f"FILTER    {scale_txt} · {tm_txt}\n"
                f"FALLBACK  {chain}"
            )
        )

    def _refresh_plex_preview(self) -> None:
        if not hasattr(self, "lbl_plex_preview"):
            return
        plex_on = bool(self.v_plex_layout.get())
        save_dir = self.v_save_to.get().strip()
        sample_src = Path("Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.mkv")
        target_item = None
        if hasattr(self, "queue_listbox") and hasattr(self.queue_listbox, "curselection"):
            sel = self.queue_listbox.curselection()
            if sel and 0 <= sel[0] < len(self.items):
                target_item = self.items[sel[0]]
        if target_item is None and self.items:
            target_item = self.items[0]
        if target_item is not None:
            out_path = compute_output_path(target_item.path, save_dir, plex_on)
            try:
                root_base = resolve_save_root(target_item.path, save_dir)
                rel = out_path.relative_to(root_base.parent if not save_dir and plex_on else root_base)
                shown = rel.as_posix()
            except Exception:
                shown = str(out_path)
            self.lbl_plex_preview.configure(text=shown)
        else:
            parsed = parse_plex_media_name(sample_src.name)["relative_path"].as_posix()
            shown = f"(Sample) IV300 Library/{parsed}" if plex_on else f"(Sample) {sample_src.stem}.mkv"
            self.lbl_plex_preview.configure(text=shown)

    def _build_ui(self) -> None:
        # 0. Brushed Smoked-Obsidian Hardware Rail (with interactive top-right SFX toggle)
        self.header_strip = HardwareHeaderStrip(self.root, height=50, on_toggle_sfx=self._toggle_sfx)
        self.header_strip.pack(fill="x")

        # 1. Full-Width Open PS3 XMB Horizontal Category Bar (matches browser preview)
        self.tab_buttons: dict[str, str] = {}
        self.tab_frames: dict[str, tk.Frame] = {}
        self.active_tab = "Video"
        tabs = ["Video", "Audio", "Subtitles", "Output"]
        for tname in tabs:
            self.tab_buttons[tname] = tname

        self.tab_bar = CanvasTabBar(self.root, tabs, on_select=self._select_tab, height=104)
        self.tab_bar.pack(fill="x")
        self.root.bind("<Left>", lambda _e: self._cycle_tab(-1))
        self.root.bind("<Right>", lambda _e: self._cycle_tab(1))

        pad = 16
        outer = tk.Frame(self.root, bg=PALETTE["window_bg"])
        outer.pack(fill="both", expand=True, padx=pad, pady=(8, pad))

        # 2. Main Two-Column Grid: Active XMB Settings (Left) + VFD & Queue (Right)
        main_split = tk.Frame(outer, bg=PALETTE["window_bg"])
        main_split.pack(fill="both", expand=True, pady=(0, 10))
        main_split.grid_columnconfigure(0, weight=5)
        main_split.grid_columnconfigure(1, weight=7)
        main_split.grid_rowconfigure(0, weight=1)

        # Left Panel: Active XMB Category Settings Card
        left_card = tk.Frame(main_split, bg=PALETTE["panel_bg"], highlightbackground=PALETTE["gunmetal"], highlightthickness=1)
        left_card.grid(row=0, column=0, sticky="nsew", padx=(0, 12))
        tk.Frame(left_card, bg=PALETTE["silver_edge"], height=1).pack(fill="x")

        left_hdr = tk.Frame(left_card, bg=PALETTE["panel_bg"])
        left_hdr.pack(fill="x", padx=14, pady=(12, 8))
        title_col = tk.Frame(left_hdr, bg=PALETTE["panel_bg"])
        title_col.pack(side="left", fill="x", expand=True)
        self.lbl_tab_title = tk.Label(
            title_col, text="VIDEO SETTINGS", bg=PALETTE["panel_bg"], fg=PALETTE["active_glow"],
            font=("Segoe UI", 9), anchor="w",
        )
        self.lbl_tab_title.pack(fill="x")
        self.lbl_tab_subtitle = tk.Label(
            title_col, text="Encoder & 1080p Settings", bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"],
            font=("Segoe UI", 8), anchor="w",
        )
        self.lbl_tab_subtitle.pack(fill="x", pady=(1, 0))
        CanvasButton(left_hdr, "Reset", self._reset_defaults, width=68, height=24, parent_bg=PALETTE["panel_bg"], sfx="").pack(side="right")

        tk.Frame(left_card, bg=PALETTE["gunmetal_dark"], height=1).pack(fill="x", padx=14)

        self.tab_container = tk.Frame(left_card, bg=PALETTE["panel_bg"])
        self.tab_container.pack(fill="both", expand=True, padx=14, pady=10)

        self._build_tab_video()
        self._build_tab_audio()
        self._build_tab_subtitles()
        self._build_tab_output()
        self._select_tab("Video")

        tk.Frame(left_card, bg=PALETTE["gunmetal_dark"], height=1).pack(fill="x", padx=14)
        tk.Label(
            left_card,
            text=_tracked_caps(self.system_profile.summary_text),
            bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"], font=("Consolas", 7), anchor="w",
        ).pack(fill="x", padx=14, pady=8)

        # Right Column: Top VFD Hardware Panel + Bottom Conversion Queue & Meters
        right_col = tk.Frame(main_split, bg=PALETTE["window_bg"])
        right_col.grid(row=0, column=1, sticky="nsew")
        right_col.grid_columnconfigure(0, weight=1)
        right_col.grid_rowconfigure(1, weight=1)

        # 2a. VFD Display Card (matches VfdPanel.tsx)
        vfd_card = tk.Frame(right_col, bg=PALETTE["panel_bg"], highlightbackground=PALETTE["gunmetal"], highlightthickness=1)
        vfd_card.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        tk.Frame(vfd_card, bg=PALETTE["silver_edge"], height=1).pack(fill="x")

        vfd_hdr = tk.Frame(vfd_card, bg=PALETTE["panel_bg"])
        vfd_hdr.pack(fill="x", padx=12, pady=(8, 6))
        self.lbl_vfd_meta = tk.Label(
            vfd_hdr, text="HT-IV300 DISPLAY  ·  1080P MAX · HIGH@L4.1  ·  DOLBY DIGITAL (STANDARD)",
            bg=PALETTE["panel_bg"], fg=PALETTE["text_primary"], font=("Consolas", 8), anchor="w",
        )
        self.lbl_vfd_meta.pack(side="left", fill="x", expand=True)

        vfd_wrap = tk.Frame(vfd_card, bg=PALETTE["panel_bg"])
        vfd_wrap.pack(fill="x", padx=10, pady=(0, 10))
        self.vfd = VFDDisplay(vfd_wrap, height=148)
        self.vfd.pack(fill="x")
        self._update_vfd_meta()

        # 2b. Conversion Queue & Progress Card
        right_card = tk.Frame(right_col, bg=PALETTE["panel_bg"], highlightbackground=PALETTE["gunmetal"], highlightthickness=1)
        right_card.grid(row=1, column=0, sticky="nsew")
        tk.Frame(right_card, bg=PALETTE["silver_edge"], height=1).pack(fill="x")

        q_header = tk.Frame(right_card, bg=PALETTE["gloss_top"])
        q_header.pack(fill="x")
        tk.Label(
            q_header, text="CONVERSION QUEUE", bg=PALETTE["gloss_top"], fg=PALETTE["text_primary"],
            font=("Segoe UI", 9),
        ).pack(side="left", padx=(12, 8), pady=8)
        CanvasButton(q_header, "Clear list", self._clear_list, width=82, height=24, parent_bg=PALETTE["gloss_top"], sfx="").pack(side="right", padx=(0, 10), pady=6)
        CanvasButton(q_header, "+ Folder", self._add_folder, width=80, height=24, parent_bg=PALETTE["gloss_top"]).pack(side="right", padx=(0, 6), pady=6)
        CanvasButton(q_header, "+ Files", self._add_files, width=74, height=24, parent_bg=PALETTE["gloss_top"]).pack(side="right", padx=(0, 6), pady=6)

        tk.Frame(right_card, bg=PALETTE["gunmetal_dark"], height=1).pack(fill="x")

        list_wrap = tk.Frame(right_card, bg=PALETTE["window_bg"])
        list_wrap.pack(fill="both", expand=True, padx=10, pady=(8, 6))
        tk.Frame(list_wrap, bg=PALETTE["active_core"], width=2).pack(side="left", fill="y")
        self.queue_listbox = tk.Listbox(
            list_wrap,
            bg=PALETTE["window_bg"],
            fg=PALETTE["text_primary"],
            selectbackground=PALETTE["active_tint"],
            selectforeground=PALETTE["active_glow"],
            activestyle="none",
            highlightbackground=PALETTE["gunmetal_dark"],
            highlightthickness=1,
            relief="flat",
            bd=0,
            font=("Consolas", 9),
        )
        sb = CanvasScrollbar(list_wrap, command=self.queue_listbox.yview, width=10)
        self.queue_listbox.configure(yscrollcommand=sb.set)
        self.queue_listbox.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        self.queue_listbox.bind("<<ListboxSelect>>", self._on_queue_select)
        self.queue_listbox.bind("<Delete>", lambda _e: self._remove_selected())
        self.queue_listbox.bind("<BackSpace>", lambda _e: self._remove_selected())

        # Live Resolved Output Path Preview Strip (matches Plex Parser card)
        plex_strip = tk.Frame(right_card, bg="#030407", highlightbackground=PALETTE["gunmetal_dark"], highlightthickness=1)
        plex_strip.pack(fill="x", padx=10, pady=(0, 8))
        tk.Label(
            plex_strip, text="PLEX TARGET", bg="#030407", fg=PALETTE["text_secondary"],
            font=("Segoe UI", 7),
        ).pack(side="left", padx=(8, 8), pady=5)
        self.lbl_plex_preview = tk.Label(
            plex_strip, text="", bg="#030407", fg=PALETTE["active_core"],
            font=("Consolas", 8), anchor="w",
        )
        self.lbl_plex_preview.pack(side="left", fill="x", expand=True, padx=(0, 8), pady=5)

        # Integrated File + Batch Progress Meters inside Queue Card
        tk.Frame(right_card, bg=PALETTE["gunmetal_dark"], height=1).pack(fill="x", padx=10)
        row1 = tk.Frame(right_card, bg=PALETTE["panel_bg"])
        row1.pack(fill="x", padx=12, pady=(7, 3))
        self.lbl_file_prog = tk.Label(
            row1, text="CURRENT FILE // IDLE", bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"],
            font=("Segoe UI", 8),
        )
        self.lbl_file_prog.pack(side="left")
        self.lbl_eta = tk.Label(
            row1, text="ETA --:--", bg=PALETTE["panel_bg"], fg=PALETTE["vfd_digit"],
            font=("Consolas", 9),
        )
        self.lbl_eta.pack(side="right")

        self.bar_file = CanvasProgressBar(right_card, height=5, fill_color=PALETTE["active_core"], segmented=False)
        self.bar_file.pack(fill="x", padx=12, pady=(0, 6))

        row2 = tk.Frame(right_card, bg=PALETTE["panel_bg"])
        row2.pack(fill="x", padx=12, pady=(0, 3))
        self.lbl_overall_prog = tk.Label(
            row2, text="OVERALL BATCH // 0 / 0 FILES", bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"],
            font=("Segoe UI", 8),
        )
        self.lbl_overall_prog.pack(side="left")
        self.bar_overall = CanvasProgressBar(right_card, height=6, fill_color=PALETTE["active_core"], segmented=True)
        self.bar_overall.pack(fill="x", padx=12, pady=(0, 10))

        # 3. Always-visible "SAVE TO" Rail
        save_bar = tk.Frame(outer, bg=PALETTE["panel_bg"], highlightbackground=PALETTE["gunmetal"], highlightthickness=1)
        save_bar.pack(fill="x", pady=(0, 10))
        save_row = tk.Frame(save_bar, bg=PALETTE["panel_bg"])
        save_row.pack(fill="x")
        tk.Label(
            save_row, text="SAVE TO", bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"],
            font=("Segoe UI", 8),
        ).pack(side="left", padx=(12, 8), pady=7)
        self.lbl_save_to = tk.Label(
            save_row, text="", bg=PALETTE["panel_bg"], fg=PALETTE["vfd_digit"],
            font=("Consolas", 9), anchor="w",
        )
        self.lbl_save_to.pack(side="left", fill="x", expand=True, padx=(0, 8))
        CanvasButton(save_row, "Reset", self._reset_save_to, width=72, height=26, parent_bg=PALETTE["panel_bg"], sfx="").pack(side="right", padx=(0, 10), pady=5)
        CanvasButton(save_row, "Open", self._open_save_to, width=72, height=26, parent_bg=PALETTE["panel_bg"]).pack(side="right", padx=(0, 6), pady=5)
        CanvasButton(save_row, "Choose...", self._choose_save_to, width=88, height=26, parent_bg=PALETTE["panel_bg"]).pack(side="right", padx=(0, 6), pady=5)

        # 4. Bottom Action Bar + Hardware Footer Microcopy
        act_bar = tk.Frame(outer, bg=PALETTE["window_bg"])
        act_bar.pack(fill="x")
        CanvasButton(act_bar, "Reset Defaults", self._reset_defaults, width=136, height=32, parent_bg=PALETTE["window_bg"], sfx="").pack(side="left")
        CanvasButton(act_bar, "View Log", self._view_log, width=92, height=32, parent_bg=PALETTE["window_bg"]).pack(side="left", padx=(8, 0))
        self.btn_sfx = CanvasButton(
            act_bar,
            "PS5 SFX: ON" if self.settings.sfx_enabled else "PS5 SFX: OFF",
            self._toggle_sfx,
            width=106,
            height=32,
            parent_bg=PALETTE["window_bg"],
            sfx="",
        )
        self.btn_sfx.pack(side="left", padx=(8, 0))
        self.btn_theme = CanvasButton(
            act_bar,
            f"Theme: {self.settings.theme_mode.upper()}",
            self._cycle_theme,
            width=116,
            height=32,
            parent_bg=PALETTE["window_bg"],
            sfx="",
        )
        self.btn_theme.pack(side="left", padx=(8, 0))

        self.lbl_footer_spec = tk.Label(
            act_bar,
            text="5.1CH  ·  H.264 HIGH@L4.1  ·  1080P  ·  V2.3.1 UNIVERSAL",
            bg=PALETTE["window_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8),
        )
        self.lbl_footer_spec.pack(side="left", expand=True)

        self.btn_start_stop = CanvasButton(
            act_bar, "Start", self._toggle_start_stop, accent=True, width=142, height=32, icon_kind="play",
            parent_bg=PALETTE["window_bg"], sfx="",
        )
        self.btn_start_stop.pack(side="right")

    def _add_label(self, parent, text: str) -> None:
        row = tk.Frame(parent, bg=PALETTE["panel_bg"])
        row.pack(fill="x", pady=(8, 4))
        dot = tk.Canvas(row, width=14, height=14, bg=PALETTE["panel_bg"], highlightthickness=0, bd=0)
        dot.pack(side="left", padx=(0, 6))
        dot.create_oval(2, 2, 12, 12, fill="", outline=PALETTE["active_core"], width=1)
        dot.create_polygon(_rect_points(5, 6.5, 9, 7.5), fill=PALETTE["active_core"], outline="")
        dot.create_polygon(_rect_points(6.5, 5, 7.5, 9), fill=PALETTE["active_core"], outline="")
        tk.Label(
            row, text=_tracked_caps(text), bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"],
            font=("Segoe UI", 8), anchor="w",
        ).pack(side="left", fill="x", expand=True)

    def _build_tab_video(self) -> None:
        f = tk.Frame(self.tab_container, bg=PALETTE["panel_bg"])
        self.tab_frames["Video"] = f

        self._add_label(f, "Hardware / Encoder")
        CanvasSegmented(f, ["NVIDIA NVENC", "CPU x264"], self.v_encoder).pack(fill="x", pady=(0, 4))

        self._add_label(f, "Encoding Preset")
        CanvasSegmented(f, ["Fast", "Balanced", "Best"], self.v_preset).pack(fill="x", pady=(0, 4))

        q_row = tk.Frame(f, bg=PALETTE["panel_bg"])
        q_row.pack(fill="x", pady=(8, 2))
        q_dot = tk.Canvas(q_row, width=14, height=14, bg=PALETTE["panel_bg"], highlightthickness=0, bd=0)
        q_dot.pack(side="left", padx=(0, 6))
        q_dot.create_oval(2, 2, 12, 12, fill="", outline=PALETTE["active_core"], width=1)
        q_dot.create_polygon(_rect_points(5, 6.5, 9, 7.5), fill=PALETTE["active_core"], outline="")
        q_dot.create_polygon(_rect_points(6.5, 5, 7.5, 9), fill=PALETTE["active_core"], outline="")
        tk.Label(q_row, text="CONSTANT QUALITY (CQ / CRF)", bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8)).pack(side="left")
        self.lbl_quality_val = tk.Label(q_row, text="20 (TRANSPARENT)", bg=PALETTE["panel_bg"], fg=PALETTE["active_glow"], font=("Consolas", 9))
        self.lbl_quality_val.pack(side="right")
        CanvasSlider(f, self.v_quality, 14, 30, command=self._on_quality_change).pack(fill="x", pady=(0, 4))

        self._add_label(f, "1080p Scaling Mode (Lanczos, no padding)")
        CanvasSegmented(f, ["Max 1080p", "Always 1080p"], self.v_scale_mode).pack(fill="x", pady=(0, 6))

        CanvasCheckbox(
            f, "Tone-map 4K HDR to SDR (zscale + hable)", self.v_tonemap,
        ).pack(fill="x", pady=(6, 8))

        spec_card = tk.Frame(f, bg="#030407", highlightbackground=PALETTE["gunmetal_dark"], highlightthickness=1)
        spec_card.pack(fill="x", pady=(2, 0))
        tk.Label(
            spec_card, text="PIPELINE & TARGET SPEC", bg="#030407", fg=PALETTE["text_secondary"],
            font=("Segoe UI", 7), anchor="w",
        ).pack(fill="x", padx=10, pady=(7, 2))
        self.lbl_video_spec = tk.Label(
            spec_card, text="", bg="#030407", fg=PALETTE["text_primary"],
            font=("Consolas", 8), anchor="w", justify="left",
        )
        self.lbl_video_spec.pack(fill="x", padx=10, pady=(0, 8))

    def _build_tab_audio(self) -> None:
        f = tk.Frame(self.tab_container, bg=PALETTE["panel_bg"])
        self.tab_frames["Audio"] = f

        self._add_label(f, "Audio Track Mode")
        CanvasSegmented(
            f, ["Keep original", "Convert", "Convert and keep the original"], self.v_audio_mode,
        ).pack(fill="x", pady=(0, 2))

        self._add_label(f, "Target Format (Sony HT-IV300 Compatible)")
        CanvasSegmented(
            f, ["Dolby Digital", "Dolby Digital Plus", "DTS"], self.v_audio_fmt,
        ).pack(fill="x", pady=(0, 2))

        self._add_label(f, "Target Bitrate")
        CanvasSegmented(f, ["Standard", "Maximum"], self.v_audio_br).pack(fill="x", pady=(0, 4))

        CanvasCheckbox(
            f, "Upmix stereo tracks to 5.1 surround", self.v_upmix,
        ).pack(fill="x", pady=(4, 2))

        self._add_label(f, "Per-Track Overrides (select a file in Queue)")
        self.audio_tracks_frame = tk.Frame(f, bg=PALETTE["window_bg"], highlightbackground=PALETTE["gunmetal_dark"], highlightthickness=1)
        self.audio_tracks_frame.pack(fill="both", expand=True, pady=(0, 3))
        self._render_audio_tracks(None)

        tk.Label(
            f,
            text="DTS-HD MA/HRA extracts DTS core via dca_core. AC3/DTS/AAC copy untouched.",
            bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8), justify="left",
        ).pack(anchor="w", pady=(1, 0))

    def _build_tab_subtitles(self) -> None:
        f = tk.Frame(self.tab_container, bg=PALETTE["panel_bg"])
        self.tab_frames["Subtitles"] = f

        self._add_label(f, "Subtitle Handling")
        CanvasSegmented(f, ["Keep + Add external", "Burn in"], self.v_sub_mode).pack(fill="x", pady=(0, 8))

        self._add_label(f, "Burn-in Source (for selected file)")
        self.burn_source_menu = CanvasDropdown(
            f,
            self.v_burn_source,
            choices=[("Auto (first external or embedded text)", "auto")],
            on_pick=lambda val, _lbl: setattr(self.settings, "burn_source", val),
            height=30,
        )
        self.burn_source_menu.pack(fill="x", pady=(0, 10))

        tk.Label(
            f,
            text="Embedded subtitles are preserved (mov_text converts to SRT).\n"
                 "Matching .srt / .ass / .vtt files next to the movie are auto-detected,\n"
                 "language-tagged (.en -> eng, .hi -> hin), and converted from UTF-16/CP1252.\n\n"
                 "Burn-in renders the selected subtitle via burn.ass (cwd=temp dir).",
            bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8), justify="left",
        ).pack(anchor="w")

    def _build_tab_output(self) -> None:
        f = tk.Frame(self.tab_container, bg=PALETTE["panel_bg"])
        self.tab_frames["Output"] = f

        CanvasCheckbox(
            f, "Use Plex-style folder & filename layout", self.v_plex_layout,
        ).pack(fill="x", pady=(8, 8))

        tk.Label(
            f,
            text="PLEX LAYOUT EXAMPLES\n"
                 "  Movies  IV300 Library/Title (Year)/Title (Year).mkv\n"
                 "  TV      IV300 Library/Show/Season 02/Show - S02E10.mkv\n\n"
                 "When disabled, converted .mkv files save directly inside Save to.\n"
                 "Existing outputs and non-HEVC files are automatically skipped.",
            bg=PALETTE["panel_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8), justify="left",
        ).pack(anchor="w")

    def _select_tab(self, name: str) -> None:
        self.active_tab = name
        subtitles = {
            "Video": "Encoder & 1080p Settings",
            "Audio": "Dolby & DTS Settings",
            "Subtitles": "Track & Burn Settings",
            "Output": "Plex & Container Settings",
        }
        if hasattr(self, "lbl_tab_title"):
            self.lbl_tab_title.configure(text=f"{name.upper()} SETTINGS")
        if hasattr(self, "lbl_tab_subtitle"):
            self.lbl_tab_subtitle.configure(text=subtitles.get(name, ""))
        for tname, frame in self.tab_frames.items():
            if tname == name:
                frame.pack(fill="both", expand=True)
            else:
                frame.pack_forget()
        if hasattr(self, "tab_bar"):
            self.tab_bar.set_active(name)

    def _on_quality_change(self, val: int) -> None:
        desc = "ARCHIVAL" if val <= 17 else ("TRANSPARENT" if val <= 21 else ("BALANCED" if val <= 24 else "COMPACT"))
        self.lbl_quality_val.configure(text=f"{val} ({desc})")

    def _refresh_save_to_label(self) -> None:
        val = self.v_save_to.get().strip()
        if val:
            self.lbl_save_to.configure(text=val)
        else:
            self.lbl_save_to.configure(text='Default ("IV300 Library" next to source)')

    def _choose_save_to(self) -> None:
        if filedialog is None:
            return
        d = filedialog.askdirectory(title="Select Output Folder")
        if d:
            self.v_save_to.set(d)
            self._refresh_save_to_label()

    def _open_save_to(self) -> None:
        val = self.v_save_to.get().strip()
        if val:
            open_folder_in_explorer(Path(val))
        elif self.items:
            open_folder_in_explorer(resolve_save_root(self.items[0].path, ""))

    def _reset_save_to(self) -> None:
        play_ps5_sfx("back")
        self.v_save_to.set("")
        self._refresh_save_to_label()

    def _add_files(self) -> None:
        if filedialog is None or self.is_running:
            return
        paths = filedialog.askopenfilenames(
            title="Add Movie / Video Files",
            filetypes=[("Video files", "*.mkv *.mp4 *.m4v *.mov *.avi *.ts *.m2ts"), ("All files", "*.*")],
        )
        self._enqueue_paths([Path(p) for p in paths])

    def _add_folder(self) -> None:
        if filedialog is None or self.is_running or getattr(self, "_scanning_folder", False):
            return
        folder = filedialog.askdirectory(title="Add Folder (Recursive Scan)")
        if not folder:
            return
        self._scanning_folder = True
        self.lbl_file_prog.configure(text=f"SCANNING FOLDER // {os.path.basename(folder) or folder}...")

        def _bg_scan(root_folder: str = folder) -> None:
            found: list[Path] = []
            stack = [root_folder]
            try:
                while stack and not self._closed:
                    cur = stack.pop()
                    try:
                        with os.scandir(cur) as it:
                            for entry in it:
                                try:
                                    if entry.is_dir(follow_symlinks=False):
                                        if entry.name.lower() not in _IGNORED_SCAN_DIRS:
                                            stack.append(entry.path)
                                    elif entry.is_file(follow_symlinks=False):
                                        _, ext = os.path.splitext(entry.name)
                                        if ext.lower() in VIDEO_EXTENSIONS:
                                            found.append(Path(entry.path))
                                except OSError:
                                    continue
                    except OSError:
                        continue
                found.sort(key=lambda p: str(p).lower())
            finally:
                self.ui_queue.put(("enqueue", found))

        threading.Thread(target=_bg_scan, daemon=True).start()

    def _enqueue_paths(self, paths: list[Path], preverified: bool = False) -> None:
        existing = {os.path.normcase(str(it.path)) for it in self.items}
        added = 0
        for p in paths:
            norm = os.path.normcase(str(p))
            if norm not in existing and (preverified or p.is_file()):
                self.items.append(QueueItem(path=p))
                existing.add(norm)
                added += 1
        if added > 0:
            play_ps5_sfx("select")
        self._refresh_queue_ui()
        self._refresh_plex_preview()

    def _on_queue_select(self, _event=None) -> None:
        sel = self.queue_listbox.curselection()
        if not sel:
            self._refresh_plex_preview()
            return
        idx = sel[0]
        if idx >= len(self.items):
            return
        item = self.items[idx]
        if item.info is None and self.ffmpeg_pair is not None:
            ffprobe_exe = self.ffmpeg_pair[1]

            def _bg_probe(target: QueueItem = item, target_idx: int = idx) -> None:
                try:
                    info = probe_media(ffprobe_exe, target.path)
                    subs = find_external_subtitles(target.path)
                    self.ui_queue.put(("probed", (target, target_idx, info, subs)))
                except Exception:
                    pass

            threading.Thread(target=_bg_probe, daemon=True).start()
        self._render_audio_tracks(item)
        self._refresh_burn_menu(item)
        self._refresh_plex_preview()

    def _render_audio_tracks(self, item: QueueItem | None) -> None:
        for w in self.audio_tracks_frame.winfo_children():
            w.destroy()
        if item is None or item.info is None or not item.info.audio_streams:
            tk.Label(
                self.audio_tracks_frame,
                text="Select a queued movie to override individual audio tracks.",
                bg=PALETTE["window_bg"], fg=PALETTE["text_secondary"], font=("Segoe UI", 8),
            ).pack(padx=8, pady=8, anchor="w")
            return
        modes = ["Global", "Keep original", "Convert", "Convert and keep the original"]
        for a in item.info.audio_streams[:4]:
            row = tk.Frame(self.audio_tracks_frame, bg=PALETTE["window_bg"])
            row.pack(fill="x", padx=6, pady=2)
            tk.Label(
                row, text=a.display_label, bg=PALETTE["window_bg"], fg=PALETTE["text_primary"],
                font=("Consolas", 8), anchor="w",
            ).pack(side="left", fill="x", expand=True)
            cur = self.settings.track_mode_overrides.get(a.audio_index, "Global")
            var = tk.StringVar(value=cur)

            def _on_pick(val: str, _lbl: str = "", aidx: int = a.audio_index) -> None:
                if val == "Global":
                    self.settings.track_mode_overrides.pop(aidx, None)
                else:
                    self.settings.track_mode_overrides[aidx] = val

            dd = CanvasDropdown(
                row,
                var,
                choices=[(m, m) for m in modes],
                on_pick=_on_pick,
                height=26,
                parent_bg=PALETTE["window_bg"],
            )
            dd.configure(width=185)
            dd.pack(side="right")

    def _refresh_burn_menu(self, item: QueueItem | None) -> None:
        choices = [("Auto (first external or embedded text)", "auto")]
        if item is not None:
            for idx, ext in enumerate(item.external_subs):
                choices.append((ext.display_label, f"ext:{idx}"))
            if item.info:
                for s in item.info.subtitle_streams:
                    if s.is_text:
                        choices.append((s.display_label, f"emb:{s.sub_index}"))
        if hasattr(self.burn_source_menu, "set_choices"):
            self.burn_source_menu.set_choices(choices)
            return
        menu = self.burn_source_menu["menu"]
        menu.delete(0, "end")
        for label, val in choices:
            menu.add_command(
                label=label,
                command=lambda l=label, v=val: (self.v_burn_source.set(l), setattr(self.settings, "burn_source", v)),
            )

    def _remove_selected(self) -> None:
        if self.is_running:
            return
        sel = list(self.queue_listbox.curselection())
        if not sel:
            return
        for idx in sorted(sel, reverse=True):
            if 0 <= idx < len(self.items):
                self.items.pop(idx)
        play_ps5_sfx("back")
        self._refresh_queue_ui()
        self._render_audio_tracks(None)
        self._refresh_burn_menu(None)
        self._refresh_plex_preview()

    def _on_close(self) -> None:
        self._closed = True
        for attr in ("_poll_job", "_vfd_anim_job", "_startup_sfx_job", "_ffmpeg_prompt_job"):
            job = getattr(self, attr, None)
            if job and hasattr(self.root, "after_cancel"):
                try:
                    self.root.after_cancel(job)
                except Exception:
                    pass
            setattr(self, attr, None)
        for widget_attr in ("tab_bar", "vfd"):
            w = getattr(self, widget_attr, None)
            if w and hasattr(w, "cancel_timers"):
                w.cancel_timers()
        if self.is_running:
            self.stop_event.set()
            proc = self.active_proc_holder.get("proc")
            if proc is not None:
                try:
                    proc.terminate()
                except Exception:
                    pass
            if self.worker_thread is not None and self.worker_thread.is_alive():
                self.worker_thread.join(timeout=3.0)
            set_sleep_prevention(False)
        self.root.destroy()

    def _clear_list(self) -> None:
        if self.is_running:
            return
        play_ps5_sfx("back")
        self.items.clear()
        self.settings.track_mode_overrides.clear()
        self.settings.burn_source = "auto"
        self.v_burn_source.set("Auto (first external or embedded text)")
        self._refresh_queue_ui()
        self._render_audio_tracks(None)
        self._refresh_burn_menu(None)
        self._refresh_plex_preview()
        self.bar_file.set_progress(0.0)
        self.bar_overall.set_progress(0.0)
        self.lbl_file_prog.configure(text="CURRENT FILE // IDLE")
        self.lbl_eta.configure(text="ETA --:--")
        self.vfd.update_state(0.0, 0, 0, "STANDBY", "--", False)
        self.lbl_overall_prog.configure(text="OVERALL BATCH // 0 / 0 FILES")

    def _toggle_sfx(self) -> None:
        next_state = not self.settings.sfx_enabled
        self.settings.sfx_enabled = next_state
        set_ps5_sfx_enabled(next_state)
        if hasattr(self, "btn_sfx"):
            self.btn_sfx.set_text("PS5 SFX: ON" if next_state else "PS5 SFX: OFF")
        if hasattr(self, "header_strip"):
            self.header_strip.set_sfx_state(next_state)
        if next_state:
            play_ps5_sfx("startup")

    def _cycle_theme(self) -> None:
        order = ("sony", "apple", "dark", "light")
        cur = self.settings.theme_mode if self.settings.theme_mode in order else "sony"
        nxt = order[(order.index(cur) + 1) % len(order)]
        self.settings.theme_mode = nxt
        self._apply_theme_palette(nxt)
        play_ps5_sfx("select")

    def _apply_theme_palette(self, mode: str) -> None:
        theme = mode if mode in THEME_PALETTES else "sony"
        prev = dict(PALETTE)
        PALETTE.update(THEME_PALETTES[theme])
        if hasattr(self, "btn_theme"):
            self.btn_theme.set_text(f"Theme: {theme.upper()}")
        try:
            self.root.configure(bg=PALETTE["window_bg"])
            if is_windows():
                self.root.wm_attributes("-alpha", 0.93 if theme == "apple" else 1.0)
        except Exception:
            pass
        color_map = {prev[k].lower(): PALETTE[k] for k in prev if k in PALETTE}

        def _recolor(w) -> None:
            for opt in ("bg", "fg", "highlightbackground", "activebackground", "activeforeground"):
                try:
                    val = str(w.cget(opt)).lower()
                    if val in color_map:
                        w.configure(**{opt: color_map[val]})
                except Exception:
                    pass
            if hasattr(w, "_parent_bg"):
                try:
                    pb = str(w._parent_bg).lower()
                    if pb in color_map:
                        w._parent_bg = color_map[pb]
                except Exception:
                    pass
            if hasattr(w, "_draw"):
                try:
                    w._draw()
                except Exception:
                    pass
            try:
                for child in w.winfo_children():
                    _recolor(child)
            except Exception:
                pass

        _recolor(self.root)

    def _reset_defaults(self) -> None:
        if self.is_running:
            return
        d = ConversionSettings()
        self.settings.track_mode_overrides.clear()
        self.settings.burn_source = d.burn_source
        self.v_burn_source.set("Auto (first external or embedded text)")
        self.v_encoder.set(d.encoder)
        self.v_preset.set(d.preset)
        self.v_quality.set(d.quality)
        self._on_quality_change(d.quality)
        self.v_scale_mode.set(d.scale_mode)
        self.v_tonemap.set(d.tonemap_hdr)
        self.v_audio_mode.set(d.audio_mode)
        self.v_audio_fmt.set(d.audio_format)
        self.v_audio_br.set(d.audio_bitrate)
        self.v_upmix.set(d.upmix_stereo)
        self.v_sub_mode.set(d.subtitle_mode)
        self.v_save_to.set(d.save_to_dir)
        self.v_plex_layout.set(d.plex_layout)
        self._refresh_save_to_label()
        self._render_audio_tracks(None)
        self._refresh_burn_menu(None)
        self._refresh_plex_preview()
        self._refresh_video_spec_summary()
        play_ps5_sfx("back")

    def _format_queue_row(self, it: QueueItem) -> str:
        pct = f" {it.progress:4.0f}%" if it.status == "Converting" else ""
        spd = f" ({it.speed})" if it.speed and it.status == "Converting" else ""
        return f"[{it.status.upper()}{pct}{spd}]  {it.path.name}"

    def _row_colors(self, idx: int, it: QueueItem) -> tuple[str, str]:
        row_bg = PALETTE["window_bg"] if idx % 2 == 0 else PALETTE["panel_bg"]
        if it.status == "Converting":
            row_fg = PALETTE["active_glow"]
        elif it.status == "Done":
            row_fg = PALETTE["active_core"]
        elif it.status.startswith("Error") or it.status == "Stopped":
            row_fg = PALETTE["amber"]
        else:
            row_fg = PALETTE["text_primary"]
        return row_bg, row_fg

    def _update_queue_row(self, idx: int) -> None:
        if not (0 <= idx < len(self.items)):
            return
        label = self._format_queue_row(self.items[idx])
        if idx < len(self._row_cache) and self._row_cache[idx] == label:
            return
        if len(self._row_cache) != len(self.items):
            self._refresh_queue_ui()
            return
        prev_sel = list(self.queue_listbox.curselection()) if hasattr(self.queue_listbox, "curselection") else []
        try:
            self.queue_listbox.delete(idx)
            self.queue_listbox.insert(idx, label)
            self._row_cache[idx] = label
            if hasattr(self.queue_listbox, "itemconfigure"):
                row_bg, row_fg = self._row_colors(idx, self.items[idx])
                self.queue_listbox.itemconfigure(idx, bg=row_bg, fg=row_fg)
            if idx in prev_sel and hasattr(self.queue_listbox, "selection_set"):
                self.queue_listbox.selection_set(idx)
        except Exception:
            self._refresh_queue_ui()

    def _refresh_queue_ui(self) -> None:
        prev_sel = list(self.queue_listbox.curselection()) if hasattr(self.queue_listbox, "curselection") else []
        self.queue_listbox.delete(0, "end")
        self._row_cache = []
        can_style_rows = hasattr(self.queue_listbox, "itemconfigure")
        for idx, it in enumerate(self.items):
            label = self._format_queue_row(it)
            self._row_cache.append(label)
            self.queue_listbox.insert("end", label)
            if can_style_rows:
                try:
                    row_bg, row_fg = self._row_colors(idx, it)
                    self.queue_listbox.itemconfigure(idx, bg=row_bg, fg=row_fg)
                except Exception:
                    pass
        if prev_sel and hasattr(self.queue_listbox, "selection_set"):
            for sidx in prev_sel:
                if 0 <= sidx < len(self.items):
                    try:
                        self.queue_listbox.selection_set(sidx)
                    except Exception:
                        pass

    def _append_log(self, msg: str) -> None:
        ts = time.strftime("%H:%M:%S")
        self.logs.append(f"[{ts}] {msg}")
        if len(self.logs) > 2000:
            self.logs = self.logs[-1500:]

    def _view_log(self) -> None:
        win = tk.Toplevel(self.root)
        win.title(f"{APP_NAME} — DIAGNOSTIC LOG")
        win.geometry("760x440")
        win.configure(bg=PALETTE["window_bg"])
        apply_dark_titlebar(win)
        tk.Frame(win, bg=PALETTE["silver_edge"], height=1).pack(fill="x")
        txt = tk.Text(
            win, bg=PALETTE["panel_bg"], fg=PALETTE["text_primary"], font=("Consolas", 9),
            highlightbackground=PALETTE["gunmetal"], highlightthickness=1,
            relief="flat", bd=10,
        )
        txt.pack(fill="both", expand=True, padx=12, pady=12)
        txt.insert("1.0", "\n".join(self.logs) if self.logs else "No log entries recorded.")
        txt.configure(state="disabled")

    def _prompt_ffmpeg_download(self) -> None:
        if messagebox is None:
            return
        ok = messagebox.askyesno(
            APP_NAME,
            "FFmpeg & FFprobe were not found on your system.\n\n"
            "Would you like to download FFmpeg (~85 MB) into:\n"
            f"{get_app_data_dir() / 'ffmpeg'} ?",
        )
        if not ok:
            return

        dlg = tk.Toplevel(self.root)
        dlg.title("DOWNLOADING FFMPEG")
        dlg.geometry("420x130")
        dlg.configure(bg=PALETTE["panel_bg"])
        apply_dark_titlebar(dlg)
        tk.Frame(dlg, bg=PALETTE["silver_edge"], height=1).pack(fill="x")
        lbl = tk.Label(dlg, text="INITIALIZING DOWNLOAD...", bg=PALETTE["panel_bg"], fg=PALETTE["text_primary"], font=("Segoe UI", 8))
        lbl.pack(padx=16, pady=(18, 10))
        bar = CanvasProgressBar(dlg, height=6, segmented=True)
        bar.pack(fill="x", padx=16, pady=(0, 14))

        def _bg():
            try:
                pair = download_ffmpeg(
                    progress_cb=lambda p, m: self.ui_queue.put(("ffdl_prog", (dlg, lbl, bar, p, m)))
                )
                self.ui_queue.put(("ffdl_done", (dlg, pair, None)))
            except Exception as exc:
                self.ui_queue.put(("ffdl_done", (dlg, None, str(exc))))

        threading.Thread(target=_bg, daemon=True).start()

    def _toggle_start_stop(self) -> None:
        if self.is_running:
            play_ps5_sfx("back")
            self.stop_event.set()
            proc = self.active_proc_holder.get("proc")
            if proc is not None:
                try:
                    proc.terminate()
                except Exception:
                    pass
            self.lbl_file_prog.configure(text="STOPPING AND CLEANING UP...")
            return

        if not self.items:
            play_ps5_sfx("error")
            return
        if self.ffmpeg_pair is None:
            self.ffmpeg_pair = find_ffmpeg()
        if self.ffmpeg_pair is None:
            play_ps5_sfx("error")
            self._prompt_ffmpeg_download()
            return

        self._sync_settings_from_vars()
        self.stop_event.clear()
        self.is_running = True
        play_ps5_sfx("start")
        self.btn_start_stop.set_text("Stop")
        self.btn_start_stop.set_accent(False, danger=True)
        if hasattr(self, "header_strip"):
            self.header_strip.set_converting(True)
        if hasattr(self, "tab_bar"):
            self.tab_bar.set_converting(True)

        self.worker_thread = threading.Thread(target=self._run_batch, daemon=True)
        self.worker_thread.start()
        if self._vfd_anim_job is None:
            self._animate_vfd()

    def _run_batch(self) -> None:
        assert self.ffmpeg_pair is not None
        ff_exe, fp_exe = self.ffmpeg_pair
        total = len(self.items)
        batch_start = time.time()
        batch_skip_gpu = False
        set_sleep_prevention(True)
        try:
            for idx, item in enumerate(self.items):
                if self.stop_event.is_set():
                    break
                if item.status == "Done":
                    continue

                item.status = "Converting"
                item.progress = 0.0
                self.ui_queue.put(("refresh", None))
                file_start = time.monotonic()
                last_prog_ts = 0.0
                last_pipe = ""

                def _prog(pct, spd, pipe):
                    nonlocal last_prog_ts, last_pipe
                    if pct is not None:
                        item.progress = pct
                    if spd:
                        item.speed = spd
                    item.pipeline = pipe
                    now = time.monotonic()
                    if (now - last_prog_ts) < 0.09 and item.progress not in (0.0, 100.0) and pipe == last_pipe:
                        return
                    last_prog_ts = now
                    last_pipe = pipe
                    elapsed = max(0.1, now - file_start)
                    eta_s = (elapsed * (100.0 - item.progress) / max(0.5, item.progress)) if item.progress > 1.0 else 0.0
                    self.ui_queue.put(("progress", (idx, total, item.progress, spd, pipe, eta_s)))

                status, out_p = convert_single_file(
                    ff_exe,
                    fp_exe,
                    item,
                    self.settings,
                    self.stop_event,
                    log_cb=lambda m: self.ui_queue.put(("log", m)),
                    progress_cb=_prog,
                    process_holder=self.active_proc_holder,
                    profile=self.system_profile,
                    skip_gpu_attempts=batch_skip_gpu,
                )
                item.status = status
                item.output_path = out_p
                if (
                    not batch_skip_gpu
                    and self.settings.encoder == "NVIDIA NVENC"
                    and status == "Done"
                    and item.pipeline == "CPU"
                    and not self.system_profile.gpu_name
                ):
                    batch_skip_gpu = True
                    self.ui_queue.put(("log", "[BATCH OPT] NVENC unavailable on this system; caching CPU fast-path for remaining files."))
                self.ui_queue.put(("refresh", None))
        finally:
            set_sleep_prevention(False)
            elapsed_tot = time.time() - batch_start
            self.ui_queue.put(("batch_done", elapsed_tot))

    def _poll_ui_queue(self) -> None:
        if self._closed:
            return
        latest_progress = None
        needs_refresh = False
        try:
            while True:
                kind, payload = self.ui_queue.get_nowait()
                if kind == "log":
                    self._append_log(payload)
                elif kind == "refresh":
                    needs_refresh = True
                elif kind == "enqueue":
                    self._scanning_folder = False
                    self._enqueue_paths(payload, preverified=True)
                    if not self.is_running:
                        self.lbl_file_prog.configure(text=f"READY // {len(self.items)} FILE(S) IN QUEUE")
                elif kind == "probed":
                    target, target_idx, info, subs = payload
                    target.info = info
                    target.external_subs = subs
                    sel = self.queue_listbox.curselection()
                    if sel and sel[0] == target_idx and target_idx < len(self.items) and self.items[target_idx] is target:
                        self._render_audio_tracks(target)
                        self._refresh_burn_menu(target)
                elif kind == "progress":
                    latest_progress = payload
                elif kind == "batch_done":
                    latest_progress = None
                    self.is_running = False
                    self.btn_start_stop.set_text("Start")
                    self.btn_start_stop.set_accent(True, danger=False)
                    if hasattr(self, "header_strip"):
                        self.header_strip.set_converting(False)
                    if hasattr(self, "tab_bar"):
                        self.tab_bar.set_converting(False)
                    done_count = sum(1 for it in self.items if it.status == "Done")
                    self.bar_overall.set_progress(100.0 if done_count == len(self.items) else 0.0)
                    self.lbl_file_prog.configure(text=f"BATCH COMPLETE // {format_eta(payload)}")
                    self.lbl_eta.configure(text="ETA --:--")
                    self.vfd.update_state(
                        100.0 if done_count else 0.0,
                        done_count,
                        len(self.items),
                        "COMPLETE" if not self.stop_event.is_set() else "STOPPED",
                        "--",
                        active=False,
                    )
                    err_count = sum(1 for it in self.items if it.status == "Error")
                    if err_count > 0:
                        play_ps5_sfx("error")
                    elif self.stop_event.is_set():
                        play_ps5_sfx("back")
                    elif done_count > 0:
                        play_ps5_sfx("complete")
                    needs_refresh = True
                elif kind == "ffdl_prog":
                    dlg, lbl, bar, pct, msg = payload
                    if dlg.winfo_exists():
                        lbl.configure(text=_tracked_caps(msg))
                        bar.set_progress(pct)
                elif kind == "ffdl_done":
                    dlg, pair, err = payload
                    if dlg.winfo_exists():
                        dlg.destroy()
                    if pair:
                        self.ffmpeg_pair = pair
                        play_ps5_sfx("complete")
                        self._append_log(f"FFmpeg installed at {pair[0]}")
                    elif err:
                        play_ps5_sfx("error")
                        if messagebox:
                            messagebox.showerror(APP_NAME, f"FFmpeg download failed:\n{err}")
        except queue.Empty:
            pass

        if latest_progress is not None:
            idx, total, pct, spd, pipe, eta_s = latest_progress
            if 0 <= idx < len(self.items):
                self.bar_file.set_progress(pct)
                overall = ((idx + (pct / 100.0)) / max(1, total)) * 100.0
                self.bar_overall.set_progress(overall)
                self.lbl_file_prog.configure(text=f"FILE {idx + 1}/{total} // {self.items[idx].path.name} ({pct:.1f}%)")
                self.lbl_overall_prog.configure(text=f"OVERALL BATCH // {idx + 1} / {total} FILES ({overall:.0f}%)")
                self.lbl_eta.configure(text=f"ETA {format_eta(eta_s)}  ·  {spd or '--'}")
                self.vfd.update_state(pct, idx + 1, total, pipe, spd or "--", active=True)
                self._update_queue_row(idx)

        if needs_refresh:
            self._refresh_queue_ui()

        if not self._closed and hasattr(self.root, "after"):
            try:
                interval = 60 if self.is_running else 140
                self._poll_job = self.root.after(interval, self._poll_ui_queue)
            except Exception:
                self._poll_job = None

    def _animate_vfd(self) -> None:
        if self._closed or not self.is_running:
            self._vfd_anim_job = None
            return
        self.vfd.step_animation()
        if not self._closed and self.is_running and hasattr(self.root, "after"):
            try:
                self._vfd_anim_job = self.root.after(140, self._animate_vfd)
            except Exception:
                self._vfd_anim_job = None
        else:
            self._vfd_anim_job = None


# ---------------------------------------------------------------------------
# Modern Native Windows Desktop UI Shell (100% Web & Android v2.2 Visual Parity)
# Local loopback HTTP backend + Microsoft Edge/Chrome --app= native desktop window
# + Main-thread STA-safe Windows Explorer File/Folder Dialogs + Real FFmpeg Engine
# ---------------------------------------------------------------------------

_DEFAULT_UI_PREFS: dict = {
    "theme": "apple",
    "perf": "high",
    "sfxEnabled": True,
    "sony": {"accent": "#60A5FA", "waveIntensity": 0.68},
    "apple": {
        "accent": "#2997FF",
        "glassOpacity": 0.42,
        "frostedTint": False,
        "specular": 0.82,
    },
    "dark": {
        "accent": "#818CF8",
        "oledPureBlack": False,
        "surfaceContrast": 0.5,
    },
    "light": {
        "accent": "#0066CC",
        "daylightWarmth": 0.3,
    },
}


def _find_chromium_app_browser() -> str | None:
    """Locate Microsoft Edge (built into Windows 10/11 x64/ARM64/x86) or Chrome/Brave for --app mode."""
    candidates: list[Path] = []
    if is_windows():
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        lad = os.environ.get("LOCALAPPDATA", "")
        rel_paths = [
            Path("Microsoft/Edge/Application/msedge.exe"),
            Path("Google/Chrome/Application/chrome.exe"),
            Path("BraveSoftware/Brave-Browser/Application/brave.exe"),
            Path("Vivaldi/Application/vivaldi.exe"),
        ]
        for base in (pf86, pf, lad):
            if not base:
                continue
            for rel in rel_paths:
                candidates.append(Path(base) / rel)
    for exe in candidates:
        if exe.is_file():
            return str(exe)
    for name in ("msedge", "msedge.exe", "google-chrome", "chrome", "chromium", "chromium-browser", "brave-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


def _get_favicon_bytes() -> bytes:
    """Load iv300.ico from bundled PyInstaller dir or script dir."""
    search_dirs: list[Path] = []
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        search_dirs.append(Path(meipass))
    search_dirs.append(get_app_base_dir())
    for d in search_dirs:
        ico = d / "iv300.ico"
        if ico.is_file():
            try:
                return ico.read_bytes()
            except OSError:
                pass
    return b""


class _NativeDialogDispatcher:
    """Main-thread STA-safe Windows Explorer file/folder picker using hidden topmost Tk root."""

    def __init__(self) -> None:
        self._req_q: queue.Queue = queue.Queue()
        self._tk_root = None

    def _ensure_root(self):
        if tk is None:
            return None
        if self._tk_root is None:
            r = tk.Tk()
            r.withdraw()
            try:
                r.attributes("-topmost", True)
            except Exception:
                pass
            self._tk_root = r
        return self._tk_root

    def request(self, action: str, **kwargs):
        ev = threading.Event()
        box: dict = {"result": None, "error": None}
        self._req_q.put((action, kwargs, ev, box))
        ev.wait(timeout=300.0)
        if box["error"]:
            raise RuntimeError(box["error"])
        return box["result"]

    def pump_once(self, timeout: float = 0.08) -> None:
        try:
            action, kwargs, ev, box = self._req_q.get(timeout=timeout)
        except queue.Empty:
            return
        try:
            root = self._ensure_root()
            if root is None or filedialog is None:
                box["result"] = [] if action == "pick_files" else ""
            else:
                try:
                    root.attributes("-topmost", True)
                    root.lift()
                    root.focus_force()
                    root.update()
                except Exception:
                    pass
                if action == "pick_files":
                    paths = filedialog.askopenfilenames(
                        parent=root,
                        title="Select Video Files — IV300 Converter",
                        filetypes=[
                            ("Video Files", "*.mkv *.mp4 *.avi *.mov *.m2ts *.ts *.webm *.wmv *.flv *.m4v"),
                            ("All Files", "*.*"),
                        ],
                    )
                    box["result"] = [str(p) for p in (paths or ())]
                elif action == "pick_folder":
                    title = kwargs.get("title", "Select Folder — IV300 Converter")
                    folder = filedialog.askdirectory(parent=root, title=title)
                    box["result"] = str(folder) if folder else ""
        except Exception as exc:
            box["error"] = str(exc)
        finally:
            ev.set()

    def close(self) -> None:
        if self._tk_root is not None:
            try:
                self._tk_root.destroy()
            except Exception:
                pass
            self._tk_root = None


class IV300DesktopEngine:
    """Thread-safe controller connecting the modern desktop UI to the real FFmpeg conversion engine."""

    def __init__(self, dialog_dispatcher: _NativeDialogDispatcher | None = None) -> None:
        self.lock = threading.RLock()
        self.dialogs = dialog_dispatcher
        self.profile = detect_system_profile()
        self.win_arch = detect_windows_arch()
        self.ffmpeg_pair = find_ffmpeg()
        self.settings = ConversionSettings()
        self.ui_prefs = json.loads(json.dumps(_DEFAULT_UI_PREFS))
        self._load_prefs()

        self.items: list[QueueItem] = []
        self.selected_index: int = -1

        self.is_running: bool = False
        self.stop_event = threading.Event()
        self.process_holder: dict = {"proc": None}
        self.current_index: int = -1
        self.current_pct: float = 0.0
        self.overall_pct: float = 0.0
        self.current_speed: str = "--"
        self.current_pipeline: str = "STANDBY"
        self.eta_str: str = "--:--"
        self.status_line: str = "READY FOR QUEUE"

        self.ffdl_state: dict = {
            "active": False,
            "pct": 0.0,
            "message": "",
            "error": "",
        }
        self.logs: deque[str] = deque(maxlen=350)
        self._append_log(f"IV300 Converter v{APP_VERSION} ({self.win_arch}) initialized.")
        self._append_log(f"System: {self.profile.summary_text}")
        if self.ffmpeg_pair:
            self._append_log(f"FFmpeg ready: {self.ffmpeg_pair[0]}")
        else:
            self._append_log("FFmpeg not installed yet — click 'Install FFmpeg' to download automatically.")

    def _prefs_path(self) -> Path:
        return get_app_data_dir() / "desktop_prefs.json"

    def _load_prefs(self) -> None:
        p = self._prefs_path()
        if not p.is_file():
            return
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
            conv = raw.get("settings", {})
            for fld in (
                "encoder",
                "preset",
                "quality",
                "scale_mode",
                "tonemap_hdr",
                "audio_mode",
                "audio_format",
                "audio_bitrate",
                "upmix_stereo",
                "subtitle_mode",
                "burn_source",
                "save_to_dir",
                "plex_layout",
                "sfx_enabled",
                "theme_mode",
            ):
                if fld in conv:
                    setattr(self.settings, fld, conv[fld])
            ui = raw.get("ui_prefs", {})
            if isinstance(ui, dict):
                for k in ("theme", "perf", "sfxEnabled"):
                    if k in ui:
                        self.ui_prefs[k] = ui[k]
                for tk_name in ("sony", "apple", "dark", "light"):
                    if isinstance(ui.get(tk_name), dict):
                        self.ui_prefs[tk_name].update(ui[tk_name])
            set_ps5_sfx_enabled(bool(self.ui_prefs.get("sfxEnabled", True)))
        except Exception:
            pass

    def _save_prefs(self) -> None:
        try:
            p = self._prefs_path()
            p.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "settings": {
                    "encoder": self.settings.encoder,
                    "preset": self.settings.preset,
                    "quality": int(self.settings.quality),
                    "scale_mode": self.settings.scale_mode,
                    "tonemap_hdr": bool(self.settings.tonemap_hdr),
                    "audio_mode": self.settings.audio_mode,
                    "audio_format": self.settings.audio_format,
                    "audio_bitrate": self.settings.audio_bitrate,
                    "upmix_stereo": bool(self.settings.upmix_stereo),
                    "subtitle_mode": self.settings.subtitle_mode,
                    "burn_source": self.settings.burn_source,
                    "save_to_dir": self.settings.save_to_dir,
                    "plex_layout": bool(self.settings.plex_layout),
                    "sfx_enabled": bool(self.settings.sfx_enabled),
                    "theme_mode": self.ui_prefs.get("theme", "apple"),
                },
                "ui_prefs": self.ui_prefs,
            }
            p.write_text(json.dumps(data, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _append_log(self, line: str) -> None:
        ts = time.strftime("%H:%M:%S")
        with self.lock:
            self.logs.append(f"[{ts}] {line}")

    def _compute_pipeline_preview(self) -> dict:
        s = self.settings
        nv_preset = NVENC_PRESETS.get(s.preset, "p4")
        x264_preset = {"Fast": "veryfast", "Balanced": "medium", "Best": "slow"}.get(s.preset, "medium")
        if s.encoder == "NVIDIA NVENC":
            chain = ["01 NVENC FAST", "02 NVENC", "03 NVENC SW"]
            avail = set(self.profile.available_hw_encoders)
            if "h264_qsv" in avail:
                chain.append("04 QSV")
            if "h264_amf" in avail:
                chain.append("05 AMF")
            if is_windows() and "h264_mf" in avail:
                chain.append("06 MF")
            chain.append(f"{len(chain)+1:02d} CPU x264")
            primary = f"h264_nvenc · {nv_preset} · CQ {s.quality} (multi-GPU auto fallback)"
            fallback = " -> ".join(chain)
        else:
            primary = f"libx264 · {x264_preset} · CRF {s.quality} · High@L4.1"
            fallback = "01 CPU x264 (direct software encode)"
        scale_name = "Bicubic" if s.preset == "Fast" else "Lanczos"
        scale_txt = f"1080p Max ({scale_name})" if s.scale_mode == "Max 1080p" else f"Always 1080p ({scale_name})"
        hdr_txt = "Hable HDR->SDR (BT.709)" if s.tonemap_hdr else "Direct SDR / Passthrough"
        return {
            "primary": primary,
            "filter": f"{scale_txt} · {hdr_txt}",
            "fallback": fallback,
        }

    def _serialize_item(self, idx: int, it: QueueItem) -> dict:
        info_dict = None
        if it.info is not None:
            info_dict = {
                "width": it.info.width,
                "height": it.info.height,
                "videoCodec": it.info.video_codec.upper(),
                "isHevc": it.info.is_hevc,
                "isHdr": it.info.is_hdr,
                "duration": round(it.info.duration, 1),
                "fps": round(it.info.fps, 2),
                "audioStreams": [
                    {
                        "audioIndex": a.audio_index,
                        "codec": a.codec_name.upper(),
                        "channels": a.channels,
                        "language": a.language,
                        "title": a.title,
                        "label": a.display_label,
                    }
                    for a in it.info.audio_streams
                ],
                "subtitleStreams": [
                    {
                        "subIndex": sb.sub_index,
                        "codec": sb.codec_name.upper(),
                        "language": sb.language,
                        "title": sb.title,
                        "isImage": sb.is_image_based,
                        "label": sb.display_label,
                    }
                    for sb in it.info.subtitle_streams
                ],
            }
        out_path = it.output_path or compute_output_path(it.path, self.settings.save_to_dir, self.settings.plex_layout)
        est_bytes = estimate_output_size_bytes(it.info, self.settings)
        return {
            "index": idx,
            "name": it.path.name,
            "path": str(it.path),
            "status": it.status,
            "progress": round(it.progress, 1),
            "speed": it.speed,
            "pipeline": it.pipeline,
            "outputPath": str(out_path),
            "error": it.error,
            "estSizeBytes": est_bytes,
            "estSizeLabel": f"~{format_byte_size(est_bytes)}" if est_bytes > 0 else "",
            "info": info_dict,
            "externalSubs": [
                {"index": i, "name": es.path.name, "language": es.language, "label": es.display_label}
                for i, es in enumerate(it.external_subs)
            ],
        }

    def get_state_payload(self) -> dict:
        with self.lock:
            s = self.settings
            sample_plex = parse_plex_media_name(
                "Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv"
            )
            plex_preview = f"IV300 Library/{sample_plex['relative_path']}"
            if 0 <= self.selected_index < len(self.items):
                sel_it = self.items[self.selected_index]
                plex_preview = str(compute_output_path(sel_it.path, s.save_to_dir, s.plex_layout))
            elif self.items:
                plex_preview = str(compute_output_path(self.items[0].path, s.save_to_dir, s.plex_layout))

            return {
                "appVersion": APP_VERSION,
                "winArch": self.win_arch,
                "system": {
                    "summary": self.profile.summary_text,
                    "cpuThreads": self.profile.cpu_threads,
                    "ramGb": round(self.profile.ram_gb, 1),
                    "gpuName": self.profile.gpu_name or "CPU Mode",
                    "gpuVramMb": self.profile.gpu_vram_mb,
                    "hasNvenc": bool(self.profile.gpu_name),
                    "filterThreads": self.profile.filter_threads,
                    "encodeThreads": self.profile.encode_threads,
                },
                "ffmpeg": {
                    "ready": self.ffmpeg_pair is not None,
                    "path": self.ffmpeg_pair[0] if self.ffmpeg_pair else "",
                    "download": dict(self.ffdl_state),
                },
                "settings": {
                    "encoder": s.encoder,
                    "preset": s.preset,
                    "quality": s.quality,
                    "scale_mode": s.scale_mode,
                    "tonemap_hdr": s.tonemap_hdr,
                    "audio_mode": s.audio_mode,
                    "audio_format": s.audio_format,
                    "audio_bitrate": s.audio_bitrate,
                    "upmix_stereo": s.upmix_stereo,
                    "track_mode_overrides": {str(k): v for k, v in s.track_mode_overrides.items()},
                    "subtitle_mode": s.subtitle_mode,
                    "burn_source": s.burn_source,
                    "save_to_dir": s.save_to_dir,
                    "plex_layout": s.plex_layout,
                },
                "uiPrefs": self.ui_prefs,
                "pipelinePreview": self._compute_pipeline_preview(),
                "plexPreview": plex_preview,
                "selectedIndex": self.selected_index,
                "queue": [self._serialize_item(i, it) for i, it in enumerate(self.items)],
                "queueSummary": {
                    "totalEstBytes": sum(estimate_output_size_bytes(it.info, s) for it in self.items),
                    "totalEstLabel": (
                        f"~{format_byte_size(sum(estimate_output_size_bytes(it.info, s) for it in self.items))}"
                        if any(estimate_output_size_bytes(it.info, s) > 0 for it in self.items)
                        else ""
                    ),
                    "doneCount": sum(1 for it in self.items if it.status in ("Done", "Skipped (Exists)")),
                    "failedCount": sum(1 for it in self.items if it.status in ("Error", "Stopped") or str(it.status).lower().startswith("err")),
                },
                "batch": {
                    "isRunning": self.is_running,
                    "currentIndex": self.current_index,
                    "total": len(self.items),
                    "currentPct": round(self.current_pct, 1),
                    "overallPct": round(self.overall_pct, 1),
                    "speed": self.current_speed,
                    "pipeline": self.current_pipeline,
                    "eta": self.eta_str,
                    "statusLine": self.status_line,
                },
                "logs": list(self.logs)[-80:],
            }

    def update_settings(self, patch: dict) -> dict:
        with self.lock:
            conv = patch.get("settings")
            if isinstance(conv, dict):
                if "encoder" in conv and conv["encoder"] in ("NVIDIA NVENC", "CPU x264"):
                    self.settings.encoder = conv["encoder"]
                if "preset" in conv and conv["preset"] in ("Fast", "Balanced", "Best"):
                    self.settings.preset = conv["preset"]
                if "quality" in conv:
                    self.settings.quality = max(14, min(30, int(conv["quality"])))
                if "scale_mode" in conv and conv["scale_mode"] in ("Max 1080p", "Always 1080p"):
                    self.settings.scale_mode = conv["scale_mode"]
                if "tonemap_hdr" in conv:
                    self.settings.tonemap_hdr = bool(conv["tonemap_hdr"])
                if "audio_mode" in conv and conv["audio_mode"] in (
                    "Keep original",
                    "Convert",
                    "Convert and keep the original",
                ):
                    self.settings.audio_mode = conv["audio_mode"]
                if "audio_format" in conv and conv["audio_format"] in (
                    "Dolby Digital",
                    "Dolby Digital Plus",
                    "DTS",
                ):
                    self.settings.audio_format = conv["audio_format"]
                if "audio_bitrate" in conv and conv["audio_bitrate"] in ("Standard", "Maximum"):
                    self.settings.audio_bitrate = conv["audio_bitrate"]
                if "upmix_stereo" in conv:
                    self.settings.upmix_stereo = bool(conv["upmix_stereo"])
                if "track_mode_overrides" in conv and isinstance(conv["track_mode_overrides"], dict):
                    clean_ov: dict[int, str] = {}
                    for k, v in conv["track_mode_overrides"].items():
                        try:
                            idx_i = int(k)
                            if v in ("Keep original", "Convert", "Convert and keep the original"):
                                clean_ov[idx_i] = v
                        except (TypeError, ValueError):
                            pass
                    self.settings.track_mode_overrides = clean_ov
                if "subtitle_mode" in conv and conv["subtitle_mode"] in ("Keep + Add external", "Burn in"):
                    self.settings.subtitle_mode = conv["subtitle_mode"]
                if "burn_source" in conv and isinstance(conv["burn_source"], str):
                    self.settings.burn_source = conv["burn_source"]
                if "save_to_dir" in conv and isinstance(conv["save_to_dir"], str):
                    self.settings.save_to_dir = conv["save_to_dir"].strip()
                if "plex_layout" in conv:
                    self.settings.plex_layout = bool(conv["plex_layout"])

            ui = patch.get("uiPrefs")
            if isinstance(ui, dict):
                if ui.get("theme") in ("sony", "apple", "dark", "light"):
                    self.ui_prefs["theme"] = ui["theme"]
                    self.settings.theme_mode = ui["theme"]
                if ui.get("perf") in ("low", "medium", "high", "extreme"):
                    self.ui_prefs["perf"] = ui["perf"]
                if "sfxEnabled" in ui:
                    self.ui_prefs["sfxEnabled"] = bool(ui["sfxEnabled"])
                    self.settings.sfx_enabled = bool(ui["sfxEnabled"])
                    set_ps5_sfx_enabled(bool(ui["sfxEnabled"]))
                for tk_name in ("sony", "apple", "dark", "light"):
                    if isinstance(ui.get(tk_name), dict):
                        self.ui_prefs[tk_name].update(ui[tk_name])

            self._save_prefs()
        return self.get_state_payload()

    def reset_settings(self) -> dict:
        with self.lock:
            keep_theme = self.ui_prefs.get("theme", "apple")
            keep_sfx = bool(self.ui_prefs.get("sfxEnabled", True))
            self.settings = ConversionSettings(
                encoder="NVIDIA NVENC" if self.profile.gpu_name else "CPU x264",
                sfx_enabled=keep_sfx,
                theme_mode=keep_theme,
            )
            self._save_prefs()
        return self.get_state_payload()

    def add_paths(self, paths: list[str]) -> int:
        added_items: list[QueueItem] = []
        with self.lock:
            existing = {str(it.path).lower() for it in self.items}
            for raw in paths:
                p = Path(raw)
                if not p.is_file():
                    continue
                if p.suffix.lower() not in VIDEO_EXTENSIONS:
                    continue
                key = str(p.resolve()).lower()
                if key in existing:
                    continue
                existing.add(key)
                qi = QueueItem(path=p)
                self.items.append(qi)
                added_items.append(qi)
            if self.selected_index < 0 and self.items:
                self.selected_index = 0
        if added_items:
            self._append_log(f"Added {len(added_items)} video file(s) to queue.")
            threading.Thread(target=self._probe_items_bg, args=(added_items,), daemon=True).start()
        return len(added_items)

    def add_folder(self, folder: str) -> int:
        root_p = Path(folder)
        if not root_p.is_dir():
            return 0
        found: list[str] = []
        for dirpath, dirnames, filenames in os.walk(root_p):
            dirnames[:] = [d for d in dirnames if d.lower() not in _IGNORED_SCAN_DIRS]
            for fn in sorted(filenames):
                fp = Path(dirpath) / fn
                if fp.suffix.lower() in VIDEO_EXTENSIONS:
                    found.append(str(fp))
        return self.add_paths(found)

    def _probe_items_bg(self, targets: list[QueueItem]) -> None:
        pair = self.ffmpeg_pair or find_ffmpeg()
        if pair and self.ffmpeg_pair is None:
            with self.lock:
                self.ffmpeg_pair = pair
        for qi in targets:
            try:
                ext_subs = find_external_subtitles(qi.path)
                info = probe_media(pair[1], qi.path) if pair else None
                with self.lock:
                    qi.external_subs = ext_subs
                    if info is not None:
                        qi.info = info
            except Exception as exc:
                self._append_log(f"[PROBE] {qi.path.name}: {exc}")

    def remove_item(self, index: int) -> None:
        with self.lock:
            if self.is_running:
                return
            if 0 <= index < len(self.items):
                removed = self.items.pop(index)
                self._append_log(f"Removed {removed.path.name} from queue.")
                if not self.items:
                    self.selected_index = -1
                elif self.selected_index >= len(self.items):
                    self.selected_index = len(self.items) - 1

    def clear_queue(self) -> None:
        with self.lock:
            if self.is_running:
                return
            self.items.clear()
            self.selected_index = -1
            self.current_pct = 0.0
            self.overall_pct = 0.0
            self.current_pipeline = "STANDBY"
            self.current_speed = "--"
            self.eta_str = "--:--"
            self.status_line = "READY FOR QUEUE"

    def retry_failed(self) -> int:
        """Reset Error/Stopped queue items back to Queued so the user can retry them cleanly."""
        with self.lock:
            if self.is_running:
                return 0
            count = 0
            for it in self.items:
                st_low = str(it.status).lower()
                if st_low.startswith("err") or st_low.startswith("stop") or st_low.startswith("fail"):
                    it.status = "Queued"
                    it.progress = 0.0
                    it.error = ""
                    it.speed = ""
                    count += 1
            if count:
                self.status_line = f"RETRY READY · {count} ITEM(S) RE-QUEUED"
                self._append_log(f"Re-queued {count} failed/stopped item(s) for retry.")
            return count

    def clear_completed(self) -> int:
        """Remove Done/Skipped items while keeping pending and failed items intact."""
        with self.lock:
            if self.is_running:
                return 0
            sel_path = str(self.items[self.selected_index].path) if 0 <= self.selected_index < len(self.items) else ""
            kept: list[QueueItem] = []
            removed = 0
            for it in self.items:
                if it.status in ("Done", "Skipped (Exists)"):
                    removed += 1
                else:
                    kept.append(it)
            self.items = kept
            if not self.items:
                self.selected_index = -1
                self.overall_pct = 0.0
                self.current_pct = 0.0
                self.status_line = "READY FOR QUEUE"
            else:
                new_idx = next((i for i, it in enumerate(self.items) if str(it.path) == sel_path), 0)
                self.selected_index = new_idx
            if removed:
                self._append_log(f"Cleared {removed} completed item(s) from queue.")
            return removed

    def export_queue_payload(self) -> dict:
        """Export queue file paths and current conversion settings as a portable JSON schema."""
        with self.lock:
            s = self.settings
            return {
                "schemaVersion": 1,
                "appVersion": APP_VERSION,
                "exportedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "settings": {
                    "encoder": s.encoder,
                    "preset": s.preset,
                    "quality": int(s.quality),
                    "scale_mode": s.scale_mode,
                    "tonemap_hdr": bool(s.tonemap_hdr),
                    "audio_mode": s.audio_mode,
                    "audio_format": s.audio_format,
                    "audio_bitrate": s.audio_bitrate,
                    "upmix_stereo": bool(s.upmix_stereo),
                    "subtitle_mode": s.subtitle_mode,
                    "save_to_dir": s.save_to_dir,
                    "plex_layout": bool(s.plex_layout),
                },
                "items": [str(it.path) for it in self.items],
            }

    def import_queue_payload(self, payload: dict) -> dict:
        """Restore conversion settings and re-add valid file paths from an exported JSON payload."""
        if not isinstance(payload, dict):
            return {"ok": False, "added": 0, "error": "Invalid queue JSON payload."}
        if isinstance(payload.get("settings"), dict):
            self.update_settings({"settings": payload["settings"]})
        raw_items = payload.get("items")
        if not isinstance(raw_items, list):
            return {"ok": True, "added": 0, "skipped": 0}
        paths = [str(p) for p in raw_items if isinstance(p, str) and p.strip()]
        added = self.add_paths(paths)
        return {"ok": True, "added": added, "skipped": max(0, len(paths) - added)}

    def select_item(self, index: int) -> None:
        with self.lock:
            if 0 <= index < len(self.items):
                self.selected_index = index

    def start_ffmpeg_download(self) -> dict:
        with self.lock:
            if self.ffdl_state["active"]:
                return {"ok": True, "alreadyActive": True}
            self.ffdl_state = {
                "active": True,
                "pct": 2.0,
                "message": f"Starting FFmpeg download ({self.win_arch})...",
                "error": "",
            }

        def _worker():
            def _cb(pct: float, msg: str):
                with self.lock:
                    self.ffdl_state["pct"] = round(float(pct), 1)
                    self.ffdl_state["message"] = msg

            try:
                pair = download_ffmpeg(progress_cb=_cb)
                with self.lock:
                    self.ffmpeg_pair = pair
                    self.ffdl_state = {
                        "active": False,
                        "pct": 100.0,
                        "message": f"FFmpeg installed at {pair[0]}",
                        "error": "",
                    }
                self._append_log(f"FFmpeg installed at {pair[0]}")
                with self.lock:
                    pending = [it for it in self.items if it.info is None]
                if pending:
                    self._probe_items_bg(pending)
            except Exception as exc:
                with self.lock:
                    self.ffdl_state = {
                        "active": False,
                        "pct": 0.0,
                        "message": "",
                        "error": str(exc),
                    }
                self._append_log(f"[ERROR] FFmpeg download failed: {exc}")

        threading.Thread(target=_worker, daemon=True).start()
        return {"ok": True}

    def start_batch(self) -> dict:
        with self.lock:
            if self.is_running:
                return {"ok": False, "error": "Conversion already running."}
            if not self.items:
                return {"ok": False, "error": "Add at least one video file to the queue first."}
            if self.ffmpeg_pair is None:
                self.ffmpeg_pair = find_ffmpeg()
            if self.ffmpeg_pair is None:
                return {"ok": False, "needFfmpeg": True, "error": "FFmpeg is required before converting."}

            self.is_running = True
            self.stop_event.clear()
            self.current_index = 0
            self.current_pct = 0.0
            self.overall_pct = 0.0
            self.current_speed = "--"
            self.current_pipeline = "PREPARING"
            self.eta_str = "--:--"
            self.status_line = f"FILE 1 OF {len(self.items)} · STARTING"
            for it in self.items:
                if it.status not in ("Done", "Skipped (Exists)"):
                    it.status = "Queued"
                    it.progress = 0.0
                    it.error = ""
            settings_snap = ConversionSettings(
                encoder=self.settings.encoder,
                preset=self.settings.preset,
                quality=self.settings.quality,
                scale_mode=self.settings.scale_mode,
                tonemap_hdr=self.settings.tonemap_hdr,
                audio_mode=self.settings.audio_mode,
                audio_format=self.settings.audio_format,
                audio_bitrate=self.settings.audio_bitrate,
                upmix_stereo=self.settings.upmix_stereo,
                track_mode_overrides=dict(self.settings.track_mode_overrides),
                subtitle_mode=self.settings.subtitle_mode,
                burn_source=self.settings.burn_source,
                save_to_dir=self.settings.save_to_dir,
                plex_layout=self.settings.plex_layout,
                sfx_enabled=self.settings.sfx_enabled,
                theme_mode=self.settings.theme_mode,
            )
            ff_pair = self.ffmpeg_pair
            items_snap = list(self.items)

        threading.Thread(
            target=self._run_batch_worker,
            args=(ff_pair, items_snap, settings_snap),
            daemon=True,
        ).start()
        return {"ok": True}

    def _run_batch_worker(
        self,
        ff_pair: tuple[str, str],
        items_snap: list[QueueItem],
        settings_snap: ConversionSettings,
    ) -> None:
        ffmpeg_exe, ffprobe_exe = ff_pair
        total = len(items_snap)
        batch_start = time.monotonic()
        skip_gpu = False
        set_sleep_prevention(True)
        try:
            for idx, item in enumerate(items_snap):
                if self.stop_event.is_set():
                    break
                if item.status == "Done":
                    continue
                file_start = time.monotonic()
                with self.lock:
                    self.current_index = idx
                    self.selected_index = idx
                    item.status = "Converting"
                    item.progress = 0.0
                    self.current_pct = 0.0
                    self.status_line = f"FILE {idx + 1} OF {total} · H.264 HIGH"

                def _progress(pct: float, spd: str, pipe: str):
                    elapsed = max(0.2, time.monotonic() - file_start)
                    eta_s = (elapsed * (100.0 - pct) / pct) if pct > 1.0 else 0.0
                    overall = ((idx + (pct / 100.0)) / max(1, total)) * 100.0
                    with self.lock:
                        item.progress = pct
                        item.speed = spd or "--"
                        item.pipeline = pipe
                        self.current_pct = pct
                        self.overall_pct = overall
                        self.current_speed = spd or "--"
                        self.current_pipeline = pipe
                        self.eta_str = format_eta(eta_s) if eta_s > 0 else "--:--"
                        self.status_line = f"FILE {idx + 1} OF {total} · {item.path.name}"

                status, out_path = convert_single_file(
                    ffmpeg_exe=ffmpeg_exe,
                    ffprobe_exe=ffprobe_exe,
                    item=item,
                    settings=settings_snap,
                    stop_event=self.stop_event,
                    log_cb=self._append_log,
                    progress_cb=_progress,
                    process_holder=self.process_holder,
                    profile=self.profile,
                    skip_gpu_attempts=skip_gpu,
                )
                if settings_snap.encoder == "NVIDIA NVENC" and item.pipeline == "CPU" and status == "Done":
                    skip_gpu = True
                with self.lock:
                    item.status = status
                    if out_path is not None:
                        item.output_path = out_path
                    if status == "Done":
                        item.progress = 100.0
        finally:
            set_sleep_prevention(False)
            elapsed_all = time.monotonic() - batch_start
            with self.lock:
                self.is_running = False
                done_count = sum(1 for it in self.items if it.status == "Done")
                self.overall_pct = 100.0 if (self.items and done_count == len(self.items)) else self.overall_pct
                self.current_pct = 100.0 if (not self.stop_event.is_set() and done_count > 0) else self.current_pct
                self.current_pipeline = "STOPPED" if self.stop_event.is_set() else ("COMPLETE" if done_count else "STANDBY")
                self.current_speed = "--"
                self.eta_str = "--:--"
                self.status_line = (
                    f"STOPPED · {done_count}/{total} DONE"
                    if self.stop_event.is_set()
                    else f"BATCH COMPLETE · {done_count}/{total} IN {format_eta(elapsed_all)}"
                )

    def stop_batch(self) -> None:
        self.stop_event.set()
        proc = self.process_holder.get("proc")
        if proc is not None:
            try:
                proc.terminate()
            except Exception:
                pass
        self._append_log("Cancellation requested by user...")

    def open_output_folder(self) -> dict:
        with self.lock:
            target_dir: Path | None = None
            if self.settings.save_to_dir:
                target_dir = Path(self.settings.save_to_dir)
            elif 0 <= self.selected_index < len(self.items):
                it = self.items[self.selected_index]
                out_p = it.output_path or compute_output_path(it.path, self.settings.save_to_dir, self.settings.plex_layout)
                target_dir = out_p.parent if out_p.parent.exists() else resolve_save_root(it.path, self.settings.save_to_dir)
            elif self.items:
                target_dir = resolve_save_root(self.items[0].path, self.settings.save_to_dir)
            else:
                target_dir = Path.home() / "Videos"
        try:
            target_dir.mkdir(parents=True, exist_ok=True)
            open_folder_in_explorer(target_dir)
            return {"ok": True, "path": str(target_dir)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}


_MODERN_DESKTOP_HTML = r"""<!DOCTYPE html>
<html lang="en" data-theme="apple" data-perf="high">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>IV300 Studio — Sony HT-IV300 Converter</title>
<link rel="icon" href="/favicon.ico" />
<style>
  :root {
    --app-canvas: #090A0D;
    --app-sidebar: #0D0F14;
    --app-surface: #11141B;
    --app-surface-raised: #171B24;
    --app-surface-hover: #1D222E;
    --app-border: rgba(255, 255, 255, 0.08);
    --app-border-strong: rgba(255, 255, 255, 0.16);
    --app-text-primary: #F3F4F6;
    --app-text-secondary: #9CA3AF;
    --app-text-muted: #6B7280;

    --accent-color: #2997FF;
    --accent-rgb: 41, 151, 255;
    --danger-color: #EF4444;
    --ok-color: #10B981;
    --warn-color: #F59E0B;

    --glass-opacity: 0.58;
    --glass-surface-rgb: 18, 22, 34;
    --glass-backdrop-filter: blur(20px) saturate(160%);
    --specular-intensity: 0.55;
    --specular-rim-top: 0.22;
    --specular-rim-bottom: 0.08;
    --xmb-wave-intensity: 0.45;
    --dark-canvas-bg: #050608;
    --dark-surface-bg: #0E1015;
    --dark-border-alpha: 0.1;
    --light-canvas-bg: #F6F7F9;
    --light-surface-bg: #FFFFFF;
    --light-border-color: rgba(15, 23, 42, 0.1);
    --daylight-warmth: 0.2;
  }

  :root[data-theme="sony"] {
    --app-canvas: #07080B;
    --app-sidebar: #0B0D12;
    --app-surface: #0F1218;
    --app-surface-raised: #151923;
    --app-surface-hover: #1C212E;
    --app-border: rgba(255, 255, 255, 0.08);
    --app-border-strong: rgba(255, 255, 255, 0.16);
    --app-text-primary: #F4F5F7;
    --app-text-secondary: #98A2B3;
    --app-text-muted: #667085;
  }

  :root[data-theme="apple"] {
    --app-canvas: #0A1020;
    --app-sidebar: rgba(var(--glass-surface-rgb), calc(min(0.92, var(--glass-opacity) + 0.14)));
    --app-surface: rgba(var(--glass-surface-rgb), var(--glass-opacity));
    --app-surface-raised: rgba(var(--glass-surface-rgb), calc(min(0.95, var(--glass-opacity) + 0.12)));
    --app-surface-hover: rgba(255, 255, 255, 0.08);
    --app-border: rgba(255, 255, 255, var(--specular-rim-top));
    --app-border-strong: rgba(255, 255, 255, 0.3);
    --app-text-primary: #F8FAFC;
    --app-text-secondary: #CBD5E1;
    --app-text-muted: #94A3B8;
  }

  :root[data-theme="dark"] {
    --app-canvas: var(--dark-canvas-bg);
    --app-sidebar: color-mix(in srgb, var(--dark-surface-bg) 90%, #000000 10%);
    --app-surface: var(--dark-surface-bg);
    --app-surface-raised: color-mix(in srgb, var(--dark-surface-bg) 88%, #ffffff 12%);
    --app-surface-hover: color-mix(in srgb, var(--dark-surface-bg) 80%, #ffffff 20%);
    --app-border: rgba(255, 255, 255, var(--dark-border-alpha));
    --app-border-strong: rgba(255, 255, 255, 0.2);
    --app-text-primary: #F1F5F9;
    --app-text-secondary: #94A3B8;
    --app-text-muted: #64748B;
  }

  :root[data-theme="light"] {
    --app-canvas: var(--light-canvas-bg);
    --app-sidebar: #FFFFFF;
    --app-surface: var(--light-surface-bg);
    --app-surface-raised: #F1F5F9;
    --app-surface-hover: #E8EDF3;
    --app-border: var(--light-border-color);
    --app-border-strong: rgba(15, 23, 42, 0.2);
    --app-text-primary: #0F172A;
    --app-text-secondary: #475569;
    --app-text-muted: #64748B;
  }

  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    height: 100%;
    background: var(--app-canvas);
    color: var(--app-text-primary);
    font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
    user-select: none;
  }
  .mono {
    font-family: 'Cascadia Mono', 'JetBrains Mono', Consolas, ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
  }
  button {
    font-family: inherit;
    font-size: inherit;
    color: inherit;
    background: transparent;
    border: none;
    cursor: pointer;
  }
  button:focus-visible, input:focus-visible, select:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: 2px;
  }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  .hidden { display: none !important; }

  /* Subtle static atmosphere (zero motion) */
  #backdrop {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }

  /* Studio App Shell */
  .app-shell {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: 236px minmax(0, 1fr);
    height: 100vh;
    width: 100vw;
    overflow: hidden;
  }

  /* Sidebar */
  .sidebar {
    display: flex;
    flex-direction: column;
    background: var(--app-sidebar);
    border-right: 1px solid var(--app-border);
    padding: 18px 12px 14px;
    min-height: 0;
  }
  :root[data-theme="apple"] .sidebar {
    backdrop-filter: var(--glass-backdrop-filter);
    -webkit-backdrop-filter: var(--glass-backdrop-filter);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 4px 10px 18px;
    margin-bottom: 10px;
    border-bottom: 1px solid var(--app-border);
  }
  .brand-mark {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    background: rgba(var(--accent-rgb), 0.14);
    border: 1px solid rgba(var(--accent-rgb), 0.42);
    color: var(--accent-color);
    flex-shrink: 0;
  }
  .brand-name {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.01em;
    line-height: 1.15;
  }
  .brand-meta {
    font-size: 10.5px;
    color: var(--app-text-muted);
    margin-top: 2px;
    letter-spacing: 0.02em;
  }

  .nav-group-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--app-text-muted);
    padding: 8px 10px 6px;
  }
  .nav-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .nav-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8.5px 10px;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 500;
    color: var(--app-text-secondary);
    text-align: left;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .nav-item:hover {
    background: var(--app-surface-hover);
    color: var(--app-text-primary);
  }
  .nav-item.active {
    background: rgba(var(--accent-rgb), 0.12);
    color: var(--app-text-primary);
    font-weight: 600;
  }
  .nav-item.active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 7px;
    bottom: 7px;
    width: 2.5px;
    border-radius: 2px;
    background: var(--accent-color);
  }
  .nav-item svg { width: 16px; height: 16px; flex-shrink: 0; opacity: 0.88; }
  .nav-item.active svg { color: var(--accent-color); opacity: 1; }
  .nav-trailing {
    margin-left: auto;
    font-size: 10.5px;
    color: var(--app-text-muted);
  }
  .nav-item.active .nav-trailing { color: var(--accent-color); }

  .sidebar-footer {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid var(--app-border);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .util-btn {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 7.5px 10px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 500;
    color: var(--app-text-secondary);
    text-align: left;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .util-btn:hover { background: var(--app-surface-hover); color: var(--app-text-primary); }
  .util-btn svg { width: 15px; height: 15px; flex-shrink: 0; }
  .status-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: var(--ok-color);
    flex-shrink: 0;
  }
  .status-dot.warn { background: var(--warn-color); }
  .status-dot.active { background: var(--accent-color); }
  .hw-chip {
    padding: 8px 10px 2px;
    font-size: 10px;
    color: var(--app-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Main Studio Area */
  .main-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  /* Command Header */
  .topbar {
    height: 62px;
    padding: 0 26px;
    border-bottom: 1px solid var(--app-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-shrink: 0;
    background: var(--app-canvas);
  }
  :root[data-theme="apple"] .topbar {
    background: rgba(var(--glass-surface-rgb), calc(min(0.86, var(--glass-opacity) + 0.06)));
    backdrop-filter: var(--glass-backdrop-filter);
    -webkit-backdrop-filter: var(--glass-backdrop-filter);
  }
  .topbar-heading { min-width: 0; }
  .topbar-title {
    margin: 0;
    font-size: 15.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
    line-height: 1.2;
  }
  .topbar-sub {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: var(--app-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  /* Buttons */
  .btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 34px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 600;
    white-space: nowrap;
    background: var(--accent-color);
    color: #FFFFFF;
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease, background-color 160ms ease;
  }
  .btn-primary:hover { opacity: 0.92; transform: translateY(-0.5px); }
  .btn-primary:active { transform: scale(0.97); }
  .btn-primary.danger {
    background: var(--danger-color);
    color: #FFFFFF;
  }
  .btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border);
    color: var(--app-text-primary);
    transition: background-color 120ms ease, border-color 120ms ease;
  }
  .btn-secondary:hover {
    background: var(--app-surface-hover);
    border-color: var(--app-border-strong);
  }
  .btn-ghost {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--app-text-secondary);
    transition: background-color 120ms ease, color 120ms ease;
  }
  .btn-ghost:hover { background: var(--app-surface-hover); color: var(--app-text-primary); }

  /* Persistent Recessed OLED Telemetry Strip */
  .monitor-strip {
    flex-shrink: 0;
    background: #050608;
    border-bottom: 1px solid var(--app-border);
    padding: 13px 26px 11px;
    color: #F3F4F6;
  }
  .monitor-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
  }
  .monitor-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
  }
  .vfd-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #3F4756;
    flex-shrink: 0;
  }
  .vfd-dot.active { background: var(--accent-color); }
  .monitor-pipe-wrap { min-width: 0; }
  .vfd-pipeline {
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #9CA3AF;
    line-height: 1.2;
  }
  .vfd-pipeline.active { color: #FFFFFF; }
  .vfd-pipeline.cpu { color: var(--warn-color); }
  .vfd-subline {
    font-size: 11px;
    color: #6B7280;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 1px;
  }
  .vfd-channels {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .ch-lamp {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 20px;
    padding: 0 5px;
    font-size: 9.5px;
    font-weight: 600;
    border-radius: 3px;
    background: #0D1016;
    border: 1px solid #1F2532;
    color: #4B5563;
  }
  .ch-lamp.lit {
    background: rgba(var(--accent-rgb), 0.16);
    border-color: var(--accent-color);
    color: #FFFFFF;
  }
  .monitor-right {
    display: flex;
    align-items: baseline;
    gap: 16px;
    flex-shrink: 0;
  }
  .vfd-speed-eta {
    font-size: 11px;
    color: #9CA3AF;
    white-space: nowrap;
  }
  .vfd-digits {
    font-size: 22px;
    font-weight: 300;
    letter-spacing: -0.02em;
    color: #9CA3AF;
    min-width: 72px;
    text-align: right;
  }
  .vfd-digits.active { color: #FFFFFF; }
  .vfd-meter-wrap {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .vfd-filament-track {
    height: 2px;
    width: 100%;
    background: #171B24;
    overflow: hidden;
  }
  .vfd-filament-fill {
    height: 100%;
    width: 100%;
    transform-origin: left;
    transform: scaleX(0);
    background: var(--accent-color);
    transition: transform 160ms ease-out;
  }
  .vfd-leds {
    display: grid;
    grid-template-columns: repeat(32, minmax(0, 1fr));
    gap: 2px;
  }
  .vfd-led {
    height: 2.5px;
    border-radius: 1px;
    background: #151923;
  }
  .vfd-led.on { background: rgba(var(--accent-rgb), 0.62); }
  .vfd-led.head { background: #FFFFFF; }

  /* Open Workspace Scroll Area */
  .content-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 26px 30px;
  }
  .content-inner {
    max-width: 960px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  /* Open Hairline Setting Rows */
  .setting-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--app-border);
    margin-bottom: 4px;
  }
  .setting-section-title {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--app-text-muted);
  }
  .setting-row {
    display: grid;
    grid-template-columns: minmax(200px, 0.9fr) minmax(240px, 1.1fr);
    align-items: center;
    gap: 24px;
    padding: 16px 0;
    border-bottom: 1px solid var(--app-border);
  }
  .setting-row-top { align-items: start; }
  .setting-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--app-text-primary);
  }
  .setting-desc {
    font-size: 11.5px;
    color: var(--app-text-secondary);
    margin-top: 3px;
  }
  .setting-control {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  /* Segmented Controls */
  .seg-grid {
    display: inline-grid;
    gap: 2px;
    padding: 3px;
    border-radius: 8px;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border);
    width: 100%;
  }
  .seg-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .seg-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .seg-btn {
    height: 30px;
    padding: 0 10px;
    border-radius: 5.5px;
    font-size: 12px;
    font-weight: 500;
    color: var(--app-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background-color 200ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .seg-btn:hover { color: var(--app-text-primary); }
  .seg-btn:active { transform: scale(0.97); }
  .seg-btn.active {
    background: var(--app-surface);
    color: var(--app-text-primary);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25), inset 0 0 0 1px var(--app-border-strong);
    font-weight: 600;
  }
  :root[data-theme="light"] .seg-btn.active {
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12), inset 0 0 0 1px rgba(15, 23, 42, 0.08);
  }

  /* Custom Switch Toggle */
  .switch-wrap {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    font-size: 12.5px;
    color: var(--app-text-primary);
  }
  .switch-input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
  }
  .switch-track {
    position: relative;
    width: 38px;
    height: 22px;
    border-radius: 999px;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border-strong);
    flex-shrink: 0;
    transition: background-color 140ms ease, border-color 140ms ease;
  }
  .switch-track::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 999px;
    background: var(--app-text-secondary);
    transition: transform 140ms ease, background-color 140ms ease;
  }
  .switch-input:checked + .switch-track {
    background: var(--accent-color);
    border-color: var(--accent-color);
  }
  .switch-input:checked + .switch-track::after {
    transform: translateX(16px);
    background: #06090F;
  }
  :root[data-theme="light"] .switch-input:checked + .switch-track::after { background: #FFFFFF; }
  .switch-input:focus-visible + .switch-track {
    outline: 2px solid var(--accent-color);
    outline-offset: 2px;
  }

  /* Slider */
  .slider-head {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: var(--app-text-secondary);
  }
  .slider-readout {
    color: var(--accent-color);
    font-weight: 600;
  }
  input[type="range"].sony-slider {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: var(--app-border-strong);
    outline: none;
    margin: 8px 0 4px;
  }
  input[type="range"].sony-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 15px;
    height: 15px;
    border-radius: 999px;
    background: var(--accent-color);
    border: 2px solid var(--app-canvas);
    cursor: pointer;
  }
  .slider-ticks {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--app-text-muted);
  }

  /* Select & Spec Summary */
  select.sony-select {
    width: 100%;
    height: 36px;
    padding: 0 11px;
    border-radius: 7px;
    border: 1px solid var(--app-border-strong);
    background: var(--app-surface-raised);
    color: var(--app-text-primary);
    font-family: inherit;
    font-size: 12.5px;
  }
  select.sony-select option { background: #11141B; color: #F3F4F6; }
  :root[data-theme="light"] select.sony-select option { background: #FFFFFF; color: #0F172A; }

  .spec-table {
    margin-top: 18px;
    border-top: 1px solid var(--app-border);
    border-bottom: 1px solid var(--app-border);
  }
  .spec-row {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 14px;
    padding: 9px 0;
    border-bottom: 1px solid var(--app-border);
    font-size: 11.5px;
  }
  .spec-row:last-child { border-bottom: none; }
  .spec-key {
    color: var(--app-text-muted);
    letter-spacing: 0.06em;
    font-size: 10.5px;
  }
  .spec-val { color: var(--app-text-primary); word-break: break-word; }

  /* Queue View */
  .queue-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--app-border);
  }
  .queue-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--app-text-secondary);
  }
  .queue-list {
    display: flex;
    flex-direction: column;
    min-height: 280px;
  }
  .queue-empty {
    flex: 1;
    min-height: 300px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 12px;
    padding: 40px 24px;
    border-bottom: 1px solid var(--app-border);
    color: var(--app-text-secondary);
  }
  .queue-empty-icon {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border);
    color: var(--app-text-muted);
  }
  .queue-empty-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--app-text-primary);
  }
  .queue-empty-sub {
    font-size: 12px;
    max-width: 380px;
    color: var(--app-text-secondary);
  }
  .queue-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 13px 12px;
    border-bottom: 1px solid var(--app-border);
    cursor: pointer;
    transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .queue-item:hover { background: var(--app-surface-hover); transform: translateX(2px); }
  .queue-item.selected {
    background: rgba(var(--accent-rgb), 0.08);
    box-shadow: inset 2.5px 0 0 var(--accent-color);
  }
  .queue-item-main { min-width: 0; flex: 1; }
  .queue-item-name {
    font-size: 13px;
    font-weight: 500;
    color: var(--app-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .queue-item-meta {
    font-size: 11px;
    color: var(--app-text-secondary);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .queue-item-right {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }
  .queue-status {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--app-text-secondary);
  }
  .queue-status.done { color: var(--ok-color); }
  .queue-status.converting { color: var(--accent-color); }
  .queue-status.error { color: var(--danger-color); }
  .queue-status.skipped { color: var(--warn-color); }
  .queue-rm {
    width: 24px;
    height: 24px;
    border-radius: 5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    color: var(--app-text-muted);
  }
  .queue-rm:hover { color: var(--danger-color); background: rgba(239, 68, 68, 0.12); }

  .plex-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--app-border);
    font-size: 11.5px;
    min-width: 0;
  }
  .plex-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--app-text-muted);
    flex-shrink: 0;
  }
  .plex-path {
    color: var(--app-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .log-drawer {
    margin-top: 14px;
    border: 1px solid var(--app-border);
    border-radius: 8px;
    overflow: hidden;
    background: #050608;
  }
  :root[data-theme="light"] .log-drawer { background: #F1F5F9; }
  .log-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 12px;
    border-bottom: 1px solid var(--app-border);
    font-size: 11px;
    color: var(--app-text-secondary);
  }
  .log-pre {
    margin: 0;
    max-height: 190px;
    overflow-y: auto;
    padding: 12px;
    font-size: 11px;
    line-height: 1.55;
    color: #CBD5E1;
    white-space: pre-wrap;
    word-break: break-word;
    user-select: text;
  }
  :root[data-theme="light"] .log-pre { color: #1E293B; }

  .track-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--app-border);
    font-size: 12px;
  }
  .track-row:last-child { border-bottom: none; }
  .track-row select { width: auto; min-width: 170px; height: 32px; font-size: 11.5px; }

  .path-box {
    padding: 10px 12px;
    border-radius: 7px;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border);
    font-size: 11.5px;
    color: var(--app-text-primary);
    word-break: break-all;
  }
  .note-text {
    font-size: 12px;
    color: var(--app-text-secondary);
    line-height: 1.6;
  }

  @keyframes appleTabIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes appleModalIn {
    from { opacity: 0; transform: scale(0.96) translateY(8px); }
    to { opacity: 1; transform: scale(1) translateY(0); }
  }
  .content-inner > section:not(.hidden) {
    animation: appleTabIn 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  /* Modals */
  .modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(5, 8, 20, 0.66);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }
  :root[data-theme="light"] .modal-overlay { background: rgba(15, 23, 42, 0.35); }
  .modal-overlay.open { display: flex; }
  .modal-card {
    width: 100%;
    max-width: 540px;
    max-height: 88vh;
    overflow-y: auto;
    padding: 22px 24px;
    border-radius: 20px;
    background: var(--app-surface);
    border: 1px solid var(--app-border-strong);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.52);
    animation: appleModalIn 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  :root[data-theme="apple"] .modal-card {
    backdrop-filter: var(--glass-backdrop-filter);
    -webkit-backdrop-filter: var(--glass-backdrop-filter);
  }
  .modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 14px;
    margin-bottom: 16px;
    border-bottom: 1px solid var(--app-border);
  }
  .modal-title { margin: 0; font-size: 15px; font-weight: 600; }
  .modal-sub { margin: 2px 0 0; font-size: 11.5px; color: var(--app-text-secondary); }
  .modal-section { margin-bottom: 18px; }
  .modal-label {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--app-text-muted);
    margin-bottom: 8px;
  }
  .theme-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .theme-card {
    padding: 9px;
    border-radius: 8px;
    border: 1px solid var(--app-border);
    background: var(--app-surface-raised);
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .theme-card.active {
    border-color: var(--accent-color);
    box-shadow: 0 0 0 1px var(--accent-color);
  }
  .theme-swatch-preview {
    height: 26px;
    border-radius: 5px;
    border: 1px solid rgba(255, 255, 255, 0.14);
  }
  .theme-card-name { font-size: 11.5px; font-weight: 600; color: var(--app-text-primary); }
  .theme-card-sub { font-size: 10px; color: var(--app-text-secondary); }
  .swatch-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .color-dot {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    border: 2px solid transparent;
  }
  .color-dot.active {
    border-color: #FFFFFF;
    box-shadow: 0 0 0 2px var(--accent-color);
  }
  .perf-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .perf-btn {
    height: 32px;
    border-radius: 6px;
    border: 1px solid var(--app-border);
    background: var(--app-surface-raised);
    font-size: 11.5px;
    font-weight: 500;
    color: var(--app-text-secondary);
  }
  .perf-btn.active {
    border-color: var(--accent-color);
    background: rgba(var(--accent-rgb), 0.14);
    color: var(--app-text-primary);
    font-weight: 600;
  }
  .modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 14px;
    border-top: 1px solid var(--app-border);
  }

  /* Toast */
  #toast {
    position: fixed;
    bottom: 20px;
    right: 22px;
    z-index: 80;
    padding: 10px 15px;
    border-radius: 8px;
    background: var(--app-surface-raised);
    border: 1px solid var(--app-border-strong);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    font-size: 12px;
    max-width: 360px;
    display: none;
  }
  #toast.show { display: block; }

  /* Narrow Window Responsive Mode */
  @media (max-width: 860px) {
    .app-shell {
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }
    .sidebar {
      flex-direction: row;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-right: none;
      border-bottom: 1px solid var(--app-border);
      overflow-x: auto;
    }
    .brand { padding: 0 10px 0 0; margin: 0; border-bottom: none; border-right: 1px solid var(--app-border); }
    .nav-group-label, .nav-trailing, .hw-chip { display: none; }
    .nav-list { flex-direction: row; }
    .nav-item { width: auto; padding: 7px 10px; }
    .nav-item.active::before { display: none; }
    .sidebar-footer { flex-direction: row; margin: 0 0 0 auto; padding: 0; border-top: none; }
    .util-btn span.util-text { display: none; }
    .setting-row { grid-template-columns: 1fr; gap: 10px; }
    .topbar { padding: 0 16px; }
    .monitor-strip { padding: 11px 16px; }
    .content-scroll { padding: 18px 16px; }
  }
</style>
</head>
<body>
<div id="backdrop" aria-hidden="true"></div>

<div class="app-shell">
  <!-- Studio Sidebar -->
  <aside class="sidebar" aria-label="Workspace navigation">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="4" width="20" height="16" rx="2.5"></rect>
          <path d="M10 9l5 3-5 3V9z"></path>
        </svg>
      </div>
      <div style="min-width:0;">
        <div class="brand-name">IV300 Studio</div>
        <div class="brand-meta mono" id="brandSub">HT-IV300 · v2.3.1</div>
      </div>
    </div>

    <div class="nav-group-label">Workspace</div>
    <nav class="nav-list" role="tablist" aria-label="Sections">
      <button type="button" class="nav-item active" data-tab="queue" role="tab" onclick="switchTab('queue')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"></path></svg>
        <span>Queue</span>
        <span class="nav-trailing mono" id="navQueueCount">0</span>
      </button>
      <button type="button" class="nav-item" data-tab="video" role="tab" onclick="switchTab('video')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"></rect><path d="M7 5v14M17 5v14M2 12h5M17 12h5"></path></svg>
        <span>Video</span>
        <span class="nav-trailing mono">2</span>
      </button>
      <button type="button" class="nav-item" data-tab="audio" role="tab" onclick="switchTab('audio')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>
        <span>Audio</span>
        <span class="nav-trailing mono">3</span>
      </button>
      <button type="button" class="nav-item" data-tab="subtitles" role="tab" onclick="switchTab('subtitles')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M7 15h4M13 15h4M7 11h10"></path></svg>
        <span>Subtitles</span>
        <span class="nav-trailing mono">4</span>
      </button>
      <button type="button" class="nav-item" data-tab="output" role="tab" onclick="switchTab('output')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
        <span>Output</span>
        <span class="nav-trailing mono">5</span>
      </button>
    </nav>

    <div class="sidebar-footer">
      <button type="button" class="util-btn" id="btnFfmpegStatus" onclick="onFfmpegClick()">
        <span class="status-dot" id="ffStatusDot"></span>
        <span class="util-text" id="ffStatusLabel">FFmpeg Ready</span>
      </button>
      <button type="button" class="util-btn" id="btnSfxToggle" onclick="toggleSfx()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.5 8.5a5 5 0 0 1 0 7"></path></svg>
        <span class="util-text" id="sfxLabel">Sound: On</span>
      </button>
      <button type="button" class="util-btn" onclick="openSettings()" aria-label="Open Settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
        <span class="util-text">Settings</span>
      </button>
      <div class="hw-chip mono" id="gpuHint">Detecting hardware...</div>
    </div>
  </aside>

  <!-- Main Studio Pane -->
  <div class="main-pane">
    <!-- Top Command Header -->
    <header class="topbar">
      <div class="topbar-heading">
        <h1 class="topbar-title" id="pageTitle">Conversion Queue</h1>
        <p class="topbar-sub" id="pageSub">Add movies or folders to convert for Sony HT-IV300 USB playback.</p>
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn-secondary" id="btnAddFiles" onclick="pickFiles()">+ Files</button>
        <button type="button" class="btn-secondary" id="btnAddFolder" onclick="pickFolder()">+ Folder</button>
        <button type="button" class="btn-secondary" onclick="openOutputFolder()">Output</button>
        <button type="button" class="btn-primary" id="btnStartStop" onclick="toggleStartStop()">Start Conversion</button>
      </div>
    </header>

    <!-- Recessed OLED Telemetry Monitor -->
    <section class="monitor-strip" aria-label="Live conversion status">
      <div class="monitor-row">
        <div class="monitor-left">
          <span class="vfd-dot" id="vfdDot"></span>
          <div class="monitor-pipe-wrap">
            <div class="vfd-pipeline mono" id="vfdPipeline">STANDBY</div>
            <div class="vfd-subline mono" id="vfdSubline">READY FOR QUEUE · <span id="vfdRes">1080P MAX</span> · HIGH@L4.1 · <span id="vfdAudio">DOLBY DIGITAL</span></div>
          </div>
        </div>
        <div class="vfd-channels" id="vfdChannels" aria-hidden="true">
          <span class="ch-lamp mono">L</span>
          <span class="ch-lamp mono">C</span>
          <span class="ch-lamp mono">R</span>
          <span class="ch-lamp mono">LS</span>
          <span class="ch-lamp mono">LFE</span>
          <span class="ch-lamp mono">RS</span>
        </div>
        <div class="monitor-right">
          <div class="vfd-speed-eta mono" id="vfdSpdEta">SPD -- · ETA --:-- · <span id="batchOverallText">Overall 0%</span></div>
          <div class="vfd-digits mono" id="vfdPct">0.0%</div>
        </div>
      </div>
      <div class="vfd-meter-wrap">
        <div class="vfd-filament-track"><div class="vfd-filament-fill" id="vfdFilament"></div></div>
        <div class="vfd-leds" id="vfdLeds"></div>
      </div>
    </section>

    <!-- Open Scroll Workspace -->
    <main class="content-scroll">
      <div class="content-inner">
        <!-- QUEUE VIEW -->
        <section id="tab-queue">
          <div class="queue-toolbar">
            <div class="queue-meta">
              <span class="setting-section-title">Queue</span>
              <span class="mono" id="queueCount">0 files</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
              <button type="button" class="btn-ghost hidden" id="btnRetryFailed" onclick="retryFailedQueue()">Retry Failed</button>
              <button type="button" class="btn-ghost hidden" id="btnClearDone" onclick="clearDoneQueue()">Clear Done</button>
              <button type="button" class="btn-ghost" id="btnExportQueue" onclick="exportQueueJson()">Export</button>
              <button type="button" class="btn-ghost" id="btnImportQueue" onclick="triggerImportQueue()">Import</button>
              <input type="file" id="importQueueInput" accept="application/json,.json" class="hidden" onchange="onImportQueueFile(event)" />
              <button type="button" class="btn-ghost" id="btnToggleLog" onclick="toggleLog()">Console Log</button>
              <button type="button" class="btn-ghost" id="btnClearQueue" onclick="clearQueue()">Clear Queue</button>
            </div>
          </div>

          <div class="queue-list" id="queueList"></div>

          <div class="plex-bar">
            <span class="plex-label">Plex Target</span>
            <span class="plex-path mono" id="queuePlexPreview">--</span>
          </div>

          <div class="log-drawer hidden" id="logDrawer">
            <div class="log-bar">
              <span class="mono">FFmpeg Console Output</span>
              <button type="button" class="btn-ghost" style="height:24px;font-size:11px;" onclick="copyLog()">Copy</button>
            </div>
            <pre class="log-pre mono" id="logPre"></pre>
          </div>
        </section>

        <!-- VIDEO VIEW -->
        <section id="tab-video" class="hidden">
          <div class="setting-section-head">
            <span class="setting-section-title">Encoding</span>
            <button type="button" class="btn-ghost" onclick="resetSettings()">Reset Defaults</button>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Encoder Engine</div>
              <div class="setting-desc">Hardware GPU encoding with automatic CPU fallback.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-2">
                <button type="button" class="seg-btn" id="encNvenc" onclick="setConv('encoder','NVIDIA NVENC')">NVIDIA NVENC</button>
                <button type="button" class="seg-btn" id="encCpu" onclick="setConv('encoder','CPU x264')">CPU x264</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Speed Preset</div>
              <div class="setting-desc">Faster finishes sooner; Best improves compression efficiency.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-3">
                <button type="button" class="seg-btn" id="preFast" onclick="setConv('preset','Fast')">Fast</button>
                <button type="button" class="seg-btn" id="preBal" onclick="setConv('preset','Balanced')">Balanced</button>
                <button type="button" class="seg-btn" id="preBest" onclick="setConv('preset','Best')">Best</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Constant Quality (CQ / CRF)</div>
              <div class="setting-desc">Lower values keep finer detail; 20 is visually transparent.</div>
            </div>
            <div class="setting-control">
              <div class="slider-head">
                <span>Quality target</span>
                <span class="slider-readout mono" id="qualityReadout">20 (Transparent)</span>
              </div>
              <input type="range" class="sony-slider" id="qualitySlider" min="14" max="30" step="1" value="20"
                oninput="onQualitySlide(this.value)" onchange="setConv('quality', parseInt(this.value,10))" />
              <div class="slider-ticks mono"><span>14</span><span>18</span><span>20</span><span>24</span><span>28</span><span>30</span></div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Resolution Scaling</div>
              <div class="setting-desc">Lanczos filter up to 1080p with no letterboxing or padding.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-2">
                <button type="button" class="seg-btn" id="scMax" onclick="setConv('scale_mode','Max 1080p')">Max 1080p</button>
                <button type="button" class="seg-btn" id="scAlways" onclick="setConv('scale_mode','Always 1080p')">Always 1080p</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">HDR to SDR Tone Mapping</div>
              <div class="setting-desc">Converts 4K 10-bit HDR to clean BT.709 SDR via zscale + hable.</div>
            </div>
            <div class="setting-control" style="align-items:flex-end;">
              <label class="switch-wrap">
                <input type="checkbox" class="switch-input" id="chkTonemap" onchange="setConv('tonemap_hdr', this.checked)" />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div class="spec-table mono">
            <div class="spec-row"><span class="spec-key">PRIMARY</span><span class="spec-val" id="specPrimary">--</span></div>
            <div class="spec-row"><span class="spec-key">FILTER</span><span class="spec-val" id="specFilter">--</span></div>
            <div class="spec-row"><span class="spec-key">FALLBACK</span><span class="spec-val" id="specFallback">--</span></div>
            <div class="spec-row"><span class="spec-key">SYSTEM</span><span class="spec-val" id="hwFooter">Detecting system profile...</span></div>
          </div>
        </section>

        <!-- AUDIO VIEW -->
        <section id="tab-audio" class="hidden">
          <div class="setting-section-head">
            <span class="setting-section-title">Surround Output</span>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Track Mode</div>
              <div class="setting-desc">Convert tracks for Sony HT-IV300 USB, copy original, or keep both.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-3">
                <button type="button" class="seg-btn" id="amConvert" onclick="setConv('audio_mode','Convert')">Convert</button>
                <button type="button" class="seg-btn" id="amKeep" onclick="setConv('audio_mode','Keep original')">Keep Original</button>
                <button type="button" class="seg-btn" id="amBoth" onclick="setConv('audio_mode','Convert and keep the original')">Keep Both</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Output Codec</div>
              <div class="setting-desc">Dolby Digital (AC-3) offers the broadest HT-IV300 compatibility.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-3">
                <button type="button" class="seg-btn" id="afAc3" onclick="setConv('audio_format','Dolby Digital')">Dolby Digital</button>
                <button type="button" class="seg-btn" id="afEac3" onclick="setConv('audio_format','Dolby Digital Plus')">DD+ (EAC3)</button>
                <button type="button" class="seg-btn" id="afDts" onclick="setConv('audio_format','DTS')">DTS 5.1</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Bitrate Tier</div>
              <div class="setting-desc">Standard uses 448k/640k; Maximum lifts ceilings for surround tracks.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-2">
                <button type="button" class="seg-btn" id="abStd" onclick="setConv('audio_bitrate','Standard')">Standard</button>
                <button type="button" class="seg-btn" id="abMax" onclick="setConv('audio_bitrate','Maximum')">Maximum</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Upmix Stereo to 5.1</div>
              <div class="setting-desc">Expands 2.0 stereo tracks into 5.1 surround channels.</div>
            </div>
            <div class="setting-control" style="align-items:flex-end;">
              <label class="switch-wrap">
                <input type="checkbox" class="switch-input" id="chkUpmix" onchange="setConv('upmix_stereo', this.checked)" />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div style="margin-top:24px;">
            <div class="setting-section-head">
              <span class="setting-section-title">Selected File Tracks</span>
              <span class="mono" style="font-size:11px;color:var(--app-text-secondary);" id="audioTracksFileHint">No file selected</span>
            </div>
            <div id="audioTracksList"></div>
          </div>
        </section>

        <!-- SUBTITLES VIEW -->
        <section id="tab-subtitles" class="hidden">
          <div class="setting-section-head">
            <span class="setting-section-title">Subtitles</span>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Processing Mode</div>
              <div class="setting-desc">Soft-mux embedded + sidecar subtitles, or burn directly into video.</div>
            </div>
            <div class="setting-control">
              <div class="seg-grid seg-2">
                <button type="button" class="seg-btn" id="subKeep" onclick="setConv('subtitle_mode','Keep + Add external')">Keep + External</button>
                <button type="button" class="seg-btn" id="subBurn" onclick="setConv('subtitle_mode','Burn in')">Burn In</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Burn-In Source</div>
              <div class="setting-desc">Pick a specific track for the selected file or let Studio choose automatically.</div>
              <div class="mono" style="font-size:10.5px;color:var(--app-text-muted);margin-top:4px;" id="burnFileHint">Auto</div>
            </div>
            <div class="setting-control">
              <select class="sony-select" id="burnSourceSelect" onchange="setConv('burn_source', this.value)">
                <option value="auto">Auto (Best External or Default Embedded)</option>
              </select>
            </div>
          </div>

          <div style="padding:18px 0;">
            <div class="setting-label" style="margin-bottom:5px;">Automatic Sidecar Detection</div>
            <p class="note-text" style="margin:0;">
              Adjacent <span class="mono">.srt</span>, <span class="mono">.ass</span>, <span class="mono">.ssa</span>, and <span class="mono">.vtt</span> files next to each video are automatically normalized to UTF-8 and tagged with language, forced, and SDH metadata.
            </p>
          </div>
        </section>

        <!-- OUTPUT VIEW -->
        <section id="tab-output" class="hidden">
          <div class="setting-section-head">
            <span class="setting-section-title">Destination &amp; Naming</span>
          </div>

          <div class="setting-row setting-row-top">
            <div>
              <div class="setting-label">Output Folder</div>
              <div class="setting-desc">Defaults to an <span class="mono">IV300 Library</span> folder next to each source video.</div>
            </div>
            <div class="setting-control">
              <div class="path-box mono" id="saveDirDisplay">Auto · IV300 Library (next to each source file)</div>
              <div style="display:flex;gap:8px;margin-top:6px;">
                <button type="button" class="btn-secondary" onclick="pickOutputDir()">Choose Folder...</button>
                <button type="button" class="btn-ghost" onclick="setConv('save_to_dir','')">Reset to Auto</button>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Plex Library Structure</div>
              <div class="setting-desc">Organize output into Movie (Year) and TV Season folders automatically.</div>
            </div>
            <div class="setting-control" style="align-items:flex-end;">
              <label class="switch-wrap">
                <input type="checkbox" class="switch-input" id="chkPlexLayout" onchange="setConv('plex_layout', this.checked)" />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Live Output Preview</div>
              <div class="setting-desc">Resolved path for the currently selected item in your queue.</div>
            </div>
            <div class="setting-control">
              <div class="path-box mono" id="outputPlexPreview">--</div>
            </div>
          </div>
        </section>
      </div>
    </main>
  </div>
</div>

<!-- Settings Modal -->
<div class="modal-overlay" id="settingsModal" onclick="if(event.target===this) closeSettings()">
  <div class="modal-card" role="dialog" aria-modal="true" aria-label="Appearance and Performance Settings">
    <div class="modal-head">
      <div>
        <h2 class="modal-title">Appearance &amp; Settings</h2>
        <p class="modal-sub">Synced with the IV300 Web &amp; Android v2.3.1 Liquid Glass theme</p>
      </div>
      <button type="button" class="btn-ghost" onclick="closeSettings()">Close</button>
    </div>

    <div class="modal-section">
      <div class="modal-label">Theme</div>
      <div class="theme-grid">
        <button type="button" class="theme-card" data-theme-card="sony" onclick="selectTheme('sony')">
          <div class="theme-swatch-preview" style="background:linear-gradient(135deg,#07080B 0%,#151923 60%,#3B82F6 100%);"></div>
          <div class="theme-card-name">Sony</div>
          <div class="theme-card-sub">Cinema Slate</div>
        </button>
        <button type="button" class="theme-card" data-theme-card="apple" onclick="selectTheme('apple')">
          <div class="theme-swatch-preview" style="background:linear-gradient(135deg,#0F172A 0%,#1E3A5F 52%,#38BDF8 100%);"></div>
          <div class="theme-card-name">Apple</div>
          <div class="theme-card-sub">Frosted Glass</div>
        </button>
        <button type="button" class="theme-card" data-theme-card="dark" onclick="selectTheme('dark')">
          <div class="theme-swatch-preview" style="background:linear-gradient(135deg,#000000 0%,#0E1015 65%,#6366F1 100%);"></div>
          <div class="theme-card-name">Dark</div>
          <div class="theme-card-sub">Pure OLED</div>
        </button>
        <button type="button" class="theme-card" data-theme-card="light" onclick="selectTheme('light')">
          <div class="theme-swatch-preview" style="background:linear-gradient(135deg,#FFFFFF 0%,#E2E8F0 65%,#0066CC 100%);"></div>
          <div class="theme-card-name">Light</div>
          <div class="theme-card-sub">Daylight</div>
        </button>
      </div>
    </div>

    <div class="modal-section" id="themeCustomizerBox" style="padding:14px;border-radius:8px;background:var(--app-surface-raised);border:1px solid var(--app-border);"></div>

    <div class="modal-section">
      <div class="modal-label">Render Mode</div>
      <div class="perf-grid">
        <button type="button" class="perf-btn" data-perf-btn="low" onclick="selectPerf('low')">Low</button>
        <button type="button" class="perf-btn" data-perf-btn="medium" onclick="selectPerf('medium')">Medium</button>
        <button type="button" class="perf-btn" data-perf-btn="high" onclick="selectPerf('high')">High</button>
        <button type="button" class="perf-btn" data-perf-btn="extreme" onclick="selectPerf('extreme')">Extreme</button>
      </div>
    </div>

    <div class="modal-section" style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <label class="switch-wrap">
        <input type="checkbox" class="switch-input" id="chkSfxModal" onchange="setSfx(this.checked)" />
        <span class="switch-track"></span>
        <span>PS5 UI Sound Effects</span>
      </label>
      <button type="button" class="btn-secondary" onclick="playSfx('startup')">Test Sound</button>
    </div>

    <div class="modal-footer">
      <button type="button" class="btn-ghost" onclick="openLegal()">License &amp; Privacy</button>
      <button type="button" class="btn-primary" onclick="closeSettings()">Done</button>
    </div>
  </div>
</div>

<!-- Legal Modal -->
<div class="modal-overlay" id="legalModal" onclick="if(event.target===this) closeLegal()">
  <div class="modal-card" style="max-width:500px;">
    <div class="modal-head">
      <div>
        <h2 class="modal-title">License, Terms &amp; Privacy</h2>
        <p class="modal-sub">MIT License · 100% Local Processing</p>
      </div>
      <button type="button" class="btn-ghost" onclick="closeLegal()">Close</button>
    </div>
    <p class="note-text"><strong>MIT License</strong> — Copyright (c) 2026 IV300 Converter Contributors. Provided &quot;AS IS&quot; without warranty of any kind. See <span class="mono">LICENSE</span>.</p>
    <p class="note-text"><strong>Terms of Use</strong> — You are responsible for having rights to convert your media files. Keep backups of originals. See <span class="mono">TERMS.md</span>.</p>
    <p class="note-text"><strong>Privacy</strong> — All conversion runs locally with zero ads, tracking, or uploads. Optional FFmpeg downloads run strictly over HTTPS from Gyan.dev or BtbN. See <span class="mono">PRIVACY.md</span>.</p>
    <div class="modal-footer" style="justify-content:flex-end;">
      <button type="button" class="btn-primary" onclick="closeLegal()">Close</button>
    </div>
  </div>
</div>

<!-- FFmpeg Setup Modal -->
<div class="modal-overlay" id="ffmpegModal">
  <div class="modal-card" style="max-width:440px;">
    <div class="modal-head">
      <div>
        <h2 class="modal-title">FFmpeg Engine Setup</h2>
        <p class="modal-sub" id="ffModalSub">Automatic Windows installer</p>
      </div>
    </div>
    <p class="note-text" style="margin:0 0 14px;" id="ffModalMsg">
      FFmpeg is required to transcode video for Sony HT-IV300. Click Install below to download and configure it automatically into your local AppData folder.
    </p>
    <div class="vfd-filament-track" style="height:5px;border-radius:999px;margin-bottom:16px;">
      <div class="vfd-filament-fill" id="ffProgFill"></div>
    </div>
    <div class="modal-footer" style="justify-content:flex-end;">
      <button type="button" class="btn-secondary" id="btnFfClose" onclick="closeFfmpegModal()">Close</button>
      <button type="button" class="btn-primary" id="btnFfInstall" onclick="startFfmpegDownload()">Install FFmpeg</button>
    </div>
  </div>
</div>

<div id="toast" role="status" aria-live="polite"></div>

<script>
const ACCENT_SWATCHES = {
  sony: ['#60A5FA', '#38BDF8', '#A78BFA', '#34D399', '#F59E0B', '#F43F5E'],
  apple: ['#2997FF', '#38BDF8', '#818CF8', '#2DD4BF', '#FBBF24', '#F8FAFC'],
  dark: ['#818CF8', '#60A5FA', '#34D399', '#F59E0B', '#F43F5E', '#CBD5E1'],
  light: ['#0066CC', '#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626'],
};

const TAB_META = {
  queue: {
    title: 'Conversion Queue',
    sub: 'Add movies or folders to convert for Sony HT-IV300 USB playback.',
  },
  video: {
    title: 'Video Encoding',
    sub: 'H.264 High@L4.1 encoding tuned for smooth hardware playback.',
  },
  audio: {
    title: 'Audio & Surround',
    sub: 'Dolby Digital, DD+, and DTS 5.1 output with per-track overrides.',
  },
  subtitles: {
    title: 'Subtitles',
    sub: 'Soft-mux embedded and sidecar subtitles or burn in a selected track.',
  },
  output: {
    title: 'Output & Library',
    sub: 'Choose destination folders and optional Plex naming structure.',
  },
};

const TAB_ORDER = ['queue', 'video', 'audio', 'subtitles', 'output'];

let appState = null;
let activeTab = 'queue';
let logOpen = false;
let vfdTick = 0;
let audioCtx = null;

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#60A5FA');
  if (!m) return '96, 165, 250';
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

function playSfx(kind) {
  if (appState && appState.uiPrefs && !appState.uiPrefs.sfxEnabled) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const tone = (freq, start, dur, vol, type = 'sine') => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(vol, now + start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(now + start);
      o.stop(now + start + dur + 0.02);
    };
    if (kind === 'nav') { tone(880, 0, 0.055, 0.045); tone(1320, 0.01, 0.045, 0.025); }
    else if (kind === 'select') { tone(587.3, 0, 0.08, 0.055); tone(880, 0.03, 0.09, 0.045); }
    else if (kind === 'back') { tone(523.2, 0, 0.07, 0.045); tone(392, 0.035, 0.08, 0.035); }
    else if (kind === 'startup') { tone(523.2, 0, 0.22, 0.055); tone(659.2, 0.06, 0.24, 0.045); tone(783.9, 0.12, 0.28, 0.045); tone(1046.5, 0.18, 0.34, 0.035); }
    else if (kind === 'error') { tone(240, 0, 0.14, 0.065, 'triangle'); tone(185, 0.1, 0.18, 0.055, 'triangle'); }
  } catch (e) {}
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

async function api(url, body = null) {
  const opts = body !== null
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { method: 'GET' };
  const res = await fetch(url, opts);
  return await res.json();
}

function qualityLabel(q) {
  q = parseInt(q, 10);
  if (q <= 16) return `${q} (Near-Lossless)`;
  if (q <= 20) return `${q} (Transparent)`;
  if (q <= 24) return `${q} (Balanced)`;
  return `${q} (Compact)`;
}

function renderBackdrop(ui) {
  const host = document.getElementById('backdrop');
  if (!host) return;
  const theme = ui.theme || 'apple';
  const oled = !!(ui.dark && ui.dark.oledPureBlack);
  const wave = (ui.sony && ui.sony.waveIntensity) ?? 0.68;
  const warm = (ui.light && ui.light.daylightWarmth) ?? 0.3;
  const accent = (ui[theme] && ui[theme].accent) || '';
  const key = `${theme}:${oled}:${wave.toFixed(2)}:${warm.toFixed(2)}:${accent}`;
  if (host.dataset.key === key) return;
  host.dataset.key = key;

  if (theme === 'apple') {
    host.style.background = [
      'radial-gradient(ellipse 80% 55% at 15% 12%, rgba(56,189,248,0.16), transparent 62%)',
      'radial-gradient(ellipse 70% 50% at 88% 85%, rgba(129,140,248,0.14), transparent 62%)',
      'linear-gradient(160deg, #0D1526 0%, #09101E 55%, #070B14 100%)',
    ].join(', ');
  } else if (theme === 'dark') {
    host.style.background = oled
      ? '#000000'
      : 'radial-gradient(ellipse 85% 50% at 78% 0%, rgba(var(--accent-rgb), 0.08), transparent 60%), #0B0D12';
  } else if (theme === 'light') {
    const wAlpha = (0.06 + warm * 0.08).toFixed(2);
    host.style.background = [
      `radial-gradient(ellipse 75% 48% at 10% 0%, rgba(var(--accent-rgb), 0.08), transparent 60%)`,
      `radial-gradient(ellipse 65% 48% at 95% 100%, rgba(251,191,36,${wAlpha}), transparent 65%)`,
      'var(--light-canvas-bg)',
    ].join(', ');
  } else {
    const alpha = (0.05 + wave * 0.09).toFixed(2);
    host.style.background = [
      `radial-gradient(ellipse 78% 46% at 82% 0%, rgba(var(--accent-rgb), ${alpha}), transparent 62%)`,
      'linear-gradient(180deg, #0A0C12 0%, #07080B 100%)',
    ].join(', ');
  }
  host.innerHTML = '';
}

function applyThemeTokens(ui) {
  const root = document.documentElement;
  const theme = ui.theme || 'apple';
  const perf = ui.perf || 'high';
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-perf', perf);

  const activeAccent = (ui[theme] && ui[theme].accent) || '#2997FF';
  root.style.setProperty('--accent-color', activeAccent);
  root.style.setProperty('--accent-rgb', hexToRgb(activeAccent));

  const sony = ui.sony || {};
  root.style.setProperty('--xmb-wave-intensity', String(sony.waveIntensity ?? 0.68));

  const apple = ui.apple || {};
  const gOp = apple.glassOpacity ?? 0.42;
  const spec = apple.specular ?? 0.82;
  const blurPx = perf === 'low' ? 0 : perf === 'medium' ? 10 : perf === 'extreme' ? 22 : 16;
  root.style.setProperty('--glass-opacity', String(gOp));
  root.style.setProperty('--glass-surface-rgb', apple.frostedTint === true ? '24, 34, 58' : '16, 20, 30');
  root.style.setProperty('--glass-backdrop-filter', blurPx ? `blur(${blurPx}px) saturate(160%)` : 'none');
  root.style.setProperty('--specular-intensity', String(spec));
  root.style.setProperty('--specular-rim-top', String((0.18 + spec * 0.24).toFixed(2)));
  root.style.setProperty('--specular-rim-bottom', String((0.06 + spec * 0.08).toFixed(2)));

  const dark = ui.dark || {};
  const oled = !!dark.oledPureBlack;
  const sc = dark.surfaceContrast ?? 0.5;
  const surfLum = Math.round(14 + sc * 20);
  root.style.setProperty('--dark-canvas-bg', oled ? '#000000' : '#0B0D12');
  root.style.setProperty(
    '--dark-surface-bg',
    oled
      ? `rgb(${Math.max(10, surfLum - 6)}, ${Math.max(11, surfLum - 5)}, ${Math.max(14, surfLum - 2)})`
      : `rgb(${surfLum}, ${surfLum + 2}, ${surfLum + 6})`
  );
  root.style.setProperty('--dark-border-alpha', String((0.1 + sc * 0.14).toFixed(2)));

  const light = ui.light || {};
  const warm = light.daylightWarmth ?? 0.3;
  root.style.setProperty('--daylight-warmth', String(warm));
  root.style.setProperty(
    '--light-canvas-bg',
    `rgb(${Math.round(248 + warm * 4)}, ${Math.round(249 - warm * 1)}, ${Math.round(252 - warm * 10)})`
  );

  renderBackdrop(ui);
}

let isDraggingSlider = false;
let lastAudioTracksKey = '';
let lastBurnSelectKey = '';
window.addEventListener('pointerdown', (e) => {
  if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'range') isDraggingSlider = true;
}, true);
window.addEventListener('pointerup', () => { isDraggingSlider = false; }, true);
window.addEventListener('pointercancel', () => { isDraggingSlider = false; }, true);

function renderThemeCustomizer(ui, force = false) {
  const theme = ui.theme || 'apple';
  const box = document.getElementById('themeCustomizerBox');
  if (!box) return;
  if (!force && box.dataset.theme === theme && box.children.length > 0) {
    const activeHex = ((ui[theme] && ui[theme].accent) || '').toLowerCase();
    box.querySelectorAll('.color-dot').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.hex || '').toLowerCase() === activeHex);
    });
    const rA = box.querySelector('#custValA');
    const rB = box.querySelector('#custValB');
    if (theme === 'sony' && rA) rA.textContent = `${Math.round(((ui.sony && ui.sony.waveIntensity) ?? 0.68) * 100)}%`;
    if (theme === 'apple') {
      if (rA) rA.textContent = `${Math.round(((ui.apple && ui.apple.glassOpacity) ?? 0.42) * 100)}%`;
      if (rB) rB.textContent = `${Math.round(((ui.apple && ui.apple.specular) ?? 0.82) * 100)}%`;
    }
    if (theme === 'dark' && rA) rA.textContent = `${Math.round(((ui.dark && ui.dark.surfaceContrast) ?? 0.5) * 100)}%`;
    if (theme === 'light' && rA) rA.textContent = `${Math.round(((ui.light && ui.light.daylightWarmth) ?? 0.3) * 100)}%`;
    return;
  }
  box.dataset.theme = theme;
  const swatches = (ACCENT_SWATCHES[theme] || ACCENT_SWATCHES.sony).map((hex) => {
    const active = ((ui[theme] && ui[theme].accent) || '').toLowerCase() === hex.toLowerCase();
    return `<button type="button" data-hex="${hex}" class="color-dot ${active ? 'active' : ''}" style="background:${hex};" aria-label="Accent ${hex}" onclick="updateUiThemeField('${theme}','accent','${hex}')"></button>`;
  }).join('');

  let extra = '';
  if (theme === 'sony') {
    const val = Math.round(((ui.sony && ui.sony.waveIntensity) ?? 0.68) * 100);
    extra = `
      <div style="margin-top:14px;">
        <div class="slider-head"><span>Ambient Horizon Tint</span><span class="slider-readout mono" id="custValA">${val}%</span></div>
        <input type="range" class="sony-slider" min="0" max="100" value="${val}" oninput="updateUiThemeField('sony','waveIntensity', this.value/100, true)" onchange="updateUiThemeField('sony','waveIntensity', this.value/100)" />
      </div>`;
  } else if (theme === 'apple') {
    const op = Math.round(((ui.apple && ui.apple.glassOpacity) ?? 0.42) * 100);
    const sp = Math.round(((ui.apple && ui.apple.specular) ?? 0.82) * 100);
    const frost = !!(ui.apple && ui.apple.frostedTint === true);
    extra = `
      <div style="margin-top:14px;">
        <div class="slider-head"><span>Glass Opacity</span><span class="slider-readout mono" id="custValA">${op}%</span></div>
        <input type="range" class="sony-slider" min="10" max="95" value="${op}" oninput="updateUiThemeField('apple','glassOpacity', this.value/100, true)" onchange="updateUiThemeField('apple','glassOpacity', this.value/100)" />
      </div>
      <div style="margin-top:12px;">
        <div class="slider-head"><span>Specular Rim Highlight</span><span class="slider-readout mono" id="custValB">${sp}%</span></div>
        <input type="range" class="sony-slider" min="0" max="100" value="${sp}" oninput="updateUiThemeField('apple','specular', this.value/100, true)" onchange="updateUiThemeField('apple','specular', this.value/100)" />
      </div>
      <div style="margin-top:12px;">
        <label class="switch-wrap">
          <input type="checkbox" class="switch-input" ${frost ? 'checked' : ''} onchange="updateUiThemeField('apple','frostedTint', this.checked)" />
          <span class="switch-track"></span>
          <span>Cool Frosted Tint</span>
        </label>
      </div>`;
  } else if (theme === 'dark') {
    const oled = !!(ui.dark && ui.dark.oledPureBlack);
    const sc = Math.round(((ui.dark && ui.dark.surfaceContrast) ?? 0.5) * 100);
    extra = `
      <div style="margin-top:12px;">
        <label class="switch-wrap">
          <input type="checkbox" class="switch-input" ${oled ? 'checked' : ''} onchange="updateUiThemeField('dark','oledPureBlack', this.checked)" />
          <span class="switch-track"></span>
          <span>Pure OLED Black Canvas (#000000)</span>
        </label>
      </div>
      <div style="margin-top:12px;">
        <div class="slider-head"><span>Surface Contrast</span><span class="slider-readout mono" id="custValA">${sc}%</span></div>
        <input type="range" class="sony-slider" min="0" max="100" value="${sc}" oninput="updateUiThemeField('dark','surfaceContrast', this.value/100, true)" onchange="updateUiThemeField('dark','surfaceContrast', this.value/100)" />
      </div>`;
  } else {
    const warm = Math.round(((ui.light && ui.light.daylightWarmth) ?? 0.3) * 100);
    extra = `
      <div style="margin-top:14px;">
        <div class="slider-head"><span>Daylight Warmth</span><span class="slider-readout mono" id="custValA">${warm}%</span></div>
        <input type="range" class="sony-slider" min="0" max="100" value="${warm}" oninput="updateUiThemeField('light','daylightWarmth', this.value/100, true)" onchange="updateUiThemeField('light','daylightWarmth', this.value/100)" />
      </div>`;
  }

  box.innerHTML = `
    <div class="modal-label">${theme.toUpperCase()} Accent Color</div>
    <div class="swatch-row">${swatches}</div>
    ${extra}`;
}

function initVfdLeds() {
  const host = document.getElementById('vfdLeds');
  if (!host) return;
  let html = '';
  for (let i = 0; i < 32; i++) html += '<span class="vfd-led"></span>';
  host.innerHTML = html;
}

function renderState(st) {
  appState = st;
  const s = st.settings;
  const ui = st.uiPrefs;

  applyThemeTokens(ui);

  // Sidebar branding & utilities
  const brandSub = document.getElementById('brandSub');
  if (brandSub) brandSub.textContent = `HT-IV300 · Win ${st.winArch.toUpperCase()} v${st.appVersion}`;
  const navCount = document.getElementById('navQueueCount');
  if (navCount) navCount.textContent = `${st.queue.length}`;

  const sfxLabel = document.getElementById('sfxLabel');
  if (sfxLabel) sfxLabel.textContent = ui.sfxEnabled ? 'Sound: On' : 'Sound: Off';
  const chkSfx = document.getElementById('chkSfxModal');
  if (chkSfx) chkSfx.checked = !!ui.sfxEnabled;

  const ffDot = document.getElementById('ffStatusDot');
  const ffLabel = document.getElementById('ffStatusLabel');
  if (ffDot && ffLabel) {
    ffDot.classList.remove('warn', 'active');
    if (st.ffmpeg.ready) {
      ffLabel.textContent = 'FFmpeg Ready';
    } else if (st.ffmpeg.download.active) {
      ffDot.classList.add('active');
      ffLabel.textContent = `FFmpeg ${st.ffmpeg.download.pct}%`;
    } else {
      ffDot.classList.add('warn');
      ffLabel.textContent = 'Install FFmpeg';
    }
  }

  const gpuHint = document.getElementById('gpuHint');
  if (gpuHint) {
    gpuHint.textContent = st.system.hasNvenc ? st.system.gpuName : 'CPU Software';
  }

  // Video tab
  document.getElementById('encNvenc').classList.toggle('active', s.encoder === 'NVIDIA NVENC');
  document.getElementById('encCpu').classList.toggle('active', s.encoder === 'CPU x264');
  document.getElementById('preFast').classList.toggle('active', s.preset === 'Fast');
  document.getElementById('preBal').classList.toggle('active', s.preset === 'Balanced');
  document.getElementById('preBest').classList.toggle('active', s.preset === 'Best');
  if (!isDraggingSlider) {
    document.getElementById('qualitySlider').value = s.quality;
    document.getElementById('qualityReadout').textContent = qualityLabel(s.quality);
  }
  document.getElementById('scMax').classList.toggle('active', s.scale_mode === 'Max 1080p');
  document.getElementById('scAlways').classList.toggle('active', s.scale_mode === 'Always 1080p');
  document.getElementById('chkTonemap').checked = !!s.tonemap_hdr;
  document.getElementById('specPrimary').textContent = st.pipelinePreview.primary;
  document.getElementById('specFilter').textContent = st.pipelinePreview.filter;
  document.getElementById('specFallback').textContent = st.pipelinePreview.fallback;
  document.getElementById('hwFooter').textContent = `${st.system.summary} · WIN ${st.winArch.toUpperCase()}`;

  // Audio tab
  document.getElementById('amConvert').classList.toggle('active', s.audio_mode === 'Convert');
  document.getElementById('amKeep').classList.toggle('active', s.audio_mode === 'Keep original');
  document.getElementById('amBoth').classList.toggle('active', s.audio_mode === 'Convert and keep the original');
  document.getElementById('afAc3').classList.toggle('active', s.audio_format === 'Dolby Digital');
  document.getElementById('afEac3').classList.toggle('active', s.audio_format === 'Dolby Digital Plus');
  document.getElementById('afDts').classList.toggle('active', s.audio_format === 'DTS');
  document.getElementById('abStd').classList.toggle('active', s.audio_bitrate === 'Standard');
  document.getElementById('abMax').classList.toggle('active', s.audio_bitrate === 'Maximum');
  document.getElementById('chkUpmix').checked = !!s.upmix_stereo;

  const selItem = st.selectedIndex >= 0 && st.selectedIndex < st.queue.length ? st.queue[st.selectedIndex] : null;
  const audioListEl = document.getElementById('audioTracksList');
  document.getElementById('audioTracksFileHint').textContent = selItem ? selItem.name : 'No file selected';
  const audioKey = JSON.stringify({
    p: selItem ? selItem.path : '',
    a: selItem && selItem.info ? selItem.info.audioStreams : [],
    m: s.audio_mode,
    o: s.track_mode_overrides || {},
  });
  if (audioKey !== lastAudioTracksKey) {
    lastAudioTracksKey = audioKey;
    if (selItem && selItem.info && selItem.info.audioStreams.length) {
      const ov = s.track_mode_overrides || {};
      audioListEl.innerHTML = selItem.info.audioStreams.map((tr) => {
        const cur = ov[String(tr.audioIndex)] || '';
        return `<div class="track-row">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(tr.label)}</span>
          <select class="sony-select" onchange="setTrackOverride(${tr.audioIndex}, this.value)">
            <option value="" ${cur === '' ? 'selected' : ''}>Global (${escapeHtml(s.audio_mode)})</option>
            <option value="Convert" ${cur === 'Convert' ? 'selected' : ''}>Convert</option>
            <option value="Keep original" ${cur === 'Keep original' ? 'selected' : ''}>Keep original</option>
            <option value="Convert and keep the original" ${cur === 'Convert and keep the original' ? 'selected' : ''}>Convert + Keep</option>
          </select>
        </div>`;
      }).join('');
    } else {
      audioListEl.innerHTML = `<p class="note-text" style="margin:0;padding:12px 0;border-top:1px solid var(--app-border);">Add and select a video file in the Queue to inspect or override individual audio tracks.</p>`;
    }
  }

  // Subtitles tab
  document.getElementById('subKeep').classList.toggle('active', s.subtitle_mode === 'Keep + Add external');
  document.getElementById('subBurn').classList.toggle('active', s.subtitle_mode === 'Burn in');
  const burnSel = document.getElementById('burnSourceSelect');
  const burnKey = JSON.stringify({
    p: selItem ? selItem.path : '',
    e: selItem ? selItem.externalSubs : [],
    i: selItem && selItem.info ? selItem.info.subtitleStreams : [],
    b: s.burn_source,
  });
  if (burnKey !== lastBurnSelectKey) {
    lastBurnSelectKey = burnKey;
    const opts = [`<option value="auto" ${s.burn_source === 'auto' ? 'selected' : ''}>Auto (Best External or Default Embedded)</option>`];
    if (selItem) {
      document.getElementById('burnFileHint').textContent = selItem.name;
      (selItem.externalSubs || []).forEach((es) => {
        const v = `ext:${es.index}`;
        opts.push(`<option value="${v}" ${s.burn_source === v ? 'selected' : ''}>External · ${escapeHtml(es.label)}</option>`);
      });
      if (selItem.info) {
        selItem.info.subtitleStreams.forEach((sb) => {
          const v = `emb:${sb.subIndex}`;
          opts.push(`<option value="${v}" ${s.burn_source === v ? 'selected' : ''}>Embedded · ${escapeHtml(sb.label)}</option>`);
        });
      }
    } else {
      document.getElementById('burnFileHint').textContent = 'Auto';
    }
    burnSel.innerHTML = opts.join('');
  }

  // Output tab
  document.getElementById('saveDirDisplay').textContent = s.save_to_dir || 'Auto · IV300 Library (next to each source file)';
  document.getElementById('chkPlexLayout').checked = !!s.plex_layout;
  document.getElementById('outputPlexPreview').textContent = st.plexPreview;
  document.getElementById('queuePlexPreview').textContent = st.plexPreview;

  // OLED Monitor Strip
  const b = st.batch;
  const resText = s.scale_mode === 'Always 1080p' ? '1080P ALWAYS' : '1080P MAX';
  const audioText = s.audio_format.toUpperCase();
  const statusLine = b.statusLine || 'READY FOR QUEUE';
  const sublineEl = document.getElementById('vfdSubline');
  if (sublineEl) {
    sublineEl.innerHTML = `${escapeHtml(statusLine)} · <span id="vfdRes">${escapeHtml(resText)}</span> · HIGH@L4.1 · <span id="vfdAudio">${escapeHtml(audioText)}</span>`;
  }
  document.getElementById('vfdDot').classList.toggle('active', b.isRunning);
  const pipeEl = document.getElementById('vfdPipeline');
  pipeEl.textContent = b.pipeline || 'STANDBY';
  pipeEl.classList.toggle('active', b.isRunning || b.pipeline === 'COMPLETE');
  pipeEl.classList.toggle('cpu', b.isRunning && String(b.pipeline).includes('CPU'));

  const pctEl = document.getElementById('vfdPct');
  pctEl.textContent = `${Number(b.currentPct || 0).toFixed(1)}%`;
  pctEl.classList.toggle('active', b.isRunning || b.currentPct >= 99.9);

  const spdEtaEl = document.getElementById('vfdSpdEta');
  if (spdEtaEl) {
    const overall = Math.round(b.overallPct || 0);
    spdEtaEl.innerHTML = `SPD ${escapeHtml(b.speed || '--')} · ETA ${escapeHtml(b.eta || '--:--')} · <span id="batchOverallText">Overall ${overall}%</span>`;
  }
  document.getElementById('vfdFilament').style.transform = `scaleX(${Math.max(0, Math.min(1, (b.currentPct || 0) / 100)).toFixed(4)})`;

  const litCount = b.isRunning || b.currentPct > 0 ? Math.round(((b.currentPct || 0) / 100) * 32) : 0;
  const leds = document.getElementById('vfdLeds').children;
  for (let i = 0; i < leds.length; i++) {
    leds[i].className = 'vfd-led' + (i === litCount - 1 && b.isRunning ? ' head' : i < litCount ? ' on' : '');
  }
  const lamps = document.getElementById('vfdChannels').children;
  for (let i = 0; i < lamps.length; i++) {
    const lit = b.isRunning && (i === vfdTick || i === (vfdTick + 1) % 6 || (i < 3 && vfdTick % 2 === 0));
    lamps[i].classList.toggle('lit', lit);
  }

  // Queue view
  const qSum = st.queueSummary || { totalEstLabel: '', doneCount: 0, failedCount: 0 };
  const fileWord = st.queue.length === 1 ? 'file' : 'files';
  document.getElementById('queueCount').textContent = qSum.totalEstLabel
    ? `${st.queue.length} ${fileWord} · Est. ${qSum.totalEstLabel}`
    : `${st.queue.length} ${fileWord}`;
  const btnRetry = document.getElementById('btnRetryFailed');
  if (btnRetry) {
    btnRetry.classList.toggle('hidden', !qSum.failedCount);
    btnRetry.textContent = qSum.failedCount > 1 ? `Retry Failed (${qSum.failedCount})` : 'Retry Failed';
    btnRetry.disabled = b.isRunning;
  }
  const btnDone = document.getElementById('btnClearDone');
  if (btnDone) {
    btnDone.classList.toggle('hidden', !qSum.doneCount);
    btnDone.disabled = b.isRunning;
  }
  const qEl = document.getElementById('queueList');
  if (!st.queue.length) {
    qEl.innerHTML = `<div class="queue-empty">
      <div class="queue-empty-icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="4" width="20" height="16" rx="2"></rect>
          <path d="M10 9l5 3-5 3V9z"></path>
        </svg>
      </div>
      <div class="queue-empty-title">Your queue is empty</div>
      <div class="queue-empty-sub">Add MKV, MP4, AVI, MOV, or M2TS files to convert for Sony HT-IV300 USB playback.</div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <button type="button" class="btn-secondary" onclick="pickFiles()">+ Add Files</button>
        <button type="button" class="btn-ghost" onclick="pickFolder()">+ Add Folder</button>
      </div>
    </div>`;
  } else {
    qEl.innerHTML = st.queue.map((it) => {
      const sel = it.index === st.selectedIndex;
      const metaParts = [];
      if (it.info) {
        metaParts.push(`${it.info.width}×${it.info.height}`);
        metaParts.push(it.info.videoCodec);
        if (it.info.isHdr) metaParts.push('HDR');
        if (it.info.audioStreams.length) metaParts.push(`${it.info.audioStreams[0].codec} ${it.info.audioStreams[0].channels}ch`);
        if (it.estSizeLabel) metaParts.push(`Est. ${it.estSizeLabel}`);
      } else {
        metaParts.push('Probing media...');
      }
      const stLower = String(it.status).toLowerCase();
      const cls = stLower.startsWith('done') ? 'done' : stLower.startsWith('convert') ? 'converting' : stLower.startsWith('err') ? 'error' : stLower.startsWith('skip') ? 'skipped' : '';
      const stLabel = stLower.startsWith('convert') ? `${it.progress.toFixed(1)}%` : it.status;
      return `<div class="queue-item ${sel ? 'selected' : ''}" onclick="selectQueueItem(${it.index})">
        <div class="queue-item-main">
          <div class="queue-item-name" title="${escapeHtml(it.path)}">${escapeHtml(it.name)}</div>
          <div class="queue-item-meta mono">${escapeHtml(metaParts.join(' · '))}</div>
        </div>
        <div class="queue-item-right">
          <span class="queue-status mono ${cls}">${escapeHtml(stLabel)}</span>
          ${!b.isRunning ? `<button type="button" class="queue-rm" title="Remove" onclick="event.stopPropagation();removeQueueItem(${it.index})">×</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  // Primary header action state
  const btnSS = document.getElementById('btnStartStop');
  btnSS.textContent = b.isRunning ? 'Stop Conversion' : 'Start Conversion';
  btnSS.classList.toggle('danger', b.isRunning);
  document.getElementById('btnClearQueue').disabled = b.isRunning;
  const btnImp = document.getElementById('btnImportQueue');
  if (btnImp) btnImp.disabled = b.isRunning;

  // Console log drawer
  if (logOpen) {
    const pre = document.getElementById('logPre');
    if (pre) {
      pre.textContent = (st.logs || []).join('\n');
      pre.scrollTop = pre.scrollHeight;
    }
  }

  // Settings modal active indicators
  document.querySelectorAll('[data-theme-card]').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-theme-card') === ui.theme);
  });
  document.querySelectorAll('[data-perf-btn]').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-perf-btn') === ui.perf);
  });
  if (document.getElementById('settingsModal').classList.contains('open')) {
    renderThemeCustomizer(ui);
  }

  // FFmpeg Modal progress sync
  const ffM = document.getElementById('ffmpegModal');
  if (ffM.classList.contains('open')) {
    const d = st.ffmpeg.download;
    document.getElementById('ffProgFill').style.transform = `scaleX(${Math.max(0, Math.min(1, (d.pct || 0) / 100)).toFixed(3)})`;
    if (d.active) {
      document.getElementById('ffModalMsg').textContent = d.message || 'Downloading FFmpeg...';
      document.getElementById('btnFfInstall').disabled = true;
    } else if (d.error) {
      document.getElementById('ffModalMsg').textContent = `Error: ${d.error}`;
      document.getElementById('btnFfInstall').disabled = false;
    } else if (st.ffmpeg.ready) {
      document.getElementById('ffModalMsg').textContent = `FFmpeg is installed and ready at ${st.ffmpeg.path}`;
      document.getElementById('btnFfInstall').disabled = true;
    } else {
      document.getElementById('btnFfInstall').disabled = false;
    }
  }
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function switchTab(tab) {
  if (!TAB_META[tab]) return;
  if (activeTab === tab) return;
  playSfx('nav');
  activeTab = tab;
  TAB_ORDER.forEach((t) => {
    const pane = document.getElementById(`tab-${t}`);
    if (pane) pane.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.getAttribute('data-tab') === tab);
  });
  const meta = TAB_META[tab];
  const titleEl = document.getElementById('pageTitle');
  const subEl = document.getElementById('pageSub');
  if (titleEl) titleEl.textContent = meta.title;
  if (subEl) subEl.textContent = meta.sub;
}

function onQualitySlide(val) {
  document.getElementById('qualityReadout').textContent = qualityLabel(val);
}

async function setConv(key, val) {
  playSfx('select');
  const st = await api('/api/settings', { settings: { [key]: val } });
  renderState(st);
}

async function setTrackOverride(audioIndex, val) {
  playSfx('select');
  const ov = Object.assign({}, (appState && appState.settings.track_mode_overrides) || {});
  if (!val) delete ov[String(audioIndex)];
  else ov[String(audioIndex)] = val;
  const st = await api('/api/settings', { settings: { track_mode_overrides: ov } });
  renderState(st);
}

async function resetSettings() {
  playSfx('back');
  const st = await api('/api/settings/reset', {});
  renderState(st);
  showToast('Reset video & audio settings to Sony HT-IV300 defaults.');
}

async function selectTheme(theme) {
  playSfx('select');
  const st = await api('/api/settings', { uiPrefs: { theme } });
  renderState(st);
}

async function selectPerf(perf) {
  playSfx('select');
  const st = await api('/api/settings', { uiPrefs: { perf } });
  renderState(st);
}

async function updateUiThemeField(theme, field, value, liveOnly = false) {
  if (!appState) return;
  appState.uiPrefs[theme] = Object.assign({}, appState.uiPrefs[theme] || {}, { [field]: value });
  applyThemeTokens(appState.uiPrefs);
  if (liveOnly) {
    renderThemeCustomizer(appState.uiPrefs);
    return;
  }
  playSfx('select');
  const st = await api('/api/settings', { uiPrefs: { [theme]: { [field]: value } } });
  renderState(st);
}

async function toggleSfx() {
  const next = !(appState && appState.uiPrefs && appState.uiPrefs.sfxEnabled);
  await setSfx(next);
}

async function setSfx(enabled) {
  const st = await api('/api/settings', { uiPrefs: { sfxEnabled: enabled } });
  renderState(st);
  if (enabled) playSfx('select');
}

function openSettings() {
  playSfx('select');
  document.getElementById('settingsModal').classList.add('open');
  if (appState) renderThemeCustomizer(appState.uiPrefs, true);
}
function closeSettings() {
  playSfx('back');
  document.getElementById('settingsModal').classList.remove('open');
}
function openLegal() {
  playSfx('select');
  document.getElementById('settingsModal').classList.remove('open');
  document.getElementById('legalModal').classList.add('open');
}
function closeLegal() {
  playSfx('back');
  document.getElementById('legalModal').classList.remove('open');
}

function onFfmpegClick() {
  playSfx('select');
  document.getElementById('ffmpegModal').classList.add('open');
  if (appState) renderState(appState);
}
function closeFfmpegModal() {
  playSfx('back');
  document.getElementById('ffmpegModal').classList.remove('open');
}
async function startFfmpegDownload() {
  playSfx('select');
  await api('/api/ffmpeg/download', {});
  pollState();
}

async function pickFiles() {
  playSfx('select');
  const res = await api('/api/pick-files', {});
  if (res.added > 0) showToast(`Added ${res.added} video file(s) to queue.`);
  if (res.state) renderState(res.state);
}

async function pickFolder() {
  playSfx('select');
  const res = await api('/api/pick-folder', {});
  if (res.added > 0) showToast(`Added ${res.added} video file(s) from folder.`);
  if (res.state) renderState(res.state);
}

async function pickOutputDir() {
  playSfx('select');
  const res = await api('/api/pick-output-dir', {});
  if (res.state) renderState(res.state);
}

async function selectQueueItem(index) {
  playSfx('nav');
  const st = await api('/api/queue/select', { index });
  renderState(st);
}

async function removeQueueItem(index) {
  playSfx('back');
  const st = await api('/api/queue/remove', { index });
  renderState(st);
}

async function clearQueue() {
  playSfx('back');
  const st = await api('/api/queue/clear', {});
  renderState(st);
}

async function retryFailedQueue() {
  playSfx('select');
  const res = await api('/api/queue/retry-failed', {});
  if (res.count > 0) showToast(`Re-queued ${res.count} failed/stopped item(s).`);
  if (res.state) renderState(res.state);
}

async function clearDoneQueue() {
  playSfx('back');
  const res = await api('/api/queue/clear-done', {});
  if (res.removed > 0) showToast(`Cleared ${res.removed} completed item(s).`);
  if (res.state) renderState(res.state);
}

async function exportQueueJson() {
  playSfx('select');
  try {
    const payload = await api('/api/queue/export');
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iv300-queue-v${payload.appVersion || '2.3.1'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported queue & preset JSON.');
  } catch (e) {
    showToast('Could not export queue.');
  }
}

function triggerImportQueue() {
  const inp = document.getElementById('importQueueInput');
  if (inp) { inp.value = ''; inp.click(); }
}

async function onImportQueueFile(ev) {
  const file = ev && ev.target && ev.target.files ? ev.target.files[0] : null;
  if (!file) return;
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    const res = await api('/api/queue/import', payload);
    if (res.ok) {
      playSfx('select');
      showToast(`Imported queue (${res.added} added${res.skipped ? `, ${res.skipped} skipped` : ''}).`);
    } else {
      playSfx('error');
      showToast(res.error || 'Import failed.');
    }
    if (res.state) renderState(res.state);
  } catch (e) {
    playSfx('error');
    showToast('Invalid queue JSON file.');
  }
}

function toggleLog() {
  playSfx('nav');
  logOpen = !logOpen;
  document.getElementById('logDrawer').classList.toggle('hidden', !logOpen);
  const btn = document.getElementById('btnToggleLog');
  if (btn) btn.textContent = logOpen ? 'Hide Log' : 'Console Log';
  if (logOpen && appState) renderState(appState);
}

async function copyLog() {
  const pre = document.getElementById('logPre');
  const text = pre ? pre.textContent : '';
  if (!text) {
    showToast('Console log is empty.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied console log to clipboard.');
  } catch (e) {
    showToast('Could not copy log to clipboard.');
  }
}

async function toggleStartStop() {
  if (!appState) return;
  if (appState.batch.isRunning) {
    playSfx('back');
    await api('/api/convert/stop', {});
    showToast('Stopping conversion safely...');
  } else {
    playSfx('startup');
    const res = await api('/api/convert/start', {});
    if (!res.ok) {
      playSfx('error');
      if (res.needFfmpeg) {
        onFfmpegClick();
      } else if (res.error) {
        showToast(res.error);
      }
    }
  }
  pollState();
}

async function openOutputFolder() {
  playSfx('select');
  const res = await api('/api/open-output', {});
  if (!res.ok && res.error) showToast(res.error);
}

async function pollState() {
  try {
    const st = await api('/api/state');
    vfdTick = (vfdTick + 1) % 6;
    renderState(st);
  } catch (e) {}
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.getElementById('legalModal').classList.contains('open')) closeLegal();
    if (document.getElementById('settingsModal').classList.contains('open')) closeSettings();
    if (document.getElementById('ffmpegModal').classList.contains('open')) closeFfmpegModal();
    return;
  }
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    pickFiles();
    return;
  }
  if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const idx = parseInt(e.key, 10) - 1;
    if (idx >= 0 && idx < TAB_ORDER.length) {
      switchTab(TAB_ORDER[idx]);
    }
  }
});

window.addEventListener('pagehide', () => {
  try { navigator.sendBeacon('/api/shutdown', '{}'); } catch (e) {}
});

initVfdLeds();
pollState();
setInterval(pollState, 350);
setInterval(() => { fetch('/api/heartbeat', { method: 'POST' }).catch(() => {}); }, 2500);
</script>
</body>
</html>
"""


def run_modern_desktop_app() -> int | None:
    """
    Launch the modern Web/Android-matched desktop UI inside a native Edge/Chrome --app window.
    Returns an int exit code if launched, or None if no Chromium app shell is available (fallback to Tk).
    """
    browser_exe = _find_chromium_app_browser()
    if not browser_exe:
        return None

    dialogs = _NativeDialogDispatcher()
    engine = IV300DesktopEngine(dialog_dispatcher=dialogs)
    favicon_bytes = _get_favicon_bytes()
    shutdown_event = threading.Event()
    client_state = {"connected": False, "last_seen": time.monotonic()}

    class _Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:
            return

        def _send_json(self, obj: dict, status: int = 200) -> None:
            raw = json.dumps(obj).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if length <= 0:
                return {}
            raw = self.rfile.read(min(length, 2_000_000))
            try:
                return json.loads(raw.decode("utf-8"))
            except Exception:
                return {}

        def do_GET(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            if path in ("/", "/index.html"):
                client_state["connected"] = True
                client_state["last_seen"] = time.monotonic()
                body = _MODERN_DESKTOP_HTML.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
                return
            if path == "/favicon.ico":
                self.send_response(200 if favicon_bytes else 204)
                if favicon_bytes:
                    self.send_header("Content-Type", "image/x-icon")
                    self.send_header("Content-Length", str(len(favicon_bytes)))
                    self.end_headers()
                    self.wfile.write(favicon_bytes)
                else:
                    self.end_headers()
                return
            if path == "/api/state":
                client_state["connected"] = True
                client_state["last_seen"] = time.monotonic()
                self._send_json(engine.get_state_payload())
                return
            if path == "/api/queue/export":
                self._send_json(engine.export_queue_payload())
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            body = self._read_json()
            client_state["connected"] = True
            client_state["last_seen"] = time.monotonic()

            if path == "/api/heartbeat":
                self._send_json({"ok": True})
                return
            if path == "/api/shutdown":
                shutdown_event.set()
                self._send_json({"ok": True})
                return
            if path == "/api/settings":
                self._send_json(engine.update_settings(body))
                return
            if path == "/api/settings/reset":
                self._send_json(engine.reset_settings())
                return
            if path == "/api/pick-files":
                paths = dialogs.request("pick_files") if dialogs else []
                added = engine.add_paths(paths or [])
                self._send_json({"ok": True, "added": added, "state": engine.get_state_payload()})
                return
            if path == "/api/pick-folder":
                folder = dialogs.request("pick_folder", title="Select Video Folder — IV300 Converter") if dialogs else ""
                added = engine.add_folder(folder) if folder else 0
                self._send_json({"ok": True, "added": added, "state": engine.get_state_payload()})
                return
            if path == "/api/pick-output-dir":
                folder = dialogs.request("pick_folder", title="Select Output Folder — IV300 Converter") if dialogs else ""
                if folder:
                    engine.update_settings({"settings": {"save_to_dir": folder}})
                self._send_json({"ok": True, "folder": folder, "state": engine.get_state_payload()})
                return
            if path == "/api/queue/select":
                engine.select_item(int(body.get("index", -1)))
                self._send_json(engine.get_state_payload())
                return
            if path == "/api/queue/remove":
                engine.remove_item(int(body.get("index", -1)))
                self._send_json(engine.get_state_payload())
                return
            if path == "/api/queue/clear":
                engine.clear_queue()
                self._send_json(engine.get_state_payload())
                return
            if path == "/api/queue/retry-failed":
                count = engine.retry_failed()
                self._send_json({"ok": True, "count": count, "state": engine.get_state_payload()})
                return
            if path == "/api/queue/clear-done":
                removed = engine.clear_completed()
                self._send_json({"ok": True, "removed": removed, "state": engine.get_state_payload()})
                return
            if path == "/api/queue/import":
                res = engine.import_queue_payload(body)
                res["state"] = engine.get_state_payload()
                self._send_json(res)
                return
            if path == "/api/convert/start":
                self._send_json(engine.start_batch())
                return
            if path == "/api/convert/stop":
                engine.stop_batch()
                self._send_json({"ok": True})
                return
            if path == "/api/open-output":
                self._send_json(engine.open_output_folder())
                return
            if path == "/api/ffmpeg/download":
                self._send_json(engine.start_ffmpeg_download())
                return
            self.send_response(404)
            self.end_headers()

    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    server.daemon_threads = True
    port = server.server_address[1]
    url = f"http://127.0.0.1:{port}/"

    srv_thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.25}, daemon=True)
    srv_thread.start()

    profile_dir = get_app_data_dir() / "DesktopShellProfile"
    profile_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        browser_exe,
        f"--app={url}",
        f"--user-data-dir={profile_dir}",
        "--window-size=1280,840",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    kw: dict = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
    proc = subprocess.Popen(cmd, **kw)

    try:
        start_ts = time.monotonic()
        while not shutdown_event.is_set():
            dialogs.pump_once(timeout=0.1)
            now = time.monotonic()
            # Exit cleanly when the user closes the standalone app window
            if proc.poll() is not None:
                if not client_state["connected"] and (now - start_ts) < 5.0:
                    # Browser may have delegated to an existing profile window; wait briefly for connect
                    continue
                if client_state["connected"] and (now - client_state["last_seen"]) > 3.5:
                    break
                if not client_state["connected"] and (now - start_ts) >= 5.0:
                    break
            elif client_state["connected"] and (now - client_state["last_seen"]) > 12.0:
                break
    finally:
        engine.stop_batch()
        try:
            server.shutdown()
            server.server_close()
        except Exception:
            pass
        dialogs.close()
    return 0


def main() -> int:
    if tk is None:
        show_fatal_error(
            f"{APP_NAME} — Missing Tkinter",
            "tkinter (Tcl/Tk GUI support) is not installed in this Python environment.\n\n"
            "Re-run the Python 3.10+ installer from python.org and enable 'tcl/tk and IDLE'.",
        )
        return 1
    try:
        enable_high_dpi()
        if "--legacy-tk" not in sys.argv:
            modern_rc = run_modern_desktop_app()
            if modern_rc is not None:
                return modern_rc
        root = tk.Tk()
        IV300ConverterApp(root)
        root.mainloop()
        return 0
    except Exception as exc:
        show_fatal_error(
            f"{APP_NAME} — Startup Error",
            "IV300 Converter failed to start.",
            exc=exc,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
