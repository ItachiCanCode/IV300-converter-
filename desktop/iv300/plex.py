"""Media library filename parser, output path resolver, ETA and size estimator."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

from .models import AudioMode, ConversionSettings, MediaInfo, ScaleMode

_JUNK_RE = re.compile(
    r"^(?:480[pi]|576[pi]|720[pi]|1080[pi]|2160[pi]|4320[pi]|4k|8k|uhd|fhd|hd|"
    r"bluray|blu-ray|bdrip|brrip|bdremux|remux|web-?dl|webrip|web|hdrip|dvdrip|"
    r"hdtv|pdtv|sdtv|tvrip|cam|ts|telesync|x265|h\.?265|hevc|x264|h\.?264|avc|"
    r"xvid|divx|mpeg2|vc-?1|vp9|av1|10bit|10-bit|8bit|8-bit|hi10p?|hdr|hdr10|"
    r"hdr10\+|hlg|dv|dovi|dolby\.?vision|sdr|3d|hsbs|hou|ddp\d?(?:\.\d)?|"
    r"dd\+?\d?(?:\.\d)?|e-?ac-?3|ac-?3|dolby|dts-?hd(?:\.?ma|\.?hra)?|dts-?x|"
    r"dts-?ma|dts|truehd|atmos|aac\d?(?:\.\d)?|flac|opus|mp3|lpcm|pcm|vorbis|"
    r"7\.1|5\.1|2\.0|2\.1|ch|amzn|nf|netflix|dsnp|atvp|hmax|pmtp|hulu|pcok|"
    r"stan|crav|it|proper|repack|rerip|real|extended|unrated|theatrical|"
    r"internal|multi|dual|hybrid|imax|subbed|dubbed|criterion|dc|dir\.?cut|"
    r"directors\.?cut|uncut|remastered|open\.?matte|yts|yify|rarbg|fgt|sparks|"
    r"geckos|rovers|amiable|ntb|flux|cakes|successfulcrab|tigole|qxr|joy|lama|"
    r"galaxyrg|pahe)$",
    re.IGNORECASE,
)

_DOTTED_PROTECT_RE = re.compile(
    r"\b([Hh]\.26[45]|(?:DDP?|AAC)\s?\d\.\d|[257]\.[01]|DTS[.\-]HD(?:\.MA|\.HRA)?|"
    r"WEB[.\-]DL|Blu[.\-]Ray|Dolby[.\-]Vision|E[.\-]AC[.\-]?3|HDR10\+)\b",
    re.IGNORECASE,
)

_RELEASE_YEAR_GROUP_RE = re.compile(r"^([(\[]?(?:19\d\d|20[0-3]\d)[)\]]?)-[A-Za-z0-9]{2,16}$")
_YEAR_RE = re.compile(r"^[(\[]?(19\d\d|20[0-3]\d)[)\]]?$")
_EXACT_YEAR_RE = re.compile(r"^(19\d\d|20[0-3]\d)$")
_BRACKETED_RE = re.compile(r"\[([^\]]+)\]")
_TV_RE = re.compile(
    r"(?:^|[\s._\-(\[])(?:[Ss](\d{1,2})[ ._-]?[Ee](\d{1,3})(?:[-Ee]+(\d{1,3}))?|"
    r"(\d{1,2})[xX](\d{2,3})|[Ss]eason[ ._]?(\d{1,2})[ ._]+[Ee]pisode[ ._]?(\d{1,3}))"
    r"(?:$|[\s._\-)\]])",
    re.IGNORECASE,
)

_FORBIDDEN_CHARS = set('<>:"/\\|?*')
_TRIM_TITLE_CHARS = "()[]{}.,-"
_TRIM_BRACKET_CHARS = "()[]"


@dataclass
class ParsedMediaName:
    kind: str
    title: str
    year: Optional[str]
    relative_path: str


def sanitize_filename(name: str) -> str:
    out: List[str] = []
    prev_space = False
    for ch in name:
        if ch in _FORBIDDEN_CHARS:
            continue
        if ch.isspace():
            if not prev_space:
                out.append(" ")
                prev_space = True
        else:
            out.append(ch)
            prev_space = False
    trimmed = "".join(out).strip(" .")
    return trimmed if trimmed else "Untitled"


def _tokenize_release_name(stem: str) -> List[str]:
    def _replace_bracket(m: re.Match) -> str:
        inner = m.group(1).strip()
        return f" {inner} " if _EXACT_YEAR_RE.match(inner) else " "

    s = _BRACKETED_RE.sub(_replace_bracket, stem)
    s = _DOTTED_PROTECT_RE.sub(lambda m: m.group(0).replace(".", "\x00"), s)
    s = s.replace(".", " ").replace("_", " ").replace("\x00", ".")

    out: List[str] = []
    for raw in s.split():
        m = _RELEASE_YEAR_GROUP_RE.match(raw)
        if m:
            out.append(m.group(1))
            out.append("x265")
        else:
            out.append(raw)
    return out


def _clean_title_tokens(tokens: List[str]) -> str:
    parts = [t.strip(_TRIM_TITLE_CHARS) for t in tokens]
    joined = " ".join(p for p in parts if p).rstrip(" \t\r\n-")
    return sanitize_filename(joined) if joined else ""


def parse_plex_media_name(filename: str) -> ParsedMediaName:
    base = Path(filename).name or filename
    idx = base.rfind(".")
    stem = base[:idx] if idx > 0 else base

    tv_match = _TV_RE.search(stem)
    if tv_match:
        if tv_match.group(1) is not None:
            season = int(tv_match.group(1))
            ep = int(tv_match.group(2))
            ep_end = int(tv_match.group(3)) if tv_match.group(3) else None
        elif tv_match.group(4) is not None:
            season = int(tv_match.group(4))
            ep = int(tv_match.group(5))
            ep_end = None
        else:
            season = int(tv_match.group(6))
            ep = int(tv_match.group(7))
            ep_end = None

        prefix = stem[: tv_match.start()]
        tokens = _tokenize_release_name(prefix)
        pre_junk: List[str] = []
        for tok in tokens:
            if _JUNK_RE.match(tok.strip(_TRIM_BRACKET_CHARS)):
                break
            pre_junk.append(tok)

        year: Optional[str] = None
        if len(pre_junk) >= 2:
            for i in range(len(pre_junk) - 1, 0, -1):
                ym = _YEAR_RE.match(pre_junk[i])
                if ym:
                    year = ym.group(1)
                    pre_junk.pop(i)
                    break

        show = _clean_title_tokens(pre_junk) or "Unknown Show"
        show_folder = f"{show} ({year})" if year else show
        ep_tag = (
            f"S{season:02d}E{ep:02d}-E{ep_end:02d}"
            if ep_end is not None and ep_end > ep
            else f"S{season:02d}E{ep:02d}"
        )
        out_name = f"{show_folder} - {ep_tag}.mkv"
        rel = f"{show_folder}/Season {season:02d}/{out_name}"
        return ParsedMediaName(kind="tv", title=show, year=year, relative_path=rel)

    tokens = _tokenize_release_name(stem)
    pre_junk = []
    for tok in tokens:
        c = tok.strip(_TRIM_BRACKET_CHARS)
        if _JUNK_RE.match(c):
            break
        parts = [p for p in re.split(r"[-+]", c) if p]
        if len(parts) >= 2 and any(_JUNK_RE.match(p) for p in parts):
            break
        pre_junk.append(tok)

    year = None
    year_idx: Optional[int] = None
    for i in range(len(pre_junk) - 1, -1, -1):
        ym = _YEAR_RE.match(pre_junk[i])
        if ym:
            has_remaining = any(
                j != i and t.strip(_TRIM_TITLE_CHARS)
                for j, t in enumerate(pre_junk)
            )
            if has_remaining:
                year = ym.group(1)
                year_idx = i
                break

    title_slice = pre_junk[:year_idx] if year_idx is not None else pre_junk
    title = _clean_title_tokens(title_slice) or sanitize_filename(stem)
    folder = f"{title} ({year})" if year else title
    rel = f"{folder}/{folder}.mkv"
    return ParsedMediaName(kind="movie", title=title, year=year, relative_path=rel)


def resolve_save_root(src_path: Path, save_to_dir: str) -> Path:
    custom = save_to_dir.strip()
    if custom:
        return Path(custom)
    return src_path.parent / "IV300 Library"


def compute_output_path(src_path: Path, save_to_dir: str, plex_layout: bool) -> Path:
    root = resolve_save_root(src_path, save_to_dir)
    if plex_layout:
        parsed = parse_plex_media_name(src_path.name or "output.mkv")
        out = root
        for seg in parsed.relative_path.split("/"):
            out = out / seg
        return out
    stem = src_path.stem or "output"
    return root / f"{sanitize_filename(stem)}.mkv"


def format_eta(seconds: float) -> str:
    if not math.isfinite(seconds) or seconds <= 0.0:
        return "--:--"
    total = int(round(seconds))
    h = total // 3600
    m = (total % 3600) // 60
    s = total % 60
    return f"{h}:{m:02d}:{s:02d}" if h > 0 else f"{m:02d}:{s:02d}"


def format_byte_size(num_bytes: int) -> str:
    b = float(max(0, num_bytes))
    if b >= 1024.0 ** 3:
        return f"{b / (1024.0 ** 3):.2f} GB"
    if b >= 1024.0 ** 2:
        return f"{b / (1024.0 ** 2):.1f} MB"
    if b >= 1024.0:
        return f"{int(round(b / 1024.0))} KB"
    return f"{int(num_bytes)} B"


def _round_even(v: float) -> int:
    return max(2, int(round(v / 2.0)) * 2)


def compute_target_dimensions(src_w: int, src_h: int, mode: ScaleMode) -> Tuple[int, int, bool]:
    sw = float(max(2, src_w))
    sh = float(max(2, src_h))
    if mode == ScaleMode.MAX_1080P and sw <= 1920.0 and sh <= 1080.0:
        ew = _round_even(sw)
        eh = _round_even(sh)
        return ew, eh, (ew != src_w or eh != src_h)
    scale = min(1920.0 / sw, 1080.0 / sh)
    w = min(1920, _round_even(sw * scale))
    h = min(1080, _round_even(sh * scale))
    return w, h, (w != src_w or h != src_h)


def estimate_output_size_bytes(info: Optional[MediaInfo], settings: ConversionSettings) -> int:
    if info is None or info.duration_secs <= 0.0:
        return 0
    ow, oh, _ = compute_target_dimensions(
        max(2, info.width), max(2, info.height), settings.scale_mode
    )
    pixels = max(float(640 * 360), float(ow * oh))
    pixel_ratio = pixels / float(1920 * 1080)
    fps = max(23.976, min(120.0, info.fps))
    fps_factor = 1.0 + ((fps / 24.0) - 1.0) * 0.48
    cq = float(max(14, min(30, settings.quality)))
    cq_delta = (20.0 - cq) / 6.0
    video_bps = (
        5_800_000.0
        * pixel_ratio
        * fps_factor
        * settings.preset.factor()
        * (2.0 ** (cq_delta * 0.55))
    )
    video_bps = max(1_200_000.0, min(28_000_000.0, video_bps))

    if settings.audio_mode == AudioMode.KEEP_ORIGINAL:
        audio_bps = 448_000.0
    elif settings.audio_mode == AudioMode.CONVERT:
        audio_bps = settings.audio_bitrate.bps(settings.audio_format)
    else:
        audio_bps = settings.audio_bitrate.bps(settings.audio_format) + 384_000.0

    return int(round(max(0.0, ((video_bps + audio_bps) / 8.0) * info.duration_secs * 1.03)))


FAT32_LIMIT_BYTES = 4_294_967_295


def exceeds_fat32_limit(num_bytes: int) -> bool:
    """Return True if an estimated output size exceeds the FAT32 4 GB single-file limit."""
    return num_bytes > FAT32_LIMIT_BYTES


def _escape_sh_single(val: str) -> str:
    return "'" + val.replace("'", "'\\''") + "'"


def batch_parse_plex_names(raw_lines: List[str], max_items: int = 60) -> List[Tuple[str, ParsedMediaName]]:
    """Parse up to max_items media filenames into Plex-safe relative output paths."""
    results: List[Tuple[str, ParsedMediaName]] = []
    for raw in raw_lines:
        clean = raw.strip()
        if not clean:
            continue
        results.append((clean, parse_plex_media_name(clean)))
        if len(results) >= max_items:
            break
    return results


def build_plex_rename_script(raw_lines: List[str], max_items: int = 60) -> str:
    """Generate a safe bash rename script organizing parsed filenames into Plex folders."""
    rows = batch_parse_plex_names(raw_lines, max_items=max_items)
    out = [
        "#!/usr/bin/env bash",
        "# Generated by IV300 Converter v2.7.0 Batch Library Parser",
        "set -euo pipefail",
        "",
    ]
    for source, parsed in rows:
        dest = parsed.relative_path
        folder = dest.rsplit("/", 1)[0] if "/" in dest else "."
        out.append(
            f"mkdir -p {_escape_sh_single(folder)} && mv -n -- {_escape_sh_single(source)} {_escape_sh_single(dest)}"
        )
    out.append("")
    return "\n".join(out)


def batch_usb_summary(estimated_sizes: List[int]) -> dict:
    """Summarize total projected output size and FAT32 vs exFAT/NTFS USB recommendation."""
    total = sum(max(0, s) for s in estimated_sizes)
    overflow_count = sum(1 for s in estimated_sizes if exceeds_fat32_limit(s))
    return {
        "total_bytes": total,
        "overflow_count": overflow_count,
        "recommended_fs": "exFAT / NTFS" if overflow_count > 0 else "FAT32 Safe",
    }


def build_batch_ffmpeg_script(
    jobs: List[Tuple[str, str, str]],
) -> str:
    """Build a safe bash script executing FFmpeg commands for (src_name, out_rel_path, cmd_body) jobs."""
    lines = [
        "#!/usr/bin/env bash",
        "# Generated by IV300 Converter v2.7.0 Batch Conversion Queue",
        "set -euo pipefail",
        "",
    ]
    for src_name, out_path, cmd_body in jobs:
        folder = out_path.rsplit("/", 1)[0] if "/" in out_path else "."
        lines.append(f"mkdir -p {_escape_sh_single(folder)}")
        lines.append(
            cmd_body.replace('"input.mkv"', _escape_sh_single(src_name)).replace(
                '"output.mkv"', _escape_sh_single(out_path)
            )
        )
    lines.append("")
    return "\n".join(lines)


_SRT_TS_RE = re.compile(
    r"(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})"
)


def _ts_to_sec(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def validate_subtitle_text(raw: str) -> dict:
    """Validate SRT/WebVTT subtitle content for UTF-8 BOM, overlaps, bad timings, and line length."""
    has_bom = raw.startswith("\ufeff")
    cleaned = raw.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
    issues: List[str] = []
    if has_bom:
        issues.append("UTF-8 BOM detected — strip BOM before burn-in.")
    if "\ufffd" in cleaned:
        issues.append("Invalid UTF-8 replacement characters detected.")
    if not cleaned:
        return {"format": "unknown", "cue_count": 0, "has_bom": has_bom, "max_line_chars": 0, "issues": ["Subtitle file is empty."]}

    is_vtt = bool(re.match(r"^WEBVTT(?:\s|$)", cleaned, re.IGNORECASE))
    prev_end = -1.0
    cue_count = 0
    max_line_chars = 0

    for block in re.split(r"\n{2,}", cleaned):
        lines = block.split("\n")
        match = None
        ts_idx = -1
        for i in range(min(2, len(lines))):
            cand = _SRT_TS_RE.search(lines[i])
            if cand:
                match = cand
                ts_idx = i
                break
        if match is None:
            continue
        cue_count += 1
        start_s = _ts_to_sec(*match.groups()[:4])
        end_s = _ts_to_sec(*match.groups()[4:])
        if end_s <= start_s:
            issues.append(f"Cue #{cue_count} ends before it starts.")
        if prev_end >= 0 and start_s < prev_end - 0.02:
            issues.append(f"Cue #{cue_count} overlaps previous cue.")
        prev_end = end_s
        text_lines = [ln for ln in lines[ts_idx + 1 :] if ln.strip()]
        for ln in text_lines:
            plain = re.sub(r"<[^>]+>|\{[^}]+\}", "", ln).strip()
            max_line_chars = max(max_line_chars, len(plain))
            if len(plain) > 46:
                issues.append(f"Cue #{cue_count} exceeds 46 chars/line.")
        if len(text_lines) > 2:
            issues.append(f"Cue #{cue_count} has {len(text_lines)} lines (>2 recommended).")

    if cue_count == 0:
        issues.append("No valid SRT or WebVTT cues found.")

    return {
        "format": "vtt" if is_vtt else ("srt" if cue_count > 0 else "unknown"),
        "cue_count": cue_count,
        "has_bom": has_bom,
        "max_line_chars": max_line_chars,
        "issues": issues,
    }


def _format_srt_ts(total_sec: float) -> str:
    clamped = max(0.0, total_sec)
    whole = int(clamped)
    h = whole // 3600
    m = (whole % 3600) // 60
    s = whole % 60
    ms = int(round((clamped - whole) * 1000.0)) % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_auto_fixed_srt(
    raw: str,
    shift_ms: int = 0,
    fix_overlaps: bool = True,
    wrap_lines: bool = True,
    max_chars: int = 46,
) -> dict:
    """Return a non-destructive shifted/auto-fixed SRT copy and change summary."""
    has_bom = raw.startswith("\ufeff")
    cleaned = raw.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
    shift_sec = max(-5000, min(5000, int(shift_ms))) / 1000.0
    changes: List[str] = []
    if has_bom:
        changes.append("Stripped UTF-8 BOM")
    if shift_sec != 0.0:
        changes.append(f"Shifted timing by {shift_sec:+.2f}s")

    out_cues: List[str] = []
    prev_end = -1.0
    overlaps = 0
    wrapped = 0
    idx = 0

    for block in re.split(r"\n{2,}", cleaned):
        lines = block.split("\n")
        match = None
        ts_idx = -1
        for i in range(min(2, len(lines))):
            cand = _SRT_TS_RE.search(lines[i])
            if cand:
                match = cand
                ts_idx = i
                break
        if match is None:
            continue
        idx += 1
        start_s = max(0.0, _ts_to_sec(*match.groups()[:4]) + shift_sec)
        end_s = max(0.0, _ts_to_sec(*match.groups()[4:]) + shift_sec)
        if fix_overlaps and prev_end >= 0.0 and start_s < prev_end + 0.02:
            start_s = prev_end + 0.02
            overlaps += 1
        if end_s <= start_s + 0.1:
            end_s = start_s + 0.8
        prev_end = end_s

        text_lines = [ln.strip() for ln in lines[ts_idx + 1 :] if ln.strip()]
        if wrap_lines:
            new_lines: List[str] = []
            did_wrap = False
            for ln in text_lines:
                plain = re.sub(r"<[^>]+>|\{[^}]+\}", "", ln).strip()
                if len(plain) > max_chars:
                    words = ln.split()
                    cur = ""
                    for w in words:
                        if not cur:
                            cur = w
                        elif len(cur) + 1 + len(w) <= max_chars:
                            cur = f"{cur} {w}"
                        else:
                            new_lines.append(cur)
                            cur = w
                            did_wrap = True
                    if cur:
                        new_lines.append(cur)
                else:
                    new_lines.append(ln)
            if len(new_lines) > 2:
                did_wrap = True
                new_lines = [new_lines[0], " ".join(new_lines[1:])]
            if did_wrap:
                wrapped += 1
            text_lines = new_lines

        out_cues.append(f"{idx}\n{_format_srt_ts(start_s)} --> {_format_srt_ts(end_s)}\n" + "\n".join(text_lines))

    if overlaps:
        changes.append(f"Resolved {overlaps} overlap(s)")
    if wrapped:
        changes.append(f"Wrapped {wrapped} long cue(s)")

    return {
        "cue_count": idx,
        "srt": ("\n\n".join(out_cues) + "\n") if out_cues else "",
        "changes": changes,
    }
