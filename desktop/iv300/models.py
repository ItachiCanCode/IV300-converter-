"""Data models, enums, conversion settings, and preference storage."""

from __future__ import annotations

import json
import os
import sys
from dataclasses import asdict, dataclass, field
from enum import Enum
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import APP_NAME, APP_VERSION

VIDEO_EXTENSIONS = (
    "mkv",
    "mp4",
    "avi",
    "mov",
    "m2ts",
    "ts",
    "webm",
    "wmv",
    "flv",
    "m4v",
)

SUBTITLE_EXTENSIONS = ("srt", "ass", "ssa", "vtt")


class AppTheme(str, Enum):
    GLASS = "glass"
    SLATE = "slate"
    DARK = "dark"
    LIGHT = "light"

    def label(self) -> str:
        return {
            AppTheme.GLASS: "Liquid Glass",
            AppTheme.SLATE: "Cinema Slate",
            AppTheme.DARK: "Pure OLED Dark",
            AppTheme.LIGHT: "Daylight",
        }[self]


class StudioTab(str, Enum):
    VIDEO = "video"
    AUDIO = "audio"
    SUBTITLES = "subtitles"
    OUTPUT = "output"
    QUEUE = "queue"
    PIPELINE = "pipeline"

    @classmethod
    def ordered(cls) -> List["StudioTab"]:
        return [cls.VIDEO, cls.AUDIO, cls.SUBTITLES, cls.OUTPUT, cls.QUEUE, cls.PIPELINE]

    def title(self) -> str:
        return {
            StudioTab.VIDEO: "Video",
            StudioTab.AUDIO: "Audio",
            StudioTab.SUBTITLES: "Subtitles",
            StudioTab.OUTPUT: "Output",
            StudioTab.QUEUE: "Queue",
            StudioTab.PIPELINE: "Pipeline",
        }[self]

    def card_title(self) -> str:
        return {
            StudioTab.VIDEO: "VIDEO SETTINGS",
            StudioTab.AUDIO: "AUDIO SETTINGS",
            StudioTab.SUBTITLES: "SUBTITLE SETTINGS",
            StudioTab.OUTPUT: "OUTPUT & LIBRARY",
            StudioTab.QUEUE: "BATCH CONVERSION QUEUE",
            StudioTab.PIPELINE: "PIPELINE & PC PERF",
        }[self]

    def subtitle(self) -> str:
        return {
            StudioTab.VIDEO: "Encoder & 1080p Settings",
            StudioTab.AUDIO: "Surround 5.1, Upmix & DSP",
            StudioTab.SUBTITLES: "Track Policy, Validator & 1080p Burn-In Preview",
            StudioTab.OUTPUT: "Folder, USB Preflight & Media Library Naming",
            StudioTab.QUEUE: "Search, Filter, FAT32 Check & Batch FFmpeg Script",
            StudioTab.PIPELINE: "JSON Profile Templates, Ordered FFmpeg Pipeline & Threads",
        }[self]

    def key_hint(self) -> str:
        return str(StudioTab.ordered().index(self) + 1)


class EncoderMode(str, Enum):
    HARDWARE_AUTO = "HardwareAuto"
    NVENC = "Nvenc"
    QUICK_SYNC = "QuickSync"
    AMF = "Amf"
    VIDEO_TOOLBOX = "VideoToolbox"
    VAAPI = "Vaapi"
    CPU_X264 = "CpuX264"

    @classmethod
    def ordered(cls) -> List["EncoderMode"]:
        return [
            cls.HARDWARE_AUTO,
            cls.NVENC,
            cls.QUICK_SYNC,
            cls.AMF,
            cls.VIDEO_TOOLBOX,
            cls.VAAPI,
            cls.CPU_X264,
        ]

    def label(self) -> str:
        return {
            EncoderMode.HARDWARE_AUTO: "Auto (Best GPU)",
            EncoderMode.NVENC: "NVENC (Discrete)",
            EncoderMode.QUICK_SYNC: "QuickSync (iGPU)",
            EncoderMode.AMF: "AMF (GPU)",
            EncoderMode.VIDEO_TOOLBOX: "VideoToolbox",
            EncoderMode.VAAPI: "VAAPI (Linux)",
            EncoderMode.CPU_X264: "CPU x264",
        }[self]


class CpuThreadLimit(str, Enum):
    AUTO = "Auto"
    THREE_QUARTER = "ThreeQuarter"
    HALF = "Half"
    FOUR = "Four"

    @classmethod
    def ordered(cls) -> List["CpuThreadLimit"]:
        return [cls.AUTO, cls.THREE_QUARTER, cls.HALF, cls.FOUR]

    def label(self) -> str:
        return {
            CpuThreadLimit.AUTO: "All Cores",
            CpuThreadLimit.THREE_QUARTER: "75% Cores",
            CpuThreadLimit.HALF: "50% (Quiet)",
            CpuThreadLimit.FOUR: "4 Threads",
        }[self]

    def ffmpeg_threads(self) -> Optional[int]:
        cores = os.cpu_count() or 4
        if self == CpuThreadLimit.AUTO:
            return None
        if self == CpuThreadLimit.THREE_QUARTER:
            return max(1, (cores * 3) // 4)
        if self == CpuThreadLimit.HALF:
            return max(1, cores // 2)
        return max(1, min(4, cores))


class SpeedPreset(str, Enum):
    ULTRA_FAST = "UltraFast"
    FAST = "Fast"
    BALANCED = "Balanced"
    QUALITY = "Quality"
    ARCHIVE = "Archive"

    @classmethod
    def ordered(cls) -> List["SpeedPreset"]:
        return [cls.ULTRA_FAST, cls.FAST, cls.BALANCED, cls.QUALITY, cls.ARCHIVE]

    def label(self) -> str:
        return {
            SpeedPreset.ULTRA_FAST: "UltraFast",
            SpeedPreset.FAST: "Fast",
            SpeedPreset.BALANCED: "Balanced",
            SpeedPreset.QUALITY: "Quality",
            SpeedPreset.ARCHIVE: "Archive",
        }[self]

    def x264_name(self) -> str:
        return {
            SpeedPreset.ULTRA_FAST: "superfast",
            SpeedPreset.FAST: "veryfast",
            SpeedPreset.BALANCED: "medium",
            SpeedPreset.QUALITY: "slow",
            SpeedPreset.ARCHIVE: "slower",
        }[self]

    def nvenc_name(self) -> str:
        return {
            SpeedPreset.ULTRA_FAST: "p1",
            SpeedPreset.FAST: "p2",
            SpeedPreset.BALANCED: "p4",
            SpeedPreset.QUALITY: "p6",
            SpeedPreset.ARCHIVE: "p7",
        }[self]

    def factor(self) -> float:
        return {
            SpeedPreset.ULTRA_FAST: 1.25,
            SpeedPreset.FAST: 1.12,
            SpeedPreset.BALANCED: 1.0,
            SpeedPreset.QUALITY: 0.94,
            SpeedPreset.ARCHIVE: 0.88,
        }[self]


class ScaleMode(str, Enum):
    MAX_1080P = "Max1080p"
    ALWAYS_1080P = "Always1080p"

    def label(self) -> str:
        return "Max 1080p" if self == ScaleMode.MAX_1080P else "Always 1080p"


class TargetFps(str, Enum):
    SOURCE = "Source"
    FPS_30 = "Fps30"
    FPS_60 = "Fps60"

    @classmethod
    def ordered(cls) -> List["TargetFps"]:
        return [cls.SOURCE, cls.FPS_30, cls.FPS_60]

    def label(self) -> str:
        return {
            TargetFps.SOURCE: "Match Source",
            TargetFps.FPS_30: "30 FPS Cap",
            TargetFps.FPS_60: "60 FPS Cap",
        }[self]

    def cap_value(self) -> Optional[int]:
        if self == TargetFps.FPS_30:
            return 30
        if self == TargetFps.FPS_60:
            return 60
        return None


class QueueFilter(str, Enum):
    ALL = "All"
    QUEUED = "Queued"
    DONE = "Done"
    FAILED = "Failed"

    @classmethod
    def ordered(cls) -> List["QueueFilter"]:
        return [cls.ALL, cls.QUEUED, cls.DONE, cls.FAILED]

    def label(self) -> str:
        return {
            QueueFilter.ALL: "All",
            QueueFilter.QUEUED: "Queued",
            QueueFilter.DONE: "Done",
            QueueFilter.FAILED: "Issues",
        }[self]


class QueueSort(str, Enum):
    ADDED = "Added"
    NAME = "Name"
    SIZE = "Size"
    STATUS = "Status"

    @classmethod
    def ordered(cls) -> List["QueueSort"]:
        return [cls.ADDED, cls.NAME, cls.SIZE, cls.STATUS]

    def label(self) -> str:
        return self.value


class AudioMode(str, Enum):
    KEEP_ORIGINAL = "KeepOriginal"
    CONVERT = "Convert"
    CONVERT_AND_KEEP = "ConvertAndKeep"

    def label(self) -> str:
        return {
            AudioMode.KEEP_ORIGINAL: "Keep Original",
            AudioMode.CONVERT: "Convert",
            AudioMode.CONVERT_AND_KEEP: "Keep Both",
        }[self]


class AudioFormat(str, Enum):
    AC3 = "Ac3"
    EAC3 = "Eac3"
    DTS = "Dts"

    def label(self) -> str:
        return {
            AudioFormat.AC3: "AC-3 5.1",
            AudioFormat.EAC3: "E-AC-3 (DD+)",
            AudioFormat.DTS: "DTS 5.1",
        }[self]

    def ffmpeg_codec(self) -> str:
        return {
            AudioFormat.AC3: "ac3",
            AudioFormat.EAC3: "eac3",
            AudioFormat.DTS: "dca",
        }[self]


class AudioBitrate(str, Enum):
    STANDARD = "Standard"
    MAXIMUM = "Maximum"

    def label(self) -> str:
        return self.value

    def bps(self, fmt: AudioFormat) -> float:
        return {
            (AudioFormat.DTS, AudioBitrate.MAXIMUM): 1_509_000.0,
            (AudioFormat.DTS, AudioBitrate.STANDARD): 768_000.0,
            (AudioFormat.EAC3, AudioBitrate.MAXIMUM): 640_000.0,
            (AudioFormat.EAC3, AudioBitrate.STANDARD): 384_000.0,
            (AudioFormat.AC3, AudioBitrate.MAXIMUM): 640_000.0,
            (AudioFormat.AC3, AudioBitrate.STANDARD): 448_000.0,
        }[(fmt, self)]

    def kbps_str(self, fmt: AudioFormat) -> str:
        return {
            (AudioFormat.DTS, AudioBitrate.MAXIMUM): "1509k",
            (AudioFormat.DTS, AudioBitrate.STANDARD): "768k",
            (AudioFormat.EAC3, AudioBitrate.MAXIMUM): "640k",
            (AudioFormat.EAC3, AudioBitrate.STANDARD): "384k",
            (AudioFormat.AC3, AudioBitrate.MAXIMUM): "640k",
            (AudioFormat.AC3, AudioBitrate.STANDARD): "448k",
        }[(fmt, self)]


class SubtitleMode(str, Enum):
    KEEP_EXTERNAL = "KeepExternal"
    BURN_IN = "BurnIn"

    def label(self) -> str:
        return "Keep + External" if self == SubtitleMode.KEEP_EXTERNAL else "Burn In"


class UpmixMode(str, Enum):
    OFF = "Off"
    CINEMA_51 = "Cinema51"
    AMBIENT_WIDE = "AmbientWide"

    @classmethod
    def ordered(cls) -> List["UpmixMode"]:
        return [cls.OFF, cls.CINEMA_51, cls.AMBIENT_WIDE]

    def label(self) -> str:
        return {
            UpmixMode.OFF: "Off",
            UpmixMode.CINEMA_51: "Cinema 5.1",
            UpmixMode.AMBIENT_WIDE: "Ambient Wide",
        }[self]


class DialogueBoost(str, Enum):
    OFF = "Off"
    MEDIUM = "Medium"
    HIGH = "High"

    @classmethod
    def ordered(cls) -> List["DialogueBoost"]:
        return [cls.OFF, cls.MEDIUM, cls.HIGH]

    def label(self) -> str:
        return {
            DialogueBoost.OFF: "Off",
            DialogueBoost.MEDIUM: "+3 dB",
            DialogueBoost.HIGH: "+6 dB",
        }[self]

    def gain_db(self) -> Optional[int]:
        if self == DialogueBoost.MEDIUM:
            return 3
        if self == DialogueBoost.HIGH:
            return 6
        return None


def _coerce_enum(enum_cls, value, default):
    if isinstance(value, enum_cls):
        return value
    if isinstance(value, str):
        for member in enum_cls:
            if member.value.lower() == value.lower() or member.name.lower() == value.lower():
                return member
    return default


@dataclass
class ConversionSettings:
    encoder: EncoderMode = EncoderMode.HARDWARE_AUTO
    preset: SpeedPreset = SpeedPreset.BALANCED
    quality: int = 20
    scale_mode: ScaleMode = ScaleMode.MAX_1080P
    target_fps: TargetFps = TargetFps.SOURCE
    tonemap_hdr: bool = True
    deinterlace: bool = False
    sharpen: bool = False

    cpu_threads: CpuThreadLimit = CpuThreadLimit.AUTO
    hw_decode: bool = True
    low_priority: bool = False
    minimize_to_tray: bool = False
    tray_only_when_converting: bool = True

    audio_mode: AudioMode = AudioMode.CONVERT
    audio_format: AudioFormat = AudioFormat.AC3
    audio_bitrate: AudioBitrate = AudioBitrate.STANDARD
    upmix_stereo: bool = False
    downmix_stereo: bool = False
    upmix_mode: UpmixMode = UpmixMode.OFF
    dialogue_boost: DialogueBoost = DialogueBoost.OFF
    night_mode: bool = False
    bass_boost: bool = False
    audio_delay_ms: int = 0
    track_mode_overrides: Dict[str, AudioMode] = field(default_factory=dict)

    subtitle_mode: SubtitleMode = SubtitleMode.KEEP_EXTERNAL
    burn_source: str = "auto"

    save_to_dir: str = ""
    plex_layout: bool = True

    theme: AppTheme = AppTheme.GLASS
    accent_index: int = 0
    reduce_motion: bool = False
    auto_check_updates: bool = False
    ui_sounds: bool = True
    glass_opacity: float = 0.42
    specular_intensity: float = 0.82

    @staticmethod
    def quality_label(q: int) -> str:
        if q <= 16:
            return "Near-Lossless"
        if q <= 20:
            return "Transparent"
        if q <= 24:
            return "Balanced"
        return "Compact"

    def audio_summary(self) -> str:
        if self.audio_mode == AudioMode.KEEP_ORIGINAL:
            return "KEEP ORIG"
        base = f"{self.audio_format.label()} · {self.audio_bitrate.kbps_str(self.audio_format)}"
        if self.audio_mode == AudioMode.CONVERT_AND_KEEP:
            base += " + ORIG"
        return base

    def to_dict(self) -> dict:
        raw = asdict(self)
        for key, val in list(raw.items()):
            if isinstance(val, Enum):
                raw[key] = val.value
        raw["track_mode_overrides"] = {
            str(k): (v.value if isinstance(v, Enum) else str(v))
            for k, v in self.track_mode_overrides.items()
        }
        return raw

    @classmethod
    def from_dict(cls, data: dict) -> "ConversionSettings":
        defaults = cls()
        if not isinstance(data, dict):
            return defaults
        overrides_raw = data.get("track_mode_overrides", {})
        overrides: Dict[str, AudioMode] = {}
        if isinstance(overrides_raw, dict):
            for k, v in overrides_raw.items():
                overrides[str(k)] = _coerce_enum(AudioMode, v, defaults.audio_mode)
        return cls(
            encoder=_coerce_enum(EncoderMode, data.get("encoder"), defaults.encoder),
            preset=_coerce_enum(SpeedPreset, data.get("preset"), defaults.preset),
            quality=max(14, min(30, int(data.get("quality", defaults.quality)))),
            scale_mode=_coerce_enum(ScaleMode, data.get("scale_mode"), defaults.scale_mode),
            target_fps=_coerce_enum(TargetFps, data.get("target_fps"), defaults.target_fps),
            tonemap_hdr=bool(data.get("tonemap_hdr", defaults.tonemap_hdr)),
            deinterlace=bool(data.get("deinterlace", defaults.deinterlace)),
            sharpen=bool(data.get("sharpen", defaults.sharpen)),
            cpu_threads=_coerce_enum(CpuThreadLimit, data.get("cpu_threads"), defaults.cpu_threads),
            hw_decode=bool(data.get("hw_decode", defaults.hw_decode)),
            low_priority=bool(data.get("low_priority", defaults.low_priority)),
            minimize_to_tray=bool(data.get("minimize_to_tray", defaults.minimize_to_tray)),
            tray_only_when_converting=bool(
                data.get("tray_only_when_converting", defaults.tray_only_when_converting)
            ),
            audio_mode=_coerce_enum(AudioMode, data.get("audio_mode"), defaults.audio_mode),
            audio_format=_coerce_enum(AudioFormat, data.get("audio_format"), defaults.audio_format),
            audio_bitrate=_coerce_enum(AudioBitrate, data.get("audio_bitrate"), defaults.audio_bitrate),
            upmix_stereo=bool(data.get("upmix_stereo", defaults.upmix_stereo)),
            downmix_stereo=bool(data.get("downmix_stereo", defaults.downmix_stereo)),
            upmix_mode=(
                UpmixMode.CINEMA_51
                if (
                    bool(data.get("upmix_stereo", False))
                    and _coerce_enum(UpmixMode, data.get("upmix_mode"), UpmixMode.OFF) == UpmixMode.OFF
                )
                else _coerce_enum(UpmixMode, data.get("upmix_mode"), defaults.upmix_mode)
            ),
            dialogue_boost=_coerce_enum(DialogueBoost, data.get("dialogue_boost"), defaults.dialogue_boost),
            night_mode=bool(data.get("night_mode", defaults.night_mode)),
            bass_boost=bool(data.get("bass_boost", defaults.bass_boost)),
            audio_delay_ms=max(-500, min(500, int(data.get("audio_delay_ms", defaults.audio_delay_ms)))),
            track_mode_overrides=overrides,
            subtitle_mode=_coerce_enum(SubtitleMode, data.get("subtitle_mode"), defaults.subtitle_mode),
            burn_source=str(data.get("burn_source", defaults.burn_source)),
            save_to_dir=str(data.get("save_to_dir", defaults.save_to_dir)),
            plex_layout=bool(data.get("plex_layout", defaults.plex_layout)),
            theme=_coerce_enum(AppTheme, data.get("theme"), defaults.theme),
            accent_index=max(0, min(4, int(data.get("accent_index", defaults.accent_index)))),
            reduce_motion=bool(data.get("reduce_motion", defaults.reduce_motion)),
            auto_check_updates=bool(data.get("auto_check_updates", defaults.auto_check_updates)),
            ui_sounds=bool(data.get("ui_sounds", defaults.ui_sounds)),
            glass_opacity=max(0.2, min(0.9, float(data.get("glass_opacity", defaults.glass_opacity)))),
            specular_intensity=max(0.0, min(1.0, float(data.get("specular_intensity", defaults.specular_intensity)))),
        )


@dataclass
class AudioStreamInfo:
    audio_index: int = 0
    codec_name: str = ""
    channels: int = 2
    language: str = ""
    title: str = ""


@dataclass
class SubtitleStreamInfo:
    sub_index: int = 0
    codec_name: str = ""
    language: str = ""
    title: str = ""
    is_image_based: bool = False

    def display_label(self) -> str:
        parts = [f"#{self.sub_index + 1} {self.codec_name.upper()}"]
        if self.language:
            parts.append(self.language.upper())
        if self.title:
            parts.append(self.title)
        if self.is_image_based:
            parts.append("IMAGE")
        return " · ".join(parts)


@dataclass
class ExternalSubtitleInfo:
    path: Path
    language: str = ""

    def display_label(self) -> str:
        name = self.path.name
        return f"{name} ({self.language.upper()})" if self.language else name


@dataclass
class MediaInfo:
    duration_secs: float = 0.0
    video_codec: str = ""
    width: int = 0
    height: int = 0
    fps: float = 24.0
    is_hdr: bool = False
    audio_streams: List[AudioStreamInfo] = field(default_factory=list)
    subtitle_streams: List[SubtitleStreamInfo] = field(default_factory=list)


class QueueStatusKind(str, Enum):
    QUEUED = "queued"
    CONVERTING = "converting"
    DONE = "done"
    SKIPPED = "skipped"
    STOPPED = "stopped"
    ERROR = "error"


@dataclass
class QueueItem:
    path: Path
    status: QueueStatusKind = QueueStatusKind.QUEUED
    error_message: str = ""
    progress_pct: float = 0.0
    speed: str = ""
    pipeline: str = ""
    output_path: Optional[Path] = None
    info: Optional[MediaInfo] = None
    external_subs: List[ExternalSubtitleInfo] = field(default_factory=list)
    file_size_bytes: int = 0

    @property
    def file_name(self) -> str:
        return self.path.name or "video"

    def status_label(self) -> str:
        if self.status == QueueStatusKind.QUEUED:
            return "QUEUED"
        if self.status == QueueStatusKind.CONVERTING:
            return f"{self.progress_pct:.1f}%"
        if self.status == QueueStatusKind.DONE:
            return "DONE"
        if self.status == QueueStatusKind.SKIPPED:
            return "SKIPPED"
        if self.status == QueueStatusKind.STOPPED:
            return "STOPPED"
        return "ERROR"

    @property
    def is_failed_or_stopped(self) -> bool:
        return self.status in (QueueStatusKind.ERROR, QueueStatusKind.STOPPED)

    @property
    def is_completed(self) -> bool:
        return self.status in (QueueStatusKind.DONE, QueueStatusKind.SKIPPED)


def config_dir() -> Path:
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(base) / "iv300" / "IV300 Converter" / "config"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "com.iv300.IV300 Converter"
    base = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    return Path(base) / "iv300converter"


def local_data_dir() -> Path:
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "IV300 Converter"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "com.iv300.IV300 Converter"
    base = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(base) / "iv300converter"


def load_prefs() -> ConversionSettings:
    p = config_dir() / "settings.json"
    try:
        if p.is_file():
            raw = json.loads(p.read_text(encoding="utf-8"))
            return ConversionSettings.from_dict(raw)
    except Exception:
        pass
    return ConversionSettings()


def save_prefs(settings: ConversionSettings) -> None:
    try:
        d = config_dir()
        d.mkdir(parents=True, exist_ok=True)
        p = d / "settings.json"
        p.write_text(json.dumps(settings.to_dict(), indent=2), encoding="utf-8")
    except Exception:
        pass


def export_queue_payload(settings: ConversionSettings, items: List[QueueItem]) -> dict:
    return {
        "schemaVersion": 1,
        "appName": APP_NAME,
        "appVersion": APP_VERSION,
        "settings": settings.to_dict(),
        "items": [str(item.path) for item in items],
    }


PROFILE_SCHEMA_ID = "iv300-ffmpeg-profile/v1"

CINEMA_PRESETS: List[dict] = [
    {
        "id": "fast-usb",
        "label": "Fast USB",
        "description": "NVENC Fast · CQ 22 · AC-3 448k",
        "patch": {
            "encoder": EncoderMode.NVENC,
            "preset": SpeedPreset.FAST,
            "quality": 22,
            "tonemap_hdr": False,
            "deinterlace": False,
            "sharpen": False,
            "audio_mode": AudioMode.CONVERT,
            "audio_format": AudioFormat.AC3,
            "audio_bitrate": AudioBitrate.STANDARD,
            "night_mode": False,
            "bass_boost": False,
            "dialogue_boost": DialogueBoost.OFF,
            "subtitle_mode": SubtitleMode.KEEP_EXTERNAL,
        },
    },
    {
        "id": "hdr-archival",
        "label": "HDR Archival",
        "description": "NVENC Best · CQ 18 · HDR→SDR",
        "patch": {
            "encoder": EncoderMode.NVENC,
            "preset": SpeedPreset.QUALITY,
            "quality": 18,
            "tonemap_hdr": True,
            "sharpen": True,
            "audio_mode": AudioMode.CONVERT_AND_KEEP,
            "audio_format": AudioFormat.EAC3,
            "audio_bitrate": AudioBitrate.MAXIMUM,
            "subtitle_mode": SubtitleMode.KEEP_EXTERNAL,
        },
    },
    {
        "id": "late-night",
        "label": "Late Night",
        "description": "Night DRC · Dialogue +6 dB",
        "patch": {
            "audio_mode": AudioMode.CONVERT,
            "audio_format": AudioFormat.AC3,
            "dialogue_boost": DialogueBoost.HIGH,
            "night_mode": True,
            "bass_boost": False,
        },
    },
    {
        "id": "dts-cinema",
        "label": "DTS Cinema",
        "description": "DTS 1536k · Cinema 5.1 · Bass",
        "patch": {
            "audio_mode": AudioMode.CONVERT,
            "audio_format": AudioFormat.DTS,
            "audio_bitrate": AudioBitrate.MAXIMUM,
            "upmix_mode": UpmixMode.CINEMA_51,
            "bass_boost": True,
            "night_mode": False,
            "dialogue_boost": DialogueBoost.OFF,
        },
    },
    {
        "id": "cpu-safe",
        "label": "CPU Safe",
        "description": "x264 Balanced · CRF 20",
        "patch": {
            "encoder": EncoderMode.CPU_X264,
            "preset": SpeedPreset.BALANCED,
            "quality": 20,
            "tonemap_hdr": True,
            "subtitle_mode": SubtitleMode.KEEP_EXTERNAL,
        },
    },
]

# Cross-app enum string normalization (Web/Electron preview labels -> Python enum values)
_WEB_ENUM_NORMALIZERS: Dict[str, Dict[str, str]] = {
    "encoder": {
        "nvidia nvenc": EncoderMode.NVENC.value,
        "cpu x264": EncoderMode.CPU_X264.value,
        "auto": EncoderMode.HARDWARE_AUTO.value,
    },
    "preset": {
        "fast": SpeedPreset.FAST.value,
        "balanced": SpeedPreset.BALANCED.value,
        "best": SpeedPreset.QUALITY.value,
        "ultrafast": SpeedPreset.ULTRA_FAST.value,
        "quality": SpeedPreset.QUALITY.value,
        "archive": SpeedPreset.ARCHIVE.value,
    },
    "scale_mode": {
        "max 1080p": ScaleMode.MAX_1080P.value,
        "always 1080p": ScaleMode.ALWAYS_1080P.value,
    },
    "audio_mode": {
        "keep original": AudioMode.KEEP_ORIGINAL.value,
        "convert": AudioMode.CONVERT.value,
        "convert and keep the original": AudioMode.CONVERT_AND_KEEP.value,
        "keep both": AudioMode.CONVERT_AND_KEEP.value,
    },
    "audio_format": {
        "dolby digital": AudioFormat.AC3.value,
        "dolby digital plus": AudioFormat.EAC3.value,
        "ac-3": AudioFormat.AC3.value,
        "e-ac-3": AudioFormat.EAC3.value,
        "dts": AudioFormat.DTS.value,
    },
    "audio_bitrate": {
        "standard": AudioBitrate.STANDARD.value,
        "maximum": AudioBitrate.MAXIMUM.value,
    },
    "upmix_mode": {
        "off": UpmixMode.OFF.value,
        "cinema 5.1": UpmixMode.CINEMA_51.value,
        "ambient wide": UpmixMode.AMBIENT_WIDE.value,
    },
    "dialogue_boost": {
        "off": DialogueBoost.OFF.value,
        "+3 db": DialogueBoost.MEDIUM.value,
        "+6 db": DialogueBoost.HIGH.value,
        "medium": DialogueBoost.MEDIUM.value,
        "high": DialogueBoost.HIGH.value,
    },
    "subtitle_mode": {
        "keep + add external": SubtitleMode.KEEP_EXTERNAL.value,
        "keep + external": SubtitleMode.KEEP_EXTERNAL.value,
        "burn in": SubtitleMode.BURN_IN.value,
    },
}


def apply_cinema_preset(settings: ConversionSettings, preset_id: str) -> ConversionSettings:
    """Return a copy of settings with the matching Cinema Preset applied."""
    for preset in CINEMA_PRESETS:
        if preset["id"] == preset_id:
            data = settings.to_dict()
            for key, val in preset["patch"].items():
                data[key] = val.value if isinstance(val, Enum) else val
            return ConversionSettings.from_dict(data)
    return settings


def export_profile_template(
    settings: ConversionSettings,
    name: str = "",
    description: str = "",
    *,
    width: int = 1920,
    height: int = 1080,
    primary_pipeline: str = "GPU FAST PATH",
    pipeline_commands: Optional[Dict[str, str]] = None,
) -> dict:
    """Export conversion settings in the cross-app iv300-ffmpeg-profile/v1 JSON schema."""
    from datetime import datetime, timezone

    encoder_short = "x264" if settings.encoder == EncoderMode.CPU_X264 else "NVENC"
    video_codec = "libx264" if settings.encoder == EncoderMode.CPU_X264 else "h264_nvenc"
    video_profile = "High@L4.2" if settings.target_fps == TargetFps.FPS_60 else "High@L4.1"
    default_name = f"HT-IV300 {encoder_short} CQ{settings.quality}"
    default_desc = (
        f"{width}×{height} H.264 {video_profile} · {settings.audio_summary()}"
        + (" · HDR→SDR" if settings.tonemap_hdr else "")
    )
    return {
        "schema": PROFILE_SCHEMA_ID,
        "appVersion": APP_VERSION,
        "name": (name or "").strip() or default_name,
        "description": (description or "").strip() or default_desc,
        "exportedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "target": {
            "resolution": f"{width}×{height}",
            "width": width,
            "height": height,
            "container": "matroska",
            "videoCodec": video_codec,
            "videoProfile": video_profile,
            "audioSummary": settings.audio_summary(),
        },
        "config": settings.to_dict(),
        "pipelines": {
            "primary": primary_pipeline,
            "commands": dict(pipeline_commands or {}),
        },
    }


def import_profile_template(raw_json: str) -> Tuple[ConversionSettings, str]:
    """Parse an iv300-ffmpeg-profile/v1 JSON payload (or raw settings object)."""
    data = json.loads(raw_json)
    if not isinstance(data, dict):
        raise ValueError("Profile must be a JSON object.")
    cfg = data.get("config") if isinstance(data.get("config"), dict) else data
    if not any(k in cfg for k in ("encoder", "quality", "audio_format", "audioFormat", "scale_mode", "scaleMode")):
        raise ValueError("Missing IV300 conversion settings in JSON.")
    # Normalize common camelCase keys from web/Electron profile exports
    mapped = dict(cfg)
    key_map = {
        "scaleMode": "scale_mode",
        "tonemapHdr": "tonemap_hdr",
        "audioMode": "audio_mode",
        "audioFormat": "audio_format",
        "audioBitrate": "audio_bitrate",
        "upmixStereo": "upmix_stereo",
        "upmixMode": "upmix_mode",
        "dialogueBoost": "dialogue_boost",
        "nightMode": "night_mode",
        "bassBoost": "bass_boost",
        "audioDelayMs": "audio_delay_ms",
        "subtitleMode": "subtitle_mode",
        "plexLayout": "plex_layout",
    }
    for src_k, dst_k in key_map.items():
        if src_k in mapped and dst_k not in mapped:
            mapped[dst_k] = mapped[src_k]
    # Normalize human-readable web/Electron enum strings to Python enum values
    for field_key, mapping in _WEB_ENUM_NORMALIZERS.items():
        val = mapped.get(field_key)
        if isinstance(val, str):
            normalized = mapping.get(val.strip().lower())
            if normalized is not None:
                mapped[field_key] = normalized
    name = str(data.get("name") or "Imported Profile").strip() or "Imported Profile"
    return ConversionSettings.from_dict(mapped), name
