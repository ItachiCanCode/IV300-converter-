use crate::models::{
    AudioFormat, AudioMode, AudioStreamInfo, ConversionSettings, EncoderMode,
    ExternalSubtitleInfo, MediaInfo, QueueItem, QueueStatus, ScaleMode, SubtitleMode,
    SubtitleStreamInfo, UpmixMode, SUBTITLE_EXTENSIONS, VIDEO_EXTENSIONS,
};
use crate::plex::{compute_output_path, compute_target_dimensions};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::time::Instant;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;

#[derive(Debug, Clone)]
pub struct FfmpegPair {
    pub ffmpeg: PathBuf,
    pub ffprobe: PathBuf,
    pub hw_encoders: Vec<String>,
}

#[derive(Debug)]
pub enum WorkerEvent {
    ProbeDone {
        path: PathBuf,
        info: Option<MediaInfo>,
        external_subs: Vec<ExternalSubtitleInfo>,
    },
    ItemStarted {
        index: usize,
        pipeline: String,
    },
    ItemProgress {
        index: usize,
        pct: f32,
        speed: String,
        eta_secs: f64,
        pipeline: String,
    },
    ItemFinished {
        index: usize,
        status: QueueStatus,
        output_path: Option<PathBuf>,
    },
    BatchFinished {
        done: usize,
        total: usize,
        stopped: bool,
        elapsed_secs: f64,
    },
    Log(String),
    FfmpegDetected(Option<FfmpegPair>),
}

fn configure_cmd_prio(cmd: &mut Command, low_priority: bool) {
    cmd.stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        let mut flags = CREATE_NO_WINDOW;
        if low_priority {
            flags |= BELOW_NORMAL_PRIORITY_CLASS;
        }
        cmd.creation_flags(flags);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = low_priority;
}

fn configure_cmd(cmd: &mut Command) {
    configure_cmd_prio(cmd, false);
}

fn which_binary(name: &str) -> Option<PathBuf> {
    let exe_name = if cfg!(target_os = "windows") && !name.ends_with(".exe") {
        format!("{}.exe", name)
    } else {
        name.to_string()
    };

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let cand = dir.join(&exe_name);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }

    // Check common install locations (AppData, Homebrew, local bin)
    let mut extras: Vec<PathBuf> = Vec::new();
    if let Some(dirs) = directories::ProjectDirs::from("com", "iv300", "IV300 Converter") {
        extras.push(dirs.data_local_dir().join("ffmpeg").join("bin"));
        extras.push(dirs.data_local_dir().join("ffmpeg"));
    }
    #[cfg(target_os = "macos")]
    {
        extras.push(PathBuf::from("/opt/homebrew/bin"));
        extras.push(PathBuf::from("/usr/local/bin"));
    }
    #[cfg(target_os = "linux")]
    {
        extras.push(PathBuf::from("/usr/bin"));
        extras.push(PathBuf::from("/usr/local/bin"));
    }
    for dir in extras {
        let cand = dir.join(&exe_name);
        if cand.is_file() {
            return Some(cand);
        }
    }
    None
}

pub fn find_ffmpeg() -> Option<FfmpegPair> {
    let ffmpeg = which_binary("ffmpeg")?;
    let ffprobe = which_binary("ffprobe").or_else(|| {
        let sibling = ffmpeg.parent()?.join(if cfg!(target_os = "windows") {
            "ffprobe.exe"
        } else {
            "ffprobe"
        });
        sibling.is_file().then_some(sibling)
    })?;
    let hw_encoders = detect_hw_encoders(&ffmpeg);
    Some(FfmpegPair {
        ffmpeg,
        ffprobe,
        hw_encoders,
    })
}

fn detect_hw_encoders(ffmpeg: &Path) -> Vec<String> {
    let mut cmd = Command::new(ffmpeg);
    cmd.args(["-hide_banner", "-encoders"]);
    configure_cmd(&mut cmd);
    let Ok(out) = cmd.output() else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&out.stdout);
    let candidates = [
        "h264_nvenc",
        "h264_qsv",
        "h264_amf",
        "h264_mf",
        "h264_videotoolbox",
        "h264_vaapi",
    ];
    candidates
        .iter()
        .filter(|c| text.contains(**c))
        .map(|s| (*s).to_string())
        .collect()
}

pub fn is_video_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| VIDEO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn scan_folder_videos(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut children: Vec<PathBuf> = entries.filter_map(|e| e.ok().map(|x| x.path())).collect();
        children.sort();
        for p in children {
            if p.is_dir() {
                let name = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if !matches!(name.as_str(), "iv300 library" | "$recycle.bin" | ".git" | "node_modules") {
                    stack.push(p);
                }
            } else if is_video_file(&p) {
                out.push(p);
            }
        }
    }
    out.sort();
    out
}

pub fn find_external_subtitles(video_path: &Path) -> Vec<ExternalSubtitleInfo> {
    let Some(parent) = video_path.parent() else {
        return Vec::new();
    };
    let stem_low = video_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if stem_low.is_empty() {
        return Vec::new();
    }
    let Ok(entries) = std::fs::read_dir(parent) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !SUBTITLE_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }
        let fname_low = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if fname_low.starts_with(&stem_low) {
            let end = fname_low.len().saturating_sub(ext.len() + 1);
            let suffix = if end >= stem_low.len()
                && fname_low.is_char_boundary(stem_low.len())
                && fname_low.is_char_boundary(end)
            {
                &fname_low[stem_low.len()..end]
            } else {
                ""
            };
            let lang = suffix
                .split(['.', '_', '-'])
                .find(|seg| seg.len() == 2 || seg.len() == 3)
                .unwrap_or("")
                .to_string();
            found.push(ExternalSubtitleInfo {
                path: p,
                language: lang,
            });
        }
    }
    found.sort_by(|a, b| a.path.cmp(&b.path));
    found
}

fn parse_fps(raw: &str) -> f64 {
    if let Some((num, den)) = raw.split_once('/') {
        let n: f64 = num.trim().parse().unwrap_or(0.0);
        let d: f64 = den.trim().parse().unwrap_or(1.0);
        if d > 0.0 && n > 0.0 {
            return n / d;
        }
    }
    raw.trim().parse().unwrap_or(24.0)
}

pub fn probe_media(ffprobe: &Path, path: &Path) -> Option<MediaInfo> {
    let mut cmd = Command::new(ffprobe);
    cmd.args([
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
    ])
    .arg(path);
    configure_cmd(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let json: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    let duration_secs = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let mut info = MediaInfo {
        duration_secs,
        fps: 24.0,
        ..Default::default()
    };

    let mut audio_idx = 0usize;
    let mut sub_idx = 0usize;
    if let Some(streams) = json.get("streams").and_then(|s| s.as_array()) {
        for st in streams {
            let stype = st.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            let codec = st
                .get("codec_name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let lang = st
                .get("tags")
                .and_then(|t| t.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let title = st
                .get("tags")
                .and_then(|t| t.get("title"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            match stype {
                "video" if info.width == 0 => {
                    info.video_codec = codec;
                    info.width = st.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    info.height = st.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    if let Some(fr) = st.get("avg_frame_rate").and_then(|v| v.as_str()) {
                        let f = parse_fps(fr);
                        if f > 1.0 && f < 240.0 {
                            info.fps = f;
                        }
                    }
                    let trc = st
                        .get("color_transfer")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let pix = st.get("pix_fmt").and_then(|v| v.as_str()).unwrap_or("");
                    info.is_hdr = matches!(trc, "smpte2084" | "arib-std-b67")
                        || pix.contains("10le")
                        || pix.contains("p010");
                }
                "audio" => {
                    let channels = st.get("channels").and_then(|v| v.as_u64()).unwrap_or(2) as u32;
                    info.audio_streams.push(AudioStreamInfo {
                        audio_index: audio_idx,
                        codec_name: codec,
                        channels,
                        language: lang,
                        title,
                    });
                    audio_idx += 1;
                }
                "subtitle" => {
                    let is_image_based = matches!(
                        codec.as_str(),
                        "hdmv_pgs_subtitle" | "dvd_subtitle" | "dvb_subtitle"
                    );
                    info.subtitle_streams.push(SubtitleStreamInfo {
                        sub_index: sub_idx,
                        codec_name: codec,
                        language: lang,
                        title,
                        is_image_based,
                    });
                    sub_idx += 1;
                }
                _ => {}
            }
        }
    }
    Some(info)
}

fn escape_ffmpeg_filter_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let mut out = String::with_capacity(raw.len() + 16);
    for ch in raw.chars() {
        match ch {
            '\\' => out.push('/'),
            ':' => out.push_str("\\:"),
            '\'' => out.push_str("'\\\\\\''"),
            '[' => out.push_str("\\["),
            ']' => out.push_str("\\]"),
            ',' => out.push_str("\\,"),
            ';' => out.push_str("\\;"),
            _ => out.push(ch),
        }
    }
    out
}

fn build_burn_in_filter(
    item: &QueueItem,
    info: &MediaInfo,
    settings: &ConversionSettings,
) -> Option<String> {
    if settings.subtitle_mode != SubtitleMode::BurnIn {
        return None;
    }

    // Prefer matching external text subtitle (SRT/ASS/SSA/VTT) if present
    if let Some(ext) = item.external_subs.first() {
        let escaped = escape_ffmpeg_filter_path(&ext.path);
        return Some(format!("subtitles='{}'", escaped));
    }

    // Otherwise burn the first embedded text subtitle track
    if let Some(sub) = info.subtitle_streams.iter().find(|s| !s.is_image_based) {
        let escaped = escape_ffmpeg_filter_path(&item.path);
        return Some(format!("subtitles='{}':si={}", escaped, sub.sub_index));
    }

    None
}

fn build_video_filter(
    item: &QueueItem,
    info: &MediaInfo,
    settings: &ConversionSettings,
) -> (String, bool) {
    let mut filters = Vec::new();
    let (tw, th, needs_scale) = compute_target_dimensions(
        info.width.max(2),
        info.height.max(2),
        settings.scale_mode,
    );
    if settings.deinterlace {
        filters.push("yadif=0:-1:0".to_string());
    }
    if settings.tonemap_hdr && info.is_hdr {
        filters.push(
            "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv".to_string(),
        );
    }
    if needs_scale || settings.scale_mode == ScaleMode::Always1080p {
        filters.push(format!("scale={}:{}:flags=lanczos", tw, th));
    }
    if settings.sharpen {
        filters.push("unsharp=5:5:0.45:5:5:0.0".to_string());
    }
    if let Some(fps_cap) = settings.target_fps.cap_value() {
        if info.fps > (fps_cap as f64 + 0.5) {
            filters.push(format!("fps={}", fps_cap));
        }
    }
    let burned = if let Some(sub_filter) = build_burn_in_filter(item, info, settings) {
        filters.push(sub_filter);
        true
    } else {
        false
    };
    filters.push("format=yuv420p".to_string());
    (filters.join(","), burned)
}

fn build_audio_filter(settings: &ConversionSettings, in_channels: u32) -> (Option<String>, Option<u32>) {
    let mut filters = Vec::new();
    let effective_upmix = if settings.downmix_stereo {
        UpmixMode::Off
    } else if settings.upmix_mode != UpmixMode::Off {
        settings.upmix_mode
    } else if settings.upmix_stereo {
        UpmixMode::Cinema51
    } else {
        UpmixMode::Off
    };

    let mut force_channels: Option<u32> = None;
    if settings.downmix_stereo && in_channels > 2 {
        force_channels = Some(2);
    } else if in_channels <= 2 {
        match effective_upmix {
            UpmixMode::Cinema51 => {
                filters.push(
                    "pan=5.1(side)|FL=0.9*FL|FR=0.9*FR|FC=0.5*FL+0.5*FR|LFE=0.35*FL+0.35*FR|SL=0.55*FL-0.4*FR|SR=0.55*FR-0.4*FL".to_string(),
                );
                force_channels = Some(6);
            }
            UpmixMode::AmbientWide => {
                filters.push("surround=chl_out=5.1:level_in=1.0:level_out=1.0:lfe_low=120:lfe_high=220".to_string());
                force_channels = Some(6);
            }
            UpmixMode::Off => {}
        }
    }

    if let Some(db) = settings.dialogue_boost.gain_db() {
        // Gentle voice presence boost (1.8 kHz band) so dialogue cuts through music/SFX
        filters.push(format!("equalizer=f=1800:width_type=o:width=2.0:g={}", db));
    }

    if settings.bass_boost {
        // Subtle 90 Hz home-theater sub/low-shelf punch with headroom guard
        filters.push("bass=g=3.5:f=90:w=0.6".to_string());
    }

    if settings.night_mode {
        // Dynamic range leveling: lifts quiet dialogue and tames sudden loud peaks
        filters.push("dynaudnorm=f=150:g=15:p=0.92:m=6.0".to_string());
    }

    let delay_ms = settings.audio_delay_ms.clamp(-500, 500);
    if delay_ms > 0 {
        filters.push(format!("adelay={}:all=1", delay_ms));
    } else if delay_ms < 0 {
        let trim_sec = (-delay_ms as f64) / 1000.0;
        filters.push(format!("atrim=start={:.3},asetpts=PTS-STARTPTS", trim_sec));
    }

    // Soft peak safety limiter when any gain/DRC stage is active
    if settings.dialogue_boost.gain_db().is_some() || settings.bass_boost || settings.night_mode || force_channels.is_some() {
        filters.push("alimiter=limit=0.95".to_string());
    }

    let af = if filters.is_empty() {
        None
    } else {
        Some(filters.join(","))
    };
    (af, force_channels)
}

fn encoder_chain(pair: &FfmpegPair, settings: &ConversionSettings) -> Vec<(&'static str, Vec<String>)> {
    let q = settings.quality.clamp(14, 30).to_string();
    let avail = &pair.hw_encoders;
    let mut chain = Vec::new();

    let wants = |target: EncoderMode, codec: &str| {
        (settings.encoder == EncoderMode::HardwareAuto || settings.encoder == target)
            && avail.iter().any(|e| e == codec)
    };

    if wants(EncoderMode::Nvenc, "h264_nvenc") {
        chain.push((
            "NVENC",
            vec![
                "-c:v".into(), "h264_nvenc".into(),
                "-preset".into(), settings.preset.nvenc_name().into(),
                "-profile:v".into(), "high".into(),
                "-level:v".into(), "4.1".into(),
                "-rc".into(), "vbr".into(),
                "-cq".into(), q.clone(),
                "-b:v".into(), "0".into(),
            ],
        ));
    }
    if wants(EncoderMode::QuickSync, "h264_qsv") {
        chain.push((
            "QSV",
            vec![
                "-c:v".into(), "h264_qsv".into(),
                "-profile:v".into(), "high".into(),
                "-level".into(), "4.1".into(),
                "-global_quality".into(), q.clone(),
            ],
        ));
    }
    if wants(EncoderMode::Amf, "h264_amf") {
        chain.push((
            "AMF",
            vec![
                "-c:v".into(), "h264_amf".into(),
                "-quality".into(), "balanced".into(),
                "-profile:v".into(), "high".into(),
                "-level".into(), "4.1".into(),
                "-qp_i".into(), q.clone(),
                "-qp_p".into(), q.clone(),
            ],
        ));
    }
    if wants(EncoderMode::VideoToolbox, "h264_videotoolbox") {
        chain.push((
            "VideoToolbox",
            vec![
                "-c:v".into(), "h264_videotoolbox".into(),
                "-profile:v".into(), "high".into(),
                "-level".into(), "4.1".into(),
                "-b:v".into(), "6M".into(),
            ],
        ));
    }
    if wants(EncoderMode::Vaapi, "h264_vaapi") {
        chain.push((
            "VAAPI",
            vec![
                "-c:v".into(), "h264_vaapi".into(),
                "-profile:v".into(), "high".into(),
                "-level".into(), "4.1".into(),
                "-qp".into(), q.clone(),
            ],
        ));
    }
    if settings.encoder == EncoderMode::HardwareAuto && avail.iter().any(|e| e == "h264_mf") {
        chain.push((
            "MediaFoundation",
            vec![
                "-c:v".into(), "h264_mf".into(),
                "-b:v".into(), "6M".into(),
            ],
        ));
    }

    chain.push((
        "CPU x264",
        vec![
            "-c:v".into(), "libx264".into(),
            "-preset".into(), settings.preset.x264_name().into(),
            "-crf".into(), q,
            "-profile:v".into(), "high".into(),
            "-level:v".into(), "4.1".into(),
            "-pix_fmt".into(), "yuv420p".into(),
        ],
    ));
    chain
}

pub fn pipeline_preview(pair: Option<&FfmpegPair>, settings: &ConversionSettings) -> (String, String) {
    let threads = settings
        .cpu_threads
        .ffmpeg_threads()
        .map(|t| format!("{} threads", t))
        .unwrap_or_else(|| "all cores".to_string());
    let primary = match settings.encoder {
        EncoderMode::HardwareAuto => {
            if let Some(p) = pair {
                if let Some(first) = p.hw_encoders.first() {
                    format!("{} · CQ {} · {}", first, settings.quality, threads)
                } else {
                    format!("libx264 · {} · CRF {} · {}", settings.preset.x264_name(), settings.quality, threads)
                }
            } else {
                format!("Auto GPU -> CPU x264 · CQ {} · {}", settings.quality, threads)
            }
        }
        EncoderMode::CpuX264 => format!(
            "libx264 · {} · CRF {} · {}",
            settings.preset.x264_name(),
            settings.quality,
            threads
        ),
        other => format!("{} -> CPU fallback · CQ {} · {}", other.label(), settings.quality, threads),
    };
    let hdr = if settings.tonemap_hdr {
        "Hable HDR->SDR (BT.709)"
    } else {
        "Direct SDR / Passthrough"
    };
    let hwdec = if settings.hw_decode { " · hwaccel" } else { "" };
    let scale = if settings.scale_mode == ScaleMode::Always1080p {
        "Always 1080p (Lanczos)"
    } else {
        "Max 1080p (Lanczos)"
    };
    (primary, format!("{} · {}{}", scale, hdr, hwdec))
}

pub fn run_batch(
    pair: FfmpegPair,
    items: Vec<(usize, QueueItem)>,
    settings: ConversionSettings,
    stop: Arc<AtomicBool>,
    tx: Sender<WorkerEvent>,
) {
    let total = items.len();
    let batch_start = Instant::now();
    let mut done_count = 0usize;

    for (idx, item) in items {
        if stop.load(Ordering::Relaxed) {
            break;
        }
        let info = item
            .info
            .clone()
            .or_else(|| probe_media(&pair.ffprobe, &item.path))
            .unwrap_or(MediaInfo {
                fps: 24.0,
                width: 1920,
                height: 1080,
                ..Default::default()
            });
        let out_path = compute_output_path(&item.path, &settings.save_to_dir, settings.plex_layout);
        if out_path.is_file() {
            let _ = tx.send(WorkerEvent::Log(format!(
                "Skipped existing: {}",
                out_path.display()
            )));
            let _ = tx.send(WorkerEvent::ItemFinished {
                index: idx,
                status: QueueStatus::Skipped,
                output_path: Some(out_path),
            });
            done_count += 1;
            continue;
        }

        let created_dir = out_path.parent().map(|p| {
            let existed = p.exists();
            let _ = std::fs::create_dir_all(p);
            (p.to_path_buf(), existed)
        });
        let part_path = out_path.with_extension("mkv.part");
        let (vf, burned_sub) = build_video_filter(&item, &info, &settings);
        if settings.subtitle_mode == SubtitleMode::BurnIn && !burned_sub {
            let _ = tx.send(WorkerEvent::Log(format!(
                "No text subtitle found to burn into {} — stripping subtitle tracks.",
                item.file_name()
            )));
        }
        let attempts = encoder_chain(&pair, &settings);
        let mut final_status = QueueStatus::Error("All encoder attempts failed".to_string());

        for (pipe_name, venc_args) in attempts {
            if stop.load(Ordering::Relaxed) {
                final_status = QueueStatus::Stopped;
                break;
            }
            let _ = std::fs::remove_file(&part_path);
            let _ = tx.send(WorkerEvent::ItemStarted {
                index: idx,
                pipeline: pipe_name.to_string(),
            });
            let _ = tx.send(WorkerEvent::Log(format!(
                "[{}] Starting {} -> {}",
                pipe_name,
                item.file_name(),
                out_path.display()
            )));

            let mut cmd = Command::new(&pair.ffmpeg);
            cmd.args([
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-progress",
                "pipe:1",
                "-nostats",
            ]);
            if settings.hw_decode {
                cmd.args(["-hwaccel", "auto"]);
            }
            if let Some(t) = settings.cpu_threads.ffmpeg_threads() {
                cmd.args(["-threads", &t.to_string()]);
            }
            cmd.arg("-i").arg(&item.path);

            // External subtitles when keeping soft subs
            let ext_subs = if settings.subtitle_mode == SubtitleMode::KeepExternal {
                item.external_subs.clone()
            } else {
                Vec::new()
            };
            for sub in &ext_subs {
                cmd.arg("-i").arg(&sub.path);
            }

            // Video mapping & filter
            cmd.args(["-map", "0:v:0", "-vf", &vf]);
            cmd.args(&venc_args);

            // Audio mapping
            let acodec = settings.audio_format.ffmpeg_codec();
            let ab = settings.audio_bitrate.kbps_str(settings.audio_format);
            if info.audio_streams.is_empty() {
                cmd.args(["-map", "0:a?", "-c:a", "copy"]);
            } else {
                let mut out_a = 0usize;
                for a in &info.audio_streams {
                    let mode = settings
                        .track_mode_overrides
                        .get(&a.audio_index)
                        .copied()
                        .unwrap_or(settings.audio_mode);
                    let src_spec = format!("0:a:{}", a.audio_index);
                    match mode {
                        AudioMode::KeepOriginal => {
                            cmd.args(["-map", &src_spec]);
                            cmd.args([format!("-c:a:{}", out_a), "copy".to_string()]);
                            out_a += 1;
                        }
                        AudioMode::Convert => {
                            cmd.args(["-map", &src_spec]);
                            cmd.args([
                                format!("-c:a:{}", out_a),
                                acodec.to_string(),
                                format!("-b:a:{}", out_a),
                                ab.to_string(),
                            ]);
                            let (af_opt, force_ch) = build_audio_filter(&settings, a.channels);
                            if let Some(af) = af_opt {
                                cmd.args([format!("-filter:a:{}", out_a), af]);
                            }
                            if let Some(ch) = force_ch {
                                cmd.args([format!("-ac:a:{}", out_a), ch.to_string()]);
                            }
                            out_a += 1;
                        }
                        AudioMode::ConvertAndKeep => {
                            cmd.args(["-map", &src_spec]);
                            cmd.args([
                                format!("-c:a:{}", out_a),
                                acodec.to_string(),
                                format!("-b:a:{}", out_a),
                                ab.to_string(),
                            ]);
                            let (af_opt, force_ch) = build_audio_filter(&settings, a.channels);
                            if let Some(af) = af_opt {
                                cmd.args([format!("-filter:a:{}", out_a), af]);
                            }
                            if let Some(ch) = force_ch {
                                cmd.args([format!("-ac:a:{}", out_a), ch.to_string()]);
                            }
                            out_a += 1;
                            cmd.args(["-map", &src_spec]);
                            cmd.args([format!("-c:a:{}", out_a), "copy".to_string()]);
                            out_a += 1;
                        }
                    }
                }
            }

            // Subtitles mapping
            if settings.subtitle_mode == SubtitleMode::KeepExternal {
                cmd.args(["-map", "0:s?"]);
                for i in 0..info.subtitle_streams.len() {
                    cmd.args([format!("-c:s:{}", i), "copy".to_string()]);
                }
                for (si, sub) in ext_subs.iter().enumerate() {
                    let out_s = info.subtitle_streams.len() + si;
                    let sub_ext = sub
                        .path
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    cmd.args(["-map", &format!("{}:0", si + 1)]);
                    if sub_ext == "vtt" {
                        cmd.args([format!("-c:s:{}", out_s), "srt".to_string()]);
                    } else {
                        cmd.args([format!("-c:s:{}", out_s), "copy".to_string()]);
                    }
                    if !sub.language.is_empty() {
                        cmd.args([
                            format!("-metadata:s:s:{}", out_s),
                            format!("language={}", sub.language),
                        ]);
                    }
                }
            } else {
                cmd.arg("-sn");
            }

            cmd.args(["-f", "matroska"]).arg(&part_path);
            cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
            configure_cmd_prio(&mut cmd, settings.low_priority);

            let mut child = match cmd.spawn() {
                Ok(c) => c,
                Err(e) => {
                    let _ = tx.send(WorkerEvent::Log(format!("[{}] Spawn failed: {}", pipe_name, e)));
                    continue;
                }
            };

            // Drain stderr concurrently on a helper thread so FFmpeg can never
            // deadlock on a full OS pipe buffer when emitting warnings/errors.
            let stderr_handle = child.stderr.take().map(|stderr| {
                std::thread::spawn(move || {
                    let mut tail = std::collections::VecDeque::with_capacity(8);
                    let reader = BufReader::new(stderr);
                    for line in reader.lines().map_while(Result::ok) {
                        let trimmed = line.trim();
                        if !trimmed.is_empty() {
                            if tail.len() >= 6 {
                                tail.pop_front();
                            }
                            tail.push_back(trimmed.to_string());
                        }
                    }
                    tail.into_iter().collect::<Vec<_>>().join(" | ")
                })
            });

            let item_start = Instant::now();
            let mut cur_speed = String::from("--");
            if let Some(stdout) = child.stdout.take() {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if stop.load(Ordering::Relaxed) {
                        let _ = child.kill();
                        break;
                    }
                    if let Some(v) = line.strip_prefix("speed=") {
                        cur_speed = v.trim().to_string();
                    } else if let Some(v) = line.strip_prefix("out_time_us=") {
                        if let Ok(us) = v.trim().parse::<f64>() {
                            if info.duration_secs > 0.0 {
                                let pct = ((us / 1_000_000.0) / info.duration_secs * 100.0)
                                    .clamp(0.0, 99.9) as f32;
                                let elapsed = item_start.elapsed().as_secs_f64().max(0.2);
                                let eta = if pct > 1.0 {
                                    elapsed * (100.0 - pct as f64) / pct as f64
                                } else {
                                    0.0
                                };
                                let _ = tx.send(WorkerEvent::ItemProgress {
                                    index: idx,
                                    pct,
                                    speed: cur_speed.clone(),
                                    eta_secs: eta,
                                    pipeline: pipe_name.to_string(),
                                });
                            }
                        }
                    }
                }
            }

            let wait_res = child.wait();
            let stderr_tail = stderr_handle
                .and_then(|h| h.join().ok())
                .unwrap_or_default();
            if stop.load(Ordering::Relaxed) {
                final_status = QueueStatus::Stopped;
                break;
            }
            match wait_res {
                Ok(st) if st.success() && part_path.is_file() => {
                    if let Err(e) = std::fs::rename(&part_path, &out_path) {
                        final_status = QueueStatus::Error(format!("Move failed: {}", e));
                    } else {
                        final_status = QueueStatus::Done;
                        done_count += 1;
                        let _ = tx.send(WorkerEvent::Log(format!(
                            "[{}] Finished {}",
                            pipe_name,
                            out_path.display()
                        )));
                    }
                    break;
                }
                Ok(_) => {
                    let detail = if stderr_tail.is_empty() {
                        format!("{} failed", pipe_name)
                    } else {
                        format!("{} failed: {}", pipe_name, stderr_tail)
                    };
                    let _ = tx.send(WorkerEvent::Log(format!(
                        "[{}] {} — trying next fallback...",
                        pipe_name, detail
                    )));
                    final_status = QueueStatus::Error(detail);
                }
                Err(e) => {
                    final_status = QueueStatus::Error(e.to_string());
                }
            }
        }

        if final_status != QueueStatus::Done && final_status != QueueStatus::Skipped {
            let _ = std::fs::remove_file(&part_path);
            if let Some((dir, existed)) = created_dir {
                if !existed {
                    let _ = std::fs::remove_dir(&dir);
                }
            }
        }

        let _ = tx.send(WorkerEvent::ItemFinished {
            index: idx,
            status: final_status,
            output_path: Some(out_path),
        });
    }

    let _ = tx.send(WorkerEvent::BatchFinished {
        done: done_count,
        total,
        stopped: stop.load(Ordering::Relaxed),
        elapsed_secs: batch_start.elapsed().as_secs_f64(),
    });
}
