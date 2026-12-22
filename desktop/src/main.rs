#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod ffmpeg;
mod models;
mod plex;

use app::Iv300App;
use eframe::egui;
use models::{APP_NAME, APP_VERSION};

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([1160.0, 760.0])
            .with_min_inner_size([860.0, 580.0])
            .with_title(format!("{} v{} — Sony HT-IV300 Converter", APP_NAME, APP_VERSION))
            .with_drag_and_drop(true),
        ..Default::default()
    };

    eframe::run_native(
        APP_NAME,
        options,
        Box::new(|cc| Ok(Box::new(Iv300App::new(cc)))),
    )
}
