use crate::models::{AudioMode, ConversionSettings, MediaInfo, ScaleMode};
use regex::Regex;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedMediaName {
    pub kind: &'static str,
    pub title: String,
    pub year: Option<String>,
    pub relative_path: String,
}

fn junk_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)^(?:480[pi]|576[pi]|720[pi]|1080[pi]|2160[pi]|4320[pi]|4k|8k|uhd|fhd|hd|bluray|blu-ray|bdrip|brrip|bdremux|remux|web-?dl|webrip|web|hdrip|dvdrip|hdtv|pdtv|sdtv|tvrip|cam|ts|telesync|x265|h\.?265|hevc|x264|h\.?264|avc|xvid|divx|mpeg2|vc-?1|vp9|av1|10bit|10-bit|8bit|8-bit|hi10p?|hdr|hdr10|hdr10\+|hlg|dv|dovi|dolby\.?vision|sdr|3d|hsbs|hou|ddp\d?(?:\.\d)?|dd\+?\d?(?:\.\d)?|e-?ac-?3|ac-?3|dolby|dts-?hd(?:\.?ma|\.?hra)?|dts-?x|dts-?ma|dts|truehd|atmos|aac\d?(?:\.\d)?|flac|opus|mp3|lpcm|pcm|vorbis|7\.1|5\.1|2\.0|2\.1|ch|amzn|nf|netflix|dsnp|atvp|hmax|pmtp|hulu|pcok|stan|crav|it|proper|repack|rerip|real|extended|unrated|theatrical|internal|multi|dual|hybrid|imax|subbed|dubbed|criterion|dc|dir\.?cut|directors\.?cut|uncut|remastered|open\.?matte|yts|yify|rarbg|fgt|sparks|geckos|rovers|amiable|ntb|flux|cakes|successfulcrab|tigole|qxr|joy|lama|galaxyrg|pahe)$").unwrap()
    })
}

fn dotted_protect_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)\b([Hh]\.26[45]|(?:DDP?|AAC)\s?\d\.\d|[257]\.[01]|DTS[.\-]HD(?:\.MA|\.HRA)?|WEB[.\-]DL|Blu[.\-]Ray|Dolby[.\-]Vision|E[.\-]AC[.\-]?3|HDR10\+)\b").unwrap()
    })
}

fn release_year_group_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^([(\[]?(?:19\d\d|20[0-3]\d)[)\]]?)-[A-Za-z0-9]{2,16}$").unwrap())
}

fn year_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[(\[]?(19\d\d|20[0-3]\d)[)\]]?$").unwrap())
}

fn exact_year_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^(19\d\d|20[0-3]\d)$").unwrap())
}

fn bracketed_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[([^\]]+)\]").unwrap())
}

fn tv_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:^|[\s._\-(\[])(?:[Ss](\d{1,2})[ ._-]?[Ee](\d{1,3})(?:[-Ee]+(\d{1,3}))?|(\d{1,2})[xX](\d{2,3})|[Ss]eason[ ._]?(\d{1,2})[ ._]+[Ee]pisode[ ._]?(\d{1,3}))(?:$|[\s._\-)\]])").unwrap()
    })
}

pub fn sanitize_filename(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut prev_space = false;
    for ch in name.chars() {
        if matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
            continue;
        }
        if ch.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(ch);
            prev_space = false;
        }
    }
    let trimmed = out.trim_matches(|c| c == ' ' || c == '.');
    if trimmed.is_empty() {
        "Untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

fn tokenize_release_name(stem: &str) -> Vec<String> {
    let s = bracketed_re().replace_all(stem, |caps: &regex::Captures<'_>| {
        let inner = caps[1].trim();
        if exact_year_re().is_match(inner) {
            format!(" {} ", inner)
        } else {
            " ".to_string()
        }
    });
    let s = dotted_protect_re().replace_all(&s, |caps: &regex::Captures<'_>| {
        caps[0].replace('.', "\u{0000}")
    });
    let s = s.replace('.', " ").replace('_', " ").replace('\u{0000}', ".");

    let mut out = Vec::new();
    for raw in s.split_whitespace() {
        if let Some(caps) = release_year_group_re().captures(raw) {
            out.push(caps[1].to_string());
            out.push("x265".to_string());
        } else {
            out.push(raw.to_string());
        }
    }
    out
}

fn clean_title_tokens(tokens: &[String]) -> String {
    let trim_chars = &['(', ')', '[', ']', '{', '}', '.', ',', '-'][..];
    let joined = tokens
        .iter()
        .map(|t| t.trim_matches(trim_chars))
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    let stripped = joined.trim_end_matches(|c: char| c.is_whitespace() || c == '-');
    if stripped.is_empty() {
        String::new()
    } else {
        sanitize_filename(stripped)
    }
}

pub fn parse_plex_media_name(filename: &str) -> ParsedMediaName {
    let base = Path::new(filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(filename);
    let stem = match base.rfind('.') {
        Some(idx) if idx > 0 => &base[..idx],
        _ => base,
    };

    let trim_brackets = &['(', ')', '[', ']'][..];

    if let Some(caps) = tv_re().captures(stem) {
        let full = caps.get(0).unwrap();
        let (season, ep, ep_end): (u32, u32, Option<u32>) = if let Some(s) = caps.get(1) {
            let e = caps.get(2).and_then(|m| m.as_str().parse().ok()).unwrap_or(1);
            let e_end = caps.get(3).and_then(|m| m.as_str().parse().ok());
            (s.as_str().parse().unwrap_or(1), e, e_end)
        } else if let Some(s) = caps.get(4) {
            let e = caps.get(5).and_then(|m| m.as_str().parse().ok()).unwrap_or(1);
            (s.as_str().parse().unwrap_or(1), e, None)
        } else {
            let s = caps.get(6).and_then(|m| m.as_str().parse().ok()).unwrap_or(1);
            let e = caps.get(7).and_then(|m| m.as_str().parse().ok()).unwrap_or(1);
            (s, e, None)
        };

        let prefix = &stem[..full.start()];
        let tokens = tokenize_release_name(prefix);
        let mut pre_junk = Vec::new();
        for tok in tokens {
            if junk_re().is_match(tok.trim_matches(trim_brackets)) {
                break;
            }
            pre_junk.push(tok);
        }

        let mut year: Option<String> = None;
        if pre_junk.len() >= 2 {
            for i in (1..pre_junk.len()).rev() {
                if let Some(yc) = year_re().captures(&pre_junk[i]) {
                    year = Some(yc[1].to_string());
                    pre_junk.remove(i);
                    break;
                }
            }
        }

        let show = {
            let t = clean_title_tokens(&pre_junk);
            if t.is_empty() {
                "Unknown Show".to_string()
            } else {
                t
            }
        };
        let show_folder = match &year {
            Some(y) => format!("{} ({})", show, y),
            None => show.clone(),
        };
        let ep_tag = match ep_end {
            Some(end) if end > ep => format!("S{:02}E{:02}-E{:02}", season, ep, end),
            _ => format!("S{:02}E{:02}", season, ep),
        };
        let out_name = format!("{} - {}.mkv", show_folder, ep_tag);
        let rel = format!("{}/Season {:02}/{}", show_folder, season, out_name);
        return ParsedMediaName {
            kind: "tv",
            title: show,
            year,
            relative_path: rel,
        };
    }

    let tokens = tokenize_release_name(stem);
    let mut pre_junk = Vec::new();
    for tok in tokens {
        let c = tok.trim_matches(trim_brackets);
        if junk_re().is_match(c) {
            break;
        }
        let parts: Vec<&str> = c.split(['-', '+']).filter(|p| !p.is_empty()).collect();
        if parts.len() >= 2 && parts.iter().any(|p| junk_re().is_match(p)) {
            break;
        }
        pre_junk.push(tok);
    }

    let mut year: Option<String> = None;
    let mut year_idx: Option<usize> = None;
    for i in (0..pre_junk.len()).rev() {
        if let Some(yc) = year_re().captures(&pre_junk[i]) {
            let has_remaining = pre_junk.iter().enumerate().any(|(j, t)| {
                j != i
                    && !t
                        .trim_matches(|ch| matches!(ch, '(' | ')' | '[' | ']' | '.' | ',' | '-'))
                        .is_empty()
            });
            if has_remaining {
                year = Some(yc[1].to_string());
                year_idx = Some(i);
                break;
            }
        }
    }

    let title_slice = match year_idx {
        Some(idx) => &pre_junk[..idx],
        None => &pre_junk[..],
    };
    let title = {
        let t = clean_title_tokens(title_slice);
        if t.is_empty() {
            sanitize_filename(stem)
        } else {
            t
        }
    };
    let folder = match &year {
        Some(y) => format!("{} ({})", title, y),
        None => title.clone(),
    };
    let rel = format!("{}/{}.mkv", folder, folder);
    ParsedMediaName {
        kind: "movie",
        title,
        year,
        relative_path: rel,
    }
}

pub fn resolve_save_root(src_path: &Path, save_to_dir: &str) -> PathBuf {
    let custom = save_to_dir.trim();
    if !custom.is_empty() {
        PathBuf::from(custom)
    } else {
        src_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("IV300 Library")
    }
}

pub fn compute_output_path(src_path: &Path, save_to_dir: &str, plex_layout: bool) -> PathBuf {
    let root = resolve_save_root(src_path, save_to_dir);
    let fname = src_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("output.mkv");
    if plex_layout {
        let parsed = parse_plex_media_name(fname);
        let mut p = root;
        for seg in parsed.relative_path.split('/') {
            p.push(seg);
        }
        p
    } else {
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("output");
        root.join(format!("{}.mkv", sanitize_filename(stem)))
    }
}

pub fn format_eta(seconds: f64) -> String {
    if !seconds.is_finite() || seconds <= 0.0 {
        return "--:--".to_string();
    }
    let total = seconds.round() as u64;
    let h = total / 3600;
    let m = (total % 3600) / 60;
    let s = total % 60;
    if h > 0 {
        format!("{}:{:02}:{:02}", h, m, s)
    } else {
        format!("{:02}:{:02}", m, s)
    }
}

pub fn format_byte_size(bytes: u64) -> String {
    let b = bytes as f64;
    if b >= 1024.0 * 1024.0 * 1024.0 {
        format!("{:.2} GB", b / (1024.0 * 1024.0 * 1024.0))
    } else if b >= 1024.0 * 1024.0 {
        format!("{:.1} MB", b / (1024.0 * 1024.0))
    } else if b >= 1024.0 {
        format!("{} KB", (b / 1024.0).round() as u64)
    } else {
        format!("{} B", bytes)
    }
}

pub fn compute_target_dimensions(src_w: u32, src_h: u32, mode: ScaleMode) -> (u32, u32, bool) {
    let sw = src_w.max(2) as f64;
    let sh = src_h.max(2) as f64;
    let round_even = |v: f64| -> u32 { (((v / 2.0).round() as u32) * 2).max(2) };
    if mode == ScaleMode::Max1080p && sw <= 1920.0 && sh <= 1080.0 {
        let ew = round_even(sw);
        let eh = round_even(sh);
        return (ew, eh, ew != src_w || eh != src_h);
    }
    let scale = (1920.0 / sw).min(1080.0 / sh);
    let w = round_even(sw * scale).min(1920);
    let h = round_even(sh * scale).min(1080);
    (w, h, w != src_w || h != src_h)
}

pub fn estimate_output_size_bytes(info: Option<&MediaInfo>, settings: &ConversionSettings) -> u64 {
    let Some(info) = info else { return 0 };
    if info.duration_secs <= 0.0 {
        return 0;
    }
    let (ow, oh, _) = compute_target_dimensions(
        info.width.max(2),
        info.height.max(2),
        settings.scale_mode,
    );
    let pixels = ((ow as f64) * (oh as f64)).max((640 * 360) as f64);
    let pixel_ratio = pixels / (1920.0 * 1080.0);
    let fps = info.fps.clamp(23.976, 120.0);
    let fps_factor = 1.0 + ((fps / 24.0) - 1.0) * 0.48;
    let cq = settings.quality.clamp(14, 30) as f64;
    let cq_delta = (20.0 - cq) / 6.0;
    let video_bps = (5_800_000.0
        * pixel_ratio
        * fps_factor
        * settings.preset.factor()
        * 2.0_f64.powf(cq_delta * 0.55))
    .clamp(1_200_000.0, 28_000_000.0);

    let audio_bps = match settings.audio_mode {
        AudioMode::KeepOriginal => 448_000.0,
        AudioMode::Convert => settings.audio_bitrate.bps(settings.audio_format),
        AudioMode::ConvertAndKeep => settings.audio_bitrate.bps(settings.audio_format) + 384_000.0,
    };

    let bytes = ((video_bps + audio_bps) / 8.0) * info.duration_secs * 1.03;
    bytes.max(0.0).round() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AudioBitrate, AudioFormat};

    #[test]
    fn parses_movies_and_tv_cleanly() {
        let m = parse_plex_media_name(
            "Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv",
        );
        assert_eq!(m.kind, "movie");
        assert_eq!(m.relative_path, "Inception (2010)/Inception (2010).mkv");

        let t = parse_plex_media_name("Breaking.Bad.S02E10.1080p.BluRay.x265-GROUP.mkv");
        assert_eq!(t.kind, "tv");
        assert_eq!(t.relative_path, "Breaking Bad/Season 02/Breaking Bad - S02E10.mkv");

        let y = parse_plex_media_name("2001.A.Space.Odyssey.1968.1080p.BluRay.x265.mkv");
        assert_eq!(y.year.as_deref(), Some("1968"));
        assert_eq!(
            y.relative_path,
            "2001 A Space Odyssey (1968)/2001 A Space Odyssey (1968).mkv"
        );
    }

    #[test]
    fn computes_dimensions_and_size_estimates_without_overflow() {
        assert_eq!(
            compute_target_dimensions(3840, 1600, ScaleMode::Max1080p),
            (1920, 800, true)
        );
        assert_eq!(
            compute_target_dimensions(1280, 720, ScaleMode::Max1080p),
            (1280, 720, false)
        );

        let info = MediaInfo {
            duration_secs: 7200.0,
            width: 1920,
            height: 1080,
            fps: 24.0,
            ..Default::default()
        };
        let mut s_low = ConversionSettings::default();
        s_low.quality = 14;
        let mut s_high = ConversionSettings::default();
        s_high.quality = 26;
        let mut s_dts = ConversionSettings::default();
        s_dts.audio_format = AudioFormat::Dts;
        s_dts.audio_bitrate = AudioBitrate::Maximum;

        let low = estimate_output_size_bytes(Some(&info), &s_low);
        let high = estimate_output_size_bytes(Some(&info), &s_high);
        let dts = estimate_output_size_bytes(Some(&info), &s_dts);
        assert!(low > u32::MAX as u64);
        assert!(low > high);
        assert!(dts > high);
        assert_eq!(format_byte_size(512), "512 B");
        assert_eq!(format_byte_size(2048), "2 KB");
        assert_eq!(format_byte_size(2 * 1024 * 1024 * 1024), "2.00 GB");
    }
}
