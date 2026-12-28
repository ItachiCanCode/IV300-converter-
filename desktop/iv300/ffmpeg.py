"""FFmpeg/FFprobe discovery, media probing, filtergraph builders, and batch runner."""

from __future__ import annotations

import collections
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, List, Optional, Tuple

from .models import (
    SUBTITLE_EXTENSIONS,
    VIDEO_EXTENSIONS,
    AudioMode,
    AudioStreamInfo,
    ConversionSettings,
    EncoderMode,
    ExternalSubtitleInfo,
    MediaInfo,
    QueueItem,
    QueueStatusKind,
    ScaleMode,
    SubtitleMode,
    SubtitleStreamInfo,
    UpmixMode,
    local_data_dir,
)
from .plex import compute_output_path, compute_target_dimensions

_CREATE_NO_WINDOW = 0x08000000
_BELOW_NORMAL_PRIORITY_CLASS = 0x00004000


@dataclass
class FfmpegPair:
    ffmpeg: Path
    ffprobe: Path
    hw_encoders: List[str] = field(default_factory=list)


def _popen_kwargs(low_priority: bool = False) -> dict:
    kwargs: dict = {"stdin": subprocess.DEVNULL}
    if sys.platform == "win32":
        flags = _CREATE_NO_WINDOW
        if low_priority:
            flags |= _BELOW_NORMAL_PRIORITY_CLASS
        kwargs["creationflags"] = flags
    return kwargs


def _which_binary(name: str) -> Optional[Path]:
    exe_name = f"{name}.exe" if sys.platform == "win32" and not name.endswith(".exe") else name

    # 1. Prefer bundled FFmpeg/FFprobe shipped inside the app (zero-setup offline use)
    meipass = getattr(sys, "_MEIPASS", None)
    app_root = Path(__file__).resolve().parent.parent
    exe_dir = Path(sys.executable).resolve().parent
    bundled_dirs: List[Path] = []
    if meipass:
        bundled_dirs.append(Path(meipass) / "assets" / "bin")
    bundled_dirs.extend([
        app_root / "assets" / "bin",
        exe_dir / "assets" / "bin",
        exe_dir / "bin",
    ])
    for d in bundled_dirs:
        cand = d / exe_name
        if cand.is_file():
            return cand

    # 2. Fall back to system PATH
    found = shutil.which(exe_name) or shutil.which(name)
    if found:
        return Path(found)

    # 3. Check common user/system install locations
    extras: List[Path] = [
        local_data_dir() / "ffmpeg" / "bin",
        local_data_dir() / "ffmpeg",
    ]
    if sys.platform == "darwin":
        extras.extend([Path("/opt/homebrew/bin"), Path("/usr/local/bin")])
    elif sys.platform != "win32":
        extras.extend([Path("/usr/bin"), Path("/usr/local/bin")])

    for d in extras:
        cand = d / exe_name
        if cand.is_file():
            return cand
    return None


def _detect_hw_encoders(ffmpeg: Path) -> List[str]:
    try:
        out = subprocess.run(
            [str(ffmpeg), "-hide_banner", "-encoders"],
            capture_output=True,
            text=True,
            timeout=8,
            **_popen_kwargs(),
        )
        text = out.stdout or ""
    except Exception:
        return []
    candidates = (
        "h264_nvenc",
        "h264_qsv",
        "h264_amf",
        "h264_mf",
        "h264_videotoolbox",
        "h264_vaapi",
    )
    return [c for c in candidates if c in text]


def find_ffmpeg() -> Optional[FfmpegPair]:
    ffmpeg = _which_binary("ffmpeg")
    if not ffmpeg:
        return None
    ffprobe = _which_binary("ffprobe")
    if not ffprobe:
        sib = ffmpeg.parent / ("ffprobe.exe" if sys.platform == "win32" else "ffprobe")
        if sib.is_file():
            ffprobe = sib
    if not ffprobe:
        return None
    return FfmpegPair(ffmpeg=ffmpeg, ffprobe=ffprobe, hw_encoders=_detect_hw_encoders(ffmpeg))


def is_video_file(path: Path) -> bool:
    return path.suffix.lstrip(".").lower() in VIDEO_EXTENSIONS


def scan_folder_videos(root: Path) -> List[Path]:
    out: List[Path] = []
    stack = [root]
    skip_names = {"iv300 library", "$recycle.bin", ".git", "node_modules"}
    while stack:
        current = stack.pop()
        try:
            children = sorted(current.iterdir(), key=lambda p: p.name.lower())
        except OSError:
            continue
        for p in children:
            if p.is_dir():
                if p.name.lower() not in skip_names:
                    stack.append(p)
            elif p.is_file() and is_video_file(p):
                out.append(p)
    out.sort()
    return out


def find_external_subtitles(video_path: Path) -> List[ExternalSubtitleInfo]:
    parent = video_path.parent
    stem_low = video_path.stem.lower()
    if not stem_low or not parent.is_dir():
        return []
    found: List[ExternalSubtitleInfo] = []
    try:
        entries = list(parent.iterdir())
    except OSError:
        return []
    for p in entries:
        if not p.is_file():
            continue
        ext = p.suffix.lstrip(".").lower()
        if ext not in SUBTITLE_EXTENSIONS:
            continue
        fname_low = p.name.lower()
        if not fname_low.startswith(stem_low):
            continue
        end = len(fname_low) - (len(ext) + 1)
        suffix = fname_low[len(stem_low) : end] if end >= len(stem_low) else ""
        lang = ""
        for seg in suffix.replace("_", ".").replace("-", ".").split("."):
            if len(seg) in (2, 3) and seg.isalpha():
                lang = seg
                break
        found.append(ExternalSubtitleInfo(path=p, language=lang))
    found.sort(key=lambda e: str(e.path))
    return found


def _parse_fps(raw: str) -> float:
    if "/" in raw:
        num_s, den_s = raw.split("/", 1)
        try:
            num = float(num_s.strip())
            den = float(den_s.strip())
            if den > 0 and num > 0:
                return num / den
        except ValueError:
            pass
    try:
        return float(raw.strip())
    except ValueError:
        return 24.0


def probe_media(ffprobe: Path, path: Path) -> Optional[MediaInfo]:
    try:
        proc = subprocess.run(
            [
                str(ffprobe),
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=20,
            **_popen_kwargs(),
        )
        if proc.returncode != 0:
            return None
        data = json.loads(proc.stdout)
    except Exception:
        return None

    try:
        duration_secs = float(data.get("format", {}).get("duration", 0.0) or 0.0)
    except (ValueError, TypeError):
        duration_secs = 0.0

    info = MediaInfo(duration_secs=duration_secs, fps=24.0)
    audio_idx = 0
    sub_idx = 0
    for st in data.get("streams", []) or []:
        stype = str(st.get("codec_type", ""))
        codec = str(st.get("codec_name", ""))
        tags = st.get("tags") or {}
        lang = str(tags.get("language", ""))
        title = str(tags.get("title", ""))

        if stype == "video" and info.width == 0:
            info.video_codec = codec
            info.width = int(st.get("width") or 0)
            info.height = int(st.get("height") or 0)
            fr = str(st.get("avg_frame_rate", ""))
            f = _parse_fps(fr)
            if 1.0 < f < 240.0:
                info.fps = f
            trc = str(st.get("color_transfer", ""))
            pix = str(st.get("pix_fmt", ""))
            info.is_hdr = trc in ("smpte2084", "arib-std-b67") or "10le" in pix or "p010" in pix
        elif stype == "audio":
            ch = int(st.get("channels") or 2)
            info.audio_streams.append(
                AudioStreamInfo(
                    audio_index=audio_idx,
                    codec_name=codec,
                    channels=ch,
                    language=lang,
                    title=title,
                )
            )
            audio_idx += 1
        elif stype == "subtitle":
            is_img = codec in ("hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle")
            info.subtitle_streams.append(
                SubtitleStreamInfo(
                    sub_index=sub_idx,
                    codec_name=codec,
                    language=lang,
                    title=title,
                    is_image_based=is_img,
                )
            )
            sub_idx += 1
    return info


def escape_ffmpeg_filter_path(path: Path) -> str:
    raw = str(path)
    out: List[str] = []
    for ch in raw:
        if ch == "\\":
            out.append("/")
        elif ch == ":":
            out.append("\\:")
        elif ch == "'":
            out.append("'\\\\\\''")
        elif ch == "[":
            out.append("\\[")
        elif ch == "]":
            out.append("\\]")
        elif ch == ",":
            out.append("\\,")
        elif ch == ";":
            out.append("\\;")
        else:
            out.append(ch)
    return "".join(out)


def build_burn_in_filter(
    item: QueueItem, info: MediaInfo, settings: ConversionSettings
) -> Optional[str]:
    if settings.subtitle_mode != SubtitleMode.BURN_IN:
        return None
    if item.external_subs:
        return f"subtitles='{escape_ffmpeg_filter_path(item.external_subs[0].path)}'"
    for sub in info.subtitle_streams:
        if not sub.is_image_based:
            return f"subtitles='{escape_ffmpeg_filter_path(item.path)}':si={sub.sub_index}"
    return None


def build_video_filter(
    item: QueueItem, info: MediaInfo, settings: ConversionSettings
) -> Tuple[str, bool]:
    filters: List[str] = []
    tw, th, needs_scale = compute_target_dimensions(
        max(2, info.width), max(2, info.height), settings.scale_mode
    )
    if settings.deinterlace:
        filters.append("yadif=0:-1:0")
    if settings.tonemap_hdr and info.is_hdr:
        filters.append(
            "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,"
            "tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv"
        )
    if needs_scale or settings.scale_mode == ScaleMode.ALWAYS_1080P:
        filters.append(f"scale={tw}:{th}:flags=lanczos")
    if settings.sharpen:
        filters.append("unsharp=5:5:0.45:5:5:0.0")
    fps_cap = settings.target_fps.cap_value()
    if fps_cap is not None and info.fps > fps_cap + 0.5:
        filters.append(f"fps={fps_cap}")
    sub_filter = build_burn_in_filter(item, info, settings)
    burned = sub_filter is not None
    if sub_filter:
        filters.append(sub_filter)
    filters.append("format=yuv420p")
    return ",".join(filters), burned


def build_audio_filter(
    settings: ConversionSettings, in_channels: int
) -> Tuple[Optional[str], Optional[int]]:
    filters: List[str] = []
    if settings.downmix_stereo:
        effective_upmix = UpmixMode.OFF
    elif settings.upmix_mode != UpmixMode.OFF:
        effective_upmix = settings.upmix_mode
    elif settings.upmix_stereo:
        effective_upmix = UpmixMode.CINEMA_51
    else:
        effective_upmix = UpmixMode.OFF

    force_channels: Optional[int] = None
    if settings.downmix_stereo and in_channels > 2:
        force_channels = 2
    elif in_channels <= 2:
        if effective_upmix == UpmixMode.CINEMA_51:
            filters.append(
                "pan=5.1(side)|FL=0.9*FL|FR=0.9*FR|FC=0.5*FL+0.5*FR|"
                "LFE=0.35*FL+0.35*FR|SL=0.55*FL-0.4*FR|SR=0.55*FR-0.4*FL"
            )
            force_channels = 6
        elif effective_upmix == UpmixMode.AMBIENT_WIDE:
            filters.append(
                "surround=chl_out=5.1:level_in=1.0:level_out=1.0:lfe_low=120:lfe_high=220"
            )
            force_channels = 6

    db = settings.dialogue_boost.gain_db()
    if db is not None:
        filters.append(f"equalizer=f=1800:width_type=o:width=2.0:g={db}")
    if settings.bass_boost:
        filters.append("bass=g=3.5:f=90:w=0.6")
    if settings.night_mode:
        filters.append("dynaudnorm=f=150:g=15:p=0.92:m=6.0")

    delay_ms = max(-500, min(500, settings.audio_delay_ms))
    if delay_ms > 0:
        filters.append(f"adelay={delay_ms}:all=1")
    elif delay_ms < 0:
        filters.append(f"atrim=start={(-delay_ms) / 1000.0:.3f},asetpts=PTS-STARTPTS")

    if db is not None or settings.bass_boost or settings.night_mode or force_channels is not None:
        filters.append("alimiter=limit=0.95")

    return (",".join(filters) if filters else None), force_channels


def encoder_chain(
    pair: FfmpegPair, settings: ConversionSettings
) -> List[Tuple[str, List[str]]]:
    q = str(max(14, min(30, settings.quality)))
    avail = set(pair.hw_encoders)
    chain: List[Tuple[str, List[str]]] = []

    def wants(target: EncoderMode, codec: str) -> bool:
        return (
            settings.encoder in (EncoderMode.HARDWARE_AUTO, target) and codec in avail
        )

    if wants(EncoderMode.NVENC, "h264_nvenc"):
        chain.append((
            "NVENC",
            [
                "-c:v", "h264_nvenc",
                "-preset", settings.preset.nvenc_name(),
                "-profile:v", "high",
                "-level:v", "4.1",
                "-rc", "vbr",
                "-cq", q,
                "-b:v", "0",
            ],
        ))
    if wants(EncoderMode.QUICK_SYNC, "h264_qsv"):
        chain.append((
            "QSV",
            [
                "-c:v", "h264_qsv",
                "-profile:v", "high",
                "-level", "4.1",
                "-global_quality", q,
            ],
        ))
    if wants(EncoderMode.AMF, "h264_amf"):
        chain.append((
            "AMF",
            [
                "-c:v", "h264_amf",
                "-quality", "balanced",
                "-profile:v", "high",
                "-level", "4.1",
                "-qp_i", q,
                "-qp_p", q,
            ],
        ))
    if wants(EncoderMode.VIDEO_TOOLBOX, "h264_videotoolbox"):
        chain.append((
            "VideoToolbox",
            [
                "-c:v", "h264_videotoolbox",
                "-profile:v", "high",
                "-level", "4.1",
                "-b:v", "6M",
            ],
        ))
    if wants(EncoderMode.VAAPI, "h264_vaapi"):
        chain.append((
            "VAAPI",
            [
                "-c:v", "h264_vaapi",
                "-profile:v", "high",
                "-level", "4.1",
                "-qp", q,
            ],
        ))
    if settings.encoder == EncoderMode.HARDWARE_AUTO and "h264_mf" in avail:
        chain.append((
            "MediaFoundation",
            ["-c:v", "h264_mf", "-b:v", "6M"],
        ))

    chain.append((
        "CPU x264",
        [
            "-c:v", "libx264",
            "-preset", settings.preset.x264_name(),
            "-crf", q,
            "-profile:v", "high",
            "-level:v", "4.1",
            "-pix_fmt", "yuv420p",
        ],
    ))
    return chain


def pipeline_entries(
    pair: Optional[FfmpegPair], settings: ConversionSettings
) -> List[Tuple[str, bool]]:
    avail = set(pair.hw_encoders) if pair else set()
    rows = [
        ("NVENC (h264_nvenc)", EncoderMode.NVENC, "h264_nvenc"),
        ("QuickSync (h264_qsv)", EncoderMode.QUICK_SYNC, "h264_qsv"),
        ("AMF (h264_amf)", EncoderMode.AMF, "h264_amf"),
        ("VideoToolbox", EncoderMode.VIDEO_TOOLBOX, "h264_videotoolbox"),
        ("VAAPI", EncoderMode.VAAPI, "h264_vaapi"),
    ]
    out: List[Tuple[str, bool]] = []
    for label, mode, codec in rows:
        enabled = settings.encoder in (EncoderMode.HARDWARE_AUTO, mode)
        out.append((label, enabled and (codec in avail)))
    out.append(("CPU x264 (libx264)", True))
    return out


def pipeline_primary_name(
    pair: Optional[FfmpegPair], settings: ConversionSettings
) -> str:
    if settings.encoder == EncoderMode.CPU_X264:
        return f"CPU x264 · {settings.preset.x264_name()}"
    if pair and pair.hw_encoders:
        mapping = {
            EncoderMode.NVENC: "h264_nvenc",
            EncoderMode.QUICK_SYNC: "h264_qsv",
            EncoderMode.AMF: "h264_amf",
            EncoderMode.VIDEO_TOOLBOX: "h264_videotoolbox",
            EncoderMode.VAAPI: "h264_vaapi",
        }
        if settings.encoder == EncoderMode.HARDWARE_AUTO:
            return f"AUTO → {pair.hw_encoders[0].upper()}"
        target = mapping.get(settings.encoder)
        if target and target in pair.hw_encoders:
            return target.upper()
    return f"AUTO → x264 · CQ {settings.quality}"


def build_pipeline_command_preview(
    settings: ConversionSettings,
    pipeline_label: str,
    info: Optional[MediaInfo] = None,
    input_name: str = "input.mkv",
    output_name: str = "output.mkv",
) -> str:
    """Build an accurate FFmpeg command string matching run_batch & web iv300Logic.ts."""
    eff_info = info or MediaInfo(width=3840, height=1600, fps=23.976, is_hdr=settings.tonemap_hdr)
    sample_item = QueueItem(path=Path(input_name))
    vf, _burned = build_video_filter(sample_item, eff_info, settings)
    in_ch = eff_info.audio_streams[0].channels if eff_info.audio_streams else 2
    af_opt, force_ch = build_audio_filter(settings, in_ch)

    q = str(max(14, min(30, settings.quality)))
    lvl = "4.2" if eff_info.fps > 30.05 else "4.1"
    lbl = pipeline_label.lower()

    if "nvenc" in lbl:
        venc = f"-c:v h264_nvenc -preset {settings.preset.nvenc_name()} -rc vbr -cq {q} -b:v 0 -profile:v high -level:v {lvl}"
    elif "qsv" in lbl or "quicksync" in lbl:
        venc = f"-c:v h264_qsv -profile:v high -level {lvl} -global_quality {q}"
    elif "amf" in lbl:
        venc = f"-c:v h264_amf -quality balanced -profile:v high -level {lvl} -qp_i {q} -qp_p {q}"
    elif "videotoolbox" in lbl:
        venc = f"-c:v h264_videotoolbox -profile:v high -level {lvl} -b:v 6M"
    elif "vaapi" in lbl:
        venc = f"-c:v h264_vaapi -profile:v high -level {lvl} -qp {q}"
    else:
        venc = f"-c:v libx264 -preset {settings.preset.x264_name()} -crf {q} -profile:v high -level:v {lvl} -pix_fmt yuv420p"

    hw_flag = "-hwaccel auto " if (settings.hw_decode and "x264" not in lbl and "cpu" not in lbl) else ""
    threads = settings.cpu_threads.ffmpeg_threads()
    thr_flag = f"-threads {threads} " if threads is not None else ""

    acodec = settings.audio_format.ffmpeg_codec()
    ab = settings.audio_bitrate.kbps_str(settings.audio_format)
    has_dsp = af_opt is not None or force_ch is not None
    if settings.audio_mode == AudioMode.KEEP_ORIGINAL and not has_dsp and settings.subtitle_mode != SubtitleMode.BURN_IN:
        amap = "-map 0:v:0 -map 0:a? -c:a copy"
    else:
        af_part = f' -filter:a:0 "{af_opt}"' if af_opt else ""
        ac_part = f" -ac:a:0 {force_ch}" if force_ch is not None else ""
        if settings.audio_mode == AudioMode.CONVERT_AND_KEEP:
            amap = f"-map 0:v:0 -map 0:a:0 -c:a:0 {acodec} -b:a:0 {ab}{af_part}{ac_part} -map 0:a:0 -c:a:1 copy"
        else:
            amap = f"-map 0:v:0 -map 0:a:0 -c:a:0 {acodec} -b:a:0 {ab}{af_part}{ac_part}"

    sub_flag = "-map 0:s? -c:s copy" if settings.subtitle_mode == SubtitleMode.KEEP_EXTERNAL else "-sn"
    return (
        f'ffmpeg -hide_banner -y {hw_flag}{thr_flag}-i "{input_name}" '
        f'{amap} -vf "{vf}" {venc} {sub_flag} -f matroska "{output_name}"'
    )


def run_batch(
    pair: FfmpegPair,
    items: List[Tuple[int, QueueItem]],
    settings: ConversionSettings,
    stop_event: threading.Event,
    on_event: Callable[[dict], None],
) -> None:
    total = len(items)
    batch_start = time.monotonic()
    done_count = 0

    for idx, item in items:
        if stop_event.is_set():
            break

        info = item.info or probe_media(pair.ffprobe, item.path) or MediaInfo(
            width=1920, height=1080, fps=24.0
        )
        out_path = compute_output_path(item.path, settings.save_to_dir, settings.plex_layout)
        if out_path.is_file():
            on_event({"type": "log", "message": f"Skipped existing: {out_path}"})
            on_event({
                "type": "item_finished",
                "index": idx,
                "status": QueueStatusKind.SKIPPED,
                "error": "",
                "output_path": out_path,
            })
            done_count += 1
            continue

        dir_existed = out_path.parent.exists()
        try:
            out_path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            on_event({
                "type": "item_finished",
                "index": idx,
                "status": QueueStatusKind.ERROR,
                "error": str(exc),
                "output_path": out_path,
            })
            continue

        part_path = out_path.with_suffix(".mkv.part")
        vf, burned_sub = build_video_filter(item, info, settings)
        if settings.subtitle_mode == SubtitleMode.BURN_IN and not burned_sub:
            on_event({
                "type": "log",
                "message": f"No text subtitle found to burn into {item.file_name} — stripping subtitle tracks.",
            })

        attempts = encoder_chain(pair, settings)
        final_status = QueueStatusKind.ERROR
        final_error = "All encoder attempts failed"

        for pipe_name, venc_args in attempts:
            if stop_event.is_set():
                final_status = QueueStatusKind.STOPPED
                final_error = ""
                break
            try:
                if part_path.exists():
                    part_path.unlink()
            except OSError:
                pass

            on_event({"type": "item_started", "index": idx, "pipeline": pipe_name})
            on_event({
                "type": "log",
                "message": f"[{pipe_name}] Starting {item.file_name} -> {out_path}",
            })

            cmd: List[str] = [
                str(pair.ffmpeg),
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-progress",
                "pipe:1",
                "-nostats",
            ]
            if settings.hw_decode:
                cmd.extend(["-hwaccel", "auto"])
            t = settings.cpu_threads.ffmpeg_threads()
            if t is not None:
                cmd.extend(["-threads", str(t)])
            cmd.extend(["-i", str(item.path)])

            ext_subs = item.external_subs if settings.subtitle_mode == SubtitleMode.KEEP_EXTERNAL else []
            for sub in ext_subs:
                cmd.extend(["-i", str(sub.path)])

            cmd.extend(["-map", "0:v:0", "-vf", vf])
            cmd.extend(venc_args)

            acodec = settings.audio_format.ffmpeg_codec()
            ab = settings.audio_bitrate.kbps_str(settings.audio_format)
            if not info.audio_streams:
                cmd.extend(["-map", "0:a?", "-c:a", "copy"])
            else:
                out_a = 0
                for a in info.audio_streams:
                    mode = settings.track_mode_overrides.get(str(a.audio_index), settings.audio_mode)
                    src_spec = f"0:a:{a.audio_index}"
                    if mode == AudioMode.KEEP_ORIGINAL:
                        cmd.extend(["-map", src_spec, f"-c:a:{out_a}", "copy"])
                        out_a += 1
                    elif mode == AudioMode.CONVERT:
                        cmd.extend(["-map", src_spec, f"-c:a:{out_a}", acodec, f"-b:a:{out_a}", ab])
                        af_opt, force_ch = build_audio_filter(settings, a.channels)
                        if af_opt:
                            cmd.extend([f"-filter:a:{out_a}", af_opt])
                        if force_ch is not None:
                            cmd.extend([f"-ac:a:{out_a}", str(force_ch)])
                        out_a += 1
                    else:
                        cmd.extend(["-map", src_spec, f"-c:a:{out_a}", acodec, f"-b:a:{out_a}", ab])
                        af_opt, force_ch = build_audio_filter(settings, a.channels)
                        if af_opt:
                            cmd.extend([f"-filter:a:{out_a}", af_opt])
                        if force_ch is not None:
                            cmd.extend([f"-ac:a:{out_a}", str(force_ch)])
                        out_a += 1
                        cmd.extend(["-map", src_spec, f"-c:a:{out_a}", "copy"])
                        out_a += 1

            if settings.subtitle_mode == SubtitleMode.KEEP_EXTERNAL:
                cmd.extend(["-map", "0:s?"])
                for i in range(len(info.subtitle_streams)):
                    cmd.extend([f"-c:s:{i}", "copy"])
                for si, sub in enumerate(ext_subs):
                    out_s = len(info.subtitle_streams) + si
                    sub_codec = "srt" if sub.path.suffix.lower() == ".vtt" else "copy"
                    cmd.extend(["-map", f"{si + 1}:0", f"-c:s:{out_s}", sub_codec])
                    if sub.language:
                        cmd.extend([f"-metadata:s:s:{out_s}", f"language={sub.language}"])
            else:
                cmd.append("-sn")

            cmd.extend(["-f", "matroska", str(part_path)])

            try:
                proc = subprocess.Popen(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    **_popen_kwargs(settings.low_priority),
                )
            except OSError as exc:
                on_event({"type": "log", "message": f"[{pipe_name}] Spawn failed: {exc}"})
                continue

            stderr_tail: collections.deque = collections.deque(maxlen=6)

            def _drain_stderr() -> None:
                if proc.stderr is None:
                    return
                for line in proc.stderr:
                    trimmed = line.strip()
                    if trimmed:
                        stderr_tail.append(trimmed)

            stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
            stderr_thread.start()

            item_start = time.monotonic()
            cur_speed = "--"
            if proc.stdout is not None:
                for line in proc.stdout:
                    if stop_event.is_set():
                        proc.kill()
                        break
                    if line.startswith("speed="):
                        cur_speed = line[len("speed=") :].strip()
                    elif line.startswith("out_time_us="):
                        val = line[len("out_time_us=") :].strip()
                        try:
                            us = float(val)
                        except ValueError:
                            continue
                        if info.duration_secs > 0:
                            pct = max(0.0, min(99.9, (us / 1_000_000.0) / info.duration_secs * 100.0))
                            elapsed = max(0.2, time.monotonic() - item_start)
                            eta = (elapsed * (100.0 - pct) / pct) if pct > 1.0 else 0.0
                            on_event({
                                "type": "item_progress",
                                "index": idx,
                                "pct": pct,
                                "speed": cur_speed,
                                "eta_secs": eta,
                                "pipeline": pipe_name,
                            })

            rc = proc.wait()
            stderr_thread.join(timeout=2.0)

            if stop_event.is_set():
                final_status = QueueStatusKind.STOPPED
                final_error = ""
                break

            if rc == 0 and part_path.is_file():
                try:
                    os.replace(part_path, out_path)
                    final_status = QueueStatusKind.DONE
                    final_error = ""
                    done_count += 1
                    on_event({"type": "log", "message": f"[{pipe_name}] Finished {out_path}"})
                except OSError as exc:
                    final_status = QueueStatusKind.ERROR
                    final_error = f"Move failed: {exc}"
                break

            detail_tail = " | ".join(stderr_tail)
            final_error = f"{pipe_name} failed: {detail_tail}" if detail_tail else f"{pipe_name} failed"
            on_event({
                "type": "log",
                "message": f"[{pipe_name}] {final_error} — trying next fallback...",
            })
            final_status = QueueStatusKind.ERROR

        if final_status not in (QueueStatusKind.DONE, QueueStatusKind.SKIPPED):
            try:
                if part_path.exists():
                    part_path.unlink()
            except OSError:
                pass
            if not dir_existed:
                try:
                    out_path.parent.rmdir()
                except OSError:
                    pass

        on_event({
            "type": "item_finished",
            "index": idx,
            "status": final_status,
            "error": final_error,
            "output_path": out_path,
        })

    on_event({
        "type": "batch_finished",
        "done": done_count,
        "total": total,
        "stopped": stop_event.is_set(),
        "elapsed_secs": time.monotonic() - batch_start,
    })
