"""Main PySide6 window matching the IV300 Obsidian Crystal-Black Desktop Studio preview 1:1."""

from __future__ import annotations

import json
import os
import platform
import re
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PySide6.QtCore import QEasingCurve, QObject, QPropertyAnimation, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import (
    QAction,
    QCloseEvent,
    QColor,
    QDragEnterEvent,
    QDropEvent,
    QIcon,
    QKeySequence,
    QPainter,
    QPixmap,
    QShortcut,
)
from PySide6.QtWidgets import (
    QApplication,
    QComboBox,
    QDialog,
    QFileDialog,
    QFrame,
    QGraphicsOpacityEffect,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMainWindow,
    QMenu,
    QMessageBox,
    QPlainTextEdit,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QSlider,
    QStackedWidget,
    QSystemTrayIcon,
    QVBoxLayout,
    QWidget,
)

from . import APP_NAME, APP_VERSION
from .ffmpeg import (
    FfmpegPair,
    build_pipeline_command_preview,
    find_external_subtitles,
    find_ffmpeg,
    is_video_file,
    pipeline_entries,
    pipeline_primary_name,
    probe_media,
    run_batch,
    scan_folder_videos,
)
from .models import (
    CINEMA_PRESETS,
    VIDEO_EXTENSIONS,
    AppTheme,
    AudioBitrate,
    AudioFormat,
    AudioMode,
    ConversionSettings,
    CpuThreadLimit,
    DialogueBoost,
    EncoderMode,
    QueueFilter,
    QueueItem,
    QueueSort,
    QueueStatusKind,
    ScaleMode,
    SpeedPreset,
    StudioTab,
    SubtitleMode,
    TargetFps,
    UpmixMode,
    apply_cinema_preset,
    export_profile_template,
    export_queue_payload,
    import_profile_template,
    load_prefs,
    save_prefs,
)
from .plex import (
    batch_usb_summary,
    build_auto_fixed_srt,
    build_batch_ffmpeg_script,
    build_plex_rename_script,
    compute_output_path,
    compute_target_dimensions,
    estimate_output_size_bytes,
    exceeds_fat32_limit,
    format_byte_size,
    format_eta,
    validate_subtitle_text,
)
from .sound import play_ui_sound
from .theme import ACCENT_PRESETS, ThemePalette, build_palette, build_stylesheet
from .updater import UpdateResult, check_for_updates_blocking, is_safe_github_url
from .widgets import (
    BrandBadgeWidget,
    ChromeFilament,
    QueueItemCard,
    SegmentedControl,
    SmoothProgressBar,
    SubtitlePreviewWidget,
    SurroundMeterWidget,
    ToggleSwitch,
    VfdPanelWidget,
    XmbBarWidget,
    _draw_mono_icon,
)

SAMPLE_SRT = (
    "1\n"
    "00:00:01,200 --> 00:00:04,500\n"
    "Your dream has to feel real while you're in it.\n\n"
    "2\n"
    "00:00:04,600 --> 00:00:08,100\n"
    "<i>Check center-channel dialogue at +3 dB\n"
    "for crystal-clear late-night listening.</i>\n\n"
    "3\n"
    "00:00:08,400 --> 00:00:11,900\n"
    "HT-IV300 direct USB playback: 1080p High@L4.1\n"
)


def _strip_subtitle_tags(text: str) -> str:
    return re.sub(r"\{[^}]+\}", "", re.sub(r"<[^>]+>", "", text)).strip()


_WHATS_NEW_HIGHLIGHTS = (
    (
        "Android v2.6.0",
        "Full-GPL FFmpeg 16KB & v2.6.0 Preview Parity",
        "Universal 4-ABI FFmpegKit (16KB page-aligned) with Noto Sans CJK fonts, FAT32 4 GB warnings, batch Plex helpers, and SRT/VTT validation with non-destructive ±5s shift & auto-fix.",
    ),
    (
        "Audio & VFD",
        "Real-Audio VFD, 6-Ch Sweep & Live DSP A/B",
        "Band-focus EQ presets (All/Sub/Mid/High), Gain toggle, Decay/Latch/Off peak hold, 6-channel surround meter with sweep animation, and A·Raw vs B·DSP comparison.",
    ),
    (
        "Queue & Subtitles",
        "Search, Backup/Restore, USB Check & Auto-Fix SRT",
        "Queue search, filters, sorting, undo delete, .queue.json backup/restore, FAT32 vs exFAT/NTFS summary, Batch .sh export, and non-destructive SRT/VTT ±5s shift & Auto-Fix copy.",
    ),
    (
        "Profiles & Automation",
        "Import/Export JSON Profiles & Multi-Line Plex Parser",
        "Round-trip iv300-ffmpeg-profile/v1 JSON presets across Web, Electron, and Python/Qt 6 Desktop, plus Plex naming & .sh rename scripts.",
    ),
)


def _resource_path(name: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
    return base / name


def _open_folder(path: Path) -> None:
    target = path if path.is_dir() else path.parent
    try:
        if sys.platform == "win32":
            os.startfile(str(target))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(target)])
        else:
            subprocess.Popen(["xdg-open", str(target)])
    except Exception:
        pass


class _WorkerBridge(QObject):
    ffmpeg_ready = Signal(object)
    probe_done = Signal(str, object, object)
    batch_event = Signal(dict)
    update_ready = Signal(object)


class _SettingsDialog(QDialog):
    """System Settings, Themes, Accents, Motion, Updates & Diagnostics dialog."""

    def __init__(self, parent: "MainWindow") -> None:
        super().__init__(parent)
        self._win = parent
        self.setWindowTitle(f"Settings — {APP_NAME} v{APP_VERSION}")
        self.setMinimumWidth(480)
        self._build_ui()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(20, 18, 20, 18)
        root.setSpacing(14)

        title = QLabel("Display & Performance Settings")
        title.setObjectName("CardTitle")
        root.addWidget(title)

        card = QFrame()
        card.setObjectName("SubCard")
        cl = QVBoxLayout(card)
        cl.setContentsMargins(16, 14, 16, 14)
        cl.setSpacing(12)

        cl.addWidget(self._field_label("Appearance Theme"))
        theme_seg = SegmentedControl(
            [(t, t.label().replace("Pure OLED ", "")) for t in AppTheme],
            self._win.palette_data,
        )
        theme_seg.set_reduce_motion(self._win.settings.reduce_motion)
        theme_seg.set_value(self._win.settings.theme)
        theme_seg.value_changed.connect(self._on_theme)
        cl.addWidget(theme_seg)

        cl.addWidget(self._field_label("Accent Color"))
        acc_row = QHBoxLayout()
        acc_row.setSpacing(8)
        for idx, (label, hex_col) in enumerate(ACCENT_PRESETS):
            btn = QPushButton(label)
            btn.setObjectName("ChipBtn")
            btn.setProperty("active", "true" if idx == self._win.settings.accent_index else "false")
            sw_pm = QPixmap(10, 10)
            sw_pm.fill(Qt.transparent)
            sp = QPainter(sw_pm)
            sp.setRenderHint(QPainter.Antialiasing, True)
            sp.setBrush(QColor(hex_col))
            sp.setPen(Qt.NoPen)
            sp.drawEllipse(1, 1, 8, 8)
            sp.end()
            btn.setIcon(QIcon(sw_pm))
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda _=False, i=idx: self._on_accent(i))
            acc_row.addWidget(btn)
        cl.addLayout(acc_row)

        for label, hint, checked, cb in (
            ("Reduce Motion", "Disable tab crossfades and animated display sweep.", self._win.settings.reduce_motion, self._on_reduce_motion),
            ("Check for Updates on Startup", "Queries GitHub Releases over HTTPS (read-only).", self._win.settings.auto_check_updates, self._on_auto_update),
            ("UI Sound Effects", "Play original synthesized chimes on clicks, tabs & completion.", self._win.settings.ui_sounds, self._on_ui_sounds),
        ):
            row = QHBoxLayout()
            col = QVBoxLayout()
            col.setSpacing(1)
            col.addWidget(self._field_label(label))
            col.addWidget(self._hint_label(hint))
            row.addLayout(col, 1)
            sw = ToggleSwitch(checked, self._win.palette_data)
            sw.toggled.connect(cb)
            row.addWidget(sw)
            cl.addLayout(row)

        root.addWidget(card)

        actions = QHBoxLayout()
        actions.setSpacing(8)
        for text, fn in (
            ("Check Updates", lambda: self._win.trigger_update_check(interactive=True)),
            ("What's New", self._win.show_whats_new),
            ("Copy Diagnostics", self._win.copy_diagnostics),
        ):
            b = QPushButton(text)
            b.setObjectName("SecondaryBtn")
            b.clicked.connect(fn)
            actions.addWidget(b)
        actions.addStretch(1)
        close_btn = QPushButton("Done")
        close_btn.setObjectName("PrimaryBtn")
        close_btn.clicked.connect(self.accept)
        actions.addWidget(close_btn)
        root.addLayout(actions)

    def _field_label(self, text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setObjectName("FieldLabel")
        return lbl

    def _hint_label(self, text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setObjectName("FieldHint")
        return lbl

    def _on_theme(self, theme: object) -> None:
        if isinstance(theme, AppTheme):
            self._win.settings.theme = theme
            self._win.apply_theme()
            self._win.persist_settings()
            self.accept()
            self._win.open_settings_dialog()

    def _on_accent(self, index: int) -> None:
        self._win.settings.accent_index = index
        self._win.apply_theme()
        self._win.persist_settings()
        self.accept()
        self._win.open_settings_dialog()

    def _on_reduce_motion(self, checked: bool) -> None:
        self._win.settings.reduce_motion = checked
        self._win.apply_motion_setting()
        self._win.persist_settings()

    def _on_auto_update(self, checked: bool) -> None:
        self._win.settings.auto_check_updates = checked
        self._win.persist_settings()

    def _on_ui_sounds(self, checked: bool) -> None:
        self._win.settings.ui_sounds = checked
        self._win.persist_settings()
        if checked:
            play_ui_sound("select", enabled=True)


class _WhatsNewDialog(QDialog):
    """Obsidian Crystal-Black What's New dialog matching WhatsNewModal.tsx 1:1."""

    def __init__(self, parent: "MainWindow") -> None:
        super().__init__(parent)
        self._win = parent
        self.setWindowTitle(f"What's New in {APP_NAME} v{APP_VERSION}")
        self.setMinimumWidth(520)

        root = QVBoxLayout(self)
        root.setContentsMargins(20, 18, 20, 18)
        root.setSpacing(12)

        hdr = QVBoxLayout()
        hdr.setSpacing(2)
        title = QLabel(f"What's New in v{APP_VERSION}")
        title.setObjectName("BrandTitle")
        sub = QLabel("Electron Desktop · Python/Qt 6 Desktop · Android Full FFmpeg 16KB")
        sub.setObjectName("FieldHint")
        hdr.addWidget(title)
        hdr.addWidget(sub)
        root.addLayout(hdr)

        div = QFrame()
        div.setObjectName("SectionDivider")
        root.addWidget(div)

        for tag, htitle, detail in _WHATS_NEW_HIGHLIGHTS:
            card = QFrame()
            card.setObjectName("SubCard")
            cl = QVBoxLayout(card)
            cl.setContentsMargins(14, 12, 14, 12)
            cl.setSpacing(4)
            tag_lbl = QLabel(tag.upper())
            tag_lbl.setObjectName("EyebrowLabel")
            hl = QLabel(htitle)
            hl.setObjectName("CardTitle")
            dl = QLabel(detail)
            dl.setObjectName("FieldHint")
            dl.setWordWrap(True)
            cl.addWidget(tag_lbl)
            cl.addWidget(hl)
            cl.addWidget(dl)
            root.addWidget(card)

        btns = QHBoxLayout()
        btns.setSpacing(8)
        rel_btn = QPushButton(f"View v{APP_VERSION} Release")
        rel_btn.setObjectName("SecondaryBtn")
        rel_btn.setCursor(Qt.PointingHandCursor)
        rel_btn.clicked.connect(
            lambda: webbrowser.open(
                f"https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v{APP_VERSION}"
            )
        )
        btns.addWidget(rel_btn)

        upd_btn = QPushButton("Check Updates")
        upd_btn.setObjectName("SecondaryBtn")
        upd_btn.setCursor(Qt.PointingHandCursor)
        upd_btn.clicked.connect(lambda: self._win.trigger_update_check(interactive=True))
        btns.addWidget(upd_btn)

        btns.addStretch(1)
        done_btn = QPushButton("Done")
        done_btn.setObjectName("PrimaryBtn")
        done_btn.setCursor(Qt.PointingHandCursor)
        done_btn.clicked.connect(self.accept)
        btns.addWidget(done_btn)
        root.addLayout(btns)


class _CommandPalette(QDialog):
    """Grouped quick command launcher (Ctrl+K) matching CommandPalette.tsx."""

    def __init__(self, parent: "MainWindow") -> None:
        super().__init__(parent)
        self._win = parent
        self.setWindowTitle("Command Palette")
        self.setMinimumWidth(500)
        self._commands: List[Tuple[str, str, str, callable]] = [
            *[
                (
                    "Desktop Studio Tab",
                    f"Open {t.title()} tab",
                    str(i),
                    (lambda tab=t: parent.select_tab(tab)),
                )
                for i, t in enumerate(StudioTab.ordered(), start=1)
            ],
            *[
                (
                    "Cinema Preset",
                    f"Apply {p['label']} preset",
                    p["description"],
                    (lambda pid=p["id"]: parent.apply_preset_by_id(pid)),
                )
                for p in CINEMA_PRESETS
            ],
            ("Actions", "Add Video Files", "Ctrl+O", parent.add_files_dialog),
            ("Actions", "Add Video Folder", "", parent.add_folder_dialog),
            ("Actions", "Start / Stop Conversion", "", parent.toggle_conversion),
            ("Actions", "Toggle Engine Log Drawer", "", parent.toggle_log_drawer),
            ("Actions", "Export FFmpeg JSON Profile", ".iv300.json", parent.export_profile_json),
            ("Actions", "Import FFmpeg JSON Profile", ".iv300.json", parent.import_profile_json),
            ("Actions", "Export Plex Rename Script", ".sh", parent.export_plex_rename_script),
            ("Actions", "Export Batch FFmpeg Script", ".sh", parent.export_batch_ffmpeg_script),
            ("Actions", "Check Total Batch USB Size (FAT32 / exFAT)", "", parent.show_usb_summary),
            ("Actions", "Load SRT / VTT Subtitle File", "", parent.load_subtitle_file_dialog),
            ("Actions", "Export Fixed / Shifted SRT Copy", "", parent.export_fixed_subtitle_file),
            ("Actions", "Copy Selected Item FFmpeg Check", "", parent.inspect_selected_item),
            ("Actions", "Retry Failed Items", "", parent.retry_failed_items),
            ("Actions", "Clear Completed Items", "", parent.clear_done_items),
            ("Release", f"Open What's New in v{APP_VERSION}", "Changelog", parent.show_whats_new),
            ("Release", "Check for Updates", "", lambda: parent.trigger_update_check(interactive=True)),
            ("Preferences", "Open Display & Performance Settings", "", parent.open_settings_dialog),
            ("Preferences", "Copy Local Diagnostics", "", parent.copy_diagnostics),
        ]

        layout = QVBoxLayout(self)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        self._search = QLineEdit()
        self._search.setPlaceholderText("Type a command or preset...")
        self._search.textChanged.connect(self._filter)
        self._search.returnPressed.connect(self._run_selected)
        layout.addWidget(self._search)

        self._list = QListWidget()
        self._list.itemActivated.connect(lambda _item: self._run_selected())
        layout.addWidget(self._list)
        self._filter("")
        self._search.setFocus()

    def _filter(self, query: str) -> None:
        q = query.strip().lower()
        self._list.clear()
        for group, label, hint, fn in self._commands:
            hay = f"{group} {label} {hint}".lower()
            if not q or q in hay:
                display = f"[{group}]  {label}" + (f"   ·   {hint}" if hint else "")
                item = QListWidgetItem(display)
                item.setData(Qt.UserRole, fn)
                self._list.addItem(item)
        if self._list.count() > 0:
            self._list.setCurrentRow(0)

    def _run_selected(self) -> None:
        item = self._list.currentItem()
        if item is None:
            return
        fn = item.data(Qt.UserRole)
        self.accept()
        if callable(fn):
            fn()


class MainWindow(QMainWindow):
    """IV300 Converter v2.6.0 — 1:1 Desktop Studio parity with the web preview."""

    def __init__(self) -> None:
        super().__init__()
        self.settings: ConversionSettings = load_prefs()
        self.palette_data: ThemePalette = build_palette(
            self.settings.theme, self.settings.accent_index
        )
        self.ffmpeg_pair: Optional[FfmpegPair] = None
        self.queue: List[QueueItem] = []
        self.selected_index: int = -1
        self._inspected_index: int = -1
        self.active_tab: StudioTab = StudioTab.VIDEO
        self.active_preset_id: Optional[str] = None
        self.queue_filter: QueueFilter = QueueFilter.ALL
        self.queue_sort: QueueSort = QueueSort.ADDED
        self.queue_search: str = ""
        self.log_open: bool = False
        self.converting: bool = False
        self._stop_event = threading.Event()
        self._batch_thread: Optional[threading.Thread] = None
        self._batch_total = 0
        self._batch_done = 0
        self._last_removed: Optional[Tuple[int, QueueItem]] = None
        self._tray: Optional[QSystemTrayIcon] = None
        self._queue_cards: Dict[int, QueueItemCard] = {}
        self._preset_btns: Dict[str, QPushButton] = {}
        self._force_quit = False
        self._log_lines: List[str] = [
            f"[engine] {APP_NAME} v{APP_VERSION} Desktop Studio (Python / Qt 6) initialized"
        ]

        # Subtitle Validator state (non-destructive)
        self._sub_file_name = "sample.en.srt"
        self._sub_raw_text = SAMPLE_SRT
        self._sub_shift_ms = 0
        self._sub_auto_fix = False
        self._sub_selected_cue = 0

        self._bridge = _WorkerBridge(self)
        self._bridge.ffmpeg_ready.connect(self._on_ffmpeg_ready)
        self._bridge.probe_done.connect(self._on_probe_done)
        self._bridge.batch_event.connect(self._on_batch_event)
        self._bridge.update_ready.connect(self._on_update_ready)

        self.setWindowTitle(f"IV300 Converter v{APP_VERSION} — Desktop Studio")
        self.resize(1120, 860)
        self.setMinimumSize(860, 650)
        self.setAcceptDrops(True)

        ico_path = _resource_path("iv300.ico")
        if ico_path.is_file():
            self.setWindowIcon(QIcon(str(ico_path)))

        self._build_ui()
        self._setup_shortcuts()
        self._setup_tray()
        self.apply_theme()
        self.apply_motion_setting()
        self._refresh_all()

        threading.Thread(
            target=lambda: self._bridge.ffmpeg_ready.emit(find_ffmpeg()),
            daemon=True,
        ).start()

        QTimer.singleShot(250, lambda: play_ui_sound("startup", self.settings.ui_sounds))
        if self.settings.auto_check_updates:
            QTimer.singleShot(1400, lambda: self.trigger_update_check(interactive=False))

    # ------------------------------------------------------------------ UI setup

    def _build_ui(self) -> None:
        central = QWidget()
        self.setCentralWidget(central)
        root = QVBoxLayout(central)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # 1. Specular chrome top filament
        self._filament = ChromeFilament(self.palette_data)
        root.addWidget(self._filament)

        # 2. Top Studio Header Rail (1:1 to preview modal header)
        top_rail = QFrame()
        top_rail.setObjectName("TopRail")
        top_rail.setFixedHeight(60)
        top_outer = QHBoxLayout(top_rail)
        top_outer.setContentsMargins(22, 0, 22, 0)

        top_inner = QWidget()
        top_inner.setMaximumWidth(1120)
        tl = QHBoxLayout(top_inner)
        tl.setContentsMargins(0, 0, 0, 0)
        tl.setSpacing(10)

        self._brand_badge = BrandBadgeWidget(self.palette_data)
        tl.addWidget(self._brand_badge)

        brand_lbl = QLabel("IV300")
        brand_lbl.setObjectName("BrandTitle")
        tl.addWidget(brand_lbl)

        mode_badge = QLabel(f"Desktop Studio · v{APP_VERSION}")
        mode_badge.setObjectName("ModeBadge")
        tl.addWidget(mode_badge)

        tl.addStretch(1)

        for label, tooltip, cb in (
            ("⌘K", "Command Palette (Ctrl+K)", self.open_command_palette),
            ("Import JSON", "Import saved .iv300.json profile", self.import_profile_json),
            ("Export JSON", "Export current config as .iv300.json", self.export_profile_json),
            ("Reset", "Reset conversion settings to defaults", self.reset_settings),
        ):
            b = QPushButton(label)
            b.setObjectName("SecondaryBtn")
            b.setCursor(Qt.PointingHandCursor)
            b.setToolTip(tooltip)
            b.clicked.connect(cb)
            tl.addWidget(b)

        self._fullscreen_btn = QPushButton("⛶")
        self._fullscreen_btn.setObjectName("RailIconBtn")
        self._fullscreen_btn.setCursor(Qt.PointingHandCursor)
        self._fullscreen_btn.setToolTip("Toggle Full Screen (F11)")
        self._fullscreen_btn.clicked.connect(self.toggle_fullscreen)
        tl.addWidget(self._fullscreen_btn)

        self._settings_btn = QPushButton()
        self._settings_btn.setObjectName("RailIconBtn")
        self._settings_btn.setCursor(Qt.PointingHandCursor)
        self._settings_btn.setToolTip("Display & Performance Settings")
        self._settings_btn.clicked.connect(self.open_settings_dialog)
        tl.addWidget(self._settings_btn)

        top_outer.addWidget(top_inner, 1, Qt.AlignHCenter)
        root.addWidget(top_rail)

        # 3. Centered Obsidian Crystal-Black Scrollable Studio Body
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll_body = QWidget()
        scroll_outer = QHBoxLayout(scroll_body)
        scroll_outer.setContentsMargins(22, 18, 22, 20)

        wb = QWidget()
        wb.setMaximumWidth(1120)
        wbl = QVBoxLayout(wb)
        wbl.setContentsMargins(0, 0, 0, 0)
        wbl.setSpacing(14)

        # 3a. One-Click Cinema Preset Bar (1:1 to src/App.tsx lines 1574-1597)
        preset_row = QHBoxLayout()
        preset_row.setSpacing(7)
        p_lbl = QLabel("PRESETS")
        p_lbl.setObjectName("EyebrowLabel")
        preset_row.addWidget(p_lbl)
        for preset in CINEMA_PRESETS:
            btn = QPushButton(preset["label"])
            btn.setObjectName("PresetBtn")
            btn.setProperty("active", "false")
            btn.setToolTip(preset["description"])
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda _=False, pid=preset["id"]: self.apply_preset_by_id(pid))
            preset_row.addWidget(btn)
            self._preset_btns[preset["id"]] = btn
        preset_row.addStretch(1)
        wbl.addLayout(preset_row)

        # 3b. HT-IV300 Crystal Glass VFD Panel
        self._vfd = VfdPanelWidget(self.palette_data)
        self._vfd.clicked.connect(self.toggle_conversion)
        wbl.addWidget(self._vfd)

        # 3c. Sleek 6-Tab Pill Bar (Video, Audio, Subtitles, Output, Queue [N], Pipeline)
        self._xmb = XmbBarWidget(self.palette_data)
        self._xmb.tab_changed.connect(self.select_tab)
        wbl.addWidget(self._xmb)

        # 3d. Tab Content Stack with smooth crossfade
        self._tab_stack = QStackedWidget()
        self._tab_opacity = QGraphicsOpacityEffect(self._tab_stack)
        self._tab_opacity.setOpacity(1.0)
        self._tab_stack.setGraphicsEffect(self._tab_opacity)
        self._tab_fade_anim = QPropertyAnimation(self._tab_opacity, b"opacity", self)
        self._tab_fade_anim.setDuration(190)
        self._tab_fade_anim.setEasingCurve(QEasingCurve.OutQuart)

        self._tab_stack.addWidget(self._build_video_tab())
        self._tab_stack.addWidget(self._build_audio_tab())
        self._tab_stack.addWidget(self._build_subtitles_tab())
        self._tab_stack.addWidget(self._build_output_tab())
        self._tab_stack.addWidget(self._build_queue_tab())
        self._tab_stack.addWidget(self._build_pipeline_tab())
        wbl.addWidget(self._tab_stack)

        # 3e. Undo / Status Notice Banner
        self._toast_frame = QFrame()
        self._toast_frame.setObjectName("NoticeBar")
        self._toast_frame.setVisible(False)
        toast_l = QHBoxLayout(self._toast_frame)
        toast_l.setContentsMargins(14, 9, 14, 9)
        self._toast_lbl = QLabel("")
        self._toast_lbl.setObjectName("MonoValue")
        toast_l.addWidget(self._toast_lbl, 1)
        self._toast_undo_btn = QPushButton("UNDO")
        self._toast_undo_btn.setObjectName("ChipBtn")
        self._toast_undo_btn.setProperty("active", "true")
        self._toast_undo_btn.setCursor(Qt.PointingHandCursor)
        self._toast_undo_btn.clicked.connect(self._undo_remove)
        toast_l.addWidget(self._toast_undo_btn)
        dismiss_btn = QPushButton("DISMISS")
        dismiss_btn.setObjectName("GhostBtn")
        dismiss_btn.setCursor(Qt.PointingHandCursor)
        dismiss_btn.clicked.connect(lambda: self._toast_frame.setVisible(False))
        toast_l.addWidget(dismiss_btn)
        wbl.addWidget(self._toast_frame)

        # 3f. Collapsible Engine Log Drawer
        self._log_drawer = QFrame()
        self._log_drawer.setObjectName("LogDrawer")
        self._log_drawer.setVisible(False)
        ldl = QVBoxLayout(self._log_drawer)
        ldl.setContentsMargins(14, 10, 14, 12)
        ldl.setSpacing(6)
        lh = QHBoxLayout()
        lt = QLabel("CONVERSION ENGINE LOG")
        lt.setObjectName("MonoValue")
        lh.addWidget(lt, 1)
        close_log = QPushButton("CLOSE")
        close_log.setObjectName("LinkBtn")
        close_log.setCursor(Qt.PointingHandCursor)
        close_log.clicked.connect(self.toggle_log_drawer)
        lh.addWidget(close_log)
        ldl.addLayout(lh)
        self._log_view = QPlainTextEdit()
        self._log_view.setReadOnly(True)
        self._log_view.setFixedHeight(150)
        ldl.addWidget(self._log_view)
        wbl.addWidget(self._log_drawer)

        wbl.addStretch(1)
        scroll_outer.addWidget(wb, 1, Qt.AlignHCenter)
        scroll.setWidget(scroll_body)
        root.addWidget(scroll, 1)

        # 4. Pinned Bottom Dual-Bar Progress Strip
        strip = QFrame()
        strip.setObjectName("BottomStrip")
        strip_outer = QHBoxLayout(strip)
        strip_outer.setContentsMargins(22, 8, 22, 8)
        strip_inner = QWidget()
        strip_inner.setMaximumWidth(1120)
        sl = QVBoxLayout(strip_inner)
        sl.setContentsMargins(0, 0, 0, 0)
        sl.setSpacing(5)
        sr = QHBoxLayout()
        self._pb_label = QLabel("CURRENT FILE // IDLE")
        self._pb_label.setObjectName("MonoLabel")
        self._pb_batch_label = QLabel("BATCH 0 / 0")
        self._pb_batch_label.setObjectName("MonoValue")
        sr.addWidget(self._pb_label, 1)
        sr.addWidget(self._pb_batch_label)
        sl.addLayout(sr)
        self._pb_cur = SmoothProgressBar(4, self.palette_data.accent, self.palette_data)
        self._pb_all = SmoothProgressBar(3, self.palette_data.text_secondary, self.palette_data)
        sl.addWidget(self._pb_cur)
        sl.addWidget(self._pb_all)
        strip_outer.addWidget(strip_inner, 1, Qt.AlignHCenter)
        root.addWidget(strip)

        # 5. Pinned Bottom Transport Rail
        transport = QFrame()
        transport.setObjectName("BottomTransport")
        tr_outer = QHBoxLayout(transport)
        tr_outer.setContentsMargins(22, 9, 22, 10)
        tr_inner = QWidget()
        tr_inner.setMaximumWidth(1120)
        trl = QHBoxLayout(tr_inner)
        trl.setContentsMargins(0, 0, 0, 0)
        trl.setSpacing(8)

        self._log_btn = QPushButton("LOG")
        self._log_btn.setObjectName("LogBtn")
        self._log_btn.setCursor(Qt.PointingHandCursor)
        self._log_btn.clicked.connect(self.toggle_log_drawer)
        trl.addWidget(self._log_btn)

        quick_add = QPushButton("+ Add Videos")
        quick_add.setObjectName("HeroSecondary")
        quick_add.setCursor(Qt.PointingHandCursor)
        quick_add.clicked.connect(self.add_files_dialog)
        trl.addWidget(quick_add)

        self._start_btn = QPushButton("START CONVERSION")
        self._start_btn.setObjectName("StartBtn")
        self._start_btn.setCursor(Qt.PointingHandCursor)
        self._start_btn.clicked.connect(self.toggle_conversion)
        trl.addWidget(self._start_btn, 1)

        tr_outer.addWidget(tr_inner, 1, Qt.AlignHCenter)
        root.addWidget(transport)

    # ------------------------------------------------------------------ Helpers

    def _mk_label(self, text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setObjectName("FieldLabel")
        return lbl

    def _mk_subcard(self) -> Tuple[QFrame, QVBoxLayout]:
        card = QFrame()
        card.setObjectName("SubCard")
        l = QVBoxLayout(card)
        l.setContentsMargins(18, 16, 18, 16)
        l.setSpacing(12)
        return card, l

    def _toggle_row(self, title: str, hint: str, initial: bool, cb) -> Tuple[QHBoxLayout, ToggleSwitch]:
        row = QHBoxLayout()
        col = QVBoxLayout()
        col.setSpacing(2)
        tl = QLabel(title)
        tl.setObjectName("FieldLabel")
        hl = QLabel(hint)
        hl.setObjectName("FieldHint")
        hl.setWordWrap(True)
        col.addWidget(tl)
        col.addWidget(hl)
        row.addLayout(col, 1)
        sw = ToggleSwitch(initial, self.palette_data)
        sw.toggled.connect(cb)
        row.addWidget(sw, 0, Qt.AlignVCenter)
        return row, sw

    def _metric_card(self, title: str, value: str) -> Tuple[QFrame, QLabel]:
        f = QFrame()
        f.setObjectName("MetricCard")
        l = QVBoxLayout(f)
        l.setContentsMargins(14, 12, 14, 12)
        l.setSpacing(4)
        t = QLabel(title)
        t.setObjectName("MetricTitle")
        v = QLabel(value)
        v.setObjectName("MetricValue")
        l.addWidget(t)
        l.addWidget(v)
        return f, v

    # ------------------------------------------------------------------ Tab Builders (1:1 to preview)

    def _build_video_tab(self) -> QWidget:
        w = QWidget()
        grid = QHBoxLayout(w)
        grid.setContentsMargins(0, 0, 0, 0)
        grid.setSpacing(14)

        left_card, ll = self._mk_subcard()
        ll.addWidget(self._mk_label("Video Encoder"))
        self._vid_encoder_combo = QComboBox()
        for m in EncoderMode.ordered():
            self._vid_encoder_combo.addItem(m.label(), m)
        self._vid_encoder_combo.currentIndexChanged.connect(
            lambda _: self._set_cfg("encoder", self._vid_encoder_combo.currentData())
        )
        ll.addWidget(self._vid_encoder_combo)

        ll.addWidget(self._mk_label("Speed Preset"))
        self._preset_seg = SegmentedControl(
            [(p, p.label()) for p in SpeedPreset.ordered()],
            self.palette_data,
        )
        self._preset_seg.value_changed.connect(lambda v: self._set_cfg("preset", v))
        ll.addWidget(self._preset_seg)

        ll.addWidget(self._mk_label("Resolution Mode"))
        self._scale_seg = SegmentedControl(
            [(ScaleMode.MAX_1080P, "Max 1080p"), (ScaleMode.ALWAYS_1080P, "Always 1080p")],
            self.palette_data,
        )
        self._scale_seg.value_changed.connect(lambda v: self._set_cfg("scale_mode", v))
        ll.addWidget(self._scale_seg)

        qh = QHBoxLayout()
        qh.addWidget(self._mk_label("Constant Quality (CQ / CRF)"))
        self._quality_val_lbl = QLabel("")
        self._quality_val_lbl.setObjectName("MonoValue")
        qh.addWidget(self._quality_val_lbl)
        ll.addLayout(qh)
        self._quality_slider = QSlider(Qt.Horizontal)
        self._quality_slider.setRange(14, 30)
        self._quality_slider.setValue(self.settings.quality)
        self._quality_slider.valueChanged.connect(lambda v: self._set_cfg("quality", int(v)))
        ll.addWidget(self._quality_slider)
        ll.addStretch(1)

        right_card, rl = self._mk_subcard()
        r1, self._sw_tonemap = self._toggle_row(
            "HDR10 → SDR Tone Mapping",
            "Uses zscale + Hable curve for accurate BT.709 color on HT-IV300.",
            self.settings.tonemap_hdr,
            lambda v: self._set_cfg("tonemap_hdr", v),
        )
        rl.addLayout(r1)
        r2, self._sw_deint = self._toggle_row(
            "Deinterlace (Yadif)",
            "Removes combing artifacts on broadcast and DVD captures.",
            self.settings.deinterlace,
            lambda v: self._set_cfg("deinterlace", v),
        )
        rl.addLayout(r2)
        r3, self._sw_sharp = self._toggle_row(
            "Subtle Sharpen (Unsharp)",
            "Enhances edge crispness after 4K-to-1080p downscaling.",
            self.settings.sharpen,
            lambda v: self._set_cfg("sharpen", v),
        )
        rl.addLayout(r3)

        vdiv = QFrame()
        vdiv.setObjectName("SectionDivider")
        rl.addWidget(vdiv)
        rl.addWidget(self._mk_label("Target Frame Rate"))
        self._fps_seg = SegmentedControl(
            [(f, f.label()) for f in TargetFps.ordered()],
            self.palette_data,
        )
        self._fps_seg.value_changed.connect(lambda v: self._set_cfg("target_fps", v))
        rl.addWidget(self._fps_seg)
        rl.addStretch(1)

        grid.addWidget(left_card, 1)
        grid.addWidget(right_card, 1)
        return w

    def _build_audio_tab(self) -> QWidget:
        w = QWidget()
        root = QVBoxLayout(w)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(14)

        top = QHBoxLayout()
        top.setSpacing(14)

        left_card, ll = self._mk_subcard()
        ll.addWidget(self._mk_label("Audio Handling"))
        self._amode_seg = SegmentedControl(
            [
                (AudioMode.KEEP_ORIGINAL, "Keep original"),
                (AudioMode.CONVERT, "Convert"),
                (AudioMode.CONVERT_AND_KEEP, "Keep both"),
            ],
            self.palette_data,
        )
        self._amode_seg.value_changed.connect(lambda v: self._set_cfg("audio_mode", v))
        ll.addWidget(self._amode_seg)

        ll.addWidget(self._mk_label("Surround Format"))
        self._afmt_seg = SegmentedControl(
            [
                (AudioFormat.AC3, "Dolby Digital"),
                (AudioFormat.EAC3, "Dolby Digital+"),
                (AudioFormat.DTS, "DTS"),
            ],
            self.palette_data,
        )
        self._afmt_seg.value_changed.connect(lambda v: self._set_cfg("audio_format", v))
        ll.addWidget(self._afmt_seg)

        ll.addWidget(self._mk_label("Bitrate Tier"))
        self._abps_seg = SegmentedControl(
            [(AudioBitrate.STANDARD, "Standard"), (AudioBitrate.MAXIMUM, "Maximum")],
            self.palette_data,
        )
        self._abps_seg.value_changed.connect(lambda v: self._set_cfg("audio_bitrate", v))
        ll.addWidget(self._abps_seg)
        ll.addStretch(1)

        right_card, rl = self._mk_subcard()
        rl.addWidget(self._mk_label("Stereo Upmix"))
        self._upmix_seg = SegmentedControl(
            [(u, u.label()) for u in UpmixMode.ordered()],
            self.palette_data,
        )
        self._upmix_seg.value_changed.connect(lambda v: self._set_cfg("upmix_mode", v))
        rl.addWidget(self._upmix_seg)

        rl.addWidget(self._mk_label("Dialogue Boost"))
        self._dlg_seg = SegmentedControl(
            [(d, d.label()) for d in DialogueBoost.ordered()],
            self.palette_data,
        )
        self._dlg_seg.value_changed.connect(lambda v: self._set_cfg("dialogue_boost", v))
        rl.addWidget(self._dlg_seg)

        r1, self._sw_night = self._toggle_row(
            "Night Mode Compression",
            "Dynamic range leveling for late-night viewing.",
            self.settings.night_mode,
            lambda v: self._set_cfg("night_mode", v),
        )
        rl.addLayout(r1)
        r2, self._sw_bass = self._toggle_row(
            "Subwoofer Bass Boost",
            "Adds +3.5 dB warmth at 90 Hz.",
            self.settings.bass_boost,
            lambda v: self._set_cfg("bass_boost", v),
        )
        rl.addLayout(r2)
        rl.addStretch(1)

        top.addWidget(left_card, 1)
        top.addWidget(right_card, 1)
        root.addLayout(top)

        # Compact desktop-only audio extras strip (lip-sync delay & 2.0 downmix)
        extra_card, el = self._mk_subcard()
        extra_row = QHBoxLayout()
        extra_row.setSpacing(18)

        delay_col = QVBoxLayout()
        delay_col.setSpacing(4)
        dh = QHBoxLayout()
        dh.addWidget(self._mk_label("Audio Sync Offset (Lip-Sync)"))
        self._delay_val_lbl = QLabel("0 ms")
        self._delay_val_lbl.setObjectName("MonoValue")
        dh.addWidget(self._delay_val_lbl)
        delay_col.addLayout(dh)
        self._delay_slider = QSlider(Qt.Horizontal)
        self._delay_slider.setRange(-500, 500)
        self._delay_slider.setSingleStep(10)
        self._delay_slider.setValue(self.settings.audio_delay_ms)
        self._delay_slider.valueChanged.connect(lambda v: self._set_cfg("audio_delay_ms", int(v)))
        delay_col.addWidget(self._delay_slider)
        extra_row.addLayout(delay_col, 1)

        r3, self._sw_downmix = self._toggle_row(
            "Stereo 2.0 Downmix",
            "Force multichannel audio down to clean 2.0 stereo.",
            self.settings.downmix_stereo,
            lambda v: self._set_cfg("downmix_stereo", v),
        )
        extra_row.addLayout(r3, 1)
        el.addLayout(extra_row)
        root.addWidget(extra_card)

        self._surround_meter = SurroundMeterWidget(self.palette_data)
        self._surround_meter.set_config(self.settings)
        root.addWidget(self._surround_meter)
        return w

    def _build_subtitles_tab(self) -> QWidget:
        w = QWidget()
        root = QVBoxLayout(w)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(14)

        strat_card, sl = self._mk_subcard()
        sl.addWidget(self._mk_label("Subtitle Strategy"))
        self._sub_seg = SegmentedControl(
            [
                (SubtitleMode.KEEP_EXTERNAL, "Keep + Add external"),
                (SubtitleMode.BURN_IN, "Burn in"),
            ],
            self.palette_data,
        )
        self._sub_seg.value_changed.connect(lambda v: self._set_cfg("subtitle_mode", v))
        sl.addWidget(self._sub_seg)
        note = QLabel(
            "Keeping subtitles as separate tracks preserves hardware CUDA fast-path encoding. "
            "Burn-in renders ASS/SRT graphics directly onto video frames for guaranteed compatibility."
        )
        note.setObjectName("FieldHint")
        note.setWordWrap(True)
        sl.addWidget(note)
        self._subs_info_lbl = QLabel("Select a video in the queue to inspect embedded & sidecar tracks.")
        self._subs_info_lbl.setObjectName("MonoLabel")
        self._subs_info_lbl.setWordWrap(True)
        sl.addWidget(self._subs_info_lbl)
        root.addWidget(strat_card)

        # Full interactive SRT/VTT Validator & 1080p Burn-In Preview card (1:1 to SubtitleValidatorPanel.tsx)
        val_card, vl = self._mk_subcard()
        vh = QHBoxLayout()
        vt_col = QVBoxLayout()
        vt_col.setSpacing(1)
        vt = QLabel("SRT / VTT Subtitle Validator & Preview")
        vt.setObjectName("CardTitle")
        self._sub_meta_lbl = QLabel("")
        self._sub_meta_lbl.setObjectName("MonoLabel")
        vt_col.addWidget(vt)
        vt_col.addWidget(self._sub_meta_lbl)
        vh.addLayout(vt_col, 1)

        load_sub_btn = QPushButton("Drop / Open")
        load_sub_btn.setObjectName("SecondaryBtn")
        load_sub_btn.setCursor(Qt.PointingHandCursor)
        load_sub_btn.clicked.connect(self.load_subtitle_file_dialog)
        vh.addWidget(load_sub_btn)

        self._sub_autofix_btn = QPushButton("Auto-Fix Preview")
        self._sub_autofix_btn.setObjectName("ChipBtn")
        self._sub_autofix_btn.setProperty("active", "false")
        self._sub_autofix_btn.setCursor(Qt.PointingHandCursor)
        self._sub_autofix_btn.clicked.connect(self._toggle_sub_autofix)
        vh.addWidget(self._sub_autofix_btn)

        self._sub_export_btn = QPushButton("Clean SRT")
        self._sub_export_btn.setObjectName("SecondaryBtn")
        self._sub_export_btn.setCursor(Qt.PointingHandCursor)
        self._sub_export_btn.clicked.connect(self._export_current_fixed_subtitle)
        vh.addWidget(self._sub_export_btn)
        vl.addLayout(vh)

        # Compact horizontal Time Shift control bar (1:1 to SubtitleValidatorPanel.tsx)
        shift_bar = QFrame()
        shift_bar.setObjectName("ShiftBar")
        sh_row = QHBoxLayout(shift_bar)
        sh_row.setContentsMargins(12, 8, 12, 8)
        sh_row.setSpacing(12)
        sh_lbl = QLabel("TIME SHIFT")
        sh_lbl.setObjectName("EyebrowLabel")
        sh_row.addWidget(sh_lbl)

        self._sub_shift_slider = QSlider(Qt.Horizontal)
        self._sub_shift_slider.setRange(-5000, 5000)
        self._sub_shift_slider.setSingleStep(100)
        self._sub_shift_slider.setValue(0)
        self._sub_shift_slider.valueChanged.connect(self._on_sub_shift_changed)
        sh_row.addWidget(self._sub_shift_slider, 1)

        self._sub_shift_lbl = QLabel("0.0s")
        self._sub_shift_lbl.setObjectName("MonoValue")
        self._sub_shift_lbl.setMinimumWidth(42)
        self._sub_shift_lbl.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        sh_row.addWidget(self._sub_shift_lbl)

        self._sub_shift_reset_btn = QPushButton("Reset")
        self._sub_shift_reset_btn.setObjectName("ChipBtn")
        self._sub_shift_reset_btn.setCursor(Qt.PointingHandCursor)
        self._sub_shift_reset_btn.setVisible(False)
        self._sub_shift_reset_btn.clicked.connect(lambda: self._sub_shift_slider.setValue(0))
        sh_row.addWidget(self._sub_shift_reset_btn)
        vl.addWidget(shift_bar)

        self._sub_preview = SubtitlePreviewWidget(self.palette_data)
        vl.addWidget(self._sub_preview)

        self._sub_cues_row = QHBoxLayout()
        self._sub_cues_row.setSpacing(6)
        vl.addLayout(self._sub_cues_row)

        self._sub_changes_lbl = QLabel("")
        self._sub_changes_lbl.setObjectName("BadgeOk")
        self._sub_changes_lbl.setWordWrap(True)
        self._sub_changes_lbl.setVisible(False)
        vl.addWidget(self._sub_changes_lbl)

        self._sub_issue_count_lbl = QLabel("")
        self._sub_issue_count_lbl.setObjectName("EyebrowLabel")
        self._sub_issue_count_lbl.setVisible(False)
        vl.addWidget(self._sub_issue_count_lbl)

        self._sub_issues_list_layout = QVBoxLayout()
        self._sub_issues_list_layout.setSpacing(3)
        vl.addLayout(self._sub_issues_list_layout)

        root.addWidget(val_card)
        self._refresh_subtitle_preview()
        return w

    def _build_output_tab(self) -> QWidget:
        w = QWidget()
        root = QVBoxLayout(w)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(14)

        card, l = self._mk_subcard()
        r1, self._sw_plex = self._toggle_row(
            "Plex & HT-IV300 Library Folders",
            "Automatically places outputs under Movie (Year)/Movie (Year).mkv.",
            self.settings.plex_layout,
            lambda v: self._set_cfg("plex_layout", v),
        )
        l.addLayout(r1)

        # Primary 2-column metric cards matching preview order (Target Resolution / Audio Profile)
        metrics_top = QHBoxLayout()
        metrics_top.setSpacing(12)
        m1, self._metric_res = self._metric_card("TARGET RESOLUTION", "1920 × 1080")
        m2, self._metric_audio = self._metric_card("AUDIO PROFILE", "AC-3 5.1")
        metrics_top.addWidget(m1, 1)
        metrics_top.addWidget(m2, 1)
        l.addLayout(metrics_top)

        div = QFrame()
        div.setObjectName("SectionDivider")
        l.addWidget(div)

        # Desktop-specific output controls cleanly grouped below divider
        out_row = QHBoxLayout()
        out_row.setSpacing(12)
        dest_col = QVBoxLayout()
        dest_col.setSpacing(5)
        dest_col.addWidget(self._mk_label("Destination Folder"))
        fr = QHBoxLayout()
        fr.setSpacing(8)
        self._out_dir_edit = QLineEdit(self.settings.save_to_dir)
        self._out_dir_edit.setPlaceholderText("Auto (<source folder>/IV300 Library)")
        self._out_dir_edit.textChanged.connect(lambda t: self._set_cfg("save_to_dir", t))
        fr.addWidget(self._out_dir_edit, 1)
        browse = QPushButton("Browse")
        browse.setObjectName("SecondaryBtn")
        browse.clicked.connect(self.choose_output_folder)
        fr.addWidget(browse)
        auto = QPushButton("Auto")
        auto.setObjectName("SecondaryBtn")
        auto.clicked.connect(lambda: self._out_dir_edit.setText(""))
        fr.addWidget(auto)
        dest_col.addLayout(fr)
        out_row.addLayout(dest_col, 2)

        m3, self._metric_usb = self._metric_card("USB FILESYSTEM", "FAT32 Safe")
        out_row.addWidget(m3, 1)
        l.addLayout(out_row)

        l.addWidget(self._mk_label("Live Output Preview"))
        code_box = QFrame()
        code_box.setObjectName("CodeBox")
        cbl = QHBoxLayout(code_box)
        cbl.setContentsMargins(12, 10, 12, 10)
        self._out_preview_lbl = QLabel("")
        self._out_preview_lbl.setObjectName("CodeText")
        self._out_preview_lbl.setWordWrap(True)
        cbl.addWidget(self._out_preview_lbl, 1)
        plex_btn = QPushButton("Export Rename .sh")
        plex_btn.setObjectName("SecondaryBtn")
        plex_btn.setCursor(Qt.PointingHandCursor)
        plex_btn.clicked.connect(self.export_plex_rename_script)
        cbl.addWidget(plex_btn)
        l.addWidget(code_box)

        root.addWidget(card)
        return w

    def _build_queue_tab(self) -> QWidget:
        w = QWidget()
        root = QVBoxLayout(w)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(14)

        card, l = self._mk_subcard()
        # Header mirroring BatchQueueTable.tsx
        hdr = QHBoxLayout()
        hdr.setSpacing(8)
        title_col = QVBoxLayout()
        title_col.setSpacing(1)
        t_row = QHBoxLayout()
        t_row.setSpacing(8)
        q_title = QLabel("Batch Conversion Queue")
        q_title.setObjectName("CardTitle")
        t_row.addWidget(q_title)
        self._queue_count_lbl = QLabel("0 items")
        self._queue_count_lbl.setObjectName("MonoLabel")
        t_row.addWidget(self._queue_count_lbl)
        t_row.addStretch(1)
        title_col.addLayout(t_row)
        q_sub = QLabel("Drop local videos to inspect real metadata & queue · Real FFmpeg encoding on desktop.")
        q_sub.setObjectName("FieldHint")
        title_col.addWidget(q_sub)
        hdr.addLayout(title_col, 1)

        upload_btn = QPushButton("Add Files")
        upload_btn.setObjectName("SecondaryBtn")
        upload_btn.setCursor(Qt.PointingHandCursor)
        upload_btn.clicked.connect(self.add_files_dialog)
        hdr.addWidget(upload_btn)

        folder_btn = QPushButton("+ Folder")
        folder_btn.setObjectName("SecondaryBtn")
        folder_btn.setCursor(Qt.PointingHandCursor)
        folder_btn.clicked.connect(self.add_folder_dialog)
        hdr.addWidget(folder_btn)

        for label, cb in (
            ("Clear Done", self.clear_done_items),
            ("Batch .sh", self.export_batch_ffmpeg_script),
            ("Backup", self.export_queue),
            ("Restore", self.import_queue),
            ("Retry Failed", self.retry_failed_items),
        ):
            b = QPushButton(label)
            b.setObjectName("SecondaryBtn")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(cb)
            hdr.addWidget(b)
        l.addLayout(hdr)

        # Overall batch progress bar + USB preflight summary (1:1 to BatchQueueTable.tsx)
        prog_row = QHBoxLayout()
        prog_row.setSpacing(10)
        self._q_overall_bar = QProgressBar()
        self._q_overall_bar.setObjectName("BatchBar")
        self._q_overall_bar.setRange(0, 1000)
        self._q_overall_bar.setValue(0)
        self._q_overall_bar.setTextVisible(False)
        prog_row.addWidget(self._q_overall_bar, 1)

        self._q_overall_lbl = QLabel("0.0% (0/0)")
        self._q_overall_lbl.setObjectName("MonoValue")
        prog_row.addWidget(self._q_overall_lbl)

        self._usb_summary_lbl = QLabel("Est. Out: 0 B")
        self._usb_summary_lbl.setObjectName("MonoLabel")
        prog_row.addWidget(self._usb_summary_lbl)

        self._usb_badge_lbl = QLabel("FAT32 Safe")
        self._usb_badge_lbl.setObjectName("BadgeOk")
        prog_row.addWidget(self._usb_badge_lbl)
        l.addLayout(prog_row)

        self._save_to_lbl = QLabel("SAVE TO · Auto · IV300 Library")
        self._save_to_lbl.setObjectName("MonoLabel")
        l.addWidget(self._save_to_lbl)

        ctrl = QHBoxLayout()
        ctrl.setSpacing(8)
        self._search_edit = QLineEdit()
        self._search_edit.setPlaceholderText("Search queue files...")
        self._search_edit.textChanged.connect(self._on_search_changed)
        ctrl.addWidget(self._search_edit, 1)

        self._filter_btns: List[Tuple[QueueFilter, QPushButton]] = []
        for f in QueueFilter.ordered():
            b = QPushButton(f.label())
            b.setObjectName("ChipBtn")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(lambda _=False, flt=f: self._set_filter(flt))
            ctrl.addWidget(b)
            self._filter_btns.append((f, b))

        self._sort_combo = QComboBox()
        for s in QueueSort.ordered():
            self._sort_combo.addItem(f"Sort: {s.label()}", s)
        self._sort_combo.currentIndexChanged.connect(
            lambda _: self._set_sort(self._sort_combo.currentData())
        )
        ctrl.addWidget(self._sort_combo)
        l.addLayout(ctrl)

        self._queue_table_hdr = QFrame()
        self._queue_table_hdr.setObjectName("TableHeaderBar")
        thl = QHBoxLayout(self._queue_table_hdr)
        thl.setContentsMargins(14, 6, 14, 6)
        thl.setSpacing(10)
        for txt, stretch, align in (
            ("#", 0, Qt.AlignLeft),
            ("FILE & DETECTED METADATA", 4, Qt.AlignLeft),
            ("PROGRESS", 1, Qt.AlignCenter),
            ("STATUS", 1, Qt.AlignCenter),
            ("ACTIONS", 1, Qt.AlignRight),
        ):
            hl = QLabel(txt)
            hl.setObjectName("EyebrowLabel")
            hl.setAlignment(align | Qt.AlignVCenter)
            if txt == "#":
                hl.setMinimumWidth(26)
            thl.addWidget(hl, stretch)
        self._queue_table_hdr.setVisible(False)
        l.addWidget(self._queue_table_hdr)

        self._queue_list_layout = QVBoxLayout()
        self._queue_list_layout.setSpacing(8)
        l.addLayout(self._queue_list_layout)
        root.addWidget(card)
        return w

    def _build_pipeline_tab(self) -> QWidget:
        w = QWidget()
        root = QVBoxLayout(w)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(14)

        # Reusable JSON Profile Template Card (1:1 to ProfileTemplateCard.tsx)
        prof_card, pl = self._mk_subcard()
        ph = QHBoxLayout()
        pt_col = QVBoxLayout()
        pt_col.setSpacing(1)
        pt = QLabel("Reusable JSON Profile Template")
        pt.setObjectName("CardTitle")
        ps = QLabel("Export all current FFmpeg video, audio DSP, subtitle, and library settings or import a saved profile.")
        ps.setObjectName("FieldHint")
        pt_col.addWidget(pt)
        pt_col.addWidget(ps)
        ph.addLayout(pt_col, 1)
        self._profile_copy_btn: Optional[QPushButton] = None
        for text, obj, cb in (
            ("Import", "SecondaryBtn", self.import_profile_json),
            ("Copy JSON", "SecondaryBtn", self._copy_profile_json),
            ("Export .json", "PrimaryBtn", self.export_profile_json),
        ):
            b = QPushButton(text)
            b.setObjectName(obj)
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(cb)
            if text == "Copy JSON":
                self._profile_copy_btn = b
            ph.addWidget(b)
        pl.addLayout(ph)

        meta_row = QHBoxLayout()
        meta_row.setSpacing(10)
        pn_col = QVBoxLayout()
        pn_col.setSpacing(3)
        pn_col.addWidget(self._mk_label("Profile Name (optional)"))
        self._profile_name_edit = QLineEdit()
        self._profile_name_edit.setPlaceholderText("HT-IV300 NVENC CQ20")
        self._profile_name_edit.textChanged.connect(lambda _: self._refresh_profile_json())
        pn_col.addWidget(self._profile_name_edit)
        meta_row.addLayout(pn_col, 1)

        pd_col = QVBoxLayout()
        pd_col.setSpacing(3)
        pd_col.addWidget(self._mk_label("Notes / Description (optional)"))
        self._profile_desc_edit = QLineEdit()
        self._profile_desc_edit.setPlaceholderText("1920×1080 H.264 High@L4.1 · AC-3 5.1")
        self._profile_desc_edit.textChanged.connect(lambda _: self._refresh_profile_json())
        pd_col.addWidget(self._profile_desc_edit)
        meta_row.addLayout(pd_col, 1)
        pl.addLayout(meta_row)

        self._profile_feedback_lbl = QLabel("")
        self._profile_feedback_lbl.setObjectName("OkText")
        self._profile_feedback_lbl.setWordWrap(True)
        self._profile_feedback_lbl.setVisible(False)
        pl.addWidget(self._profile_feedback_lbl)

        code_frame = QFrame()
        code_frame.setObjectName("CodeBox")
        cfl = QVBoxLayout(code_frame)
        cfl.setContentsMargins(12, 10, 12, 10)
        self._profile_json_lbl = QPlainTextEdit()
        self._profile_json_lbl.setReadOnly(True)
        self._profile_json_lbl.setFixedHeight(140)
        cfl.addWidget(self._profile_json_lbl)
        pl.addWidget(code_frame)
        root.addWidget(prof_card)

        # Hardware & Performance Settings Card
        perf_card, fl = self._mk_subcard()
        pt2 = QLabel("Hardware Backend & System Performance")
        pt2.setObjectName("CardTitle")
        fl.addWidget(pt2)

        row_top = QHBoxLayout()
        row_top.setSpacing(12)
        c1 = QVBoxLayout()
        c1.addWidget(self._mk_label("GPU Backend"))
        self._encoder_combo = QComboBox()
        for m in EncoderMode.ordered():
            self._encoder_combo.addItem(m.label(), m)
        self._encoder_combo.currentIndexChanged.connect(
            lambda _: self._set_cfg("encoder", self._encoder_combo.currentData())
        )
        c1.addWidget(self._encoder_combo)
        row_top.addLayout(c1, 1)

        c2 = QVBoxLayout()
        c2.addWidget(self._mk_label("CPU Thread Limit"))
        self._threads_seg = SegmentedControl(
            [(t, t.label()) for t in CpuThreadLimit.ordered()],
            self.palette_data,
        )
        self._threads_seg.value_changed.connect(lambda v: self._set_cfg("cpu_threads", v))
        c2.addWidget(self._threads_seg)
        row_top.addLayout(c2, 1)
        fl.addLayout(row_top)

        for title, hint, val, attr, field in (
            ("Hardware Decode Assist (-hwaccel auto)", "Offload video decoding to GPU when supported.", self.settings.hw_decode, "_sw_hwdec", "hw_decode"),
            ("Background CPU Priority", "Run FFmpeg below normal priority so your PC stays responsive.", self.settings.low_priority, "_sw_lowprio", "low_priority"),
            ("Close to System Tray", "Hide window to the tray on close so encoding continues.", self.settings.minimize_to_tray, "_sw_tray", "minimize_to_tray"),
            ("Tray Only While Converting", "Quit normally when idle; hide to tray only during active jobs.", self.settings.tray_only_when_converting, "_sw_tray_only", "tray_only_when_converting"),
        ):
            rw, sw = self._toggle_row(title, hint, val, lambda v, fn=field: self._set_cfg(fn, v))
            setattr(self, attr, sw)
            fl.addLayout(rw)
        root.addWidget(perf_card)

        # Ordered FFmpeg Pipeline Command Cards with per-card Copy
        self._pipeline_cards_layout = QVBoxLayout()
        self._pipeline_cards_layout.setSpacing(10)
        root.addLayout(self._pipeline_cards_layout)
        return w

    # ------------------------------------------------------------------ Shortcuts & Tray

    def _setup_shortcuts(self) -> None:
        for i, tab in enumerate(StudioTab.ordered(), start=1):
            sc = QShortcut(QKeySequence(str(i)), self)
            sc.activated.connect(lambda t=tab: self._shortcut_tab(t))
        QShortcut(QKeySequence("Ctrl+K"), self).activated.connect(self.open_command_palette)
        QShortcut(QKeySequence("Ctrl+O"), self).activated.connect(self.add_files_dialog)
        QShortcut(QKeySequence("F11"), self).activated.connect(self.toggle_fullscreen)
        QShortcut(QKeySequence("Escape"), self).activated.connect(self._handle_escape)

    def toggle_fullscreen(self) -> None:
        if self.isFullScreen():
            self.showMaximized()
        else:
            self.showFullScreen()

    def _shortcut_tab(self, tab: StudioTab) -> None:
        focus = QApplication.focusWidget()
        if isinstance(focus, (QLineEdit, QPlainTextEdit, QComboBox)):
            return
        self.select_tab(tab)

    def _handle_escape(self) -> None:
        if self.log_open:
            self.toggle_log_drawer()

    def _setup_tray(self) -> None:
        if not QSystemTrayIcon.isSystemTrayAvailable():
            return
        icon = self.windowIcon()
        if icon.isNull():
            return
        tray = QSystemTrayIcon(icon, self)
        tray.setToolTip("IV300 Converter — Idle")
        menu = QMenu()
        menu.addAction("Show IV300 Converter", self._restore_from_tray)
        menu.addAction("Stop Conversion", self.stop_conversion)
        menu.addSeparator()
        menu.addAction("Quit", self._quit_app)
        tray.setContextMenu(menu)
        tray.activated.connect(
            lambda reason: self._restore_from_tray()
            if reason in (QSystemTrayIcon.Trigger, QSystemTrayIcon.DoubleClick)
            else None
        )
        tray.show()
        self._tray = tray

    def _restore_from_tray(self) -> None:
        if self.isFullScreen():
            self.showFullScreen()
        else:
            self.showMaximized()
        self.raise_()
        self.activateWindow()

    def _quit_app(self) -> None:
        self._force_quit = True
        self.stop_conversion()
        if self._tray:
            self._tray.hide()
        self.close()

    def closeEvent(self, event: QCloseEvent) -> None:
        if (
            not self._force_quit
            and self._tray is not None
            and self.settings.minimize_to_tray
            and (not self.settings.tray_only_when_converting or self.converting)
        ):
            event.ignore()
            self.hide()
            return
        self.stop_conversion()
        if self._tray:
            self._tray.hide()
        super().closeEvent(event)

    # ------------------------------------------------------------------ Drag & Drop

    def dragEnterEvent(self, event: QDragEnterEvent) -> None:
        if event.mimeData().hasUrls():
            event.acceptProposedAction()

    def dropEvent(self, event: QDropEvent) -> None:
        paths: List[Path] = []
        sub_path: Optional[Path] = None
        for url in event.mimeData().urls():
            p = Path(url.toLocalFile())
            if p.is_dir():
                paths.extend(scan_folder_videos(p))
            elif p.is_file() and p.suffix.lower() in (".srt", ".vtt"):
                sub_path = p
            elif p.is_file() and is_video_file(p):
                paths.append(p)
        if paths:
            self._enqueue_paths(paths)
            self.select_tab(StudioTab.QUEUE)
        elif sub_path is not None:
            self._load_subtitle_path(sub_path)

    # ------------------------------------------------------------------ Theme & Motion

    def apply_theme(self) -> None:
        self.palette_data = build_palette(self.settings.theme, self.settings.accent_index)
        self.setStyleSheet(build_stylesheet(self.palette_data))
        self._filament.set_palette_data(self.palette_data)
        self._brand_badge.set_palette_data(self.palette_data)
        self._vfd.set_palette_data(self.palette_data)
        self._xmb.set_palette_data(self.palette_data)
        self._surround_meter.set_palette_data(self.palette_data)
        self._sub_preview.set_palette_data(self.palette_data)
        self._pb_cur.set_style_data(self.palette_data.accent, self.palette_data)
        self._pb_all.set_style_data(self.palette_data.text_secondary, self.palette_data)

        for seg in (
            self._scale_seg, self._preset_seg, self._fps_seg,
            self._amode_seg, self._afmt_seg, self._abps_seg,
            self._upmix_seg, self._dlg_seg, self._sub_seg, self._threads_seg,
        ):
            seg.set_palette_data(self.palette_data)
        for sw in (
            self._sw_tonemap, self._sw_deint, self._sw_sharp,
            self._sw_night, self._sw_bass, self._sw_downmix,
            self._sw_plex, self._sw_hwdec, self._sw_lowprio,
            self._sw_tray, self._sw_tray_only,
        ):
            sw.set_palette_data(self.palette_data)

        pm = QPixmap(22, 22)
        pm.fill(Qt.transparent)
        painter = QPainter(pm)
        _draw_mono_icon(painter, "gear", QRectF(3, 3, 16, 16), QColor(self.palette_data.text_primary))
        painter.end()
        self._settings_btn.setIcon(QIcon(pm))
        self._refresh_queue_ui()
        self._refresh_pipeline_cards()

    def apply_motion_setting(self) -> None:
        rm = self.settings.reduce_motion
        self._vfd.set_reduce_motion(rm)
        self._xmb.set_reduce_motion(rm)
        for seg in (
            self._scale_seg, self._preset_seg, self._fps_seg,
            self._amode_seg, self._afmt_seg, self._abps_seg,
            self._upmix_seg, self._dlg_seg, self._sub_seg, self._threads_seg,
        ):
            seg.set_reduce_motion(rm)
        for sw in (
            self._sw_tonemap, self._sw_deint, self._sw_sharp,
            self._sw_night, self._sw_bass, self._sw_downmix,
            self._sw_plex, self._sw_hwdec, self._sw_lowprio,
            self._sw_tray, self._sw_tray_only,
        ):
            sw.set_reduce_motion(rm)

    # ------------------------------------------------------------------ State & Sync

    def _set_cfg(self, field_name: str, value) -> None:
        if getattr(self.settings, field_name) == value:
            return
        self.active_preset_id = None
        setattr(self.settings, field_name, value)
        self.persist_settings()
        skip_queue_rebuild = field_name in (
            "save_to_dir", "plex_layout", "hw_decode", "low_priority",
            "minimize_to_tray", "tray_only_when_converting", "subtitle_mode",
            "tonemap_hdr", "deinterlace", "sharpen", "target_fps",
            "upmix_mode", "dialogue_boost", "night_mode", "bass_boost",
            "downmix_stereo", "audio_delay_ms", "cpu_threads", "encoder",
        )
        self._refresh_all(rebuild_queue=not skip_queue_rebuild)

    def persist_settings(self) -> None:
        save_prefs(self.settings)

    def reset_settings(self) -> None:
        theme, accent = self.settings.theme, self.settings.accent_index
        self.active_preset_id = None
        self.settings = ConversionSettings(theme=theme, accent_index=accent)
        self.persist_settings()
        self._refresh_all()
        self._show_notice("Reset conversion settings to defaults", undo=False)

    def select_tab(self, tab: StudioTab) -> None:
        self.active_tab = tab
        idx = StudioTab.ordered().index(tab)
        self._xmb.set_active_tab(tab, emit=False)
        if self._tab_stack.currentIndex() != idx:
            play_ui_sound("nav", self.settings.ui_sounds)
            self._tab_stack.setCurrentIndex(idx)
            if not self.settings.reduce_motion:
                self._tab_fade_anim.stop()
                self._tab_fade_anim.setStartValue(0.30)
                self._tab_fade_anim.setEndValue(1.0)
                self._tab_fade_anim.start()
            else:
                self._tab_opacity.setOpacity(1.0)

    def _show_notice(self, message: str, undo: bool = False) -> None:
        self._toast_lbl.setText(message)
        self._toast_undo_btn.setVisible(undo)
        self._toast_frame.setVisible(True)

    def _refresh_all(self, rebuild_queue: bool = True) -> None:
        s = self.settings
        for pid, btn in self._preset_btns.items():
            btn.setProperty("active", "true" if pid == self.active_preset_id else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        self._scale_seg.set_value(s.scale_mode)
        self._quality_slider.blockSignals(True)
        self._quality_slider.setValue(s.quality)
        self._quality_slider.blockSignals(False)
        self._quality_val_lbl.setText(str(s.quality))
        self._quality_val_lbl.setToolTip(f"CQ {s.quality} · {s.quality_label(s.quality)}")
        self._preset_seg.set_value(s.preset)
        self._fps_seg.set_value(s.target_fps)
        self._sw_tonemap.set_checked(s.tonemap_hdr)
        self._sw_deint.set_checked(s.deinterlace)
        self._sw_sharp.set_checked(s.sharpen)

        for combo in (self._vid_encoder_combo, self._encoder_combo):
            enc_idx = combo.findData(s.encoder)
            if enc_idx >= 0 and enc_idx != combo.currentIndex():
                combo.blockSignals(True)
                combo.setCurrentIndex(enc_idx)
                combo.blockSignals(False)

        self._amode_seg.set_value(s.audio_mode)
        self._afmt_seg.set_value(s.audio_format)
        self._abps_seg.set_value(s.audio_bitrate)
        self._upmix_seg.set_value(s.upmix_mode)
        self._dlg_seg.set_value(s.dialogue_boost)
        self._sw_night.set_checked(s.night_mode)
        self._sw_bass.set_checked(s.bass_boost)
        self._sw_downmix.set_checked(s.downmix_stereo)
        self._delay_slider.blockSignals(True)
        self._delay_slider.setValue(s.audio_delay_ms)
        self._delay_slider.blockSignals(False)
        self._delay_val_lbl.setText(f"{s.audio_delay_ms:+d} ms" if s.audio_delay_ms else "0 ms")
        self._surround_meter.set_config(s)

        self._sub_seg.set_value(s.subtitle_mode)
        self._sw_plex.set_checked(s.plex_layout)
        if self._out_dir_edit.text() != s.save_to_dir:
            self._out_dir_edit.blockSignals(True)
            self._out_dir_edit.setText(s.save_to_dir)
            self._out_dir_edit.blockSignals(False)

        out_label = s.save_to_dir.strip() or "Auto · IV300 Library"
        self._save_to_lbl.setText(f"SAVE TO · {out_label}")

        sample_src = (
            self.queue[self.selected_index].path
            if 0 <= self.selected_index < len(self.queue)
            else Path("Inception.2010.2160p.BluRay.x265.mkv")
        )
        self._out_preview_lbl.setText(
            str(compute_output_path(sample_src, s.save_to_dir, s.plex_layout))
        )

        self._threads_seg.set_value(s.cpu_threads)
        self._sw_hwdec.set_checked(s.hw_decode)
        self._sw_lowprio.set_checked(s.low_priority)
        self._sw_tray.set_checked(s.minimize_to_tray)
        self._sw_tray_only.set_checked(s.tray_only_when_converting)

        # Subtitles info for selected item
        if 0 <= self.selected_index < len(self.queue):
            it = self.queue[self.selected_index]
            parts: List[str] = []
            if it.info and it.info.subtitle_streams:
                parts.extend(sub.display_label() for sub in it.info.subtitle_streams)
            if it.external_subs:
                parts.extend(f"Sidecar: {es.display_label()}" for es in it.external_subs)
            self._subs_info_lbl.setText(
                "\n".join(parts) if parts else "No embedded or sidecar subtitles detected."
            )
        else:
            self._subs_info_lbl.setText("Select a video in the queue to inspect embedded & sidecar tracks.")

        # Target resolution & audio metrics
        src_item = self.queue[self.selected_index] if 0 <= self.selected_index < len(self.queue) else None
        for it in self.queue:
            if it.status == QueueStatusKind.CONVERTING:
                src_item = it
                break
        sw = src_item.info.width if (src_item and src_item.info and src_item.info.width) else 3840
        sh = src_item.info.height if (src_item and src_item.info and src_item.info.height) else 2160
        tw, th, _ = compute_target_dimensions(sw, sh, s.scale_mode)

        sizes = [estimate_output_size_bytes(it.info, s) for it in self.queue]
        usb = batch_usb_summary(sizes)
        self._metric_res.setText(f"{tw} × {th}")
        self._metric_audio.setText(s.audio_summary())
        self._metric_usb.setText(usb["recommended_fs"])

        self._usb_summary_lbl.setText(f"Est. Out: {format_byte_size(usb['total_bytes'])}")
        has_overflow = bool(usb["overflow_count"])
        self._usb_badge_lbl.setText(
            "exFAT / NTFS Recommended (>4 GB file)" if has_overflow else "FAT32 Safe"
        )
        self._usb_badge_lbl.setObjectName("BadgeWarn" if has_overflow else "BadgeOk")
        self._usb_badge_lbl.style().unpolish(self._usb_badge_lbl)
        self._usb_badge_lbl.style().polish(self._usb_badge_lbl)

        # VFD panel update
        active_pct = 0.0
        for it in self.queue:
            if it.status == QueueStatusKind.CONVERTING:
                active_pct = it.progress_pct
                break
        done_count = sum(1 for it in self.queue if it.is_completed)
        q_status = (
            f"FILE {min(len(self.queue), done_count + 1)} OF {len(self.queue)} · {active_pct:.0f}%"
            if self.converting and self.queue
            else (
                f"{done_count}/{len(self.queue)} DONE · READY"
                if self.queue
                else ("READY · FFMPEG OK" if self.ffmpeg_pair else "READY · NO FFMPEG DETECTED")
            )
        )
        self._vfd.update_state(
            pipeline=pipeline_primary_name(self.ffmpeg_pair, s),
            resolution=f"{tw}×{th}",
            audio_summary=s.audio_summary(),
            running=self.converting,
            pct=active_pct,
            status_text=q_status,
        )

        # JSON profile preview & pipeline command cards
        self._refresh_profile_json()
        self._refresh_pipeline_cards()
        self._xmb.set_queue_count(len(self.queue))

        if rebuild_queue:
            self._refresh_queue_ui()

    def _build_current_profile_dict(self) -> dict:
        s = self.settings
        src_item = self.queue[self.selected_index] if 0 <= self.selected_index < len(self.queue) else None
        sw = src_item.info.width if (src_item and src_item.info and src_item.info.width) else 3840
        sh = src_item.info.height if (src_item and src_item.info and src_item.info.height) else 2160
        tw, th, _ = compute_target_dimensions(sw, sh, s.scale_mode)
        cmds: Dict[str, str] = {}
        for label, _avail in pipeline_entries(self.ffmpeg_pair, s):
            cmds[label] = build_pipeline_command_preview(
                s, label, info=src_item.info if src_item else None
            )
        p_name = self._profile_name_edit.text().strip() if hasattr(self, "_profile_name_edit") else ""
        p_desc = self._profile_desc_edit.text().strip() if hasattr(self, "_profile_desc_edit") else ""
        return export_profile_template(
            s,
            name=p_name,
            description=p_desc,
            width=tw,
            height=th,
            primary_pipeline=pipeline_primary_name(self.ffmpeg_pair, s),
            pipeline_commands=cmds,
        )

    def _set_profile_feedback(self, message: str, is_error: bool = False) -> None:
        if not hasattr(self, "_profile_feedback_lbl"):
            return
        self._profile_feedback_lbl.setText(message)
        self._profile_feedback_lbl.setObjectName("WarnText" if is_error else "OkText")
        self._profile_feedback_lbl.style().unpolish(self._profile_feedback_lbl)
        self._profile_feedback_lbl.style().polish(self._profile_feedback_lbl)
        self._profile_feedback_lbl.setVisible(True)
        QTimer.singleShot(3000, lambda: self._profile_feedback_lbl.setVisible(False))

    def _refresh_profile_json(self) -> None:
        if not hasattr(self, "_profile_json_lbl"):
            return
        self._profile_json_lbl.setPlainText(json.dumps(self._build_current_profile_dict(), indent=2))

    def _refresh_pipeline_cards(self) -> None:
        while self._pipeline_cards_layout.count():
            child = self._pipeline_cards_layout.takeAt(0)
            if child.widget():
                child.widget().deleteLater()
        s = self.settings
        src_item = self.queue[self.selected_index] if 0 <= self.selected_index < len(self.queue) else None
        for label, avail in pipeline_entries(self.ffmpeg_pair, s):
            card = QFrame()
            card.setObjectName("SubCard")
            cl = QVBoxLayout(card)
            cl.setContentsMargins(16, 12, 16, 12)
            cl.setSpacing(8)
            hdr = QHBoxLayout()
            dot = "●" if avail else "○"
            title = QLabel(f"{dot}  {label}  —  {'READY' if avail else 'UNAVAILABLE'}")
            title.setObjectName("MonoValue" if avail else "MonoLabel")
            hdr.addWidget(title, 1)

            cmd = build_pipeline_command_preview(
                s, label, info=src_item.info if src_item else None
            )
            copy_btn = QPushButton("Copy")
            copy_btn.setObjectName("SecondaryBtn")
            copy_btn.setCursor(Qt.PointingHandCursor)
            copy_btn.clicked.connect(lambda _=False, c=cmd, lbl=label: self._copy_pipeline_cmd(c, lbl))
            hdr.addWidget(copy_btn)
            cl.addLayout(hdr)

            box = QFrame()
            box.setObjectName("CodeBox")
            bl = QVBoxLayout(box)
            bl.setContentsMargins(10, 8, 10, 8)
            cmd_lbl = QLabel(cmd)
            cmd_lbl.setObjectName("CodeText")
            cmd_lbl.setWordWrap(True)
            bl.addWidget(cmd_lbl)
            cl.addWidget(box)
            self._pipeline_cards_layout.addWidget(card)

    def _copy_pipeline_cmd(self, cmd: str, label: str) -> None:
        QApplication.clipboard().setText(cmd)
        play_ui_sound("select", self.settings.ui_sounds)
        self._show_notice(f"Copied FFmpeg command for {label}")

    def _copy_profile_json(self) -> None:
        QApplication.clipboard().setText(self._profile_json_lbl.toPlainText())
        play_ui_sound("select", self.settings.ui_sounds)
        self._show_notice("Copied iv300-ffmpeg-profile/v1 JSON to clipboard")
        self._set_profile_feedback("Copied profile JSON to clipboard.")
        if self._profile_copy_btn is not None:
            self._profile_copy_btn.setText("Copied")
            QTimer.singleShot(1600, lambda: self._profile_copy_btn.setText("Copy JSON") if self._profile_copy_btn else None)

    # ------------------------------------------------------------------ Subtitle Validator UI

    def _toggle_sub_autofix(self) -> None:
        self._sub_auto_fix = not self._sub_auto_fix
        self._sub_autofix_btn.setText("Auto-Fix ON" if self._sub_auto_fix else "Auto-Fix Preview")
        self._sub_autofix_btn.setProperty("active", "true" if self._sub_auto_fix else "false")
        self._sub_autofix_btn.style().unpolish(self._sub_autofix_btn)
        self._sub_autofix_btn.style().polish(self._sub_autofix_btn)
        self._refresh_subtitle_preview()

    def _on_sub_shift_changed(self, value: int) -> None:
        self._sub_shift_ms = int(value)
        self._sub_shift_lbl.setText(f"{value / 1000.0:+.1f}s" if value else "0.0s")
        self._sub_shift_reset_btn.setVisible(value != 0)
        self._refresh_subtitle_preview()

    def _select_sub_cue(self, idx: int) -> None:
        self._sub_selected_cue = idx
        play_ui_sound("nav", self.settings.ui_sounds)
        self._refresh_subtitle_preview()

    def _refresh_subtitle_preview(self) -> None:
        res = validate_subtitle_text(self._sub_raw_text)
        fixed = build_auto_fixed_srt(
            self._sub_raw_text,
            shift_ms=self._sub_shift_ms,
            fix_overlaps=self._sub_auto_fix,
            wrap_lines=self._sub_auto_fix,
        )
        self._sub_meta_lbl.setText(
            f"{self._sub_file_name}  ·  {res['format'].upper()}  ·  "
            f"{res['cue_count']} cues  ·  max {res['max_line_chars']} chars/line"
        )
        preview_src = fixed["srt"] if (self._sub_auto_fix or self._sub_shift_ms != 0) else self._sub_raw_text
        cues: List[Tuple[str, str, str]] = []
        for block in preview_src.strip().split("\n\n"):
            lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
            ts_idx = next((i for i, ln in enumerate(lines[:2]) if "-->" in ln), -1)
            if ts_idx >= 0:
                cue_no = lines[0] if ts_idx > 0 and lines[0].isdigit() else str(len(cues) + 1)
                cue_ts = lines[ts_idx]
                cue_text = _strip_subtitle_tags("\n".join(lines[ts_idx + 1 :]))
                cues.append((cue_no, cue_ts, cue_text))

        while self._sub_cues_row.count():
            ch = self._sub_cues_row.takeAt(0)
            if ch.widget():
                ch.widget().deleteLater()
        if cues:
            self._sub_selected_cue = max(0, min(self._sub_selected_cue, len(cues) - 1))
            for idx, (c_no, c_ts, _c_txt) in enumerate(cues[:8]):
                short_ts = c_ts.split("-->")[0].strip()[3:8]
                btn = QPushButton(f"#{c_no} {short_ts}")
                btn.setObjectName("ChipBtn")
                btn.setProperty("active", "true" if idx == self._sub_selected_cue else "false")
                btn.setCursor(Qt.PointingHandCursor)
                btn.clicked.connect(lambda _=False, i=idx: self._select_sub_cue(i))
                self._sub_cues_row.addWidget(btn)
            self._sub_cues_row.addStretch(1)
            _sel_no, first_ts, first_cue_text = cues[self._sub_selected_cue]
        else:
            first_ts, first_cue_text = "", "(No valid cues found)"

        flags = "AUTO-FIX · NON-DESTRUCTIVE COPY" if (self._sub_auto_fix or self._sub_shift_ms != 0) else "ORIGINAL PREVIEW"
        shift_note = f" · SHIFT {self._sub_shift_ms / 1000.0:+.1f}s" if self._sub_shift_ms else ""
        self._sub_preview.set_preview(first_cue_text, f"1080p BURN-IN PREVIEW · {flags}{shift_note} · {first_ts}")

        if (self._sub_auto_fix or self._sub_shift_ms != 0) and fixed.get("changes"):
            self._sub_changes_lbl.setText(
                "Export preview: " + " · ".join(fixed["changes"]) + " (source file unchanged)"
            )
            self._sub_changes_lbl.setVisible(True)
        else:
            self._sub_changes_lbl.setVisible(False)

        if hasattr(self, "_sub_export_btn"):
            self._sub_export_btn.setText(
                "Export Fixed SRT" if (self._sub_auto_fix or self._sub_shift_ms != 0) else "Clean SRT"
            )

        while self._sub_issues_list_layout.count():
            ich = self._sub_issues_list_layout.takeAt(0)
            if ich.widget():
                ich.widget().deleteLater()

        if res["issues"]:
            err_count = sum(
                1 for m in res["issues"]
                if any(k in m.lower() for k in ("empty", "invalid", "no valid", "ends before"))
            )
            warn_count = len(res["issues"]) - err_count
            self._sub_issue_count_lbl.setText(
                f"{err_count} error{'s' if err_count != 1 else ''} · {warn_count} warning{'s' if warn_count != 1 else ''}"
            )
            self._sub_issue_count_lbl.setVisible(True)
            for msg in res["issues"][:4]:
                is_err = any(k in msg.lower() for k in ("empty", "invalid", "no valid", "ends before"))
                lbl = QLabel(f"▲  {msg}")
                lbl.setObjectName("ErrText" if is_err else "WarnText")
                lbl.setWordWrap(True)
                self._sub_issues_list_layout.addWidget(lbl)
        else:
            self._sub_issue_count_lbl.setVisible(False)
            ok_lbl = QLabel("✓ UTF-8 clean · No timing overlaps or line-length warnings.")
            ok_lbl.setObjectName("OkText")
            ok_lbl.setWordWrap(True)
            self._sub_issues_list_layout.addWidget(ok_lbl)

    def _load_subtitle_path(self, p: Path) -> None:
        try:
            self._sub_file_name = p.name
            self._sub_raw_text = p.read_text(encoding="utf-8", errors="replace")
            self._sub_shift_ms = 0
            self._sub_selected_cue = 0
            self._sub_shift_slider.setValue(0)
            self._refresh_subtitle_preview()
            self.select_tab(StudioTab.SUBTITLES)
            self._show_notice(f"Loaded subtitle file: {p.name}")
        except OSError as exc:
            QMessageBox.warning(self, "Read Failed", str(exc))

    def load_subtitle_file_dialog(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Load SRT / VTT Subtitle", "", "Subtitles (*.srt *.vtt *.txt)"
        )
        if path:
            self._load_subtitle_path(Path(path))

    def _export_current_fixed_subtitle(self) -> None:
        fixed = build_auto_fixed_srt(
            self._sub_raw_text,
            shift_ms=self._sub_shift_ms,
            fix_overlaps=self._sub_auto_fix,
            wrap_lines=self._sub_auto_fix,
        )
        if not fixed["srt"]:
            QMessageBox.warning(self, "No Cues Found", "Load a valid SRT/VTT file first.")
            return
        suggested = Path(self._sub_file_name).stem + ".fixed.srt"
        dst, _ = QFileDialog.getSaveFileName(self, "Save Fixed SRT Copy", suggested, "SRT (*.srt)")
        if not dst:
            return
        try:
            Path(dst).write_text(fixed["srt"], encoding="utf-8")
            self._show_notice(f"Exported fixed SRT copy to {Path(dst).name} (original kept intact)")
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    # ------------------------------------------------------------------ Queue Logic

    def _filtered_indices(self) -> List[int]:
        q = self.queue_search.strip().lower()
        idxs: List[int] = []
        for i, it in enumerate(self.queue):
            if q and q not in it.file_name.lower():
                continue
            if self.queue_filter == QueueFilter.QUEUED and it.status != QueueStatusKind.QUEUED:
                continue
            if self.queue_filter == QueueFilter.DONE and not it.is_completed:
                continue
            if self.queue_filter == QueueFilter.FAILED and not it.is_failed_or_stopped:
                continue
            idxs.append(i)
        if self.queue_sort == QueueSort.NAME:
            idxs.sort(key=lambda i: self.queue[i].file_name.lower())
        elif self.queue_sort == QueueSort.SIZE:
            idxs.sort(key=lambda i: self.queue[i].file_size_bytes, reverse=True)
        elif self.queue_sort == QueueSort.STATUS:
            idxs.sort(key=lambda i: self.queue[i].status.value)
        return idxs

    def _item_meta_text(self, it: QueueItem) -> str:
        meta_parts: List[str] = []
        if it.info and it.info.width:
            meta_parts.append(f"{it.info.width}×{it.info.height} · {'HDR' if it.info.is_hdr else 'SDR'}")
        if it.file_size_bytes:
            meta_parts.append(format_byte_size(it.file_size_bytes))
        est = estimate_output_size_bytes(it.info, self.settings)
        if est > 0:
            meta_parts.append(f"Est. ~{format_byte_size(est)}")
        if it.speed:
            meta_parts.append(it.speed)
        return " · ".join(meta_parts) if meta_parts else str(it.path.parent)

    def _refresh_queue_ui(self) -> None:
        self._queue_cards.clear()
        while self._queue_list_layout.count():
            child = self._queue_list_layout.takeAt(0)
            if child.widget():
                child.widget().deleteLater()

        for flt, btn in self._filter_btns:
            btn.setProperty("active", "true" if flt == self.queue_filter else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        idxs = self._filtered_indices()
        total_items = len(self.queue)
        done_items = sum(1 for it in self.queue if it.is_completed)
        overall_pct = (
            sum(100.0 if it.is_completed else it.progress_pct for it in self.queue) / total_items
            if total_items > 0
            else 0.0
        )
        if hasattr(self, "_q_overall_bar"):
            self._q_overall_bar.setValue(int(round(overall_pct * 10)))
            self._q_overall_lbl.setText(f"{overall_pct:.1f}% ({done_items}/{total_items})")
        self._queue_count_lbl.setText(f"{total_items} item{'s' if total_items != 1 else ''}")
        self._xmb.set_queue_count(total_items)
        if hasattr(self, "_queue_table_hdr"):
            self._queue_table_hdr.setVisible(bool(idxs))

        if not idxs:
            empty_box = QFrame()
            empty_box.setObjectName("DashedEmpty")
            el = QVBoxLayout(empty_box)
            el.setContentsMargins(20, 30, 20, 30)
            el.setSpacing(10)
            el.setAlignment(Qt.AlignCenter)
            empty = QLabel(
                "Queue is empty — drag & drop video files here or click Add Files."
                if not self.queue
                else "No queue items match the current search or filter."
            )
            empty.setObjectName("FieldHint")
            empty.setAlignment(Qt.AlignCenter)
            el.addWidget(empty)
            if not self.queue:
                add_cta = QPushButton("Add Videos")
                add_cta.setObjectName("PrimaryBtn")
                add_cta.setCursor(Qt.PointingHandCursor)
                add_cta.clicked.connect(self.add_files_dialog)
                el.addWidget(add_cta, 0, Qt.AlignCenter)
            self._queue_list_layout.addWidget(empty_box)
            return

        for idx in idxs:
            it = self.queue[idx]
            est_bytes = estimate_output_size_bytes(it.info, self.settings)
            row = QueueItemCard(
                idx,
                it,
                idx == self.selected_index,
                self._item_meta_text(it),
                self.palette_data,
                est_bytes=est_bytes,
            )
            row.clicked.connect(self._select_queue_item)
            row.context_requested.connect(self._show_queue_context)
            row.inspect_requested.connect(self._toggle_inspect_row)
            row.retry_requested.connect(self._retry_item)
            row.remove_requested.connect(self._remove_item)
            self._queue_list_layout.addWidget(row)
            self._queue_cards[idx] = row

            if idx == self._inspected_index:
                insp = QFrame()
                insp.setObjectName("CodeBox")
                il = QVBoxLayout(insp)
                il.setContentsMargins(12, 10, 12, 10)
                il.setSpacing(6)
                out_path = compute_output_path(it.path, self.settings.save_to_dir, self.settings.plex_layout)
                prim_label = pipeline_primary_name(self.ffmpeg_pair, self.settings)
                cmd = build_pipeline_command_preview(
                    self.settings, prim_label, info=it.info, input_name=it.file_name, output_name=out_path.name
                )
                fat_note = "exFAT/NTFS recommended" if exceeds_fat32_limit(est_bytes) else "FAT32 USB safe"
                ih = QHBoxLayout()
                meta_l = QLabel(f"{prim_label}  ·  Output: {out_path}  ·  ~{format_byte_size(est_bytes)} ({fat_note})")
                meta_l.setObjectName("WarnText" if exceeds_fat32_limit(est_bytes) else "OkText")
                meta_l.setWordWrap(True)
                ih.addWidget(meta_l, 1)
                cbtn = QPushButton("Copy Cmd")
                cbtn.setObjectName("SecondaryBtn")
                cbtn.setCursor(Qt.PointingHandCursor)
                cbtn.clicked.connect(lambda _=False, c=cmd, fn=it.file_name: self._copy_pipeline_cmd(c, fn))
                ih.addWidget(cbtn)
                il.addLayout(ih)
                cmd_l = QLabel(cmd)
                cmd_l.setObjectName("CodeText")
                cmd_l.setWordWrap(True)
                il.addWidget(cmd_l)
                self._queue_list_layout.addWidget(insp)

    def _toggle_inspect_row(self, idx: int) -> None:
        self._inspected_index = -1 if self._inspected_index == idx else idx
        self._refresh_queue_ui()

    # ------------------------------------------------------------------ Actions

    def _select_queue_item(self, idx: int) -> None:
        self.selected_index = idx
        self._refresh_all()

    def _show_queue_context(self, idx: int, global_pos) -> None:
        if not (0 <= idx < len(self.queue)):
            return
        it = self.queue[idx]
        menu = QMenu(self)
        menu.addAction("Select Item", lambda: self._select_queue_item(idx))
        if it.is_failed_or_stopped:
            menu.addAction("Retry Item", lambda: self._retry_item(idx))
        menu.addAction("Open Output Folder", lambda: _open_folder(it.output_path or it.path))
        menu.addSeparator()
        menu.addAction("Remove from Queue", lambda: self._remove_item(idx))
        menu.exec(global_pos)

    def _retry_item(self, idx: int) -> None:
        if 0 <= idx < len(self.queue):
            self.queue[idx].status = QueueStatusKind.QUEUED
            self.queue[idx].progress_pct = 0.0
            self.queue[idx].error_message = ""
            self._refresh_queue_ui()

    def _remove_item(self, idx: int) -> None:
        if not (0 <= idx < len(self.queue)):
            return
        removed = self.queue.pop(idx)
        self._last_removed = (idx, removed)
        if self.selected_index >= len(self.queue):
            self.selected_index = len(self.queue) - 1
        self._show_notice(f"Removed {removed.file_name}", undo=True)
        self._refresh_all()

    def _undo_remove(self) -> None:
        if self._last_removed is None:
            return
        idx, item = self._last_removed
        self._last_removed = None
        self.queue.insert(min(idx, len(self.queue)), item)
        self._toast_frame.setVisible(False)
        self._refresh_all()

    def _on_search_changed(self, text: str) -> None:
        self.queue_search = text
        self._refresh_queue_ui()

    def _set_filter(self, flt: QueueFilter) -> None:
        self.queue_filter = flt
        self._refresh_queue_ui()

    def _set_sort(self, sort: object) -> None:
        if isinstance(sort, QueueSort):
            self.queue_sort = sort
            self._refresh_queue_ui()

    def add_files_dialog(self) -> None:
        exts = " ".join(f"*.{e}" for e in VIDEO_EXTENSIONS)
        files, _ = QFileDialog.getOpenFileNames(
            self, "Select Video Files — IV300 Studio", "", f"Video Files ({exts});;All Files (*.*)"
        )
        if files:
            self._enqueue_paths([Path(f) for f in files])
            self.select_tab(StudioTab.QUEUE)

    def add_folder_dialog(self) -> None:
        folder = QFileDialog.getExistingDirectory(self, "Select Video Folder — IV300 Studio")
        if folder:
            self._enqueue_paths(scan_folder_videos(Path(folder)))
            self.select_tab(StudioTab.QUEUE)

    def choose_output_folder(self) -> None:
        folder = QFileDialog.getExistingDirectory(self, "Choose Output Library Folder")
        if folder:
            self._set_cfg("save_to_dir", folder)

    def _enqueue_paths(self, paths: List[Path]) -> None:
        existing = {str(it.path) for it in self.queue}
        added: List[Path] = []
        for p in paths:
            sp = str(p)
            if sp in existing or not p.is_file():
                continue
            try:
                sz = p.stat().st_size
            except OSError:
                sz = 0
            self.queue.append(QueueItem(path=p, file_size_bytes=sz))
            existing.add(sp)
            added.append(p)
        if not added:
            return
        if self.selected_index < 0:
            self.selected_index = 0
        self._append_log(f"[queue] Added {len(added)} video(s).")
        self._refresh_all()

        pair = self.ffmpeg_pair

        def _probe_worker() -> None:
            for p in added:
                ext_subs = find_external_subtitles(p)
                info = probe_media(pair.ffprobe, p) if pair else None
                self._bridge.probe_done.emit(str(p), info, ext_subs)

        threading.Thread(target=_probe_worker, daemon=True).start()

    def retry_failed_items(self) -> None:
        count = 0
        for it in self.queue:
            if it.is_failed_or_stopped:
                it.status = QueueStatusKind.QUEUED
                it.progress_pct = 0.0
                it.error_message = ""
                count += 1
        if count:
            self._append_log(f"[queue] Re-queued {count} item(s) for retry.")
            self._refresh_queue_ui()

    def clear_done_items(self) -> None:
        before = len(self.queue)
        self.queue = [it for it in self.queue if not it.is_completed]
        if len(self.queue) != before:
            self.selected_index = min(self.selected_index, len(self.queue) - 1)
            self._refresh_all()

    def export_queue(self) -> None:
        path, _ = QFileDialog.getSaveFileName(
            self, "Export Queue & Settings", "iv300-queue.json", "JSON (*.json)"
        )
        if not path:
            return
        try:
            payload = export_queue_payload(self.settings, self.queue)
            Path(path).write_text(json.dumps(payload, indent=2), encoding="utf-8")
            self._show_notice(f"Exported queue backup to {Path(path).name}")
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    def import_queue(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Import Queue & Settings", "", "JSON (*.json)"
        )
        if not path:
            return
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
            if isinstance(data.get("settings"), dict):
                self.settings = ConversionSettings.from_dict(data["settings"])
                self.persist_settings()
                self.apply_theme()
                self.apply_motion_setting()
            items = data.get("items", [])
            if isinstance(items, list):
                self._enqueue_paths([Path(x) for x in items if isinstance(x, str)])
            self._refresh_all()
        except Exception as exc:
            QMessageBox.warning(self, "Import Failed", str(exc))

    def toggle_log_drawer(self) -> None:
        self.log_open = not self.log_open
        self._log_drawer.setVisible(self.log_open)
        self._log_btn.setProperty("active", "true" if self.log_open else "false")
        self._log_btn.style().unpolish(self._log_btn)
        self._log_btn.style().polish(self._log_btn)

    def _append_log(self, msg: str) -> None:
        self._log_lines.append(msg)
        if len(self._log_lines) > 300:
            self._log_lines = self._log_lines[-300:]
        self._log_view.setPlainText("\n".join(self._log_lines))
        sb = self._log_view.verticalScrollBar()
        sb.setValue(sb.maximum())

    # ------------------------------------------------------------------ Conversion

    def toggle_conversion(self) -> None:
        if self.converting:
            self.stop_conversion()
        else:
            self.start_conversion()

    def start_conversion(self) -> None:
        if self.converting:
            return
        if not self.ffmpeg_pair:
            QMessageBox.information(
                self,
                "FFmpeg Required",
                "FFmpeg / FFprobe were not detected on your system.\n"
                "Install FFmpeg (e.g., winget install Gyan.FFmpeg) and restart IV300 Converter.",
            )
            return
        batch = [
            (i, it)
            for i, it in enumerate(self.queue)
            if it.status in (QueueStatusKind.QUEUED, QueueStatusKind.STOPPED, QueueStatusKind.ERROR)
        ]
        if not batch:
            self.add_files_dialog()
            return
        self.converting = True
        self._stop_event.clear()
        self._batch_total = len(batch)
        self._batch_done = 0
        self._start_btn.setText("STOP CONVERSION")
        self._start_btn.setObjectName("StopBtn")
        self._start_btn.style().unpolish(self._start_btn)
        self._start_btn.style().polish(self._start_btn)
        self._pb_batch_label.setText(f"BATCH 0 / {self._batch_total}")

        pair, cfg = self.ffmpeg_pair, self.settings
        self._batch_thread = threading.Thread(
            target=run_batch,
            args=(pair, batch, cfg, self._stop_event, self._bridge.batch_event.emit),
            daemon=True,
        )
        play_ui_sound("start", self.settings.ui_sounds)
        self._batch_thread.start()
        self._refresh_all()

    def stop_conversion(self) -> None:
        if self.converting:
            play_ui_sound("back", self.settings.ui_sounds)
            self._stop_event.set()
            self._append_log("[engine] Stopping after current frame...")

    # ------------------------------------------------------------------ Worker Callbacks

    def _on_ffmpeg_ready(self, pair: object) -> None:
        self.ffmpeg_pair = pair if isinstance(pair, FfmpegPair) else None
        if self.ffmpeg_pair:
            hw = ", ".join(self.ffmpeg_pair.hw_encoders) or "CPU x264 only"
            self._append_log(f"[engine] FFmpeg ready · encoders: {hw}")
            pending = [it.path for it in self.queue if it.info is None]
            if pending:
                p = self.ffmpeg_pair
                def _backfill() -> None:
                    for path in pending:
                        ext_subs = find_external_subtitles(path)
                        info = probe_media(p.ffprobe, path)
                        self._bridge.probe_done.emit(str(path), info, ext_subs)
                threading.Thread(target=_backfill, daemon=True).start()
        else:
            self._append_log("[engine] FFmpeg not found on PATH or local AppData.")
        self._refresh_all()

    def _on_probe_done(self, path_str: str, info: object, ext_subs: object) -> None:
        for it in self.queue:
            if str(it.path) == path_str:
                it.info = info  # type: ignore[assignment]
                it.external_subs = ext_subs or []  # type: ignore[assignment]
                break
        self._refresh_all()

    def _on_batch_event(self, ev: dict) -> None:
        etype = ev.get("type")
        if etype == "log":
            self._append_log(str(ev.get("message", "")))
        elif etype == "item_started":
            idx = int(ev["index"])
            if 0 <= idx < len(self.queue):
                self.queue[idx].status = QueueStatusKind.CONVERTING
                self.queue[idx].pipeline = str(ev.get("pipeline", ""))
                self.queue[idx].progress_pct = 0.0
                self._pb_label.setText(f"CURRENT FILE // {self.queue[idx].file_name} ({self.queue[idx].pipeline})")
            self._refresh_queue_ui()
        elif etype == "item_progress":
            idx = int(ev["index"])
            pct = float(ev.get("pct", 0.0))
            if 0 <= idx < len(self.queue):
                it = self.queue[idx]
                it.progress_pct = pct
                it.speed = str(ev.get("speed", ""))
                eta = format_eta(float(ev.get("eta_secs", 0.0)))
                self._pb_label.setText(f"CURRENT FILE // {it.pipeline} · {pct:.1f}% · {it.speed} · ETA {eta}")
                self._pb_cur.set_progress(pct, instant=self.settings.reduce_motion)
                overall = ((self._batch_done + pct / 100.0) / max(1, self._batch_total)) * 100.0
                self._pb_all.set_progress(overall, instant=self.settings.reduce_motion)
                if self._tray:
                    self._tray.setToolTip(f"IV300 Converter — {pct:.0f}% ({it.file_name})")
                sw = it.info.width if (it.info and it.info.width) else 3840
                sh = it.info.height if (it.info and it.info.height) else 2160
                tw, th, _ = compute_target_dimensions(sw, sh, self.settings.scale_mode)
                self._vfd.update_state(
                    pipeline=it.pipeline or pipeline_primary_name(self.ffmpeg_pair, self.settings),
                    resolution=f"{tw}×{th}",
                    audio_summary=self.settings.audio_summary(),
                    running=True,
                    pct=pct,
                    status_text=f"FILE {self._batch_done + 1} OF {self._batch_total} · {it.speed or '--'}",
                )
                card = self._queue_cards.get(idx)
                if card is not None:
                    card.update_live_progress(it, self._item_meta_text(it), instant=self.settings.reduce_motion)
                else:
                    self._refresh_queue_ui()
        elif etype == "item_finished":
            idx = int(ev["index"])
            if 0 <= idx < len(self.queue):
                it = self.queue[idx]
                it.status = ev["status"]
                it.error_message = str(ev.get("error", ""))
                it.output_path = ev.get("output_path")
                if it.status in (QueueStatusKind.DONE, QueueStatusKind.SKIPPED):
                    it.progress_pct = 100.0
                self._batch_done += 1
                self._pb_batch_label.setText(f"BATCH {self._batch_done} / {self._batch_total}")
                self._pb_all.set_progress((self._batch_done / max(1, self._batch_total)) * 100.0, instant=self.settings.reduce_motion)
            self._refresh_queue_ui()
        elif etype == "batch_finished":
            self.converting = False
            self._start_btn.setText("START CONVERSION")
            self._start_btn.setObjectName("StartBtn")
            self._start_btn.style().unpolish(self._start_btn)
            self._start_btn.style().polish(self._start_btn)
            stopped = bool(ev.get("stopped", False))
            done_n, total_n = int(ev.get("done", 0)), int(ev.get("total", 0))
            if stopped:
                play_ui_sound("back", self.settings.ui_sounds)
            elif total_n > 0 and done_n == 0:
                play_ui_sound("error", self.settings.ui_sounds)
            else:
                play_ui_sound("complete", self.settings.ui_sounds)
            elapsed = format_eta(float(ev.get("elapsed_secs", 0.0)))
            self._pb_label.setText(f"BATCH {'STOPPED' if stopped else 'COMPLETE'} // {done_n}/{total_n} · {elapsed}")
            self._pb_cur.set_progress(0.0 if stopped else 100.0)
            if self._tray:
                self._tray.setToolTip("IV300 Converter — Idle")
            self._refresh_all()

    # ------------------------------------------------------------------ Dialogs & Exports

    def open_settings_dialog(self) -> None:
        dlg = _SettingsDialog(self)
        dlg.setStyleSheet(build_stylesheet(self.palette_data))
        dlg.exec()

    def open_command_palette(self) -> None:
        dlg = _CommandPalette(self)
        dlg.setStyleSheet(build_stylesheet(self.palette_data))
        dlg.exec()

    def apply_preset_by_id(self, preset_id: str) -> None:
        self.active_preset_id = preset_id
        self.settings = apply_cinema_preset(self.settings, preset_id)
        self.persist_settings()
        play_ui_sound("select", self.settings.ui_sounds)
        self._refresh_all()
        self._show_notice(f"Applied Cinema Preset: {preset_id}")

    def export_profile_json(self) -> None:
        path, _ = QFileDialog.getSaveFileName(
            self, "Export FFmpeg JSON Profile", "iv300-profile.iv300.json", "IV300 Profile (*.json)"
        )
        if not path:
            return
        try:
            payload = self._build_current_profile_dict()
            Path(path).write_text(json.dumps(payload, indent=2), encoding="utf-8")
            msg = f"Exported profile template: {Path(path).name}"
            self._show_notice(msg)
            self._set_profile_feedback(msg)
        except OSError as exc:
            self._set_profile_feedback(str(exc), is_error=True)
            QMessageBox.warning(self, "Export Failed", str(exc))

    def import_profile_json(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Import FFmpeg JSON Profile", "", "IV300 Profile (*.json)"
        )
        if not path:
            return
        try:
            raw = Path(path).read_text(encoding="utf-8")
            settings, name = import_profile_template(raw)
            self.active_preset_id = None
            self.settings = settings
            self.persist_settings()
            self._refresh_all()
            msg = f'Loaded profile "{name}"'
            self._show_notice(msg)
            self._set_profile_feedback(msg)
        except Exception as exc:
            self._set_profile_feedback(str(exc), is_error=True)
            QMessageBox.warning(self, "Import Failed", str(exc))

    def export_plex_rename_script(self) -> None:
        if not self.queue:
            QMessageBox.information(self, "Queue Empty", "Add video files first to generate a Plex rename script.")
            return
        path, _ = QFileDialog.getSaveFileName(
            self, "Export Plex Rename Script", "iv300-organize-library.sh", "Shell Script (*.sh)"
        )
        if not path:
            return
        try:
            script = build_plex_rename_script([item.file_name for item in self.queue])
            Path(path).write_text(script, encoding="utf-8")
            self._show_notice(f"Exported Plex rename script ({len(self.queue)} item(s))")
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    def export_batch_ffmpeg_script(self) -> None:
        if not self.queue:
            QMessageBox.information(self, "Queue Empty", "Add video files first to export a batch FFmpeg script.")
            return
        path, _ = QFileDialog.getSaveFileName(
            self, "Export Batch FFmpeg Script", "iv300-batch-convert.sh", "Shell Script (*.sh)"
        )
        if not path:
            return
        try:
            prim_label = pipeline_primary_name(self.ffmpeg_pair, self.settings)
            jobs = []
            for item in self.queue:
                out_path = compute_output_path(item.path, self.settings.save_to_dir, self.settings.plex_layout)
                cmd_body = build_pipeline_command_preview(
                    self.settings, prim_label, info=item.info, input_name=item.file_name, output_name=out_path.name
                )
                jobs.append((item.file_name, str(out_path), cmd_body))
            Path(path).write_text(build_batch_ffmpeg_script(jobs), encoding="utf-8")
            self._show_notice(f"Exported batch FFmpeg script ({len(jobs)} item(s))")
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    def inspect_selected_item(self) -> None:
        if not (0 <= self.selected_index < len(self.queue)):
            QMessageBox.information(self, "No Selection", "Select a queued video item first.")
            return
        item = self.queue[self.selected_index]
        est_bytes = estimate_output_size_bytes(item.info, self.settings)
        out_path = compute_output_path(item.path, self.settings.save_to_dir, self.settings.plex_layout)
        fat32_note = "WARNING: Exceeds 4 GB FAT32 USB limit — use exFAT or NTFS." if exceeds_fat32_limit(est_bytes) else "FAT32 safe (<= 4 GB)."
        summary = (
            f"File: {item.file_name}\n"
            f"Pipeline: {pipeline_primary_name(self.ffmpeg_pair, self.settings)}\n"
            f"Output: {out_path}\n"
            f"Estimated Size: {format_byte_size(est_bytes)} · {fat32_note}"
        )
        QApplication.clipboard().setText(summary)
        self._show_notice("Copied item path & FAT32 check")

    def show_usb_summary(self) -> None:
        sizes = [estimate_output_size_bytes(item.info, self.settings) for item in self.queue]
        summary = batch_usb_summary(sizes)
        QMessageBox.information(
            self,
            "Batch USB Storage Summary",
            f"Queued Items: {len(self.queue)}\n"
            f"Estimated Total Output: {format_byte_size(summary['total_bytes'])}\n"
            f"Files > 4 GB (FAT32 Limit): {summary['overflow_count']}\n"
            f"Recommended Filesystem: {summary['recommended_fs']}",
        )

    def validate_subtitle_file(self) -> None:
        self.load_subtitle_file_dialog()

    def export_fixed_subtitle_file(self) -> None:
        self._export_current_fixed_subtitle()

    def show_whats_new(self) -> None:
        dlg = _WhatsNewDialog(self)
        dlg.setStyleSheet(build_stylesheet(self.palette_data))
        dlg.exec()

    def copy_diagnostics(self) -> None:
        encoders = ", ".join(self.ffmpeg_pair.hw_encoders) if self.ffmpeg_pair else "none"
        report = (
            f"{APP_NAME} v{APP_VERSION}\n"
            f"OS: {platform.platform()}\n"
            f"Python: {platform.python_version()}\n"
            f"FFmpeg: {'found' if self.ffmpeg_pair else 'missing'}\n"
            f"HW Encoders: {encoders}\n"
            f"Theme: {self.settings.theme.label()}\n"
            f"Reduce Motion: {self.settings.reduce_motion}\n"
            f"Queue Items: {len(self.queue)}"
        )
        QApplication.clipboard().setText(report)
        self._show_notice("Copied local diagnostics to clipboard")

    def trigger_update_check(self, interactive: bool = True) -> None:
        if interactive:
            self._append_log("[updates] Checking GitHub Releases...")

        def _work() -> None:
            res = check_for_updates_blocking()
            self._bridge.update_ready.emit((res, interactive))

        threading.Thread(target=_work, daemon=True).start()

    def _on_update_ready(self, payload: object) -> None:
        if not isinstance(payload, tuple):
            return
        res, interactive = payload
        if not isinstance(res, UpdateResult):
            return
        if res.status == "available" and res.release:
            rel = res.release
            ans = QMessageBox.question(
                self,
                f"Update Available ({rel.version})",
                f"A new version ({rel.version}) is available.\n\n{rel.notes_summary}\n\nOpen download page?",
                QMessageBox.Yes | QMessageBox.No,
            )
            if ans == QMessageBox.Yes and is_safe_github_url(rel.download_url):
                webbrowser.open(rel.download_url)
        elif interactive:
            QMessageBox.information(self, "Updates", res.message or "Check complete.")
