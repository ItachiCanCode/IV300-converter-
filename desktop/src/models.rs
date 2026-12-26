use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

pub const APP_NAME: &str = "IV300 Studio";
pub const APP_VERSION: &str = "2.5.0";

pub const VIDEO_EXTENSIONS: &[&str] = &[
    "mkv", "mp4", "avi", "mov", "m2ts", "ts", "webm", "wmv", "flv", "m4v",
];

pub const SUBTITLE_EXTENSIONS: &[&str] = &["srt", "ass", "ssa", "vtt"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum AppTheme {
    #[default]
    Glass,
    Slate,
    Dark,
    Light,
}

impl AppTheme {
    pub fn label(self) -> &'static str {
        match self {
            Self::Glass => "Liquid Glass",
            Self::Slate => "Cinema Slate",
            Self::Dark => "Pure OLED Dark",
            Self::Light => "Daylight",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum StudioTab {
    #[default]
    Queue,
    Video,
    Performance,
    Audio,
    Subtitles,
    Output,
}

impl StudioTab {
    pub const ALL: [StudioTab; 6] = [
        StudioTab::Queue,
        StudioTab::Video,
        StudioTab::Performance,
        StudioTab::Audio,
        StudioTab::Subtitles,
        StudioTab::Output,
    ];

    pub fn title(self) -> &'static str {
        match self {
            Self::Queue => "Queue",
            Self::Video => "Video",
            Self::Performance => "PC Perf",
            Self::Audio => "Audio",
            Self::Subtitles => "Subtitles",
            Self::Output => "Output",
        }
    }

    pub fn page_title(self) -> &'static str {
        match self {
            Self::Queue => "Conversion Queue",
            Self::Video => "Video Encoding",
            Self::Performance => "Desktop CPU & GPU Performance",
            Self::Audio => "Audio & Surround",
            Self::Subtitles => "Subtitles",
            Self::Output => "Output & Library",
        }
    }

    pub fn subtitle(self) -> &'static str {
        match self {
            Self::Queue => "Add movies or folders to convert for HT-IV300 USB playback.",
            Self::Video => "H.264 High@L4.1 encoding tuned for smooth hardware playback.",
            Self::Performance => "Tune desktop GPU backend, CPU thread cap, hardware decode, and priority.",
            Self::Audio => "Surround 5.1 AC-3, E-AC-3, and DTS output with stereo upmix.",
            Self::Subtitles => "Soft-mux embedded and sidecar subtitles or burn in a track.",
            Self::Output => "Choose destination folders and media library naming.",
        }
    }

    pub fn key_hint(self) -> &'static str {
        match self {
            Self::Queue => "1",
            Self::Video => "2",
            Self::Performance => "3",
            Self::Audio => "4",
            Self::Subtitles => "5",
            Self::Output => "6",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EncoderMode {
    #[default]
    HardwareAuto,
    Nvenc,
    QuickSync,
    Amf,
    VideoToolbox,
    Vaapi,
    CpuX264,
}

impl EncoderMode {
    pub const ALL: [EncoderMode; 7] = [
        Self::HardwareAuto,
        Self::Nvenc,
        Self::QuickSync,
        Self::Amf,
        Self::VideoToolbox,
        Self::Vaapi,
        Self::CpuX264,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::HardwareAuto => "Auto (Best GPU)",
            Self::Nvenc => "NVENC (Discrete)",
            Self::QuickSync => "QuickSync (iGPU)",
            Self::Amf => "AMF (GPU)",
            Self::VideoToolbox => "VideoToolbox",
            Self::Vaapi => "VAAPI (Linux)",
            Self::CpuX264 => "CPU x264",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum CpuThreadLimit {
    #[default]
    Auto,
    ThreeQuarter,
    Half,
    Four,
}

impl CpuThreadLimit {
    pub const ALL: [CpuThreadLimit; 4] = [
        Self::Auto,
        Self::ThreeQuarter,
        Self::Half,
        Self::Four,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::Auto => "All Cores",
            Self::ThreeQuarter => "75% Cores",
            Self::Half => "50% (Quiet)",
            Self::Four => "4 Threads",
        }
    }

    pub fn ffmpeg_threads(self) -> Option<usize> {
        let cores = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4);
        match self {
            Self::Auto => None,
            Self::ThreeQuarter => Some(((cores * 3) / 4).max(1)),
            Self::Half => Some((cores / 2).max(1)),
            Self::Four => Some(4.min(cores).max(1)),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum SpeedPreset {
    UltraFast,
    Fast,
    #[default]
    Balanced,
    Quality,
    Archive,
}

impl SpeedPreset {
    pub const ALL: [SpeedPreset; 5] = [
        Self::UltraFast,
        Self::Fast,
        Self::Balanced,
        Self::Quality,
        Self::Archive,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::UltraFast => "UltraFast",
            Self::Fast => "Fast",
            Self::Balanced => "Balanced",
            Self::Quality => "Quality",
            Self::Archive => "Archive",
        }
    }

    pub fn x264_name(self) -> &'static str {
        match self {
            Self::UltraFast => "superfast",
            Self::Fast => "veryfast",
            Self::Balanced => "medium",
            Self::Quality => "slow",
            Self::Archive => "slower",
        }
    }

    pub fn nvenc_name(self) -> &'static str {
        match self {
            Self::UltraFast => "p1",
            Self::Fast => "p2",
            Self::Balanced => "p4",
            Self::Quality => "p6",
            Self::Archive => "p7",
        }
    }

    pub fn factor(self) -> f64 {
        match self {
            Self::UltraFast => 1.25,
            Self::Fast => 1.12,
            Self::Balanced => 1.0,
            Self::Quality => 0.94,
            Self::Archive => 0.88,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum ScaleMode {
    #[default]
    Max1080p,
    Always1080p,
}

impl ScaleMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Max1080p => "Max 1080p",
            Self::Always1080p => "Always 1080p",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum TargetFps {
    #[default]
    Source,
    Fps30,
    Fps60,
}

impl TargetFps {
    pub const ALL: [TargetFps; 3] = [Self::Source, Self::Fps30, Self::Fps60];

    pub fn label(self) -> &'static str {
        match self {
            Self::Source => "Match Source",
            Self::Fps30 => "30 FPS Cap",
            Self::Fps60 => "60 FPS Cap",
        }
    }

    pub fn cap_value(self) -> Option<u32> {
        match self {
            Self::Source => None,
            Self::Fps30 => Some(30),
            Self::Fps60 => Some(60),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QueueFilter {
    #[default]
    All,
    Queued,
    Done,
    Failed,
}

impl QueueFilter {
    pub const ALL: [QueueFilter; 4] = [Self::All, Self::Queued, Self::Done, Self::Failed];

    pub fn label(self) -> &'static str {
        match self {
            Self::All => "All",
            Self::Queued => "Queued",
            Self::Done => "Done",
            Self::Failed => "Issues",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum AudioMode {
    KeepOriginal,
    #[default]
    Convert,
    ConvertAndKeep,
}

impl AudioMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::KeepOriginal => "Keep Original",
            Self::Convert => "Convert",
            Self::ConvertAndKeep => "Keep Both",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum AudioFormat {
    #[default]
    Ac3,
    Eac3,
    Dts,
}

impl AudioFormat {
    pub fn label(self) -> &'static str {
        match self {
            Self::Ac3 => "AC-3 5.1",
            Self::Eac3 => "E-AC-3 (DD+)",
            Self::Dts => "DTS 5.1",
        }
    }

    pub fn ffmpeg_codec(self) -> &'static str {
        match self {
            Self::Ac3 => "ac3",
            Self::Eac3 => "eac3",
            Self::Dts => "dca",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum AudioBitrate {
    #[default]
    Standard,
    Maximum,
}

impl AudioBitrate {
    pub fn label(self) -> &'static str {
        match self {
            Self::Standard => "Standard",
            Self::Maximum => "Maximum",
        }
    }

    pub fn bps(self, format: AudioFormat) -> f64 {
        match (format, self) {
            (AudioFormat::Dts, Self::Maximum) => 1_509_000.0,
            (AudioFormat::Dts, Self::Standard) => 768_000.0,
            (AudioFormat::Eac3, Self::Maximum) => 640_000.0,
            (AudioFormat::Eac3, Self::Standard) => 384_000.0,
            (AudioFormat::Ac3, Self::Maximum) => 640_000.0,
            (AudioFormat::Ac3, Self::Standard) => 448_000.0,
        }
    }

    pub fn kbps_str(self, format: AudioFormat) -> &'static str {
        match (format, self) {
            (AudioFormat::Dts, Self::Maximum) => "1509k",
            (AudioFormat::Dts, Self::Standard) => "768k",
            (AudioFormat::Eac3, Self::Maximum) => "640k",
            (AudioFormat::Eac3, Self::Standard) => "384k",
            (AudioFormat::Ac3, Self::Maximum) => "640k",
            (AudioFormat::Ac3, Self::Standard) => "448k",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum SubtitleMode {
    #[default]
    KeepExternal,
    BurnIn,
}

impl SubtitleMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::KeepExternal => "Keep + External",
            Self::BurnIn => "Burn In",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum UpmixMode {
    #[default]
    Off,
    Cinema51,
    AmbientWide,
}

impl UpmixMode {
    pub const ALL: [UpmixMode; 3] = [Self::Off, Self::Cinema51, Self::AmbientWide];

    pub fn label(self) -> &'static str {
        match self {
            Self::Off => "Off",
            Self::Cinema51 => "Cinema 5.1",
            Self::AmbientWide => "Ambient Wide",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum DialogueBoost {
    #[default]
    Off,
    Medium,
    High,
}

impl DialogueBoost {
    pub const ALL: [DialogueBoost; 3] = [Self::Off, Self::Medium, Self::High];

    pub fn label(self) -> &'static str {
        match self {
            Self::Off => "Off",
            Self::Medium => "+3 dB",
            Self::High => "+6 dB",
        }
    }

    pub fn gain_db(self) -> Option<u32> {
        match self {
            Self::Off => None,
            Self::Medium => Some(3),
            Self::High => Some(6),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ConversionSettings {
    pub encoder: EncoderMode,
    pub preset: SpeedPreset,
    pub quality: i32,
    pub scale_mode: ScaleMode,
    pub target_fps: TargetFps,
    pub tonemap_hdr: bool,
    pub deinterlace: bool,
    pub sharpen: bool,

    // Desktop-specific PC CPU/GPU & tray behavior
    pub cpu_threads: CpuThreadLimit,
    pub hw_decode: bool,
    pub low_priority: bool,
    pub minimize_to_tray: bool,
    pub tray_only_when_converting: bool,

    pub audio_mode: AudioMode,
    pub audio_format: AudioFormat,
    pub audio_bitrate: AudioBitrate,
    pub upmix_stereo: bool,
    pub downmix_stereo: bool,
    pub upmix_mode: UpmixMode,
    pub dialogue_boost: DialogueBoost,
    pub night_mode: bool,
    pub bass_boost: bool,
    pub audio_delay_ms: i32,
    pub track_mode_overrides: BTreeMap<usize, AudioMode>,

    pub subtitle_mode: SubtitleMode,
    pub burn_source: String,

    pub save_to_dir: String,
    pub plex_layout: bool,

    pub theme: AppTheme,
    pub accent_index: u8,
    pub reduce_motion: bool,
    pub auto_check_updates: bool,
    pub glass_opacity: f32,
    pub specular_intensity: f32,
}

impl Default for ConversionSettings {
    fn default() -> Self {
        Self {
            encoder: EncoderMode::HardwareAuto,
            preset: SpeedPreset::Balanced,
            quality: 20,
            scale_mode: ScaleMode::Max1080p,
            target_fps: TargetFps::Source,
            tonemap_hdr: true,
            deinterlace: false,
            sharpen: false,
            cpu_threads: CpuThreadLimit::Auto,
            hw_decode: true,
            low_priority: false,
            minimize_to_tray: false,
            tray_only_when_converting: true,
            audio_mode: AudioMode::Convert,
            audio_format: AudioFormat::Ac3,
            audio_bitrate: AudioBitrate::Standard,
            upmix_stereo: false,
            downmix_stereo: false,
            upmix_mode: UpmixMode::Off,
            dialogue_boost: DialogueBoost::Off,
            night_mode: false,
            bass_boost: false,
            audio_delay_ms: 0,
            track_mode_overrides: BTreeMap::new(),
            subtitle_mode: SubtitleMode::KeepExternal,
            burn_source: "auto".to_string(),
            save_to_dir: String::new(),
            plex_layout: true,
            theme: AppTheme::Glass,
            accent_index: 0,
            reduce_motion: false,
            auto_check_updates: false,
            glass_opacity: 0.42,
            specular_intensity: 0.82,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QueueSort {
    #[default]
    Added,
    Name,
    Size,
    Status,
}

impl QueueSort {
    pub const ALL: [QueueSort; 4] = [Self::Added, Self::Name, Self::Size, Self::Status];

    pub fn label(self) -> &'static str {
        match self {
            Self::Added => "Added",
            Self::Name => "Name",
            Self::Size => "Size",
            Self::Status => "Status",
        }
    }
}

impl ConversionSettings {
    pub fn quality_label(q: i32) -> &'static str {
        if q <= 16 {
            "Near-Lossless"
        } else if q <= 20 {
            "Transparent"
        } else if q <= 24 {
            "Balanced"
        } else {
            "Compact"
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct AudioStreamInfo {
    pub audio_index: usize,
    pub codec_name: String,
    pub channels: u32,
    pub language: String,
    pub title: String,
}

#[derive(Debug, Clone, Default)]
pub struct SubtitleStreamInfo {
    pub sub_index: usize,
    pub codec_name: String,
    pub language: String,
    pub title: String,
    pub is_image_based: bool,
}

impl SubtitleStreamInfo {
    pub fn display_label(&self) -> String {
        let mut parts = vec![format!("#{} {}", self.sub_index + 1, self.codec_name.to_uppercase())];
        if !self.language.is_empty() {
            parts.push(self.language.to_uppercase());
        }
        if !self.title.is_empty() {
            parts.push(self.title.clone());
        }
        if self.is_image_based {
            parts.push("IMAGE".to_string());
        }
        parts.join(" · ")
    }
}

#[derive(Debug, Clone)]
pub struct ExternalSubtitleInfo {
    pub path: PathBuf,
    pub language: String,
}

impl ExternalSubtitleInfo {
    pub fn display_label(&self) -> String {
        let name = self
            .path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("subtitle");
        if self.language.is_empty() {
            name.to_string()
        } else {
            format!("{} ({})", name, self.language.to_uppercase())
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct MediaInfo {
    pub duration_secs: f64,
    pub video_codec: String,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub is_hdr: bool,
    pub audio_streams: Vec<AudioStreamInfo>,
    pub subtitle_streams: Vec<SubtitleStreamInfo>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QueueStatus {
    Queued,
    Converting,
    Done,
    Skipped,
    Stopped,
    Error(String),
}

impl QueueStatus {
    pub fn label(&self, progress_pct: f32) -> String {
        match self {
            Self::Queued => "Queued".to_string(),
            Self::Converting => format!("{:.1}%", progress_pct),
            Self::Done => "Done".to_string(),
            Self::Skipped => "Skipped".to_string(),
            Self::Stopped => "Stopped".to_string(),
            Self::Error(_) => "Error".to_string(),
        }
    }

    pub fn is_failed_or_stopped(&self) -> bool {
        matches!(self, Self::Error(_) | Self::Stopped)
    }

    pub fn is_completed(&self) -> bool {
        matches!(self, Self::Done | Self::Skipped)
    }
}

#[derive(Debug, Clone)]
pub struct QueueItem {
    pub path: PathBuf,
    pub status: QueueStatus,
    pub progress_pct: f32,
    pub speed: String,
    pub pipeline: String,
    pub output_path: Option<PathBuf>,
    pub info: Option<MediaInfo>,
    pub external_subs: Vec<ExternalSubtitleInfo>,
}

impl QueueItem {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            status: QueueStatus::Queued,
            progress_pct: 0.0,
            speed: String::new(),
            pipeline: String::new(),
            output_path: None,
            info: None,
            external_subs: Vec::new(),
        }
    }

    pub fn file_name(&self) -> String {
        self.path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("video")
            .to_string()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueueExportPayload {
    #[serde(rename = "schemaVersion")]
    pub schema_version: u32,
    #[serde(rename = "appVersion")]
    pub app_version: String,
    pub settings: ConversionSettings,
    pub items: Vec<String>,
}

pub fn load_prefs() -> ConversionSettings {
    if let Some(dirs) = directories::ProjectDirs::from("com", "iv300", "IV300 Converter") {
        let p = dirs.config_dir().join("settings.json");
        if let Ok(raw) = std::fs::read_to_string(p) {
            if let Ok(cfg) = serde_json::from_str::<ConversionSettings>(&raw) {
                return cfg;
            }
        }
    }
    ConversionSettings::default()
}

pub fn save_prefs(settings: &ConversionSettings) {
    if let Some(dirs) = directories::ProjectDirs::from("com", "iv300", "IV300 Converter") {
        let dir = dirs.config_dir();
        let _ = std::fs::create_dir_all(dir);
        let p = dir.join("settings.json");
        if let Ok(raw) = serde_json::to_string_pretty(settings) {
            let _ = std::fs::write(p, raw);
        }
    }
}
