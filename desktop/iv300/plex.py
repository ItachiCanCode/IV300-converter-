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
