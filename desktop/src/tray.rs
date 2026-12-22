use tray_icon::menu::{Menu, MenuEvent, MenuId, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrayAction {
    Show,
    Stop,
    Quit,
}

pub struct SystemTray {
    tray: TrayIcon,
    show_id: MenuId,
    stop_id: MenuId,
    quit_id: MenuId,
    last_tooltip: String,
}

impl SystemTray {
    pub fn new(icon_rgba: Vec<u8>, width: u32, height: u32) -> Option<Self> {
        let icon = Icon::from_rgba(icon_rgba, width, height).ok()?;

        let show_item = MenuItem::new("Show IV300 Converter", true, None);
        let stop_item = MenuItem::new("Stop Conversion", true, None);
        let sep = PredefinedMenuItem::separator();
        let quit_item = MenuItem::new("Quit", true, None);

        let show_id = show_item.id().clone();
        let stop_id = stop_item.id().clone();
        let quit_id = quit_item.id().clone();

        let menu = Menu::new();
        menu.append_items(&[&show_item, &stop_item, &sep, &quit_item])
            .ok()?;

        let initial_tooltip = "IV300 Converter — Idle".to_string();
        let tray = TrayIconBuilder::new()
            .with_menu(Box::new(menu))
            .with_tooltip(&initial_tooltip)
            .with_icon(icon)
            .build()
            .ok()?;

        Some(Self {
            tray,
            show_id,
            stop_id,
            quit_id,
            last_tooltip: initial_tooltip,
        })
    }

    pub fn poll(&self) -> Option<TrayAction> {
        while let Ok(ev) = TrayIconEvent::receiver().try_recv() {
            match ev {
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
                | TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                } => return Some(TrayAction::Show),
                _ => {}
            }
        }

        while let Ok(ev) = MenuEvent::receiver().try_recv() {
            if ev.id == self.show_id {
                return Some(TrayAction::Show);
            } else if ev.id == self.stop_id {
                return Some(TrayAction::Stop);
            } else if ev.id == self.quit_id {
                return Some(TrayAction::Quit);
            }
        }

        None
    }

    pub fn set_tooltip(&mut self, text: &str) {
        if self.last_tooltip != text {
            let _ = self.tray.set_tooltip(Some(text));
            self.last_tooltip = text.to_string();
        }
    }
}
