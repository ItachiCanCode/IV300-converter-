"""Obsidian Chrome & Monochrome Glass themes and Qt stylesheet generator."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

from .models import AppTheme

ACCENT_PRESETS: Tuple[Tuple[str, str], ...] = (
    ("Ice White", "#f2f5f8"),
    ("Sapphire", "#2997ff"),
    ("Violet", "#9b87f5"),
    ("Emerald", "#34d399"),
    ("Amber", "#f59e0b"),
)


@dataclass(frozen=True)
class ThemePalette:
    name: str
    is_light: bool
    bg: str
    rail: str
    card: str
    control: str
    control_hover: str
    border: str
    border_strong: str
    text_primary: str
    text_secondary: str
    text_muted: str
    accent: str
    accent_text: str
    success: str
    danger: str
    vfd_bg: str
    vfd_border: str


def build_palette(theme: AppTheme, accent_index: int = 0) -> ThemePalette:
    accent_hex = ACCENT_PRESETS[max(0, min(len(ACCENT_PRESETS) - 1, accent_index))][1]
    if theme == AppTheme.LIGHT:
        accent = "#0a0d12" if accent_index == 0 else accent_hex
        return ThemePalette(
            name="light",
            is_light=True,
            bg="#f3f5f8",
            rail="#ffffff",
            card="#ffffff",
            control="#eef1f6",
            control_hover="#e4e8f0",
            border="rgba(15, 23, 42, 0.12)",
            border_strong="rgba(15, 23, 42, 0.24)",
            text_primary="#0b1018",
            text_secondary="#334155",
            text_muted="#64748b",
            accent=accent,
            accent_text="#ffffff",
            success="#059669",
            danger="#dc2626",
            vfd_bg="#0d1118",
            vfd_border="rgba(15, 23, 42, 0.18)",
        )

    if theme == AppTheme.SLATE:
        bg, rail, card, ctrl, hover = "#080b10", "#0c1018", "#0d121b", "#131924", "#182130"
    elif theme == AppTheme.DARK:
        bg, rail, card, ctrl, hover = "#000000", "#040507", "#050608", "#0b0d12", "#11151d"
    else:  # Liquid Glass (default obsidian monochrome matching web preview 1:1)
        bg, rail, card, ctrl, hover = "#000000", "#07090e", "#07090d", "#0c1018", "#0f141d"

    accent_text = "#040507" if accent_index in (0, 3, 4) else "#ffffff"
    return ThemePalette(
        name=theme.value,
        is_light=False,
        bg=bg,
        rail=rail,
        card=card,
        control=ctrl,
        control_hover=hover,
        border="rgba(255, 255, 255, 0.11)",
        border_strong="rgba(255, 255, 255, 0.22)",
        text_primary="#f2f5f8",
        text_secondary="#d4dce6",
        text_muted="#9aa3ae",
        accent=accent_hex,
        accent_text=accent_text,
        success="#34d399",
        danger="#ef4444",
        vfd_bg="#030407",
        vfd_border="rgba(255, 255, 255, 0.14)",
    )


def build_stylesheet(p: ThemePalette) -> str:
    mono_family = "'Cascadia Mono', 'JetBrains Mono', 'Consolas', 'Menlo', monospace"
    ui_family = "'Segoe UI Variable Text', 'Segoe UI', 'Inter', 'SF Pro Text', sans-serif"
    return f"""
QWidget {{
    font-family: {ui_family};
    color: {p.text_primary};
    font-size: 12.5px;
}}
QMainWindow, QDialog {{
    background-color: {p.bg};
}}
QScrollArea {{
    background: transparent;
    border: none;
}}
QScrollArea > QWidget > QWidget {{
    background: transparent;
}}
QScrollBar:vertical {{
    background: transparent;
    width: 7px;
    margin: 2px 1px;
}}
QScrollBar::handle:vertical {{
    background: {p.border_strong};
    border-radius: 3px;
    min-height: 28px;
}}
QScrollBar::handle:vertical:hover {{
    background: {p.text_muted};
}}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical,
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{
    background: none;
    height: 0px;
}}
QFrame#TopRail, QFrame#BottomStrip, QFrame#BottomTransport {{
    background-color: {p.rail};
    border: none;
}}
QFrame#TopRail {{
    border-bottom: 1px solid {p.border};
}}
QFrame#BottomStrip {{
    border-top: 1px solid {p.border};
}}
QFrame#BottomTransport {{
    border-top: 1px solid {p.border};
}}
QFrame#HeroCard {{
    background-color: {p.card};
    border: 1px solid {p.border_strong};
    border-radius: 16px;
}}
QFrame#Card {{
    background-color: {p.card};
    border: 1px solid {p.border};
    border-radius: 14px;
}}
QFrame#LogDrawer {{
    background-color: {'#f8fafc' if p.is_light else '#05070c'};
    border: 1px solid {p.border_strong};
    border-radius: 10px;
}}
QFrame#SectionDivider {{
    background-color: {p.border};
    max-height: 1px;
    min-height: 1px;
}}
QLabel#BrandTitle {{
    font-size: 14.5px;
    font-weight: 700;
    letter-spacing: 2.2px;
    color: {p.text_primary};
}}
QLabel#CardTitle {{
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 1.4px;
    color: {p.text_primary};
}}
QLabel#CardSubtitle {{
    font-size: 11px;
    color: {p.text_muted};
}}
QLabel#FieldLabel {{
    font-size: 12px;
    font-weight: 600;
    color: {p.text_primary};
}}
QLabel#FieldHint {{
    font-size: 10.5px;
    color: {p.text_muted};
}}
QLabel#MonoLabel {{
    font-family: {mono_family};
    font-size: 10.5px;
    color: {p.text_muted};
}}
QLabel#MonoValue {{
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    color: {p.text_secondary};
}}
QPushButton#HeroPrimary {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: none;
    border-radius: 12px;
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 1.1px;
    min-height: 48px;
    padding: 0 20px;
}}
QPushButton#HeroPrimary:hover {{
    background-color: {'#1e293b' if p.is_light else '#e6ecf5'};
}}
QPushButton#HeroPrimary:pressed {{
    background-color: {'#334155' if p.is_light else '#cfd8e3'};
}}
QPushButton#HeroSecondary {{
    background-color: {p.control};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    border-radius: 12px;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.9px;
    min-height: 48px;
    padding: 0 16px;
}}
QPushButton#HeroSecondary:hover {{
    background-color: {p.control_hover};
}}
QPushButton#StartBtn {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: none;
    border-radius: 12px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1.1px;
    min-height: 44px;
    padding: 0 20px;
}}
QPushButton#StartBtn:hover {{
    background-color: {'#1e293b' if p.is_light else '#e6ecf5'};
}}
QPushButton#StopBtn {{
    background-color: {p.danger};
    color: #ffffff;
    border: none;
    border-radius: 12px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1.1px;
    min-height: 44px;
    padding: 0 20px;
}}
QPushButton#StopBtn:hover {{
    background-color: #f87171;
}}
QPushButton#RailIconBtn {{
    background-color: {p.control};
    border: 1px solid {p.border_strong};
    border-radius: 9px;
    min-width: 38px;
    max-width: 38px;
    min-height: 38px;
    max-height: 38px;
}}
QPushButton#RailIconBtn:hover {{
    background-color: {p.control_hover};
    border: 1px solid {p.text_muted};
}}
QPushButton#LogBtn {{
    background-color: {p.control};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    border-radius: 10px;
    font-family: {mono_family};
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.9px;
    min-width: 72px;
    min-height: 44px;
}}
QPushButton#LogBtn:hover {{
    background-color: {p.control_hover};
}}
QPushButton#LogBtn[active="true"] {{
    border: 1px solid {p.accent};
    color: {p.accent};
}}
QPushButton#GhostBtn {{
    background-color: {p.control};
    color: {p.text_secondary};
    border: 1px solid {p.border};
    border-radius: 7px;
    font-family: {mono_family};
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.7px;
    padding: 5px 10px;
}}
QPushButton#GhostBtn:hover {{
    background-color: {p.control_hover};
    border: 1px solid {p.border_strong};
    color: {p.text_primary};
}}
QPushButton#LinkBtn {{
    background: transparent;
    border: none;
    color: {p.text_primary};
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.8px;
    padding: 2px 4px;
}}
QPushButton#LinkBtn:hover {{
    text-decoration: underline;
}}
QPushButton#ChipBtn {{
    background-color: {p.control};
    color: {p.text_muted};
    border: 1px solid {p.border};
    border-radius: 6px;
    font-family: {mono_family};
    font-size: 10px;
    font-weight: 600;
    padding: 4px 10px;
}}
QPushButton#ChipBtn:hover {{
    color: {p.text_primary};
    background-color: {p.control_hover};
}}
QPushButton#ChipBtn[active="true"] {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: 1px solid {p.accent};
}}
QLineEdit, QComboBox {{
    background-color: {p.control};
    border: 1px solid {p.border};
    border-radius: 8px;
    padding: 6px 10px;
    color: {p.text_primary};
    selection-background-color: {p.accent};
    selection-color: {p.accent_text};
}}
QLineEdit:focus, QComboBox:focus {{
    border: 1px solid {p.border_strong};
}}
QComboBox::drop-down {{
    border: none;
    width: 24px;
}}
QComboBox QAbstractItemView {{
    background-color: {p.card};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    selection-background-color: {p.control_hover};
    selection-color: {p.text_primary};
    outline: none;
    padding: 4px;
}}
QSlider::groove:horizontal {{
    height: 4px;
    background: {p.border_strong};
    border-radius: 2px;
}}
QSlider::sub-page:horizontal {{
    background: {p.accent};
    border-radius: 2px;
}}
QSlider::handle:horizontal {{
    width: 14px;
    height: 14px;
    margin: -5px 0;
    border-radius: 7px;
    background: {p.text_primary};
    border: 1px solid {p.border_strong};
}}
QPlainTextEdit {{
    background: transparent;
    border: none;
    font-family: {mono_family};
    font-size: 10.5px;
    color: {p.text_secondary};
}}
QMenu {{
    background-color: {p.card};
    border: 1px solid {p.border_strong};
    border-radius: 8px;
    padding: 4px;
}}
QMenu::item {{
    padding: 6px 16px;
    border-radius: 5px;
    color: {p.text_primary};
}}
QMenu::item:selected {{
    background-color: {p.control_hover};
}}
QToolTip {{
    background-color: {p.card};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    padding: 4px 8px;
    font-size: 11px;
}}
"""
