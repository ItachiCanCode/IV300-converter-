use crate::ffmpeg::{self, FfmpegPair, WorkerEvent};
use crate::models::{
    load_prefs, save_prefs, AppTheme, AudioBitrate, AudioFormat, AudioMode, ConversionSettings,
    CpuThreadLimit, EncoderMode, QueueExportPayload, QueueItem, QueueStatus, ScaleMode,
    SpeedPreset, StudioTab, SubtitleMode, APP_NAME, APP_VERSION,
};
use crate::plex::{compute_output_path, estimate_output_size_bytes, format_byte_size, format_eta};
use crate::tray::{SystemTray, TrayAction};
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
    sidebar: Color32,
    surface: Color32,
    raised: Color32,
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
        match s.theme {
            AppTheme::Glass => {
                let a = (s.glass_opacity.clamp(0.15, 0.95) * 255.0) as u8;
                let rim = (0.18 + s.specular_intensity.clamp(0.0, 1.0) * 0.24) * 255.0;
                Self {
                    canvas: Color32::from_rgb(5, 8, 20),
                    sidebar: Color32::from_rgba_unmultiplied(15, 22, 40, a.saturating_add(48)),
                    surface: Color32::from_rgba_unmultiplied(16, 24, 44, a.saturating_add(30)),
                    raised: Color32::from_rgba_unmultiplied(24, 34, 60, a.saturating_add(58)),
                    border: Color32::from_rgba_unmultiplied(255, 255, 255, rim as u8),
                    border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 76),
                    text_primary: Color32::from_rgb(245, 247, 252),
                    text_secondary: Color32::from_rgb(190, 203, 224),
                    text_muted: Color32::from_rgb(122, 138, 165),
                    accent: Color32::from_rgb(41, 151, 255),
                    accent_fg: Color32::WHITE,
                    ok: Color32::from_rgb(52, 211, 153),
                    warn: Color32::from_rgb(251, 191, 36),
                    danger: Color32::from_rgb(239, 68, 68),
                }
            }
            AppTheme::Slate => Self {
                canvas: Color32::from_rgb(7, 8, 11),
                sidebar: Color32::from_rgb(11, 13, 18),
                surface: Color32::from_rgb(15, 18, 24),
                raised: Color32::from_rgb(21, 25, 35),
                border: Color32::from_rgba_unmultiplied(255, 255, 255, 22),
                border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 44),
                text_primary: Color32::from_rgb(244, 245, 247),
                text_secondary: Color32::from_rgb(152, 162, 179),
                text_muted: Color32::from_rgb(102, 112, 133),
                accent: Color32::from_rgb(96, 165, 250),
                accent_fg: Color32::from_rgb(6, 9, 15),
                ok: Color32::from_rgb(16, 185, 129),
                warn: Color32::from_rgb(245, 158, 11),
                danger: Color32::from_rgb(239, 68, 68),
            },
            AppTheme::Dark => Self {
                canvas: Color32::BLACK,
                sidebar: Color32::from_rgb(10, 11, 14),
                surface: Color32::from_rgb(14, 16, 21),
                raised: Color32::from_rgb(22, 25, 32),
                border: Color32::from_rgba_unmultiplied(255, 255, 255, 28),
                border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 52),
                text_primary: Color32::from_rgb(241, 245, 249),
                text_secondary: Color32::from_rgb(148, 163, 184),
                text_muted: Color32::from_rgb(100, 116, 139),
                accent: Color32::from_rgb(129, 140, 248),
                accent_fg: Color32::WHITE,
                ok: Color32::from_rgb(52, 211, 153),
                warn: Color32::from_rgb(251, 191, 36),
                danger: Color32::from_rgb(239, 68, 68),
            },
            AppTheme::Light => Self {
                canvas: Color32::from_rgb(246, 247, 249),
                sidebar: Color32::WHITE,
                surface: Color32::WHITE,
                raised: Color32::from_rgb(241, 245, 249),
                border: Color32::from_rgba_unmultiplied(15, 23, 42, 26),
                border_strong: Color32::from_rgba_unmultiplied(15, 23, 42, 52),
                text_primary: Color32::from_rgb(15, 23, 42),
                text_secondary: Color32::from_rgb(71, 85, 105),
                text_muted: Color32::from_rgb(100, 116, 139),
                accent: Color32::from_rgb(0, 102, 204),
                accent_fg: Color32::WHITE,
                ok: Color32::from_rgb(5, 150, 105),
                warn: Color32::from_rgb(217, 119, 6),
                danger: Color32::from_rgb(220, 38, 38),
            },
        }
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

        Self {
            settings,
            active_tab: StudioTab::Queue,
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
        }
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
        visuals.window_fill = c.surface;
        visuals.window_stroke = Stroke::new(1.0_f32, c.border_strong);
        visuals.window_rounding = Rounding::same(18.0);
        visuals.widgets.inactive.rounding = Rounding::same(10.0);
        visuals.widgets.hovered.rounding = Rounding::same(10.0);
        visuals.widgets.active.rounding = Rounding::same(10.0);
        visuals.widgets.inactive.bg_fill = c.raised;
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, c.text_primary);
        visuals.widgets.hovered.bg_fill = c.accent.linear_multiply(0.18);
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, c.border_strong);
        visuals.selection.bg_fill = c.accent;
        visuals.selection.stroke = Stroke::new(1.0_f32, c.accent_fg);
        ctx.set_visuals(visuals);
    }

    fn drain_events(&mut self, ctx: &egui::Context) {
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

    fn render_sidebar(&mut self, ctx: &egui::Context, c: &ThemeColors) {
        egui::SidePanel::left("iv300_sidebar")
            .exact_width(228.0)
            .resizable(false)
            .frame(
                egui::Frame::none()
                    .fill(c.sidebar)
                    .inner_margin(Margin::symmetric(14.0, 16.0))
                    .stroke(Stroke::new(1.0_f32, c.border)),
            )
            .show(ctx, |ui| {
                // Brand
                ui.horizontal(|ui| {
                    if let Some(ref tex) = self.app_icon_tex {
                        ui.add(
                            egui::Image::new(tex)
                                .fit_to_exact_size(Vec2::splat(32.0))
                                .rounding(Rounding::same(8.0)),
                        );
                    } else {
                        let (rect, _) = ui.allocate_exact_size(Vec2::splat(32.0), egui::Sense::hover());
                        ui.painter()
                            .rect_filled(rect, Rounding::same(8.0), Color32::from_rgb(18, 72, 142));
                        ui.painter()
                            .rect_stroke(rect, Rounding::same(8.0), Stroke::new(1.0_f32, c.border));
                    }
                    ui.vertical(|ui| {
                        ui.label(RichText::new(APP_NAME).size(14.0).strong().color(c.text_primary));
                        ui.label(
                            RichText::new(format!("HT-IV300 · v{}", APP_VERSION))
                                .size(10.5)
                                .monospace()
                                .color(c.text_muted),
                        );
                    });
                });

                ui.add_space(16.0);
                ui.label(
                    RichText::new("WORKSPACE")
                        .size(10.0)
                        .strong()
                        .color(c.text_muted),
                );
                ui.add_space(6.0);

                for tab in StudioTab::ALL {
                    let active = self.active_tab == tab;
                    let fill_t = ctx.animate_value_with_time(
                        egui::Id::new(("nav_tab", tab.title())),
                        if active { 1.0 } else { 0.0 },
                        0.18,
                    );
                    let row_bg = Color32::from_rgba_unmultiplied(
                        c.accent.r(),
                        c.accent.g(),
                        c.accent.b(),
                        (fill_t * 36.0) as u8,
                    );
                    let trailing = if tab == StudioTab::Queue {
                        self.queue.len().to_string()
                    } else {
                        tab.key_hint().to_string()
                    };

                    let resp = egui::Frame::none()
                        .fill(row_bg)
                        .rounding(Rounding::same(10.0))
                        .inner_margin(Margin::symmetric(10.0, 7.0))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                ui.label(
                                    RichText::new(tab.title())
                                        .size(13.0)
                                        .strong()
                                        .color(if active { c.text_primary } else { c.text_secondary }),
                                );
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    ui.label(
                                        RichText::new(trailing)
                                            .size(10.5)
                                            .monospace()
                                            .color(c.text_muted),
                                    );
                                });
                            });
                        })
                        .response
                        .interact(egui::Sense::click());
                    if resp.clicked() {
                        self.active_tab = tab;
                    }
                    ui.add_space(2.0);
                }

                ui.with_layout(egui::Layout::bottom_up(egui::Align::LEFT), |ui| {
                    let engine_label = match &self.ffmpeg {
                        Some(f) if !f.hw_encoders.is_empty() => f.hw_encoders[0].to_uppercase(),
                        Some(_) => "CPU X264 READY".to_string(),
                        None => "NO FFMPEG".to_string(),
                    };
                    ui.label(
                        RichText::new(engine_label)
                            .size(10.0)
                            .monospace()
                            .color(c.text_muted),
                    );
                    ui.add_space(6.0);
                    if ui
                        .add(egui::Button::new("Appearance & Glass").min_size(Vec2::new(ui.available_width(), 30.0)))
                        .clicked()
                    {
                        self.show_settings = true;
                    }
                    ui.add_space(4.0);
                    let ff_text = if self.ffmpeg.is_some() {
                        "● FFmpeg Ready"
                    } else {
                        "○ Install FFmpeg"
                    };
                    let ff_color = if self.ffmpeg.is_some() { c.ok } else { c.warn };
                    if ui
                        .add(
                            egui::Button::new(RichText::new(ff_text).color(ff_color))
                                .min_size(Vec2::new(ui.available_width(), 30.0)),
                        )
                        .clicked()
                    {
                        self.show_ffmpeg_help = true;
                    }
                });
            });
    }

    fn render_monitor_strip(&self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
        let smooth_pct = ctx.animate_value_with_time(
            egui::Id::new("vfd_smooth_pct"),
            self.current_pct / 100.0,
            0.22,
        );
        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border))
            .rounding(Rounding::same(16.0))
            .inner_margin(Margin::symmetric(16.0, 12.0))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    let dot_color = if self.is_running { c.accent } else { c.text_muted };
                    let (drect, _) = ui.allocate_exact_size(Vec2::splat(10.0), egui::Sense::hover());
                    ui.painter().circle_filled(drect.center(), 4.2, dot_color);
                    ui.vertical(|ui| {
                        ui.label(
                            RichText::new(self.current_pipeline.as_str())
                                .size(12.5)
                                .strong()
                                .monospace()
                                .color(if self.is_running { c.accent } else { c.text_primary }),
                        );
                        ui.label(
                            RichText::new(format!(
                                "{} · {} · HIGH@L4.1 · {}",
                                self.status_line,
                                self.settings.scale_mode.label().to_uppercase(),
                                self.settings.audio_format.label().to_uppercase()
                            ))
                            .size(10.5)
                            .monospace()
                            .color(c.text_secondary),
                        );
                    });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.vertical(|ui| {
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                ui.label(
                                    RichText::new(format!("{:.1}%", self.current_pct))
                                        .size(22.0)
                                        .strong()
                                        .monospace()
                                        .color(c.text_primary),
                                );
                            });
                            ui.label(
                                RichText::new(format!(
                                    "SPD {} · ETA {} · Overall {:.0}%",
                                    self.current_speed, self.eta_str, self.overall_pct
                                ))
                                .size(10.5)
                                .monospace()
                                .color(c.text_muted),
                            );
                        });
                    });
                });
                ui.add_space(8.0);
                let bar_h = 5.0;
                let (rect, _) =
                    ui.allocate_exact_size(Vec2::new(ui.available_width(), bar_h), egui::Sense::hover());
                ui.painter()
                    .rect_filled(rect, Rounding::same(99.0), c.border);
                let mut fill_rect = rect;
                fill_rect.set_width((rect.width() * smooth_pct.clamp(0.0, 1.0)).max(0.0));
                if fill_rect.width() > 0.5 {
                    ui.painter()
                        .rect_filled(fill_rect, Rounding::same(99.0), c.accent);
                }
            });
    }

    fn render_queue_tab(&mut self, ctx: &egui::Context, ui: &mut egui::Ui, c: &ThemeColors) {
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

        ui.horizontal(|ui| {
            let summary = if total_est > 0 {
                format!(
                    "{} {} · Est. ~{}",
                    self.queue.len(),
                    if self.queue.len() == 1 { "file" } else { "files" },
                    format_byte_size(total_est)
                )
            } else {
                format!(
                    "{} {}",
                    self.queue.len(),
                    if self.queue.len() == 1 { "file" } else { "files" }
                )
            };
            ui.label(RichText::new(summary).size(12.0).monospace().color(c.text_secondary));
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui
                    .add_enabled(!self.is_running, egui::Button::new("Clear Queue"))
                    .clicked()
                {
                    self.queue.clear();
                    self.selected_idx = None;
                    self.overall_pct = 0.0;
                    self.current_pct = 0.0;
                    self.status_line = "READY FOR QUEUE".to_string();
                }
                if ui
                    .button(if self.show_log { "Hide Log" } else { "Console Log" })
                    .clicked()
                {
                    self.show_log = !self.show_log;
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
                            egui::Button::new(format!("Retry Failed ({})", failed_count)),
                        )
                        .clicked()
                {
                    self.retry_failed(ctx);
                }
            });
        });
        ui.add_space(10.0);

        let mut remove_idx: Option<usize> = None;
        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border))
            .rounding(Rounding::same(16.0))
            .inner_margin(Margin::same(8.0))
            .show(ui, |ui| {
                if self.queue.is_empty() {
                    ui.vertical_centered(|ui| {
                        ui.add_space(38.0);
                        ui.label(
                            RichText::new("Your queue is empty")
                                .size(15.0)
                                .strong()
                                .color(c.text_primary),
                        );
                        ui.add_space(4.0);
                        ui.label(
                            RichText::new("Drop MKV, MP4, AVI, MOV, or M2TS files here or click + Files.")
                                .size(12.5)
                                .color(c.text_secondary),
                        );
                        ui.add_space(12.0);
                        ui.horizontal(|ui| {
                            if ui.button("+ Add Files").clicked() {
                                self.pick_files(ctx);
                            }
                            if ui.button("+ Add Folder").clicked() {
                                self.pick_folder(ctx);
                            }
                        });
                        ui.add_space(38.0);
                    });
                } else {
                    egui::ScrollArea::vertical()
                        .max_height(340.0)
                        .auto_shrink([false, true])
                        .show(ui, |ui| {
                            for (i, item) in self.queue.iter().enumerate() {
                                let selected = self.selected_idx == Some(i);
                                let bg = if selected {
                                    c.accent.linear_multiply(0.12)
                                } else {
                                    Color32::TRANSPARENT
                                };
                                let resp = egui::Frame::none()
                                    .fill(bg)
                                    .rounding(Rounding::same(10.0))
                                    .inner_margin(Margin::symmetric(10.0, 9.0))
                                    .show(ui, |ui| {
                                        ui.set_width(ui.available_width());
                                        ui.horizontal(|ui| {
                                            ui.vertical(|ui| {
                                                ui.label(
                                                    RichText::new(item.file_name())
                                                        .size(13.0)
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
                                                        parts.push(format!(
                                                            "Est. ~{}",
                                                            format_byte_size(est)
                                                        ));
                                                    }
                                                    parts.join(" · ")
                                                } else {
                                                    "Probing media...".to_string()
                                                };
                                                ui.label(
                                                    RichText::new(meta)
                                                        .size(11.0)
                                                        .monospace()
                                                        .color(c.text_secondary),
                                                );
                                            });
                                            ui.with_layout(
                                                egui::Layout::right_to_left(egui::Align::Center),
                                                |ui| {
                                                    if !self.is_running
                                                        && ui.small_button("×").clicked()
                                                    {
                                                        remove_idx = Some(i);
                                                    }
                                                    let st_color = match item.status {
                                                        QueueStatus::Done | QueueStatus::Skipped => {
                                                            c.ok
                                                        }
                                                        QueueStatus::Converting => c.accent,
                                                        QueueStatus::Error(_) => c.danger,
                                                        QueueStatus::Stopped => c.warn,
                                                        QueueStatus::Queued => c.text_secondary,
                                                    };
                                                    ui.label(
                                                        RichText::new(
                                                            item.status.label(item.progress_pct),
                                                        )
                                                        .size(11.0)
                                                        .monospace()
                                                        .color(st_color),
                                                    );
                                                },
                                            );
                                        });
                                    })
                                    .response
                                    .interact(egui::Sense::click());
                                if resp.clicked() {
                                    self.selected_idx = Some(i);
                                }
                            }
                        });
                }
            });

        if let Some(idx) = remove_idx {
            self.queue.remove(idx);
            self.selected_idx = if self.queue.is_empty() {
                None
            } else {
                Some(idx.min(self.queue.len() - 1))
            };
        }

        ui.add_space(10.0);
        egui::Frame::none()
            .fill(c.surface)
            .stroke(Stroke::new(1.0_f32, c.border))
            .rounding(Rounding::same(12.0))
            .inner_margin(Margin::symmetric(12.0, 9.0))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new("LIBRARY TARGET").size(10.5).strong().color(c.text_muted));
                    ui.label(
                        RichText::new(self.selected_plex_preview())
                            .size(11.5)
                            .monospace()
                            .color(c.text_secondary),
                    );
                });
            });

        if self.show_log {
            ui.add_space(10.0);
            egui::Frame::none()
                .fill(Color32::from_rgb(4, 6, 12))
                .stroke(Stroke::new(1.0_f32, c.border))
                .rounding(Rounding::same(12.0))
                .inner_margin(Margin::same(10.0))
                .show(ui, |ui| {
                    egui::ScrollArea::vertical().max_height(130.0).show(ui, |ui| {
                        for line in &self.logs {
                            ui.label(
                                RichText::new(line.as_str())
                                    .size(10.5)
                                    .monospace()
                                    .color(c.text_secondary),
                            );
                        }
                    });
                });
        }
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
                    ui.label(RichText::new("HDR to SDR Tone Mapping").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Converts 10-bit HDR to clean BT.709 SDR via zscale + hable.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.tonemap_hdr, "").changed();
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

        setting_card(ui, c, |ui| {
            ui.label(RichText::new("Detected Desktop Hardware").size(13.5).strong().color(c.text_primary));
            ui.label(
                RichText::new(format!("{} CPU logical threads · Encoders: {}", cores, detected))
                    .size(11.5)
                    .monospace()
                    .color(c.accent),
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
                    ui.label(RichText::new("Upmix Stereo to 5.1").size(13.5).strong().color(c.text_primary));
                    ui.label(RichText::new("Expands 2.0 stereo tracks into 5.1 surround channels.").size(11.5).color(c.text_secondary));
                });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    changed |= ui.checkbox(&mut self.settings.upmix_stereo, "").changed();
                });
            });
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
                    ui.label(RichText::new("System Tray (Background Processing)").strong().color(c.text_primary));
                    changed |= ui
                        .checkbox(&mut self.settings.minimize_to_tray, "Minimize to system tray when closed")
                        .changed();
                    if self.settings.minimize_to_tray {
                        changed |= ui
                            .checkbox(&mut self.settings.tray_only_when_converting, "Only hide while converting")
                            .changed();
                    }
                    ui.add_space(12.0);
                    if ui.button("Reset to Defaults").clicked() {
                        self.settings = ConversionSettings::default();
                        changed = true;
                    }
                });
            self.show_settings = open;
            if changed {
                save_prefs(&self.settings);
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
    }
}

fn setting_card(ui: &mut egui::Ui, c: &ThemeColors, add_contents: impl FnOnce(&mut egui::Ui)) {
    egui::Frame::none()
        .fill(c.surface)
        .stroke(Stroke::new(1.0_f32, c.border))
        .rounding(Rounding::same(16.0))
        .inner_margin(Margin::symmetric(16.0, 14.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add_contents(ui);
        });
    ui.add_space(10.0);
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

        // Keyboard shortcuts (1-6 switch tabs, Ctrl/Cmd+O adds files, Esc closes modals)
        ctx.input(|i| {
            if i.key_pressed(egui::Key::Escape) {
                self.show_settings = false;
                self.show_ffmpeg_help = false;
            }
            if !i.modifiers.ctrl && !i.modifiers.command && !i.modifiers.alt {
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

        self.render_sidebar(ctx, &colors);

        egui::CentralPanel::default()
            .frame(
                egui::Frame::none()
                    .fill(colors.canvas)
                    .inner_margin(Margin::symmetric(24.0, 20.0)),
            )
            .show(ctx, |ui| {
                // Header
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(
                            RichText::new(self.active_tab.page_title())
                                .size(22.0)
                                .strong()
                                .color(colors.text_primary),
                        );
                        ui.label(
                            RichText::new(self.active_tab.subtitle())
                                .size(12.5)
                                .color(colors.text_secondary),
                        );
                    });
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let primary_label = if self.is_running {
                            "Stop Conversion"
                        } else {
                            "Start Conversion"
                        };
                        let primary_btn = egui::Button::new(
                            RichText::new(primary_label)
                                .strong()
                                .color(if self.is_running {
                                    Color32::WHITE
                                } else {
                                    colors.accent_fg
                                }),
                        )
                        .fill(if self.is_running {
                            colors.danger
                        } else {
                            colors.accent
                        })
                        .rounding(Rounding::same(99.0))
                        .min_size(Vec2::new(136.0, 34.0));
                        if ui.add(primary_btn).clicked() {
                            self.start_or_stop(ctx);
                        }
                        if ui.add(egui::Button::new("Output").min_size(Vec2::new(66.0, 34.0))).clicked() {
                            self.open_output_folder(ctx);
                        }
                        if ui.add(egui::Button::new("+ Folder").min_size(Vec2::new(78.0, 34.0))).clicked() {
                            self.pick_folder(ctx);
                        }
                        if ui.add(egui::Button::new("+ Files").min_size(Vec2::new(72.0, 34.0))).clicked() {
                            self.pick_files(ctx);
                        }
                    });
                });

                ui.add_space(16.0);
                self.render_monitor_strip(ctx, ui, &colors);
                ui.add_space(16.0);

                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .show(ui, |ui| match self.active_tab {
                        StudioTab::Queue => self.render_queue_tab(ctx, ui, &colors),
                        StudioTab::Video => self.render_video_tab(ui, &colors),
                        StudioTab::Performance => self.render_performance_tab(ui, &colors),
                        StudioTab::Audio => self.render_audio_tab(ui, &colors),
                        StudioTab::Subtitles => self.render_subtitles_tab(ui, &colors),
                        StudioTab::Output => self.render_output_tab(ui, &colors),
                    });
            });

        self.render_modals(ctx, &colors);

        // Toast notification
        if let Some((msg, expires)) = self.toast.clone() {
            if ctx.input(|i| i.time) < expires {
                egui::Area::new(egui::Id::new("iv300_toast"))
                    .anchor(egui::Align2::CENTER_BOTTOM, Vec2::new(0.0, -22.0))
                    .show(ctx, |ui| {
                        egui::Frame::none()
                            .fill(colors.raised)
                            .stroke(Stroke::new(1.0_f32, colors.border_strong))
                            .rounding(Rounding::same(99.0))
                            .inner_margin(Margin::symmetric(16.0, 8.0))
                            .show(ui, |ui| {
                                ui.label(RichText::new(msg).size(12.0).color(colors.text_primary));
                            });
                    });
            } else {
                self.toast = None;
            }
        }
    }
}
