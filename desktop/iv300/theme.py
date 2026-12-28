"""Obsidian Crystal-Black Hardware palette and Qt stylesheet matching the web preview 1:1."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

from .models import AppTheme

ACCENT_PRESETS: Tuple[Tuple[str, str], ...] = (
    ("Ice White", "#ffffff"),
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
    card_subtle: str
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
    warning: str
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
            card_subtle="#f7f9fc",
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
            warning="#d97706",
            danger="#dc2626",
            vfd_bg="#05070b",
            vfd_border="rgba(15, 23, 42, 0.22)",
        )

    if theme == AppTheme.SLATE:
        bg, rail, card, subtle, ctrl, hover = "#070a0f", "#0b0f17", "#0c111a", "#0f1520", "#131a26", "#1a2333"
    elif theme == AppTheme.DARK:
        bg, rail, card, subtle, ctrl, hover = "#000000", "#040507", "#06070a", "#090b10", "#0c0f15", "#12161f"
    else:  # Obsidian Crystal-Black (1:1 match with web preview :root[data-theme="apple"])
        bg, rail, card, subtle, ctrl, hover = "#000000", "#07090e", "#07090d", "#0c1018", "#0c1018", "#0f141d"

    accent_text = "#040507" if accent_index in (0, 3, 4) else "#ffffff"
    return ThemePalette(
        name=theme.value,
        is_light=False,
        bg=bg,
        rail=rail,
        card=card,
        card_subtle=subtle,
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
        warning="#ffb000",
        danger="#ef4444",
        vfd_bg="#020305",
        vfd_border="rgba(255, 255, 255, 0.18)",
    )


def build_stylesheet(p: ThemePalette) -> str:
    mono_family = "'SF Mono', 'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'Menlo', monospace"
    ui_family = "'SF Pro Text', 'Plus Jakarta Sans', 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    subtle_bg = "#f7f9fc" if p.is_light else "#090d14"
    code_bg = "#0f172a" if p.is_light else "#030407"
    code_fg = "#e2e8f0" if p.is_light else "#d4dce6"
    preset_idle_bg = "rgba(15, 23, 42, 0.04)" if p.is_light else "rgba(255, 255, 255, 0.035)"
    preset_hover_bg = "rgba(15, 23, 42, 0.09)" if p.is_light else "rgba(255, 255, 255, 0.085)"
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
QScrollBar:horizontal {{
    background: transparent;
    height: 6px;
}}
QScrollBar::handle:horizontal {{
    background: {p.border_strong};
    border-radius: 3px;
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
    border-radius: 14px;
}}
QFrame#Card {{
    background-color: {p.card};
    border: 1px solid {p.border};
    border-radius: 14px;
}}
QFrame#SubCard {{
    background-color: {p.card_subtle};
    border: 1px solid {p.border};
    border-radius: 16px;
}}
QFrame#MetricCard {{
    background-color: {'#eef2f7' if p.is_light else '#04060a'};
    border: 1px solid {p.border};
    border-radius: 12px;
}}
QFrame#NoticeBar {{
    background-color: {subtle_bg};
    border: 1px solid {p.border_strong};
    border-radius: 12px;
}}
QFrame#LogDrawer {{
    background-color: {'#f8fafc' if p.is_light else '#030508'};
    border: 1px solid {p.border_strong};
    border-radius: 12px;
}}
QFrame#CodeBox {{
    background-color: {code_bg};
    border: 1px solid {p.border};
    border-radius: 10px;
}}
QFrame#ShiftBar {{
    background-color: {'rgba(15, 23, 42, 0.04)' if p.is_light else 'rgba(0, 0, 0, 0.35)'};
    border: 1px solid {p.border};
    border-radius: 10px;
}}
QFrame#DashedEmpty {{
    background-color: {'rgba(15, 23, 42, 0.03)' if p.is_light else 'rgba(0, 0, 0, 0.35)'};
    border: 1px dashed {'rgba(15, 23, 42, 0.22)' if p.is_light else 'rgba(255, 255, 255, 0.16)'};
    border-radius: 12px;
}}
QFrame#TableHeaderBar {{
    background-color: {'rgba(15, 23, 42, 0.04)' if p.is_light else 'rgba(255, 255, 255, 0.025)'};
    border: 1px solid {p.border};
    border-radius: 8px;
}}
QFrame#SectionDivider {{
    background-color: {p.border};
    max-height: 1px;
    min-height: 1px;
}}
QLabel#BrandTitle {{
    font-size: 15px;
    font-weight: 700;
    letter-spacing: -0.2px;
    color: {p.text_primary};
}}
QLabel#ModeBadge {{
    background-color: {p.accent};
    color: {p.accent_text};
    border-radius: 8px;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 700;
}}
QLabel#EyebrowLabel {{
    font-family: {mono_family};
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 1.1px;
    color: {p.text_muted};
}}
QLabel#CardTitle {{
    font-size: 12.5px;
    font-weight: 600;
    letter-spacing: -0.1px;
    color: {p.text_primary};
}}
QLabel#CardSubtitle {{
    font-size: 11px;
    color: {p.text_muted};
}}
QLabel#FieldLabel {{
    font-size: 11.5px;
    font-weight: 600;
    color: {p.text_primary};
}}
QLabel#FieldHint {{
    font-size: 10.5px;
    color: {p.text_muted};
}}
QLabel#MetricTitle {{
    font-family: {mono_family};
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.9px;
    color: {p.text_muted};
}}
QLabel#MetricValue {{
    font-family: {mono_family};
    font-size: 15px;
    font-weight: 700;
    color: {p.text_primary};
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
QLabel#WarnText {{
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    color: {p.warning};
}}
QLabel#OkText {{
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    color: {p.success};
}}
QLabel#ErrText {{
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    color: #fda4af;
}}
QLabel#BadgeOk {{
    background-color: {'rgba(5, 150, 105, 0.12)' if p.is_light else 'rgba(16, 185, 129, 0.12)'};
    border: 1px solid {'rgba(5, 150, 105, 0.35)' if p.is_light else 'rgba(52, 211, 153, 0.32)'};
    border-radius: 5px;
    padding: 2px 7px;
    font-family: {mono_family};
    font-size: 9.5px;
    font-weight: 600;
    color: {'#047857' if p.is_light else '#6ee7b7'};
}}
QLabel#BadgeWarn {{
    background-color: {'rgba(217, 119, 6, 0.12)' if p.is_light else 'rgba(245, 158, 11, 0.12)'};
    border: 1px solid {'rgba(217, 119, 6, 0.35)' if p.is_light else 'rgba(251, 191, 36, 0.38)'};
    border-radius: 5px;
    padding: 2px 7px;
    font-family: {mono_family};
    font-size: 9.5px;
    font-weight: 600;
    color: {'#b45309' if p.is_light else '#fde68a'};
}}
QLabel#CodeText {{
    font-family: {mono_family};
    font-size: 10.5px;
    color: {code_fg};
    background: transparent;
}}
QPushButton#PrimaryBtn {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: 1px solid {p.accent};
    border-radius: 10px;
    font-size: 11.5px;
    font-weight: 700;
    padding: 7px 14px;
}}
QPushButton#PrimaryBtn:hover {{
    background-color: {'#1e293b' if p.is_light else '#e6ecf5'};
}}
QPushButton#SecondaryBtn {{
    background-color: {p.control};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    border-radius: 10px;
    font-size: 11px;
    font-weight: 600;
    padding: 6px 12px;
}}
QPushButton#SecondaryBtn:hover {{
    background-color: {p.control_hover};
    border: 1px solid {p.text_muted};
}}
QPushButton#HeroPrimary {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: none;
    border-radius: 12px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.6px;
    min-height: 40px;
    padding: 0 18px;
}}
QPushButton#HeroPrimary:hover {{
    background-color: {'#1e293b' if p.is_light else '#e6ecf5'};
}}
QPushButton#HeroSecondary {{
    background-color: {p.control};
    color: {p.text_primary};
    border: 1px solid {p.border_strong};
    border-radius: 12px;
    font-size: 11.5px;
    font-weight: 600;
    min-height: 40px;
    padding: 0 15px;
}}
QPushButton#HeroSecondary:hover {{
    background-color: {p.control_hover};
}}
QPushButton#StartBtn {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: none;
    border-radius: 11px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.9px;
    min-height: 40px;
    padding: 0 20px;
}}
QPushButton#StartBtn:hover {{
    background-color: {'#1e293b' if p.is_light else '#e6ecf5'};
}}
QPushButton#StopBtn {{
    background-color: {p.danger};
    color: #ffffff;
    border: none;
    border-radius: 11px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.9px;
    min-height: 40px;
    padding: 0 20px;
}}
QPushButton#StopBtn:hover {{
    background-color: #f87171;
}}
QPushButton#RailIconBtn {{
    background-color: {p.control};
    border: 1px solid {p.border_strong};
    border-radius: 10px;
    min-width: 34px;
    max-width: 34px;
    min-height: 34px;
    max-height: 34px;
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
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.8px;
    min-width: 68px;
    min-height: 40px;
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
    border-radius: 8px;
    font-size: 10.5px;
    font-weight: 600;
    padding: 5px 10px;
}}
QPushButton#GhostBtn:hover {{
    background-color: {p.control_hover};
    border: 1px solid {p.border_strong};
    color: {p.text_primary};
}}
QPushButton#PresetBtn {{
    background-color: {preset_idle_bg};
    color: {p.text_secondary};
    border: 1px solid {p.border};
    border-radius: 8px;
    font-size: 11px;
    font-weight: 500;
    padding: 5px 11px;
}}
QPushButton#PresetBtn:hover {{
    background-color: {preset_hover_bg};
    color: {p.text_primary};
}}
QPushButton#PresetBtn[active="true"] {{
    background-color: {p.accent};
    color: {p.accent_text};
    border: 1px solid {p.accent};
    font-weight: 700;
}}
QPushButton#LinkBtn {{
    background: transparent;
    border: none;
    color: {p.text_primary};
    font-family: {mono_family};
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 4px;
}}
QPushButton#LinkBtn:hover {{
    text-decoration: underline;
}}
QPushButton#ChipBtn {{
    background-color: {p.control};
    color: {p.text_muted};
    border: 1px solid {p.border};
    border-radius: 7px;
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
    background-color: {'#f1f5f9' if p.is_light else '#05070b'};
    border: 1px solid {p.border};
    border-radius: 9px;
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
    height: 3px;
    background: {'rgba(15, 23, 42, 0.18)' if p.is_light else 'rgba(255, 255, 255, 0.16)'};
    border-radius: 1.5px;
}}
QSlider::sub-page:horizontal {{
    background: {p.accent};
    border-radius: 1.5px;
}}
QSlider::handle:horizontal {{
    width: 14px;
    height: 14px;
    margin: -5.5px 0;
    border-radius: 7px;
    background: {p.accent};
    border: 1.5px solid {'#0b1018' if p.is_light else '#ffffff'};
}}
QProgressBar#BatchBar {{
    background-color: {'rgba(15, 23, 42, 0.12)' if p.is_light else 'rgba(255, 255, 255, 0.10)'};
    border: none;
    border-radius: 2px;
    min-height: 4px;
    max-height: 4px;
}}
QProgressBar#BatchBar::chunk {{
    background-color: {p.accent};
    border-radius: 2px;
}}
QPlainTextEdit {{
    background: transparent;
    border: none;
    font-family: {mono_family};
    font-size: 10.5px;
    color: {code_fg};
}}
QMenu {{
    background-color: {p.card};
    border: 1px solid {p.border_strong};
    border-radius: 10px;
    padding: 4px;
}}
QMenu::item {{
    padding: 6px 16px;
    border-radius: 6px;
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
