#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod ffmpeg;
mod models;
mod plex;
mod tray;
mod updater;

use app::Iv300App;
use eframe::egui;
use models::{APP_NAME, APP_VERSION};

const EMBEDDED_ICON_PNG: &[u8] = include_bytes!("../icon-256.png");

pub fn load_app_icon_rgba() -> Option<(Vec<u8>, u32, u32)> {
    let img = image::load_from_memory(EMBEDDED_ICON_PNG).ok()?.into_rgba8();
    let (w, h) = img.dimensions();
    Some((img.into_raw(), w, h))
}

fn main() -> eframe::Result<()> {
    let mut viewport = egui::ViewportBuilder::default()
        .with_inner_size([1160.0, 760.0])
        .with_min_inner_size([860.0, 580.0])
        .with_title(format!("{} v{} — HT-IV300 Converter", APP_NAME, APP_VERSION))
        .with_drag_and_drop(true);

    let icon_rgba = load_app_icon_rgba();
    if let Some((ref rgba, width, height)) = icon_rgba {
        viewport = viewport.with_icon(egui::IconData {
            rgba: rgba.clone(),
            width,
            height,
        });
    }

    let options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    eframe::run_native(
        APP_NAME,
        options,
        Box::new(move |cc| Ok(Box::new(Iv300App::new(cc, icon_rgba)))),
    )
}
