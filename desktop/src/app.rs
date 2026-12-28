use crate::ffmpeg::{self, FfmpegPair, WorkerEvent};
use crate::models::{
    load_prefs, save_prefs, AppTheme, AudioBitrate, AudioFormat, AudioMode, ConversionSettings,
    CpuThreadLimit, DialogueBoost, EncoderMode, QueueExportPayload, QueueFilter, QueueItem,
    QueueSort, QueueStatus, ScaleMode, SpeedPreset, StudioTab, SubtitleMode, TargetFps, UpmixMode,
    APP_NAME, APP_VERSION,
};
use crate::plex::{compute_output_path, estimate_output_size_bytes, format_byte_size, format_eta};
use crate::tray::{SystemTray, TrayAction};
use crate::updater::{self, UpdateState};
use eframe::egui::{self, Color32, Margin, RichText, Rounding, Stroke, Vec2};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

struct ThemeColors {
    canvas: Color32,
    rail: Color32,
    surface: Color32,
    raised: Color32,
    seg_track: Color32,
    border: Color32,
    border_strong: Color32,
    text_primary: Color32,
    text_secondary: Color32,
    text_muted: Color32,
    accent: Color32,
    accent_fg: Color32,
    ok: Color32,
    warn: Color32,
    danger: Color32,
}

impl ThemeColors {
    fn from_settings(s: &ConversionSettings) -> Self {
        let mut colors = match s.theme {
            AppTheme::Glass | AppTheme::Slate => {
                // Exact 1:1 obsidian HT-IV300 desktop tokens matching website preview & Android colors.xml
                let border_a = if s.theme == AppTheme::Glass {
                    (24.0 + s.specular_intensity.clamp(0.0, 1.0) * 18.0) as u8
                } else {
                    26
                };
                let surface_a = if s.theme == AppTheme::Glass { 248 } else { 255 };
                Self {
                    canvas: Color32::BLACK,
                    rail: Color32::from_rgb(7, 9, 14), // #07090E
                    surface: Color32::from_rgba_unmultiplied(7, 9, 13, surface_a), // #07090D
                    raised: Color32::from_rgb(15, 20, 29), // #0F141D
                    seg_track: Color32::from_rgb(12, 16, 24), // #0C1018
                    border: Color32::from_rgba_unmultiplied(255, 255, 255, border_a), // ~white/10
                    border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 52), // ~white/20
                    text_primary: Color32::from_rgb(242, 245, 248), // #F2F5F8
                    text_secondary: Color32::from_rgb(212, 220, 230), // #D4DCE6
                    text_muted: Color32::from_rgb(154, 163, 174), // #9AA3AE
                    accent: Color32::WHITE,
                    accent_fg: Color32::from_rgb(4, 5, 7),
                    ok: Color32::from_rgb(52, 211, 153),
                    warn: Color32::from_rgb(255, 176, 0),
                    danger: Color32::from_rgb(239, 68, 68),
                }
            }
            AppTheme::Dark => Self {
                canvas: Color32::BLACK,
                rail: Color32::from_rgb(4, 6, 10),
                surface: Color32::from_rgb(8, 10, 15),
                raised: Color32::from_rgb(16, 20, 28),
                seg_track: Color32::from_rgb(11, 14, 20),
                border: Color32::from_rgba_unmultiplied(255, 255, 255, 34),
                border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 60),
                text_primary: Color32::from_rgb(242, 245, 248),
                text_secondary: Color32::from_rgb(212, 220, 230),
                text_muted: Color32::from_rgb(148, 163, 184),
                accent: Color32::WHITE,
                accent_fg: Color32::from_rgb(4, 5, 7),
                ok: Color32::from_rgb(52, 211, 153),
                warn: Color32::from_rgb(255, 176, 0),
                danger: Color32::from_rgb(239, 68, 68),
            },
            AppTheme::Light => Self {
                canvas: Color32::from_rgb(244, 246, 250),
                rail: Color32::WHITE,
                surface: Color32::WHITE,
                raised: Color32::from_rgb(235, 239, 245),
                seg_track: Color32::from_rgb(229, 234, 242),
                border: Color32::from_rgba_unmultiplied(15, 23, 42, 28),
                border_strong: Color32::from_rgba_unmultiplied(15, 23, 42, 56),
                text_primary: Color32::from_rgb(15, 23, 42),
                text_secondary: Color32::from_rgb(51, 65, 85),
                text_muted: Color32::from_rgb(100, 116, 139),
                accent: Color32::from_rgb(15, 23, 42),
                accent_fg: Color32::WHITE,
                ok: Color32::from_rgb(5, 150, 105),
                warn: Color32::from_rgb(217, 119, 6),
                danger: Color32::from_rgb(220, 38, 38),
            },
        };
        if s.accent_index > 0 {
            let light = s.theme == AppTheme::Light;
            colors.accent = match s.accent_index {
                1 => {
                    if light {
                        Color32::from_rgb(109, 40, 217)
                    } else {
                        Color32::from_rgb(167, 139, 250)
                    }
                }
                2 => {
                    if light {
                        Color32::from_rgb(4, 120, 87)
                    } else {
                        Color32::from_rgb(52, 211, 153)
                    }
                }
                _ => {
                    if light {
                        Color32::from_rgb(180, 83, 9)
                    } else {
                        Color32::from_rgb(255, 176, 0)
                    }
                }
            };
            colors.accent_fg = if !light {
                Color32::from_rgb(6, 9, 14)
            } else {
                Color32::WHITE
            };
        }
        colors
    }
}

pub struct Iv300App {
    settings: ConversionSettings,
    active_tab: StudioTab,
    queue: Vec<QueueItem>,
    selected_idx: Option<usize>,

    ffmpeg: Option<FfmpegPair>,
    is_running: bool,
    stop_flag: Arc<AtomicBool>,
    tx: Sender<WorkerEvent>,
    rx: Receiver<WorkerEvent>,

    current_pct: f32,
    overall_pct: f32,
    current_speed: String,
    current_pipeline: String,
    eta_str: String,
    status_line: String,

    show_log: bool,
    show_settings: bool,
    show_ffmpeg_help: bool,
    toast: Option<(String, f64)>,
    logs: VecDeque<String>,

    app_icon_tex: Option<egui::TextureHandle>,
    tray: Option<SystemTray>,
    hidden_to_tray: bool,
    allow_quit: bool,

    // V2.5 queue search/filter, sort, undo delete, updater, command palette & motion state
    queue_search: String,
    queue_filter: QueueFilter,
    queue_sort: QueueSort,
    last_removed: Option<(usize, QueueItem)>,
    last_tab: StudioTab,
    tab_switch_time: f64,
    show_whats_new: bool,
    show_command_palette: bool,
    palette_query: String,
    update_state: UpdateState,
    update_banner_dismissed: bool,
    update_rx: Option<Receiver<UpdateState>>,
}

impl Iv300App {
    pub fn new(
        cc: &eframe::CreationContext<'_>,
        icon_rgba: Option<(Vec<u8>, u32, u32)>,
    ) -> Self {
        let (tx, rx) = mpsc::channel();
        let settings = load_prefs();

        let mut logs = VecDeque::with_capacity(200);
        logs.push_back(format!("{} v{} native Rust engine initialized.", APP_NAME, APP_VERSION));

        let tx_detect = tx.clone();
        let ctx_detect = cc.egui_ctx.clone();
        thread::spawn(move || {
            let found = ffmpeg::find_ffmpeg();
            let _ = tx_detect.send(WorkerEvent::FfmpegDetected(found));
            ctx_detect.request_repaint();
        });

        let mut visuals = egui::Visuals::dark();
        visuals.window_rounding = Rounding::same(16.0);
        cc.egui_ctx.set_visuals(visuals);

        let (app_icon_tex, tray) = match icon_rgba {
            Some((rgba, w, h)) => {
                let color_img = egui::ColorImage::from_rgba_unmultiplied([w as usize, h as usize], &rgba);
                let tex = cc.egui_ctx.load_texture(
                    "iv300_app_icon",
                    color_img,
                    egui::TextureOptions::LINEAR,
                );
                let sys_tray = SystemTray::new(rgba, w, h);
                (Some(tex), sys_tray)
            }
            None => (None, None),
        };

        let mut app = Self {
            settings,
            active_tab: StudioTab::Video,
            queue: Vec::new(),
            selected_idx: None,
            ffmpeg: None,
            is_running: false,
            stop_flag: Arc::new(AtomicBool::new(false)),
            tx,
            rx,
            current_pct: 0.0,
            overall_pct: 0.0,
            current_speed: "--".to_string(),
            current_pipeline: "STANDBY".to_string(),
            eta_str: "--:--".to_string(),
            status_line: "READY FOR QUEUE".to_string(),
            show_log: false,
            show_settings: false,
            show_ffmpeg_help: false,
            toast: None,
            logs,
            app_icon_tex,
            tray,
            hidden_to_tray: false,
            allow_quit: false,
            queue_search: String::new(),
            queue_filter: QueueFilter::All,
            queue_sort: QueueSort::Added,
            last_removed: None,
            last_tab: StudioTab::Queue,
            tab_switch_time: -10.0,
            show_whats_new: false,
            show_command_palette: false,
            palette_query: String::new(),
            update_state: UpdateState::Idle,
            update_banner_dismissed: false,
            update_rx: None,
        };
        if app.settings.auto_check_updates {
            app.start_update_check(&cc.egui_ctx, false);
        }
        app
    }

    fn start_update_check(&mut self, ctx: &egui::Context, announce: bool) {
        if matches!(self.update_state, UpdateState::Checking) {
            return;
        }
        self.update_state = UpdateState::Checking;
        self.update_banner_dismissed = false;
        let (utx, urx) = mpsc::channel();
        self.update_rx = Some(urx);
        let ctx_u = ctx.clone();
        if announce {
            self.show_toast(ctx, "Checking GitHub Releases for updates...");
        }
        thread::spawn(move || {
            let res = updater::check_for_updates_blocking();
            let _ = utx.send(res);
            ctx_u.request_repaint();
        });
    }

    fn copy_diagnostics(&mut self, ctx: &egui::Context) {
        let encs = self
            .ffmpeg
            .as_ref()
            .map(|p| {
                if p.hw_encoders.is_empty() {
                    "CPU x264 only".to_string()
                } else {
                    p.hw_encoders.join(", ")
                }
            })
            .unwrap_or_else(|| "FFmpeg not detected".to_string());
        let summary = format!(
            "{} v{} | OS: {} | Arch: {} | Encoders: {} | Theme: {} | Queue: {} | ReduceMotion: {} | AutoUpdate: {}",
            APP_NAME,
            APP_VERSION,
            std::env::consts::OS,
            std::env::consts::ARCH,
            encs,
            self.settings.theme.label(),
            self.queue.len(),
            self.settings.reduce_motion,
            self.settings.auto_check_updates
        );
        ctx.copy_text(summary);
        self.show_toast(ctx, "Copied local diagnostics summary");
    }

    fn push_log(&mut self, msg: impl Into<String>) {
        if self.logs.len() >= 200 {
            self.logs.pop_front();
        }
        self.logs.push_back(msg.into());
    }

    fn show_toast(&mut self, ctx: &egui::Context, msg: impl Into<String>) {
        self.toast = Some((msg.into(), ctx.input(|i| i.time) + 3.2));
    }

    fn apply_egui_visuals(&self, ctx: &egui::Context, c: &ThemeColors) {
        let mut visuals = if self.settings.theme == AppTheme::Light {
            egui::Visuals::light()
        } else {
            egui::Visuals::dark()
        };
        visuals.panel_fill = c.canvas;
        visuals.window_fill = c.raised;
        visuals.extreme_bg_color = c.seg_track;
        visuals.faint_bg_color = c.raised;
        visuals.window_stroke = Stroke::new(1.0_f32, c.border_strong);
        visuals.window_rounding = Rounding::same(14.0);
        visuals.widgets.noninteractive.bg_fill = c.surface;
        visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0_f32, c.border);
        visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, c.text_secondary);
        visuals.widgets.inactive.rounding = Rounding::same(8.0);
        visuals.widgets.hovered.rounding = Rounding::same(8.0);
        visuals.widgets.active.rounding = Rounding::same(8.0);
        visuals.widgets.inactive.bg_fill = c.seg_track;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, c.border);
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, c.text_primary);
        visuals.widgets.hovered.bg_fill = c.raised;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, c.border_strong);
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, c.text_primary);
        visuals.widgets.active.bg_fill = c.accent.linear_multiply(0.24);
        visuals.widgets.active.bg_stroke = Stroke::new(1.0_f32, c.accent.linear_multiply(0.75));
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, c.text_primary);
        visuals.selection.bg_fill = c.accent;
        visuals.selection.stroke = Stroke::new(1.0_f32, c.accent_fg);
        ctx.set_visuals(visuals);

        let mut style = (*ctx.style()).clone();
        style.spacing.item_spacing = Vec2::new(8.0, 8.0);
        style.spacing.button_padding = Vec2::new(12.0, 6.0);
        style.spacing.interact_size = Vec2::new(36.0, 30.0);
        style.spacing.scroll.bar_width = 6.0;
        ctx.set_style(style);
    }

    fn drain_events(&mut self, ctx: &egui::Context) {
        if let Some(ref rx) = self.update_rx {
            if let Ok(state) = rx.try_recv() {
                match &state {
                    UpdateState::Available(info) => {
                        self.push_log(format!("Update available: {}", info.version));
                    }
                    UpdateState::UpToDate(tag) => {
                        self.push_log(format!("Up to date ({}).", tag));
                    }
                    UpdateState::Error(err) => {
                        self.push_log(format!("Update check failed: {}", err));
                    }
                    _ => {}
                }
                self.update_state = state;
                self.update_rx = None;
                ctx.request_repaint();
            }
        }
        let mut touched = false;
        while let Ok(ev) = self.rx.try_recv() {
            touched = true;
            match ev {
                WorkerEvent::FfmpegDetected(pair) => {
                    if let Some(ref p) = pair {
                        self.push_log(format!("FFmpeg ready: {}", p.ffmpeg.display()));
                    } else {
                        self.push_log("FFmpeg not found yet — install FFmpeg to convert.");
                    }
                    self.ffmpeg = pair;
                }
                WorkerEvent::ProbeDone {
                    path,
                    info,
                    external_subs,
                } => {
                    if let Some(item) = self.queue.iter_mut().find(|it| it.path == path) {
                        item.info = info;
                        item.external_subs = external_subs;
                    }
                }
                WorkerEvent::ItemStarted { index, pipeline } => {
                    let queue_len = self.queue.len();
                    if let Some(item) = self.queue.get_mut(index) {
                        item.status = QueueStatus::Converting;
                        item.progress_pct = 0.0;
                        item.pipeline = pipeline.clone();
                        self.status_line = format!(
                            "FILE {} OF {} · {}",
                            index + 1,
                            queue_len,
                            item.file_name()
                        );
                    }
                    self.current_pipeline = pipeline;
                    self.current_pct = 0.0;
                    self.selected_idx = Some(index);
                }
                WorkerEvent::ItemProgress {
                    index,
                    pct,
                    speed,
                    eta_secs,
                    pipeline,
                } => {
                    if let Some(item) = self.queue.get_mut(index) {
                        item.progress_pct = pct;
                        item.speed = speed.clone();
                        item.pipeline = pipeline.clone();
                    }
                    let total = self.queue.len().max(1) as f32;
                    let completed = self
                        .queue
                        .iter()
                        .filter(|i| i.status.is_completed())
                        .count() as f32;
                    self.current_pct = pct;
                    self.overall_pct = ((completed + pct / 100.0) / total * 100.0).clamp(0.0, 100.0);
                    self.current_speed = speed;
                    self.current_pipeline = pipeline;
                    self.eta_str = format_eta(eta_secs);
                }
                WorkerEvent::ItemFinished {
                    index,
                    status,
                    output_path,
                } => {
                    if let Some(item) = self.queue.get_mut(index) {
                        if status == QueueStatus::Done || status == QueueStatus::Skipped {
                            item.progress_pct = 100.0;
                        }
                        item.status = status;
                        item.output_path = output_path;
                    }
                }
                WorkerEvent::BatchFinished {
                    done,
                    total,
                    stopped,
                    elapsed_secs,
                } => {
                    self.is_running = false;
                    self.current_speed = "--".to_string();
                    self.eta_str = "--:--".to_string();
                    if stopped {
                        self.current_pipeline = "STOPPED".to_string();
                        self.status_line = format!("STOPPED · {}/{} DONE", done, total);
                        self.show_toast(ctx, "Conversion stopped and temp files cleaned up.");
                    } else {
                        self.overall_pct = 100.0;
                        self.current_pct = if done > 0 { 100.0 } else { 0.0 };
                        self.current_pipeline = if done > 0 { "COMPLETE" } else { "STANDBY" }.to_string();
                        self.status_line = format!(
                            "COMPLETE · {}/{} IN {}",
                            done,
                            total,
                            format_eta(elapsed_secs)
                        );
                        self.show_toast(
                            ctx,
                            format!("Finished {}/{} file(s) in {}.", done, total, format_eta(elapsed_secs)),
                        );
                    }
                }
                WorkerEvent::Log(line) => self.push_log(line),
            }
        }
        if touched || self.is_running {
            ctx.request_repaint_after(std::time::Duration::from_millis(60));
        }
    }

    fn add_paths(&mut self, ctx: &egui::Context, paths: Vec<PathBuf>) {
        let mut added = Vec::new();
        for p in paths {
            if !p.is_file() || !ffmpeg::is_video_file(&p) {
                continue;
            }
            if self.queue.iter().any(|it| it.path == p) {
                continue;
            }
            self.queue.push(QueueItem::new(p.clone()));
            added.push(p);
        }
        if self.selected_idx.is_none() && !self.queue.is_empty() {
            self.selected_idx = Some(0);
        }
        if !added.is_empty() {
            self.push_log(format!("Added {} video file(s) to queue.", added.len()));
            self.show_toast(ctx, format!("Added {} video file(s).", added.len()));
            let tx = self.tx.clone();
            let ffprobe = self.ffmpeg.as_ref().map(|f| f.ffprobe.clone());
            let egui_ctx = ctx.clone();
            thread::spawn(move || {
                let probe_bin = ffprobe.or_else(|| ffmpeg::find_ffmpeg().map(|f| f.ffprobe));
                for p in added {
                    let ext_subs = ffmpeg::find_external_subtitles(&p);
                    let info = probe_bin
                        .as_deref()
                        .and_then(|bin| ffmpeg::probe_media(bin, &p));
                    let _ = tx.send(WorkerEvent::ProbeDone {
                        path: p,
                        info,
                        external_subs: ext_subs,
                    });
                    egui_ctx.request_repaint();
                }
            });
        }
    }

    fn pick_files(&mut self, ctx: &egui::Context) {
        if let Some(files) = rfd::FileDialog::new()
            .set_title("Select Video Files — IV300 Studio")
            .add_filter("Video Files", crate::models::VIDEO_EXTENSIONS)
            .pick_files()
        {
            self.add_paths(ctx, files);
        }
    }

    fn pick_folder(&mut self, ctx: &egui::Context) {
        if let Some(dir) = rfd::FileDialog::new()
            .set_title("Select Video Folder — IV300 Studio")
            .pick_folder()
        {
            let found = ffmpeg::scan_folder_videos(&dir);
            self.add_paths(ctx, found);
        }
    }

    fn start_or_stop(&mut self, ctx: &egui::Context) {
        if self.is_running {
            self.stop_flag.store(true, Ordering::Relaxed);
            self.show_toast(ctx, "Stopping conversion safely...");
            return;
        }
        if self.queue.is_empty() {
            self.show_toast(ctx, "Add at least one video file first.");
            return;
        }
        let Some(pair) = self.ffmpeg.clone().or_else(ffmpeg::find_ffmpeg) else {
            self.show_ffmpeg_help = true;
            return;
        };
        self.ffmpeg = Some(pair.clone());

        let work: Vec<(usize, QueueItem)> = self
            .queue
            .iter_mut()
            .enumerate()
            .filter_map(|(i, it)| {
                if it.status.is_completed() {
                    None
                } else {
                    it.status = QueueStatus::Queued;
                    it.progress_pct = 0.0;
                    Some((i, it.clone()))
                }
            })
            .collect();

        if work.is_empty() {
            self.show_toast(ctx, "All queued files are already complete.");
            return;
        }

        self.is_running = true;
        self.stop_flag = Arc::new(AtomicBool::new(false));
        let stop = self.stop_flag.clone();
        let tx = self.tx.clone();
        let settings = self.settings.clone();
        thread::spawn(move || {
            ffmpeg::run_batch(pair, work, settings, stop, tx);
        });
    }

    fn retry_failed(&mut self, ctx: &egui::Context) {
        if self.is_running {
            return;
        }
        let mut count = 0usize;
        for it in &mut self.queue {
            if it.status.is_failed_or_stopped() {
                it.status = QueueStatus::Queued;
                it.progress_pct = 0.0;
                it.speed.clear();
                count += 1;
            }
        }
        if count > 0 {
            self.push_log(format!("Re-queued {} failed/stopped item(s).", count));
            self.show_toast(ctx, format!("Re-queued {} item(s) for retry.", count));
        }
    }

    fn clear_done(&mut self, ctx: &egui::Context) {
        if self.is_running {
            return;
        }
        let before = self.queue.len();
        self.queue.retain(|it| !it.status.is_completed());
        let removed = before.saturating_sub(self.queue.len());
        if self.queue.is_empty() {
            self.selected_idx = None;
            self.overall_pct = 0.0;
            self.current_pct = 0.0;
            self.status_line = "READY FOR QUEUE".to_string();
        } else if self.selected_idx.map(|i| i >= self.queue.len()).unwrap_or(false) {
            self.selected_idx = Some(0);
        }
        if removed > 0 {
            self.show_toast(ctx, format!("Cleared {} completed item(s).", removed));
        }
    }

    fn export_queue_json(&mut self, ctx: &egui::Context) {
        let Some(path) = rfd::FileDialog::new()
            .set_file_name(format!("iv300-queue-v{}.json", APP_VERSION))
            .add_filter("JSON", &["json"])
            .save_file()
        else {
            return;
        };
        let payload = QueueExportPayload {
            schema_version: 1,
            app_version: APP_VERSION.to_string(),
            settings: self.settings.clone(),
            items: self
                .queue
                .iter()
                .map(|i| i.path.to_string_lossy().to_string())
                .collect(),
        };
        match serde_json::to_string_pretty(&payload)
            .map_err(|e| e.to_string())
            .and_then(|s| std::fs::write(&path, s).map_err(|e| e.to_string()))
        {
            Ok(()) => self.show_toast(ctx, "Exported queue & preset JSON."),
            Err(e) => self.show_toast(ctx, format!("Export failed: {}", e)),
        }
    }

    fn import_queue_json(&mut self, ctx: &egui::Context) {
        if self.is_running {
            return;
        }
        let Some(path) = rfd::FileDialog::new()
            .add_filter("JSON", &["json"])
            .pick_file()
        else {
            return;
        };
        let Ok(raw) = std::fs::read_to_string(&path) else {
            self.show_toast(ctx, "Could not read JSON file.");
            return;
        };
        let Ok(payload) = serde_json::from_str::<QueueExportPayload>(&raw) else {
            self.show_toast(ctx, "Invalid queue JSON file.");
            return;
        };
        self.settings = payload.settings;
        save_prefs(&self.settings);
        let paths: Vec<PathBuf> = payload.items.into_iter().map(PathBuf::from).collect();
        self.add_paths(ctx, paths);
    }

    fn open_output_folder(&mut self, ctx: &egui::Context) {
        let target = if !self.settings.save_to_dir.trim().is_empty() {
            PathBuf::from(self.settings.save_to_dir.trim())
        } else if let Some(it) = self.selected_idx.and_then(|i| self.queue.get(i)) {
            let out = it.output_path.clone().unwrap_or_else(|| {
                compute_output_path(&it.path, &self.settings.save_to_dir, self.settings.plex_layout)
            });
            out.parent().unwrap_or(&out).to_path_buf()
        } else {
            directories::UserDirs::new()
                .and_then(|u| u.video_dir().map(|p| p.to_path_buf()))
                .unwrap_or_else(|| PathBuf::from("."))
        };
        let _ = std::fs::create_dir_all(&target);
        if let Err(e) = open::that(&target) {
            self.show_toast(ctx, format!("Could not open folder: {}", e));
        }
    }

    fn selected_plex_preview(&self) -> String {
        if let Some(it) = self
            .selected_idx
            .and_then(|i| self.queue.get(i))
            .or_else(|| self.queue.first())
        {
            compute_output_path(&it.path, &self.settings.save_to_dir, self.settings.plex_layout)
                .to_string_lossy()
                .to_string()
        } else {
            compute_output_path(
                &PathBuf::from("Inception.2010.2160p.UHD.BluRay.x265.HDR.mkv"),
                &self.settings.save_to_dir,
                self.settings.plex_layout,
            )
            .to_string_lossy()
            .to_string()
        }
    }

    fn render_top_rail(&mut self, ctx: &egui::Context, c: &ThemeColors) {
        let update_available = matches!(self.update_state, UpdateState::Available(_));
        egui::TopBottomPanel::top("iv300_top_rail")
            .exact_height(64.0)
            .show_separator_line(false)
            .frame(egui::Frame::none().fill(c.rail))
            .show(ctx, |ui| {
                let rect = ui.max_rect();
                // 1px Chrome Specular Filament across the very top (matches activity_main.xml #B0E8EEF5)
                ui.painter().line_segment(
                    [rect.left_top(), rect.right_top()],
                    Stroke::new(1.5_f32, Color32::from_rgba_unmultiplied(232, 238, 245, 176)),
                );
                // Bottom hairline divider
                ui.painter().line_segment(
                    [
                        egui::pos2(rect.left(), rect.bottom() - 0.5),
                        egui::pos2(rect.right(), rect.bottom() - 0.5),
                    ],
                    Stroke::new(1.0_f32, c.border),
                );

                // Center header content to max 920px just like Android tablet/Chromebook safe width
                let content_w = rect.width().min(920.0);
                let pad_x = ((rect.width() - content_w) * 0.5).max(16.0);
                ui.allocate_ui_at_rect(
                    egui::Rect::from_min_max(
                        egui::pos2(rect.left() + pad_x, rect.top() + 8.0),
                        egui::pos2(rect.right() - pad_x, rect.bottom() - 4.0),
                    ),
                    |ui| {
                        ui.horizontal_centered(|ui| {
                            if let Some(ref tex) = self.app_icon_tex {
                                ui.add(
                                    egui::Image::new(tex)
                                        .fit_to_exact_size(Vec2::splat(24.0))
                                        .rounding(Rounding::same(6.0)),
                                );
                                ui.add_space(6.0);
                            } else {
                                let (b_rect, _) =
                                    ui.allocate_exact_size(Vec2::splat(24.0), egui::Sense::hover());
                                ui.painter().rect_filled(b_rect, Rounding::same(6.0), c.raised);
                                ui.painter().rect_stroke(
                                    b_rect,
                                    Rounding::same(6.0),
                                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 64)),
                                );
                                paint_play_icon(
                                    ui.painter(),
                                    egui::pos2(b_rect.center().x + 1.0, b_rect.center().y),
                                    4.5,
                                    c.text_primary,
                                );
                                ui.add_space(6.0);
                            }
                            ui.label(
                                RichText::new("IV300 CONVERTER")
                                    .size(15.0)
                                    .strong()
                                    .color(c.text_primary),
                            );
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                // 40x40 bordered square Settings gear button (matches btnOpenSettings)
                                let (g_rect, g_resp) =
                                    ui.allocate_exact_size(Vec2::splat(40.0), egui::Sense::click());
                                ui.painter().rect_filled(
                                    g_rect,
                                    Rounding::same(8.0),
                                    if g_resp.hovered() { c.raised } else { c.seg_track },
                                );
                                ui.painter().rect_stroke(
                                    g_rect,
                                    Rounding::same(8.0),
                                    Stroke::new(
                                        1.0_f32,
                                        if g_resp.hovered() { c.border_strong } else { c.border },
                                    ),
                                );
                                paint_gear_icon(
                                    ui.painter(),
                                    g_rect.center(),
                                    7.0,
                                    if g_resp.hovered() { c.accent } else { c.text_primary },
                                );
                                if update_available {
                                    ui.painter().circle_filled(
                                        egui::pos2(g_rect.right() - 6.0, g_rect.top() + 6.0),
                                        3.5,
                                        c.warn,
                                    );
                                }
                                if g_resp
                                    .on_hover_text("System Settings, Updates & Appearance")
                                    .clicked()
                                {
                                    self.show_settings = true;
                                }
                            });
                        });
                    },
                );
            });
    }

    fn render_vfd_panel(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
        let now = ctx.input(|i| i.time);
        let phase = if self.settings.reduce_motion {
            0.0_f32
        } else {
            let rate = if self.is_running { 2.4 } else { 1.1 };
            (now as f32 * rate) % (std::f32::consts::TAU * 100.0)
        };
        let smooth_pct = if self.settings.reduce_motion {
            self.current_pct.clamp(0.0, 100.0)
        } else {
            ctx.animate_value_with_time(
                egui::Id::new("vfd_smooth_pct"),
                self.current_pct.clamp(0.0, 100.0),
                0.28,
            )
        };
        let led_blocks = 32usize;
        let lit_blocks = if self.is_running {
            ((smooth_pct / 100.0) * led_blocks as f32)
                .round()
                .clamp(1.0, led_blocks as f32) as usize
        } else if self.current_pipeline == "COMPLETE" {
            led_blocks
        } else {
            0
        };
        let tick = ((now * 3.0) as usize) % 6;
        if !self.settings.reduce_motion {
            if self.is_running {
                // Smooth 60Hz VFD phosphor & silk-wave animation while encoding
                ctx.request_repaint_after(Duration::from_millis(16));
            } else if (smooth_pct - self.current_pct.clamp(0.0, 100.0)).abs() > 0.05 {
                ctx.request_repaint();
            } else if self.settings.theme == AppTheme::Glass {
                ctx.request_repaint_after(Duration::from_millis(33));
            }
        }

        let ch_label = if self.settings.downmix_stereo {
            "2.0CH"
        } else {
            "5.1CH"
        };
        let audio_sum = format!(
            "{} · {} · {}",
            self.settings.audio_format.label().to_uppercase(),
            self.settings.audio_bitrate.label().to_uppercase(),
            ch_label
        );
        let target_res = match self.settings.scale_mode {
            ScaleMode::Max1080p => "MAX 1080P",
            ScaleMode::Always1080p => "1920×1080",
        };
        let is_cpu_pipe = self.current_pipeline.eq_ignore_ascii_case("CPU")
            || self.current_pipeline.to_ascii_uppercase().contains("X264");

        // Outer VFD Panel card (matches VfdPanel.tsx 1:1)
        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border))
            .rounding(Rounding::same(14.0))
            .inner_margin(Margin::symmetric(16.0, 14.0))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());

                // Clean Hardware Display Strip
                ui.horizontal(|ui| {
                    let (dot_r, _) = ui.allocate_exact_size(Vec2::splat(8.0), egui::Sense::hover());
                    let dot_col = if self.is_running {
                        c.accent
                    } else {
                        c.text_muted
                    };
                    if self.is_running {
                        ui.painter().circle_filled(
                            dot_r.center(),
                            4.5,
                            c.accent.linear_multiply(0.28),
                        );
                    }
                    ui.painter().circle_filled(dot_r.center(), 2.8, dot_col);
                    ui.label(
                        RichText::new("HT-IV300 DISPLAY")
                            .size(10.0)
                            .monospace()
                            .color(c.text_primary),
                    );
                    ui.label(RichText::new("·").size(10.0).color(c.text_muted));
                    ui.label(
                        RichText::new(target_res)
                            .size(10.0)
                            .monospace()
                            .color(c.text_primary),
                    );
                    ui.label(RichText::new("·").size(10.0).color(c.text_muted));
                    ui.label(
                        RichText::new(&audio_sum)
                            .size(10.0)
                            .monospace()
                            .color(c.text_secondary),
                    );

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let ff_label = if self.ffmpeg.is_some() {
                            "FFMPEG READY"
                        } else {
                            "SETUP FFMPEG"
                        };
                        let ff_btn = egui::Button::new(
                            RichText::new(ff_label)
                                .size(9.5)
                                .monospace()
                                .color(if self.ffmpeg.is_some() {
                                    c.text_secondary
                                } else {
                                    c.warn
                                }),
                        )
                        .fill(c.seg_track)
                        .stroke(Stroke::new(1.0_f32, c.border_strong))
                        .rounding(Rounding::same(6.0))
                        .min_size(Vec2::new(98.0, 24.0));
                        if ui.add(ff_btn).clicked() {
                            self.show_ffmpeg_help = true;
                        }
                    });
                });

                ui.add_space(8.0);
                let top_div = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [
                        egui::pos2(top_div.left(), top_div.top()),
                        egui::pos2(top_div.right(), top_div.top()),
                    ],
                    Stroke::new(1.0_f32, c.border),
                );
                ui.add_space(12.0);

                // Pure Black Crystal Glass Display Cavity (matches data-testid="vfd-screen")
                let cavity_h = 132.0;
                let (rect, _) = ui.allocate_exact_size(
                    Vec2::new(ui.available_width(), cavity_h),
                    egui::Sense::hover(),
                );
                let p = ui.painter();

                p.rect_filled(rect, Rounding::same(2.0), Color32::from_rgb(5, 7, 12));
                p.rect_filled(
                    egui::Rect::from_min_max(
                        egui::pos2(rect.left(), rect.center().y),
                        rect.right_bottom(),
                    ),
                    Rounding::same(2.0),
                    Color32::from_rgb(2, 3, 6),
                );

                // Subtle crystalline glass facets inside black cavity
                p.add(egui::Shape::convex_polygon(
                    vec![
                        rect.left_top(),
                        egui::pos2(rect.left() + rect.width() * 0.30, rect.top()),
                        egui::pos2(rect.left() + rect.width() * 0.14, rect.bottom()),
                        egui::pos2(rect.left(), rect.top() + rect.height() * 0.67),
                    ],
                    Color32::from_rgba_unmultiplied(255, 255, 255, 4),
                    Stroke::NONE,
                ));
                p.add(egui::Shape::convex_polygon(
                    vec![
                        egui::pos2(rect.left() + rect.width() * 0.70, rect.top()),
                        rect.right_top(),
                        egui::pos2(rect.right(), rect.top() + rect.height() * 0.75),
                        egui::pos2(rect.left() + rect.width() * 0.84, rect.bottom()),
                    ],
                    Color32::from_rgba_unmultiplied(255, 255, 255, 5),
                    Stroke::NONE,
                ));

                // Flowing silk wave line inside cavity
                let wave_pts: Vec<egui::Pos2> = (0..=28)
                    .map(|k| {
                        let t = k as f32 / 28.0;
                        let wx = rect.left() + t * rect.width();
                        let wy = rect.top()
                            + rect.height() * 0.62
                            + (t * std::f32::consts::TAU + phase * 0.35).sin() * 10.0;
                        egui::pos2(wx, wy)
                    })
                    .collect();
                p.add(egui::Shape::line(
                    wave_pts,
                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 16)),
                ));

                // Outer frame + 1px specular white top sheen
                p.rect_stroke(
                    rect,
                    Rounding::same(2.0),
                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 52)),
                );
                p.line_segment(
                    [
                        egui::pos2(rect.left() + 1.0, rect.top() + 1.0),
                        egui::pos2(rect.right() - 1.0, rect.top() + 1.0),
                    ],
                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(232, 238, 245, 160)),
                );

                let pad_x = 18.0;
                let left_w = (rect.width() - pad_x * 2.0) * 0.66;
                let left_x = rect.left() + pad_x;
                let left_end = left_x + left_w;

                // Left column: USB playback label + status + queue line
                p.text(
                    egui::pos2(left_x, rect.top() + 22.0),
                    egui::Align2::LEFT_CENTER,
                    format!("USB {} PLAYBACK", ch_label),
                    egui::FontId::monospace(9.5),
                    Color32::from_rgb(154, 163, 174),
                );
                let status_title = if self.is_running {
                    self.current_pipeline.as_str()
                } else if self.current_pipeline == "COMPLETE" {
                    "COMPLETE"
                } else if self.current_pipeline == "STOPPED" {
                    "STOPPED"
                } else {
                    "STANDBY"
                };
                let title_col = if self.is_running {
                    if is_cpu_pipe {
                        c.warn
                    } else {
                        Color32::WHITE
                    }
                } else {
                    Color32::from_rgb(154, 163, 174)
                };
                p.text(
                    egui::pos2(left_x, rect.top() + 42.0),
                    egui::Align2::LEFT_CENTER,
                    status_title,
                    egui::FontId::monospace(16.5),
                    title_col,
                );
                let sub_text = truncate_chars(
                    &self.status_line,
                    ((left_w * 0.56) / 6.2).max(16.0) as usize,
                );
                p.text(
                    egui::pos2(left_end, rect.top() + 42.0),
                    egui::Align2::RIGHT_CENTER,
                    sub_text,
                    egui::FontId::monospace(10.5),
                    Color32::from_rgb(154, 163, 174),
                );
                p.line_segment(
                    [
                        egui::pos2(left_x, rect.top() + 57.0),
                        egui::pos2(left_end, rect.top() + 57.0),
                    ],
                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 24)),
                );

                // Row of 6 surround channel lamps with smooth phosphor glow decay
                let channels = ["L", "C", "R", "LS", "LFE", "RS"];
                let mut cx = left_x;
                let cy = rect.top() + 68.0;
                for (i, ch) in channels.iter().enumerate() {
                    let allowed = !self.settings.downmix_stereo || i < 2;
                    let lit = allowed
                        && self.is_running
                        && (i == tick
                            || i == (tick + 1) % 6
                            || ((i <= 2) && tick % 2 == 0));
                    let glow = if self.settings.reduce_motion {
                        if lit { 1.0 } else { 0.0 }
                    } else {
                        ctx.animate_value_with_time(
                            egui::Id::new(("vfd_ch_glow", i)),
                            if lit { 1.0 } else { 0.0 },
                            0.26,
                        )
                    };
                    let box_rect =
                        egui::Rect::from_min_size(egui::pos2(cx, cy), Vec2::new(40.0, 23.0));
                    let bg_r = (7.0 + glow * 15.0) as u8;
                    let bg_g = (8.0 + glow * 19.0) as u8;
                    let bg_b = (11.0 + glow * 25.0) as u8;
                    p.rect_filled(box_rect, Rounding::same(1.0), Color32::from_rgb(bg_r, bg_g, bg_b));
                    if glow > 0.04 {
                        p.rect_stroke(
                            box_rect.expand(1.5),
                            Rounding::same(1.5),
                            Stroke::new(
                                1.0_f32,
                                Color32::from_rgba_unmultiplied(255, 255, 255, (56.0 * glow) as u8),
                            ),
                        );
                    }
                    let br_r = (24.0 + glow * 231.0) as u8;
                    let br_g = (28.0 + glow * 227.0) as u8;
                    let br_b = (36.0 + glow * 219.0) as u8;
                    p.rect_stroke(
                        box_rect,
                        Rounding::same(1.0),
                        Stroke::new(1.0_f32, Color32::from_rgb(br_r, br_g, br_b)),
                    );
                    let tx_r = (74.0 + glow * 181.0) as u8;
                    let tx_g = (82.0 + glow * 173.0) as u8;
                    let tx_b = (92.0 + glow * 163.0) as u8;
                    p.text(
                        box_rect.center(),
                        egui::Align2::CENTER_CENTER,
                        *ch,
                        egui::FontId::monospace(10.0),
                        Color32::from_rgb(tx_r, tx_g, tx_b),
                    );
                    cx += 48.0;
                }

                // Right column: framed large tabular % box + SPD readout
                let right_x = rect.right() - pad_x;
                let pct_box = egui::Rect::from_min_size(
                    egui::pos2(right_x - 134.0, rect.top() + 20.0),
                    Vec2::new(134.0, 48.0),
                );
                let active_box = self.is_running || self.current_pipeline == "COMPLETE";
                p.rect_filled(
                    pct_box,
                    Rounding::same(1.0),
                    if active_box {
                        Color32::from_rgb(16, 19, 25)
                    } else {
                        Color32::from_rgb(4, 5, 7)
                    },
                );
                p.rect_stroke(
                    pct_box,
                    Rounding::same(1.0),
                    Stroke::new(
                        1.0_f32,
                        if active_box {
                            Color32::from_rgb(126, 136, 152)
                        } else {
                            Color32::from_rgb(24, 28, 36)
                        },
                    ),
                );
                p.text(
                    pct_box.center(),
                    egui::Align2::CENTER_CENTER,
                    format!("{:.1}%", smooth_pct),
                    egui::FontId::monospace(29.0),
                    if active_box {
                        Color32::WHITE
                    } else {
                        Color32::from_rgb(154, 163, 174)
                    },
                );
                let spd_line = if self.is_running {
                    format!("SPD {} · ETA {}", self.current_speed, self.eta_str)
                } else {
                    "SPD --".to_string()
                };
                p.text(
                    egui::pos2(right_x, rect.top() + 81.0),
                    egui::Align2::RIGHT_CENTER,
                    spd_line,
                    egui::FontId::monospace(10.5),
                    Color32::from_rgb(232, 238, 245),
                );

                // Bottom meter strip: 2px continuous silk filament + 32-segment LED strip
                let meter_y = rect.bottom() - 26.0;
                p.line_segment(
                    [
                        egui::pos2(left_x, meter_y - 6.0),
                        egui::pos2(right_x, meter_y - 6.0),
                    ],
                    Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(255, 255, 255, 24)),
                );
                let total_w = rect.width() - pad_x * 2.0;
                let filament =
                    egui::Rect::from_min_size(egui::pos2(left_x, meter_y), Vec2::new(total_w, 2.0));
                p.rect_filled(filament, Rounding::same(0.0), Color32::from_rgb(16, 19, 25));
                let cur_frac = (smooth_pct / 100.0).clamp(0.0, 1.0);
                if cur_frac > 0.005 {
                    let mut fil_on = filament;
                    fil_on.set_width((filament.width() * cur_frac).max(3.0));
                    p.rect_filled(fil_on, Rounding::same(0.0), Color32::from_rgb(232, 238, 245));
                }

                let gap = 2.0;
                let seg_w = (total_w - gap * (led_blocks - 1) as f32) / led_blocks as f32;
                let led_y = meter_y + 8.0;
                for i in 0..led_blocks {
                    let sx = left_x + i as f32 * (seg_w + gap);
                    let sr = egui::Rect::from_min_size(egui::pos2(sx, led_y), Vec2::new(seg_w, 4.0));
                    let on = i < lit_blocks;
                    let head = self.is_running && lit_blocks > 0 && i == lit_blocks - 1;
                    let col = if head {
                        Color32::WHITE
                    } else if on {
                        Color32::from_rgb(191, 200, 212)
                    } else {
                        Color32::from_rgb(16, 19, 25)
                    };
                    p.rect_filled(sr, Rounding::same(1.0), col);
                }
            });
    }

    fn render_hero_upload_card(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border_strong))
            .rounding(Rounding::same(16.0))
            .inner_margin(Margin::same(12.0))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    let folder_btn_w = 116.0;
                    let upload_w = (ui.available_width() - folder_btn_w - 8.0).max(160.0);
                    let upload_btn = egui::Button::new(
                        RichText::new("UPLOAD VIDEOS")
                            .size(14.0)
                            .strong()
                            .color(c.accent_fg),
                    )
                    .fill(c.accent)
                    .rounding(Rounding::same(12.0))
                    .min_size(Vec2::new(upload_w, 50.0));
                    if ui.add(upload_btn).clicked() {
                        self.pick_files(ctx);
                    }

                    let add_folder_btn = egui::Button::new(
                        RichText::new("+ FOLDER")
                            .size(12.0)
                            .strong()
                            .color(c.text_primary),
                    )
                    .fill(c.seg_track)
                    .stroke(Stroke::new(1.0_f32, c.border_strong))
                    .rounding(Rounding::same(12.0))
                    .min_size(Vec2::new(folder_btn_w, 50.0));
                    if ui.add(add_folder_btn).clicked() {
                        self.pick_folder(ctx);
                    }
                });

                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    let dest = if self.settings.save_to_dir.trim().is_empty() {
                        "Auto · IV300 Library".to_string()
                    } else {
                        self.settings.save_to_dir.trim().to_string()
                    };
                    ui.label(
                        RichText::new(format!("SAVE TO · {}", dest))
                            .size(10.5)
                            .monospace()
                            .color(c.text_muted),
                    );
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add(
                                egui::Button::new(
                                    RichText::new("FOLDER")
                                        .size(10.5)
                                        .monospace()
                                        .strong()
                                        .color(c.text_primary),
                                )
                                .frame(false),
                            )
                            .clicked()
                        {
                            if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                                self.settings.save_to_dir = dir.to_string_lossy().to_string();
                                save_prefs(&self.settings);
                            }
                        }
                    });
                });
            });
    }

    fn render_xmb_bar(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
        let tabs: [StudioTab; 5] = [
            StudioTab::Video,
            StudioTab::Audio,
            StudioTab::Subtitles,
            StudioTab::Output,
            StudioTab::Performance,
        ];
        let bar_h = 84.0;
        let (rect, resp) =
            ui.allocate_exact_size(Vec2::new(ui.available_width(), bar_h), egui::Sense::hover());
        let p = ui.painter();
        let axis_y = rect.top() + 34.0;
        let col_w = rect.width() / tabs.len() as f32;
        let pointer_pos = ctx.input(|i| i.pointer.hover_pos());
        let hovering_bar = pointer_pos.map(|pt| rect.contains(pt)).unwrap_or(false);

        // Full-width horizontal XMB axis line (matches XmbBarView.kt)
        p.line_segment(
            [egui::pos2(rect.left(), axis_y), egui::pos2(rect.right(), axis_y)],
            Stroke::new(1.0_f32, c.border),
        );

        let effective_tab = if self.active_tab == StudioTab::Queue {
            StudioTab::Video
        } else {
            self.active_tab
        };
        let active_idx = tabs.iter().position(|t| *t == effective_tab).unwrap_or(0);
        // Smoothly gliding active indicator position across the XMB axis
        let slide_idx = if self.settings.reduce_motion {
            active_idx as f32
        } else {
            ctx.animate_value_with_time(
                egui::Id::new("xmb_active_slide"),
                active_idx as f32,
                0.26,
            )
        };
        let slide_cx = rect.left() + col_w * (slide_idx + 0.5);
        let aura_ctr = egui::pos2(slide_cx, axis_y - 2.0);
        // Gliding specular aura ring & bottom chrome filament underline
        p.circle_filled(aura_ctr, 24.0, c.accent.linear_multiply(0.10));
        p.circle_stroke(aura_ctr, 24.0, Stroke::new(1.0_f32, c.accent.linear_multiply(0.58)));
        let line_half = (col_w * 0.24).min(28.0);
        p.line_segment(
            [
                egui::pos2(slide_cx - line_half, rect.bottom() - 2.0),
                egui::pos2(slide_cx + line_half, rect.bottom() - 2.0),
            ],
            Stroke::new(2.0_f32, c.accent),
        );

        let mut clicked_tab: Option<StudioTab> = None;

        for (i, tab) in tabs.iter().enumerate() {
            let active = effective_tab == *tab;
            let col_rect = egui::Rect::from_min_size(
                egui::pos2(rect.left() + i as f32 * col_w, rect.top()),
                Vec2::new(col_w, bar_h),
            );
            let item_resp = ui.interact(
                col_rect,
                egui::Id::new(("xmb_tab", tab.title())),
                egui::Sense::click(),
            );
            let dist_norm = if hovering_bar && !self.settings.reduce_motion {
                let px = pointer_pos.map(|pt| pt.x).unwrap_or(col_rect.center().x);
                ((col_rect.center().x - px) / col_w).abs()
            } else {
                9.0
            };
            let dock_boost = if hovering_bar && !self.settings.reduce_motion {
                (-dist_norm * dist_norm * 1.85).exp()
            } else {
                0.0
            };
            let target_scale = (if active { 1.12 } else { 0.94 }) + 0.24 * dock_boost;
            let target_lift = (if active { -2.0 } else { 0.0 }) - 5.0 * dock_boost;
            let target_hover = if !active && item_resp.hovered() { 1.0 } else { 0.0 };
            let (scale, lift, hover_alpha) = if self.settings.reduce_motion {
                (target_scale, target_lift, target_hover)
            } else {
                (
                    ctx.animate_value_with_time(egui::Id::new(("xmb_sc", i)), target_scale, 0.16),
                    ctx.animate_value_with_time(egui::Id::new(("xmb_lf", i)), target_lift, 0.16),
                    ctx.animate_value_with_time(egui::Id::new(("xmb_hv", i)), target_hover, 0.16),
                )
            };
            let icon_ctr = egui::pos2(col_rect.center().x, axis_y + lift);

            if hover_alpha > 0.03 {
                p.circle_filled(
                    icon_ctr,
                    22.0 * (0.94 + 0.06 * hover_alpha),
                    c.text_primary.linear_multiply(0.06 * hover_alpha),
                );
            }

            let icon_col = if active {
                c.accent
            } else if item_resp.hovered() {
                c.text_primary
            } else {
                c.text_muted
            };
            paint_nav_icon(p, *tab, icon_ctr, icon_col, 6.0 * scale.min(1.28));

            let label_col = if active {
                c.text_primary
            } else if item_resp.hovered() {
                c.text_secondary
            } else {
                c.text_muted
            };
            p.text(
                egui::pos2(col_rect.center().x, rect.bottom() - 14.0),
                egui::Align2::CENTER_CENTER,
                tab.title(),
                egui::FontId::proportional(if active { 12.0 } else { 11.0 }),
                label_col,
            );

            if item_resp.clicked() {
                clicked_tab = Some(*tab);
            }
        }
        let _ = resp;
        if let Some(tab) = clicked_tab {
            self.active_tab = tab;
        }
    }

    fn render_queue_card(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
        let total_est: u64 = self
            .queue
            .iter()
            .map(|it| estimate_output_size_bytes(it.info.as_ref(), &self.settings))
            .sum();
        let failed_count = self
            .queue
            .iter()
            .filter(|it| it.status.is_failed_or_stopped())
            .count();
        let done_count = self
            .queue
            .iter()
            .filter(|it| it.status.is_completed())
            .count();

        let mut remove_idx: Option<usize> = None;
        let mut retry_idx: Option<usize> = None;
        let mut open_out_requested = false;

        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border))
            .rounding(Rounding::same(14.0))
            .inner_margin(Margin::same(16.0))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());

                // Header row (matches cardQueue in activity_main.xml)
                ui.horizontal(|ui| {
                    ui.label(
                        RichText::new("CONVERSION QUEUE")
                            .size(12.0)
                            .strong()
                            .color(c.text_primary),
                    );
                    let meta_str = if total_est > 0 {
                        format!("{} · ~{}", self.queue.len(), format_byte_size(total_est))
                    } else {
                        self.queue.len().to_string()
                    };
                    ui.label(
                        RichText::new(meta_str)
                            .size(11.0)
                            .monospace()
                            .color(c.text_muted),
                    );

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui
                            .add_enabled(!self.is_running, egui::Button::new("CLEAR"))
                            .clicked()
                        {
                            self.queue.clear();
                            self.selected_idx = None;
                            self.overall_pct = 0.0;
                            self.current_pct = 0.0;
                            self.status_line = "READY FOR QUEUE".to_string();
                        }
                        if ui
                            .add(
                                egui::Button::new(RichText::new("+ ADD").strong().color(c.text_primary))
                                    .fill(c.seg_track)
                                    .stroke(Stroke::new(1.0_f32, c.border_strong)),
                            )
                            .clicked()
                        {
                            self.pick_files(ctx);
                        }
                        if ui
                            .add_enabled(!self.is_running, egui::Button::new("Import"))
                            .clicked()
                        {
                            self.import_queue_json(ctx);
                        }
                        if ui.button("Export").clicked() {
                            self.export_queue_json(ctx);
                        }
                        if done_count > 0
                            && ui
                                .add_enabled(!self.is_running, egui::Button::new("Clear Done"))
                                .clicked()
                        {
                            self.clear_done(ctx);
                        }
                        if failed_count > 0
                            && ui
                                .add_enabled(
                                    !self.is_running,
                                    egui::Button::new(format!("Retry ({})", failed_count)),
                                )
                                .clicked()
                        {
                            self.retry_failed(ctx);
                        }
                    });
                });

                ui.add_space(6.0);
                let div_r = ui.available_rect_before_wrap();
                ui.painter().line_segment(
                    [
                        egui::pos2(div_r.left(), div_r.top()),
                        egui::pos2(div_r.right(), div_r.top()),
                    ],
                    Stroke::new(1.0_f32, c.border),
                );
                ui.add_space(8.0);

                // Search / Filter / Sort strip (V2.5 parity)
                if !self.queue.is_empty() {
                    ui.horizontal_wrapped(|ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut self.queue_search)
                                .hint_text("Search queue...")
                                .desired_width(180.0),
                        );
                        if !self.queue_search.is_empty() && ui.small_button("×").clicked() {
                            self.queue_search.clear();
                        }
                        for f in QueueFilter::ALL {
                            ui.selectable_value(&mut self.queue_filter, f, f.label());
                        }
                        egui::ComboBox::from_id_salt("queue_sort_cb")
                            .selected_text(format!("Sort: {}", self.queue_sort.label()))
                            .width(108.0)
                            .show_ui(ui, |ui| {
                                for s in QueueSort::ALL {
                                    ui.selectable_value(&mut self.queue_sort, s, s.label());
                                }
                            });
                    });
                    ui.add_space(8.0);
                }

                let search_low = self.queue_search.trim().to_ascii_lowercase();
                let mut filtered_indices: Vec<usize> = self
                    .queue
                    .iter()
                    .enumerate()
                    .filter(|(_, it)| {
                        let matches_text = search_low.is_empty()
                            || it.file_name().to_ascii_lowercase().contains(&search_low);
                        let matches_status = match self.queue_filter {
                            QueueFilter::All => true,
                            QueueFilter::Queued => {
                                matches!(it.status, QueueStatus::Queued | QueueStatus::Converting)
                            }
                            QueueFilter::Done => it.status.is_completed(),
                            QueueFilter::Failed => it.status.is_failed_or_stopped(),
                        };
                        matches_text && matches_status
                    })
                    .map(|(i, _)| i)
                    .collect();
                match self.queue_sort {
                    QueueSort::Added => {}
                    QueueSort::Name => filtered_indices.sort_by(|&a, &b| {
                        self.queue[a]
                            .file_name()
                            .to_ascii_lowercase()
                            .cmp(&self.queue[b].file_name().to_ascii_lowercase())
                    }),
                    QueueSort::Size => filtered_indices.sort_by(|&a, &b| {
                        let sa = std::fs::metadata(&self.queue[a].path)
                            .map(|m| m.len())
                            .unwrap_or(0);
                        let sb = std::fs::metadata(&self.queue[b].path)
                            .map(|m| m.len())
                            .unwrap_or(0);
                        sb.cmp(&sa)
                    }),
                    QueueSort::Status => filtered_indices.sort_by_key(|&i| match self.queue[i].status {
                        QueueStatus::Converting => 0,
                        QueueStatus::Queued => 1,
                        QueueStatus::Error(_) => 2,
                        QueueStatus::Stopped => 3,
                        QueueStatus::Done => 4,
                        QueueStatus::Skipped => 5,
                    }),
                }

                if self.queue.is_empty() {
                    ui.vertical_centered(|ui| {
                        ui.add_space(18.0);
                        ui.label(
                            RichText::new("Queue empty · Click UPLOAD VIDEOS above or drop files anywhere")
                                .size(12.0)
                                .color(c.text_muted),
                        );
                        ui.add_space(18.0);
                    });
                } else if filtered_indices.is_empty() {
                    ui.vertical_centered(|ui| {
                        ui.add_space(14.0);
                        ui.label(
                            RichText::new("No matching files in queue.")
                                .size(12.0)
                                .color(c.text_muted),
                        );
                        if ui.button("Clear Filters").clicked() {
                            self.queue_search.clear();
                            self.queue_filter = QueueFilter::All;
                        }
                        ui.add_space(14.0);
                    });
                } else {
                    for i in filtered_indices {
                        let item = &self.queue[i];
                        let selected = self.selected_idx == Some(i);
                        let row_bg = if selected { c.raised } else { c.seg_track };
                        let row_border = if selected { c.border_strong } else { c.border };
                        let resp = egui::Frame::none()
                            .fill(row_bg)
                            .stroke(Stroke::new(1.0_f32, row_border))
                            .rounding(Rounding::same(10.0))
                            .inner_margin(Margin::symmetric(12.0, 9.0))
                            .show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    ui.vertical(|ui| {
                                        ui.label(
                                            RichText::new(item.file_name())
                                                .size(12.5)
                                                .strong()
                                                .color(c.text_primary),
                                        );
                                        let meta = if let Some(info) = &item.info {
                                            let est = estimate_output_size_bytes(
                                                Some(info),
                                                &self.settings,
                                            );
                                            let mut parts = vec![
                                                format!("{}x{}", info.width, info.height),
                                                info.video_codec.to_uppercase(),
                                            ];
                                            if info.is_hdr {
                                                parts.push("HDR".to_string());
                                            }
                                            if let Some(a) = info.audio_streams.first() {
                                                parts.push(format!(
                                                    "{} {}ch",
                                                    a.codec_name.to_uppercase(),
                                                    a.channels
                                                ));
                                            }
                                            if est > 0 {
                                                parts.push(format!("~{}", format_byte_size(est)));
                                            }
                                            parts.join(" · ")
                                        } else {
                                            "Probing media...".to_string()
                                        };
                                        ui.label(
                                            RichText::new(meta)
                                                .size(10.5)
                                                .monospace()
                                                .color(c.text_muted),
                                        );
                                    });
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if !self.is_running && ui.small_button("×").clicked() {
                                                remove_idx = Some(i);
                                            }
                                            let st_color = match item.status {
                                                QueueStatus::Done | QueueStatus::Skipped => c.ok,
                                                QueueStatus::Converting => c.accent,
                                                QueueStatus::Error(_) => c.danger,
                                                QueueStatus::Stopped => c.warn,
                                                QueueStatus::Queued => c.text_muted,
                                            };
                                            ui.label(
                                                RichText::new(
                                                    item.status.label(item.progress_pct).to_uppercase(),
                                                )
                                                .size(10.5)
                                                .monospace()
                                                .strong()
                                                .color(st_color),
                                            );
                                        },
                                    );
                                });
                                if item.status == QueueStatus::Converting {
                                    ui.add_space(6.0);
                                    let (br, _) = ui.allocate_exact_size(
                                        Vec2::new(ui.available_width(), 3.0),
                                        egui::Sense::hover(),
                                    );
                                    ui.painter().rect_filled(br, Rounding::same(2.0), c.border);
                                    let mut fill = br;
                                    fill.set_width(
                                        (br.width() * (item.progress_pct / 100.0).clamp(0.0, 1.0))
                                            .max(2.0),
                                    );
                                    ui.painter().rect_filled(fill, Rounding::same(2.0), c.accent);
                                }
                            })
                            .response
                            .interact(egui::Sense::click());

                        if resp.clicked() {
                            self.selected_idx = Some(i);
                        }
                        let can_retry = !self.is_running && item.status.is_failed_or_stopped();
                        resp.context_menu(|ui| {
                            if ui.button("Select Item").clicked() {
                                self.selected_idx = Some(i);
                                ui.close_menu();
                            }
                            if can_retry && ui.button("Retry Item").clicked() {
                                retry_idx = Some(i);
                                ui.close_menu();
                            }
                            if ui.button("Open Output Folder").clicked() {
                                open_out_requested = true;
                                ui.close_menu();
                            }
                            if !self.is_running && ui.button("Remove from Queue").clicked() {
                                remove_idx = Some(i);
                                ui.close_menu();
                            }
                        });
                        ui.add_space(6.0);
                    }
                }
            });

        if let Some(idx) = retry_idx {
            if let Some(it) = self.queue.get_mut(idx) {
                let name = it.file_name();
                it.status = QueueStatus::Queued;
                it.progress_pct = 0.0;
                self.show_toast(ctx, format!("Re-queued {}", name));
            }
        }
        if open_out_requested {
            self.open_output_folder(ctx);
        }
        if let Some(idx) = remove_idx {
            let removed = self.queue.remove(idx);
            let name = removed.file_name();
            self.last_removed = Some((idx, removed));
            self.show_toast(ctx, format!("Removed {}", name));
            self.selected_idx = if self.queue.is_empty() {
                None
            } else {
                Some(idx.min(self.queue.len() - 1))
            };
        }
    }

    fn render_bottom_transport(&mut self, ctx: &egui::Context, c: &ThemeColors) {
        let done_count = self
            .queue
            .iter()
            .filter(|it| it.status.is_completed())
            .count();
        let file_status = if self.is_running {
            format!("CURRENT FILE // {}", self.status_line)
        } else {
            "CURRENT FILE // IDLE".to_string()
        };

        egui::TopBottomPanel::bottom("iv300_bottom_transport")
            .show_separator_line(false)
            .frame(egui::Frame::none().fill(c.rail))
            .show(ctx, |ui| {
                let rect = ui.max_rect();
                ui.painter().line_segment(
                    [rect.left_top(), rect.right_top()],
                    Stroke::new(1.0_f32, c.border),
                );
                let content_w = rect.width().min(920.0);
                let pad_x = ((rect.width() - content_w) * 0.5).max(16.0);

                // Progress strip (matches #progressStrip in activity_main.xml)
                ui.allocate_ui(Vec2::new(rect.width(), 0.0), |ui| {
                    egui::Frame::none()
                        .inner_margin(Margin::symmetric(pad_x, 8.0))
                        .show(ui, |ui| {
                            ui.set_width(content_w);
                            ui.horizontal(|ui| {
                                ui.label(
                                    RichText::new(truncate_chars(&file_status, 64))
                                        .size(10.0)
                                        .monospace()
                                        .color(c.text_muted),
                                );
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    ui.label(
                                        RichText::new(format!("BATCH {} / {}", done_count, self.queue.len()))
                                            .size(10.0)
                                            .monospace()
                                            .color(c.text_secondary),
                                    );
                                });
                            });
                            ui.add_space(4.0);
                            // pbCurrentFile (4px ice white, smoothly interpolated)
                            let (c_bar, _) =
                                ui.allocate_exact_size(Vec2::new(ui.available_width(), 4.0), egui::Sense::hover());
                            ui.painter().rect_filled(c_bar, Rounding::same(2.0), c.border);
                            let raw_cur = (self.current_pct / 100.0).clamp(0.0, 1.0);
                            let cur_frac = if self.settings.reduce_motion {
                                raw_cur
                            } else {
                                ctx.animate_value_with_time(egui::Id::new("pb_cur_smooth"), raw_cur, 0.26)
                            };
                            if cur_frac > 0.005 {
                                let mut f = c_bar;
                                f.set_width((c_bar.width() * cur_frac).max(3.0));
                                ui.painter().rect_filled(f, Rounding::same(2.0), c.accent);
                            }
                            ui.add_space(3.0);
                            // pbOverallBatch (3px chrome text, smoothly interpolated)
                            let (o_bar, _) =
                                ui.allocate_exact_size(Vec2::new(ui.available_width(), 3.0), egui::Sense::hover());
                            ui.painter().rect_filled(o_bar, Rounding::same(2.0), c.border);
                            let raw_all = (self.overall_pct / 100.0).clamp(0.0, 1.0);
                            let all_frac = if self.settings.reduce_motion {
                                raw_all
                            } else {
                                ctx.animate_value_with_time(egui::Id::new("pb_all_smooth"), raw_all, 0.26)
                            };
                            if all_frac > 0.005 {
                                let mut f = o_bar;
                                f.set_width((o_bar.width() * all_frac).max(3.0));
                                ui.painter().rect_filled(f, Rounding::same(2.0), c.text_secondary);
                            }
                        });
                });

                // Divider between progress strip and hardware transport buttons
                let sep_y = ui.cursor().top();
                ui.painter().line_segment(
                    [egui::pos2(rect.left(), sep_y), egui::pos2(rect.right(), sep_y)],
                    Stroke::new(1.0_f32, c.border),
                );

                // Minimal bottom hardware transport rail: LOG + START/STOP CONVERSION
                egui::Frame::none()
                    .inner_margin(Margin::symmetric(pad_x, 8.0))
                    .show(ui, |ui| {
                        ui.set_width(content_w);
                        ui.horizontal(|ui| {
                            let log_btn = egui::Button::new(
                                RichText::new("LOG")
                                    .size(11.5)
                                    .monospace()
                                    .strong()
                                    .color(c.text_primary),
                            )
                            .fill(c.seg_track)
                            .stroke(Stroke::new(1.0_f32, c.border_strong))
                            .rounding(Rounding::same(10.0))
                            .min_size(Vec2::new(72.0, 44.0));
                            if ui.add(log_btn).clicked() {
                                self.show_log = !self.show_log;
                            }

                            ui.add_space(6.0);
                            let primary_label = if self.is_running {
                                "STOP CONVERSION"
                            } else {
                                "START CONVERSION"
                            };
                            let primary_bg = if self.is_running { c.danger } else { c.accent };
                            let primary_fg = if self.is_running {
                                Color32::WHITE
                            } else {
                                c.accent_fg
                            };
                            let (start_rect, start_resp) = ui.allocate_exact_size(
                                Vec2::new(ui.available_width(), 44.0),
                                egui::Sense::click(),
                            );
                            let hover_bg = if self.is_running {
                                if start_resp.hovered() {
                                    Color32::from_rgb(248, 113, 113)
                                } else {
                                    primary_bg
                                }
                            } else if start_resp.hovered() {
                                Color32::from_rgb(230, 236, 245)
                            } else {
                                primary_bg
                            };
                            ui.painter().rect_filled(start_rect, Rounding::same(12.0), hover_bg);
                            let galley = ui.painter().layout_no_wrap(
                                primary_label.to_string(),
                                egui::FontId::proportional(12.5),
                                primary_fg,
                            );
                            let icon_gap = 8.0;
                            let icon_w = 10.0;
                            let total_lw = icon_w + icon_gap + galley.size().x;
                            let start_x = start_rect.center().x - total_lw * 0.5;
                            let icon_ctr = egui::pos2(start_x + icon_w * 0.5, start_rect.center().y);
                            if self.is_running {
                                ui.painter().rect_filled(
                                    egui::Rect::from_center_size(icon_ctr, Vec2::splat(9.0)),
                                    Rounding::same(1.5),
                                    primary_fg,
                                );
                            } else {
                                paint_play_icon(ui.painter(), icon_ctr, 5.0, primary_fg);
                            }
                            ui.painter().galley(
                                egui::pos2(
                                    start_x + icon_w + icon_gap,
                                    start_rect.center().y - galley.size().y * 0.5,
                                ),
                                galley,
                                primary_fg,
                            );
                            if start_resp.clicked() {
                                self.start_or_stop(ctx);
                            }
                        });
                    });
            });
    }

    fn render_video_tab(&mut self, ui: &mut egui::Ui, c: &ThemeColors) {
        let mut changed = false;
        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Speed Preset").size(13.5).strong().color(c.text_primary));
            ui.label(RichText::new("Faster finishes sooner; Quality & Archive improve compression.").size(11.5).color(c.text_secondary));
            ui.add_space(6.0);
            ui.horizontal_wrapped(|ui| {
                for p in SpeedPreset::ALL {
                    changed |= ui.selectable_value(&mut self.settings.preset, p, p.label()).changed();
                }
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Constant Quality (CQ / CRF)").size(13.5).strong().color(c.text_primary));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.label(
                        RichText::new(format!(
                            "{} ({})",
                            self.settings.quality,
                            ConversionSettings::quality_label(self.settings.quality)
                        ))
                        .monospace()
                        .color(c.accent),
                    );
                });
            });
            changed |= ui
                .add(egui::Slider::new(&mut self.settings.quality, 14..=30))
                .changed();
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Resolution Scaling").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Lanczos filter up to 1080p with zero letterboxing.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.selectable_value(&mut self.settings.scale_mode, ScaleMode::Always1080p, ScaleMode::Always1080p.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.scale_mode, ScaleMode::Max1080p, ScaleMode::Max1080p.label()).changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Target Frame Rate").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Optionally cap high-FPS clips to 30 or 60 FPS for smaller files.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    for fps in TargetFps::ALL.iter().rev() {
                        changed |= ui
                            .selectable_value(&mut self.settings.target_fps, *fps, fps.label())
                            .changed();
                    }
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("HDR to SDR Tone Mapping").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Converts 10-bit HDR to clean BT.709 SDR via zscale + hable.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.tonemap_hdr, "").changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Deinterlace (TV / DVD Sources)").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Removes interlacing scanlines using FFmpeg yadif.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.deinterlace, "").changed();
                });
            });
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Mild Crispness / Sharpen").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Adds subtle luma unsharp clarity for soft 720p/1080p video.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.sharpen, "").changed();
                });
            });
        });

        let (primary, filter) = ffmpeg::pipeline_preview(self.ffmpeg.as_ref(), &self.settings);
        setting_card(ui, c, |ui| {
            ui.label(RichText::new(format!("PRIMARY  {}", primary)).size(11.0).monospace().color(c.text_secondary));
            ui.label(RichText::new(format!("FILTER   {}", filter)).size(11.0).monospace().color(c.text_secondary));
        });

        if changed {
            save_prefs(&self.settings);
        }
    }

    fn render_performance_tab(&mut self, ui: &mut egui::Ui, c: &ThemeColors) {
        let mut changed = false;
        let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4);
        let detected = match &self.ffmpeg {
            Some(p) if !p.hw_encoders.is_empty() => p.hw_encoders.join(", "),
            Some(_) => "CPU libx264 only".to_string(),
            None => "FFmpeg not detected yet".to_string(),
        };

        let (pipe_primary, pipe_filter) = ffmpeg::pipeline_preview(self.ffmpeg.as_ref(), &self.settings);
        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Active FFmpeg Pipeline").size(13.5).strong().color(c.text_primary));
            ui.label(
                RichText::new(format!("PRIMARY  {}", pipe_primary))
                    .size(11.0)
                    .monospace()
                    .color(c.accent),
            );
            ui.label(
                RichText::new(format!("FILTER   {}", pipe_filter))
                    .size(11.0)
                    .monospace()
                    .color(c.text_secondary),
            );
            ui.add_space(4.0);
            ui.label(
                RichText::new(format!("{} CPU logical threads · Encoders: {}", cores, detected))
                    .size(11.0)
                    .monospace()
                    .color(c.text_muted),
            );
        });

        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Desktop GPU / CPU Backend").size(13.5).strong().color(c.text_primary));
            ui.label(RichText::new("Choose a dedicated PC graphics encoder or multi-core CPU x264.").size(11.5).color(c.text_secondary));
            ui.add_space(6.0);
            ui.horizontal_wrapped(|ui| {
                for mode in EncoderMode::ALL {
                    changed |= ui.selectable_value(&mut self.settings.encoder, mode, mode.label()).changed();
                }
            });
        });

        setting_card(ui, c, |ui| {
            ui.label(RichText::new("CPU Thread Limit").size(13.5).strong().color(c.text_primary));
            ui.label(RichText::new("Leave headroom for browsing/gaming or push all cores.").size(11.5).color(c.text_secondary));
            ui.add_space(6.0);
            ui.horizontal_wrapped(|ui| {
                for limit in CpuThreadLimit::ALL {
                    changed |= ui.selectable_value(&mut self.settings.cpu_threads, limit, limit.label()).changed();
                }
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("GPU Hardware Decode (-hwaccel auto)").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Offloads 4K HEVC decoding from CPU to desktop GPU VRAM.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.hw_decode, "").changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Background Process Priority").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Runs FFmpeg below normal priority so your PC stays responsive.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.low_priority, "").changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Run in System Tray on Close (Optional)").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Hides the window to your tray instead of quitting so FFmpeg keeps converting.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.minimize_to_tray, "").changed();
                });
            });
            if self.settings.minimize_to_tray {
                ui.add_space(6.0);
                changed |= ui
                    .checkbox(
                        &mut self.settings.tray_only_when_converting,
                        "Only hide to tray while a conversion is actively running",
                    )
                    .changed();
            }
            if self.tray.is_some() {
                ui.add_space(6.0);
                if ui.button("Hide to System Tray Now").clicked() {
                    self.hidden_to_tray = true;
                    ui.ctx()
                        .send_viewport_cmd(egui::ViewportCommand::CancelClose);
                    ui.ctx()
                        .send_viewport_cmd(egui::ViewportCommand::Visible(false));
                }
            } else {
                ui.add_space(4.0);
                ui.label(
                    RichText::new("System tray unavailable in this desktop session.")
                        .size(11.0)
                        .color(c.text_muted),
                );
            }
        });

        if changed {
            save_prefs(&self.settings);
        }
    }

    fn render_audio_tab(&mut self, ui: &mut egui::Ui, c: &ThemeColors) {
        let mut changed = false;
        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Track Mode").size(13.5).strong().color(c.text_primary));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.selectable_value(&mut self.settings.audio_mode, AudioMode::ConvertAndKeep, AudioMode::ConvertAndKeep.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.audio_mode, AudioMode::KeepOriginal, AudioMode::KeepOriginal.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.audio_mode, AudioMode::Convert, AudioMode::Convert.label()).changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Output Codec").size(13.5).strong().color(c.text_primary));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.selectable_value(&mut self.settings.audio_format, AudioFormat::Dts, AudioFormat::Dts.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.audio_format, AudioFormat::Eac3, AudioFormat::Eac3.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.audio_format, AudioFormat::Ac3, AudioFormat::Ac3.label()).changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Bitrate Tier").size(13.5).strong().color(c.text_primary));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.selectable_value(&mut self.settings.audio_bitrate, AudioBitrate::Maximum, AudioBitrate::Maximum.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.audio_bitrate, AudioBitrate::Standard, AudioBitrate::Standard.label()).changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Surround Upmix (Stereo -> 5.1)").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Cinema 5.1 uses a discrete vocal center matrix; Ambient Wide adds spatial depth.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    for mode in UpmixMode::ALL.iter().rev() {
                        if ui
                            .selectable_value(&mut self.settings.upmix_mode, *mode, mode.label())
                            .changed()
                        {
                            self.settings.upmix_stereo = *mode != UpmixMode::Off;
                            if *mode != UpmixMode::Off {
                                self.settings.downmix_stereo = false;
                            }
                            changed = true;
                        }
                    }
                });
            });
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Downmix 5.1 to Stereo 2.0").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Ideal for laptops, headphones, and stereo TV speakers.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.checkbox(&mut self.settings.downmix_stereo, "").changed() {
                        if self.settings.downmix_stereo {
                            self.settings.upmix_mode = UpmixMode::Off;
                            self.settings.upmix_stereo = false;
                        }
                        changed = true;
                    }
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Dialogue Boost").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Lifts vocal presence (~1.8 kHz) so whispers stand out clearly.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    for boost in DialogueBoost::ALL.iter().rev() {
                        changed |= ui
                            .selectable_value(&mut self.settings.dialogue_boost, *boost, boost.label())
                            .changed();
                    }
                });
            });
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Night Mode (Volume Leveler)").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Dynamic range compression lifts quiet speech and tames loud bursts.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.night_mode, "").changed();
                });
            });
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Sub / Bass Boost").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Adds gentle +3.5 dB warmth at 90 Hz with peak limiting.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.bass_boost, "").changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Audio Sync Offset (Lip-Sync)").size(13.5).strong().color(c.text_primary));
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if self.settings.audio_delay_ms != 0 && ui.small_button("Reset").clicked() {
                        self.settings.audio_delay_ms = 0;
                        changed = true;
                    }
                    ui.label(
                        RichText::new(format!("{:+} ms", self.settings.audio_delay_ms))
                            .monospace()
                            .color(c.accent),
                    );
                });
            });
            changed |= ui
                .add(egui::Slider::new(&mut self.settings.audio_delay_ms, -500..=500).step_by(25.0))
                .changed();
        });

        if changed {
            save_prefs(&self.settings);
        }
    }

    fn render_subtitles_tab(&mut self, ui: &mut egui::Ui, c: &ThemeColors) {
        let mut changed = false;
        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Processing Mode").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Soft-mux embedded + sidecar subs, or burn a text subtitle into the video.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.selectable_value(&mut self.settings.subtitle_mode, SubtitleMode::BurnIn, SubtitleMode::BurnIn.label()).changed();
                    changed |= ui.selectable_value(&mut self.settings.subtitle_mode, SubtitleMode::KeepExternal, SubtitleMode::KeepExternal.label()).changed();
                });
            });
        });

        if let Some(it) = self.selected_idx.and_then(|i| self.queue.get(i)) {
            setting_card(ui, c, |ui| {
                ui.label(RichText::new("Detected Subtitles").size(13.5).strong().color(c.text_primary));
                if it.external_subs.is_empty() && it.info.as_ref().map(|i| i.subtitle_streams.is_empty()).unwrap_or(true) {
                    ui.label(RichText::new("No embedded or sidecar subtitles detected for selected file.").size(12.0).color(c.text_secondary));
                } else {
                    for s in &it.external_subs {
                        ui.label(RichText::new(format!("External · {}", s.display_label())).size(11.5).monospace().color(c.text_secondary));
                    }
                    if let Some(info) = &it.info {
                        for sb in &info.subtitle_streams {
                            ui.label(RichText::new(format!("Embedded · {}", sb.display_label())).size(11.5).monospace().color(c.text_secondary));
                        }
                    }
                }
            });
        }

        if changed {
            save_prefs(&self.settings);
        }
    }

    fn render_output_tab(&mut self, ui: &mut egui::Ui, c: &ThemeColors) {
        let mut changed = false;
        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Output Folder").size(13.5).strong().color(c.text_primary));
            let display = if self.settings.save_to_dir.trim().is_empty() {
                "Auto · IV300 Library (next to each source file)"
            } else {
                self.settings.save_to_dir.trim()
            };
            ui.label(RichText::new(display).size(11.5).monospace().color(c.text_secondary));
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                if ui.button("Choose Folder...").clicked() {
                    if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                        self.settings.save_to_dir = dir.to_string_lossy().to_string();
                        changed = true;
                    }
                }
                if ui.button("Reset to Auto").clicked() {
                    self.settings.save_to_dir.clear();
                    changed = true;
                }
            });
        });

        setting_card(ui, c, |ui| {
            ui.horizontal(|ui| {
                ui.vertical(|ui| {
                    ui.label(RichText::new("Media Library Structure").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Organize into Movie (Year)/ and Show/Season XX/ folders.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.plex_layout, "").changed();
                });
            });
        });

        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Live Output Preview").size(13.5).strong().color(c.text_primary));
            ui.label(RichText::new(self.selected_plex_preview()).size(11.5).monospace().color(c.accent));
        });

        if changed {
            save_prefs(&self.settings);
        }
    }

    fn render_modals(&mut self, ctx: &egui::Context, c: &ThemeColors) {
        if self.show_settings {
            let mut open = self.show_settings;
            let mut changed = false;
            egui::Window::new("Appearance & Liquid Glass")
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .default_width(380.0)
                .show(ctx, |ui| {
                    ui.label(RichText::new("Theme").strong().color(c.text_primary));
                    ui.horizontal_wrapped(|ui| {
                        for t in [AppTheme::Glass, AppTheme::Slate, AppTheme::Dark, AppTheme::Light] {
                            changed |= ui.selectable_value(&mut self.settings.theme, t, t.label()).changed();
                        }
                    });
                    ui.add_space(10.0);
                    ui.label(RichText::new("Accent Color").strong().color(c.text_primary));
                    ui.horizontal_wrapped(|ui| {
                        for (idx, label) in [(0u8, "Ice White"), (1u8, "Violet"), (2u8, "Emerald"), (3u8, "Amber")] {
                            changed |= ui.selectable_value(&mut self.settings.accent_index, idx, label).changed();
                        }
                    });
                    if self.settings.theme == AppTheme::Glass {
                        ui.add_space(10.0);
                        ui.label(RichText::new("Glass Opacity").color(c.text_secondary));
                        changed |= ui.add(egui::Slider::new(&mut self.settings.glass_opacity, 0.15..=0.95)).changed();
                        ui.label(RichText::new("Specular Rim").color(c.text_secondary));
                        changed |= ui.add(egui::Slider::new(&mut self.settings.specular_intensity, 0.0..=1.0)).changed();
                    }
                    ui.add_space(10.0);
                    ui.separator();
                    ui.add_space(8.0);
                    ui.label(RichText::new("Motion & Accessibility").strong().color(c.text_primary));
                    changed |= ui
                        .checkbox(&mut self.settings.reduce_motion, "Reduce motion (instant tab switches & static backdrop)")
                        .changed();
                    ui.add_space(8.0);
                    ui.label(RichText::new("System Tray (Background Processing)").strong().color(c.text_primary));
                    changed |= ui
                        .checkbox(&mut self.settings.minimize_to_tray, "Minimize to system tray when closed")
                        .changed();
                    if self.settings.minimize_to_tray {
                        changed |= ui
                            .checkbox(&mut self.settings.tray_only_when_converting, "Only hide while converting")
                            .changed();
                    }
                    ui.add_space(8.0);
                    ui.separator();
                    ui.add_space(8.0);
                    ui.label(RichText::new("Updates & Version").strong().color(c.text_primary));
                    changed |= ui
                        .checkbox(&mut self.settings.auto_check_updates, "Check for updates on startup (GitHub Releases)")
                        .changed();
                    let status_text = match &self.update_state {
                        UpdateState::Idle => format!("Current version: v{}", APP_VERSION),
                        UpdateState::Checking => "Checking GitHub Releases...".to_string(),
                        UpdateState::UpToDate(tag) => format!("You're up to date ({})", tag),
                        UpdateState::Available(info) => format!("Update available: {}", info.version),
                        UpdateState::Error(err) => err.clone(),
                    };
                    let status_color = match &self.update_state {
                        UpdateState::Available(_) => c.ok,
                        UpdateState::Error(_) => c.warn,
                        _ => c.text_secondary,
                    };
                    ui.label(RichText::new(status_text).size(11.5).color(status_color));
                    ui.horizontal_wrapped(|ui| {
                        let checking = matches!(self.update_state, UpdateState::Checking);
                        if ui
                            .add_enabled(!checking, egui::Button::new("Check for Updates"))
                            .clicked()
                        {
                            self.start_update_check(ctx, true);
                        }
                        if let UpdateState::Available(ref info) = self.update_state {
                            if updater::is_safe_github_url(&info.download_url)
                                && ui.button(format!("Download {}", info.version)).clicked()
                            {
                                let _ = open::that(&info.download_url);
                            }
                        }
                        if ui.button("What's New").clicked() {
                            self.show_whats_new = true;
                        }
                    });
                    ui.add_space(12.0);
                    ui.horizontal(|ui| {
                        if ui.button("Copy Diagnostics").clicked() {
                            self.copy_diagnostics(ctx);
                        }
                        if ui.button("Reset to Defaults").clicked() {
                            self.settings = ConversionSettings::default();
                            changed = true;
                        }
                    });
                });
            self.show_settings = open;
            if changed {
                save_prefs(&self.settings);
            }
        }

        if self.show_whats_new {
            let mut open = self.show_whats_new;
            egui::Window::new(format!("What's New in v{}", APP_VERSION))
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .default_width(420.0)
                .show(ctx, |ui| {
                    ui.label(RichText::new("Windows & Android Full Parity").strong().color(c.text_primary));
                    ui.label(RichText::new("• Live queue search, filter chips, sorting (Added/Name/Size/Status), undo delete, and right-click menu.").size(12.0).color(c.text_secondary));
                    ui.label(RichText::new("• Command Palette (Ctrl/Cmd+K) for instant keyboard actions.").size(12.0).color(c.text_secondary));
                    ui.add_space(6.0);
                    ui.label(RichText::new("Home-Theater Audio & Video DSP").strong().color(c.text_primary));
                    ui.label(RichText::new("• Surround Upmix 5.1 / Ambient Wide, Stereo 2.0 Downmix, Dialogue Boost (+3/+6 dB), Night Mode DRC, Bass Boost, lip-sync offset, Deinterlace, Sharpen, and Target FPS.").size(12.0).color(c.text_secondary));
                    ui.add_space(6.0);
                    ui.label(RichText::new("Unified Motion & In-App Updates").strong().color(c.text_primary));
                    ui.label(RichText::new("• 180ms smooth tab transitions, Reduce Motion toggle, Accent Colors, local-only Copy Diagnostics, and GitHub Releases update checker.").size(12.0).color(c.text_secondary));
                    ui.add_space(10.0);
                    ui.horizontal(|ui| {
                        if ui.button("Check for Updates").clicked() {
                            self.start_update_check(ctx, true);
                        }
                        if ui.button("Open Releases Page").clicked() {
                            let _ = open::that(updater::GITHUB_RELEASES_PAGE);
                        }
                    });
                });
            self.show_whats_new = open;
        }

        if self.show_command_palette {
            let mut open = self.show_command_palette;
            let mut close_now = false;
            egui::Window::new("Command Palette (Ctrl+K)")
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .default_width(380.0)
                .anchor(egui::Align2::CENTER_TOP, Vec2::new(0.0, 90.0))
                .show(ctx, |ui| {
                    let resp = ui.add(
                        egui::TextEdit::singleline(&mut self.palette_query)
                            .hint_text("Type a command or tab name...")
                            .desired_width(f32::INFINITY),
                    );
                    resp.request_focus();
                    ui.add_space(6.0);
                    let q = self.palette_query.trim().to_ascii_lowercase();
                    let commands: Vec<(&str, &str)> = vec![
                        ("tab_queue", "Go to Queue (1)"),
                        ("tab_video", "Go to Video (2)"),
                        ("tab_perf", "Go to PC Perf (3)"),
                        ("tab_audio", "Go to Audio & DSP (4)"),
                        ("tab_subs", "Go to Subtitles (5)"),
                        ("tab_out", "Go to Output (6)"),
                        ("add_files", "Add Video Files (Ctrl+O)"),
                        ("add_folder", "Add Folder"),
                        ("start_stop", "Start / Stop Conversion"),
                        ("clear_done", "Clear Completed Items"),
                        ("retry_failed", "Retry Failed Items"),
                        ("settings", "Open Settings & Appearance"),
                        ("updates", "Check for Updates"),
                        ("whats_new", "What's New in v2.5.0"),
                        ("diagnostics", "Copy Local Diagnostics"),
                    ];
                    let mut chosen: Option<&str> = None;
                    for (id, label) in commands {
                        if q.is_empty() || label.to_ascii_lowercase().contains(&q) {
                            if ui.selectable_label(false, label).clicked() {
                                chosen = Some(id);
                            }
                        }
                    }
                    if let Some(cmd) = chosen {
                        match cmd {
                            "tab_queue" => self.active_tab = StudioTab::Queue,
                            "tab_video" => self.active_tab = StudioTab::Video,
                            "tab_perf" => self.active_tab = StudioTab::Performance,
                            "tab_audio" => self.active_tab = StudioTab::Audio,
                            "tab_subs" => self.active_tab = StudioTab::Subtitles,
                            "tab_out" => self.active_tab = StudioTab::Output,
                            "add_files" => self.pick_files(ctx),
                            "add_folder" => self.pick_folder(ctx),
                            "start_stop" => self.start_or_stop(ctx),
                            "clear_done" => self.clear_done(ctx),
                            "retry_failed" => self.retry_failed(ctx),
                            "settings" => self.show_settings = true,
                            "updates" => self.start_update_check(ctx, true),
                            "whats_new" => self.show_whats_new = true,
                            "diagnostics" => self.copy_diagnostics(ctx),
                            _ => {}
                        }
                        close_now = true;
                    }
                });
            self.show_command_palette = open && !close_now;
            if !self.show_command_palette {
                self.palette_query.clear();
            }
        }

        if self.show_ffmpeg_help {
            let mut open = self.show_ffmpeg_help;
            egui::Window::new("FFmpeg Engine")
                .open(&mut open)
                .collapsible(false)
                .resizable(false)
                .default_width(400.0)
                .show(ctx, |ui| {
                    if let Some(ref p) = self.ffmpeg {
                        ui.label(RichText::new("FFmpeg is installed and ready:").color(c.ok));
                        ui.label(RichText::new(p.ffmpeg.to_string_lossy().into_owned()).monospace().size(11.0));
                        if !p.hw_encoders.is_empty() {
                            ui.add_space(6.0);
                            ui.label(format!("Hardware encoders: {}", p.hw_encoders.join(", ")));
                        }
                    } else {
                        ui.label("Install FFmpeg once to enable video conversion:");
                        ui.add_space(6.0);
                        ui.label(RichText::new("Windows:  winget install Gyan.FFmpeg").monospace().size(11.5));
                        ui.label(RichText::new("macOS:    brew install ffmpeg").monospace().size(11.5));
                        ui.label(RichText::new("Linux:    sudo apt install ffmpeg").monospace().size(11.5));
                        ui.add_space(8.0);
                        if ui.button("Re-check FFmpeg").clicked() {
                            self.ffmpeg = ffmpeg::find_ffmpeg();
                        }
                    }
                });
            self.show_ffmpeg_help = open;
        }

        if self.show_log {
            let mut open = self.show_log;
            egui::Window::new("Conversion Engine Log")
                .open(&mut open)
                .collapsible(false)
                .resizable(true)
                .default_size(Vec2::new(620.0, 280.0))
                .show(ctx, |ui| {
                    egui::ScrollArea::vertical().stick_to_bottom(true).show(ui, |ui| {
                        for line in &self.logs {
                            ui.label(
                                RichText::new(line.as_str())
                                    .size(11.0)
                                    .monospace()
                                    .color(c.text_secondary),
                            );
                        }
                    });
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        if ui.button("Copy Diagnostics").clicked() {
                            self.copy_diagnostics(ctx);
                        }
                        if ui.button("Clear Log").clicked() {
                            self.logs.clear();
                        }
                    });
                });
            self.show_log = open;
        }
    }
}

fn setting_card(ui: &mut egui::Ui, c: &ThemeColors, add_contents: impl FnOnce(&mut egui::Ui)) {
    egui::Frame::none()
        .fill(c.seg_track)
        .stroke(Stroke::new(1.0_f32, c.border))
        .rounding(Rounding::same(10.0))
        .inner_margin(Margin::symmetric(14.0, 12.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add_contents(ui);
        });
    ui.add_space(8.0);
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    let mut chars = s.chars();
    let out: String = chars.by_ref().take(max_chars).collect();
    if chars.next().is_some() {
        format!("{}…", out.trim_end())
    } else {
        out
    }
}

fn paint_gear_icon(p: &egui::Painter, ctr: egui::Pos2, r: f32, col: Color32) {
    p.circle_stroke(ctr, r * 0.78, Stroke::new(1.5_f32, col));
    p.circle_stroke(ctr, r * 0.28, Stroke::new(1.2_f32, col));
    for i in 0..6 {
        let ang = (i as f32) * std::f32::consts::TAU / 6.0;
        let inner = egui::pos2(ctr.x + ang.cos() * r * 0.85, ctr.y + ang.sin() * r * 0.85);
        let outer = egui::pos2(ctr.x + ang.cos() * (r + 2.0), ctr.y + ang.sin() * (r + 2.0));
        p.line_segment([inner, outer], Stroke::new(1.6_f32, col));
    }
}

fn paint_play_icon(p: &egui::Painter, ctr: egui::Pos2, r: f32, col: Color32) {
    p.add(egui::Shape::convex_polygon(
        vec![
            egui::pos2(ctr.x - r * 0.65, ctr.y - r),
            egui::pos2(ctr.x + r, ctr.y),
            egui::pos2(ctr.x - r * 0.65, ctr.y + r),
        ],
        col,
        Stroke::NONE,
    ));
}

fn paint_film_icon(p: &egui::Painter, ctr: egui::Pos2, r: f32, col: Color32) {
    let box_r = egui::Rect::from_center_size(ctr, Vec2::new(r * 2.4, r * 1.8));
    p.rect_stroke(box_r, Rounding::same(2.0), Stroke::new(1.6_f32, col));
    paint_play_icon(p, egui::pos2(ctr.x + 0.8, ctr.y), r * 0.55, col);
}

fn paint_folder_icon(p: &egui::Painter, ctr: egui::Pos2, r: f32, col: Color32) {
    let body = egui::Rect::from_center_size(egui::pos2(ctr.x, ctr.y + 1.0), Vec2::new(r * 2.3, r * 1.6));
    p.rect_stroke(body, Rounding::same(2.0), Stroke::new(1.5_f32, col));
    p.line_segment(
        [
            egui::pos2(body.left() + 1.0, body.top() - 2.0),
            egui::pos2(body.left() + r * 0.95, body.top() - 2.0),
        ],
        Stroke::new(1.6_f32, col),
    );
}

fn paint_nav_icon(p: &egui::Painter, tab: StudioTab, ctr: egui::Pos2, col: Color32, r: f32) {
    match tab {
        StudioTab::Queue => {
            let st = Stroke::new(1.6_f32, col);
            p.line_segment([egui::pos2(ctr.x - r, ctr.y - r * 0.6), egui::pos2(ctr.x + r, ctr.y - r * 0.6)], st);
            p.line_segment([egui::pos2(ctr.x - r, ctr.y), egui::pos2(ctr.x + r, ctr.y)], st);
            p.line_segment([egui::pos2(ctr.x - r, ctr.y + r * 0.6), egui::pos2(ctr.x + r * 0.4, ctr.y + r * 0.6)], st);
        }
        StudioTab::Video => paint_film_icon(p, ctr, r, col),
        StudioTab::Performance => {
            let st = Stroke::new(1.6_f32, col);
            p.circle_stroke(ctr, r, st);
            p.line_segment([ctr, egui::pos2(ctr.x + r * 0.6, ctr.y - r * 0.4)], st);
        }
        StudioTab::Audio => {
            let st = Stroke::new(1.8_f32, col);
            p.line_segment([egui::pos2(ctr.x - r * 0.72, ctr.y - r * 0.35), egui::pos2(ctr.x - r * 0.72, ctr.y + r * 0.35)], st);
            p.line_segment([egui::pos2(ctr.x, ctr.y - r), egui::pos2(ctr.x, ctr.y + r)], st);
            p.line_segment([egui::pos2(ctr.x + r * 0.72, ctr.y - r * 0.6), egui::pos2(ctr.x + r * 0.72, ctr.y + r * 0.6)], st);
        }
        StudioTab::Subtitles => {
            let box_r = egui::Rect::from_center_size(ctr, Vec2::new(r * 2.3, r * 1.7));
            p.rect_stroke(box_r, Rounding::same(2.0), Stroke::new(1.5_f32, col));
            let st = Stroke::new(1.4_f32, col);
            p.line_segment([egui::pos2(ctr.x - r * 0.65, ctr.y + r * 0.2), egui::pos2(ctr.x + r * 0.65, ctr.y + r * 0.2)], st);
        }
        StudioTab::Output => paint_folder_icon(p, ctr, r, col),
    }
}

impl eframe::App for Iv300App {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.drain_events(ctx);

        // Handle system tray menu & click actions even when the window is hidden
        if let Some(action) = self.tray.as_ref().and_then(|t| t.poll()) {
            match action {
                TrayAction::Show => {
                    self.hidden_to_tray = false;
                    ctx.send_viewport_cmd(egui::ViewportCommand::Visible(true));
                    ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
                }
                TrayAction::Stop => {
                    if self.is_running {
                        self.stop_flag.store(true, Ordering::SeqCst);
                        self.push_log("Stop requested from system tray.");
                    }
                }
                TrayAction::Quit => {
                    self.allow_quit = true;
                    self.hidden_to_tray = false;
                    self.stop_flag.store(true, Ordering::SeqCst);
                    ctx.send_viewport_cmd(egui::ViewportCommand::Visible(true));
                    ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                }
            }
        }

        // Update tray tooltip with live progress
        if let Some(ref mut tray) = self.tray {
            let tip = if self.is_running {
                let done = self.queue.iter().filter(|q| q.status.is_completed()).count();
                format!(
                    "{} — Converting {:.1}% ({}/{})",
                    APP_NAME,
                    self.overall_pct,
                    done,
                    self.queue.len()
                )
            } else {
                format!("{} — Idle", APP_NAME)
            };
            tray.set_tooltip(&tip);
        }

        // Intercept window close if optional system tray mode is enabled
        if ctx.input(|i| i.viewport().close_requested()) && !self.allow_quit {
            let should_tray = self.settings.minimize_to_tray
                && (!self.settings.tray_only_when_converting || self.is_running)
                && self.tray.is_some();
            if should_tray {
                ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
                ctx.send_viewport_cmd(egui::ViewportCommand::Visible(false));
                self.hidden_to_tray = true;
                self.push_log("Window hidden to system tray — background processing continues.");
            }
        }

        if self.hidden_to_tray || self.is_running {
            ctx.request_repaint_after(Duration::from_millis(250));
        }

        // Keyboard shortcuts (1-6 switch tabs when not typing, Ctrl/Cmd+K command palette, Ctrl/Cmd+O adds files, Esc closes modals)
        let wants_kb = ctx.wants_keyboard_input();
        ctx.input(|i| {
            if i.key_pressed(egui::Key::Escape) {
                self.show_settings = false;
                self.show_ffmpeg_help = false;
                self.show_whats_new = false;
                self.show_command_palette = false;
            }
            if i.modifiers.command && i.key_pressed(egui::Key::K) {
                self.show_command_palette = !self.show_command_palette;
                self.palette_query.clear();
            }
            if !wants_kb && !i.modifiers.ctrl && !i.modifiers.command && !i.modifiers.alt {
                if i.key_pressed(egui::Key::Num1) {
                    self.active_tab = StudioTab::Queue;
                } else if i.key_pressed(egui::Key::Num2) {
                    self.active_tab = StudioTab::Video;
                } else if i.key_pressed(egui::Key::Num3) {
                    self.active_tab = StudioTab::Performance;
                } else if i.key_pressed(egui::Key::Num4) {
                    self.active_tab = StudioTab::Audio;
                } else if i.key_pressed(egui::Key::Num5) {
                    self.active_tab = StudioTab::Subtitles;
                } else if i.key_pressed(egui::Key::Num6) {
                    self.active_tab = StudioTab::Output;
                }
            }
        });
        if ctx.input(|i| i.modifiers.command && i.key_pressed(egui::Key::O)) {
            self.pick_files(ctx);
        }

        // Drag-and-drop files onto the native window
        let dropped: Vec<PathBuf> = ctx.input(|i| {
            i.raw
                .dropped_files
                .iter()
                .filter_map(|f| f.path.clone())
                .collect()
        });
        if !dropped.is_empty() {
            self.add_paths(ctx, dropped);
        }

        let colors = ThemeColors::from_settings(&self.settings);
        self.apply_egui_visuals(ctx, &colors);

        self.render_top_rail(ctx, &colors);
        self.render_bottom_transport(ctx, &colors);

        let now = ctx.input(|i| i.time);
        if self.active_tab != self.last_tab {
            self.last_tab = self.active_tab;
            self.tab_switch_time = now;
        }
        let motion_t = if self.settings.reduce_motion {
            1.0_f32
        } else {
            let elapsed = ((now - self.tab_switch_time) as f32 / 0.26).clamp(0.0, 1.0);
            if elapsed < 1.0 {
                ctx.request_repaint();
            }
            1.0 - (1.0 - elapsed).powi(4)
        };

        egui::CentralPanel::default()
            .frame(egui::Frame::none().fill(colors.canvas).inner_margin(Margin::same(0.0)))
            .show(ctx, |ui| {
                // Subtle crystal ambient glow (static when reduce_motion is enabled)
                if self.settings.theme == AppTheme::Glass {
                    let rect = ui.max_rect();
                    let drift = if self.settings.reduce_motion {
                        0.0
                    } else {
                        (now as f32 * 0.30).sin() * 24.0
                    };
                    ui.painter().circle_filled(
                        egui::pos2(rect.center().x + drift, rect.top() + 140.0),
                        rect.width().max(rect.height()) * 0.36,
                        Color32::from_rgba_unmultiplied(120, 155, 220, 12),
                    );
                }

                let avail_w = ui.available_width();
                let content_w = avail_w.min(920.0);
                let pad_x = ((avail_w - content_w) * 0.5).max(16.0);

                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .show(ui, |ui| {
                        egui::Frame::none()
                            .inner_margin(Margin::symmetric(pad_x, 14.0))
                            .show(ui, |ui| {
                                ui.set_width(content_w);

                                // Optional update available banner
                                if !self.update_banner_dismissed {
                                    if let UpdateState::Available(ref info) = self.update_state {
                                        let ver = info.version.clone();
                                        let dl_url = info.download_url.clone();
                                        let rel_url = info.release_url.clone();
                                        egui::Frame::none()
                                            .fill(colors.surface)
                                            .stroke(Stroke::new(1.0_f32, colors.warn))
                                            .rounding(Rounding::same(12.0))
                                            .inner_margin(Margin::symmetric(14.0, 9.0))
                                            .show(ui, |ui| {
                                                ui.horizontal(|ui| {
                                                    ui.label(
                                                        RichText::new(format!(
                                                            "Update available: {} (current v{})",
                                                            ver, APP_VERSION
                                                        ))
                                                        .size(12.0)
                                                        .strong()
                                                        .color(colors.text_primary),
                                                    );
                                                    ui.with_layout(
                                                        egui::Layout::right_to_left(egui::Align::Center),
                                                        |ui| {
                                                            if ui.small_button("Dismiss").clicked() {
                                                                self.update_banner_dismissed = true;
                                                            }
                                                            if updater::is_safe_github_url(&rel_url)
                                                                && ui.small_button("Notes").clicked()
                                                            {
                                                                let _ = open::that(&rel_url);
                                                            }
                                                            if updater::is_safe_github_url(&dl_url)
                                                                && ui
                                                                    .button(RichText::new("Download").strong())
                                                                    .clicked()
                                                            {
                                                                let _ = open::that(&dl_url);
                                                            }
                                                        },
                                                    );
                                                });
                                            });
                                        ui.add_space(10.0);
                                    }
                                }

                                // 1. HT-IV300 Front-Panel VFD Display Cavity
                                self.render_vfd_panel(ctx, ui, &colors);
                                ui.add_space(12.0);

                                // 2. Prominent Hero Upload Card
                                self.render_hero_upload_card(ctx, ui, &colors);
                                ui.add_space(6.0);

                                // 3. Open Horizontal XMB Category Icon Bar
                                self.render_xmb_bar(ctx, ui, &colors);
                                ui.add_space(6.0 + (1.0 - motion_t) * 6.0);

                                // 4. Single Settings Card (matches cardXmbSettings)
                                let shown_tab = if self.active_tab == StudioTab::Queue {
                                    StudioTab::Video
                                } else {
                                    self.active_tab
                                };
                                let panel_heading = match shown_tab {
                                    StudioTab::Video => ("VIDEO SETTINGS", "Encoder & 1080p Settings"),
                                    StudioTab::Audio => ("AUDIO SETTINGS", "Surround 5.1, Upmix & DSP"),
                                    StudioTab::Subtitles => ("SUBTITLE SETTINGS", "Track & Embed Policy"),
                                    StudioTab::Output => ("OUTPUT & LIBRARY", "Folder & Media Library Naming"),
                                    StudioTab::Performance => ("PIPELINE & PC PERF", "Ordered FFmpeg Pipeline, GPU Backend & Threads"),
                                    StudioTab::Queue => ("VIDEO SETTINGS", "Encoder & 1080p Settings"),
                                };
                                egui::Frame::none()
                                    .fill(colors.surface)
                                    .stroke(Stroke::new(1.0_f32, colors.border))
                                    .rounding(Rounding::same(14.0))
                                    .inner_margin(Margin::same(16.0))
                                    .show(ui, |ui| {
                                        ui.set_width(ui.available_width());
                                        ui.horizontal(|ui| {
                                            ui.vertical(|ui| {
                                                ui.label(
                                                    RichText::new(panel_heading.0)
                                                        .size(12.0)
                                                        .strong()
                                                        .color(colors.text_primary),
                                                );
                                                ui.label(
                                                    RichText::new(panel_heading.1)
                                                        .size(11.0)
                                                        .color(colors.text_muted),
                                                );
                                            });
                                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                                let rst_btn = egui::Button::new(
                                                    RichText::new("RESET")
                                                        .size(10.5)
                                                        .monospace()
                                                        .color(colors.text_secondary),
                                                )
                                                .fill(colors.seg_track)
                                                .stroke(Stroke::new(1.0_f32, colors.border_strong))
                                                .rounding(Rounding::same(6.0))
                                                .min_size(Vec2::new(66.0, 26.0));
                                                if ui.add(rst_btn).clicked() {
                                                    self.settings = ConversionSettings::default();
                                                    save_prefs(&self.settings);
                                                    self.show_toast(ctx, "Settings reset to defaults");
                                                }
                                            });
                                        });
                                        ui.add_space(8.0);
                                        let div_r = ui.available_rect_before_wrap();
                                        ui.painter().line_segment(
                                            [
                                                egui::pos2(div_r.left(), div_r.top()),
                                                egui::pos2(div_r.right(), div_r.top()),
                                            ],
                                            Stroke::new(1.0_f32, colors.border),
                                        );
                                        ui.add_space(10.0);

                                        ui.set_opacity(motion_t.clamp(0.15, 1.0));
                                        match shown_tab {
                                            StudioTab::Video | StudioTab::Queue => self.render_video_tab(ui, &colors),
                                            StudioTab::Performance => self.render_performance_tab(ui, &colors),
                                            StudioTab::Audio => self.render_audio_tab(ui, &colors),
                                            StudioTab::Subtitles => self.render_subtitles_tab(ui, &colors),
                                            StudioTab::Output => self.render_output_tab(ui, &colors),
                                        }
                                    });

                                ui.add_space(12.0);

                                // 5. Conversion Queue Card (always visible underneath, matching Android 1:1)
                                self.render_queue_card(ctx, ui, &colors);
                                ui.add_space(16.0);
                            });
                    });
            });

        self.render_modals(ctx, &colors);

        // Toast notification (smoothly slides & fades above bottom transport rail)
        let toast_active = self
            .toast
            .as_ref()
            .map(|(_, expires)| ctx.input(|i| i.time) < *expires)
            .unwrap_or(false);
        let toast_alpha = if self.settings.reduce_motion {
            if toast_active { 1.0 } else { 0.0 }
        } else {
            ctx.animate_value_with_time(
                egui::Id::new("iv300_toast_alpha"),
                if toast_active { 1.0 } else { 0.0 },
                0.22,
            )
        };
        if let Some((msg, expires)) = self.toast.clone() {
            if ctx.input(|i| i.time) < expires || toast_alpha > 0.02 {
                let y_offset = -112.0 + (1.0 - toast_alpha) * 14.0;
                egui::Area::new(egui::Id::new("iv300_toast"))
                    .order(egui::Order::Tooltip)
                    .anchor(egui::Align2::CENTER_BOTTOM, Vec2::new(0.0, y_offset))
                    .show(ctx, |ui| {
                        ui.set_opacity(toast_alpha);
                        egui::Frame::none()
                            .fill(colors.raised)
                            .stroke(Stroke::new(1.0_f32, colors.border_strong))
                            .rounding(Rounding::same(99.0))
                            .inner_margin(Margin::symmetric(16.0, 8.0))
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(msg).size(12.0).color(colors.text_primary));
                                    if self.last_removed.is_some()
                                        && !self.is_running
                                        && ui
                                            .small_button(
                                                RichText::new("Undo").strong().color(colors.accent),
                                            )
                                            .clicked()
                                    {
                                        if let Some((idx, item)) = self.last_removed.take() {
                                            let pos = idx.min(self.queue.len());
                                            self.queue.insert(pos, item);
                                            self.selected_idx = Some(pos);
                                        }
                                        self.toast = None;
                                    }
                                });
                            });
                    });
                if !toast_active && toast_alpha <= 0.02 {
                    self.toast = None;
                    self.last_removed = None;
                }
            } else {
                self.toast = None;
                self.last_removed = None;
            }
        }
    }
}
