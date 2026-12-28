"""Main PySide6 window, dialogs, command palette, and system tray for IV300 Studio."""

from __future__ import annotations

import json
import os
import platform
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path
from typing import List, Optional, Tuple

from PySide6.QtCore import QEasingCurve, QObject, QPropertyAnimation, Qt, QTimer, Signal
from PySide6.QtGui import (
    QAction,
    QCloseEvent,
    QDragEnterEvent,
    QDropEvent,
    QIcon,
    QKeySequence,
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
    CINEMA_PRESETS,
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
    ToggleSwitch,
    VfdPanelWidget,
    XmbBarWidget,
    _draw_mono_icon,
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
        self.setMinimumWidth(460)
        self._build_ui()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(20, 18, 20, 18)
        root.setSpacing(14)

        title = QLabel("SYSTEM SETTINGS & UPDATES")
        title.setObjectName("CardTitle")
        root.addWidget(title)

        card = QFrame()
        card.setObjectName("Card")
        cl = QVBoxLayout(card)
        cl.setContentsMargins(16, 14, 16, 14)
        cl.setSpacing(12)

        # Theme selector
        cl.addWidget(self._field_label("Appearance Theme"))
        theme_seg = SegmentedControl(
            [(t, t.label().replace("Pure OLED ", "")) for t in AppTheme],
            self._win.palette_data,
        )
        theme_seg.set_reduce_motion(self._win.settings.reduce_motion)
        theme_seg.set_value(self._win.settings.theme)
        theme_seg.value_changed.connect(self._on_theme)
        cl.addWidget(theme_seg)

        # Accent swatches
        from PySide6.QtGui import QColor, QPainter, QPixmap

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

        # Reduce Motion
        rm_row = QHBoxLayout()
        rm_txt = QVBoxLayout()
        rm_txt.setSpacing(1)
        rm_txt.addWidget(self._field_label("Reduce Motion"))
        rm_txt.addWidget(self._hint_label("Disable tab crossfades and animated sheen."))
        rm_row.addLayout(rm_txt, 1)
        rm_sw = ToggleSwitch(self._win.settings.reduce_motion, self._win.palette_data)
        rm_sw.toggled.connect(self._on_reduce_motion)
        rm_row.addWidget(rm_sw)
        cl.addLayout(rm_row)

        # Auto-check updates
        up_row = QHBoxLayout()
        up_txt = QVBoxLayout()
        up_txt.setSpacing(1)
        up_txt.addWidget(self._field_label("Check for Updates on Startup"))
        up_txt.addWidget(self._hint_label("Queries GitHub Releases over HTTPS (read-only)."))
        up_row.addLayout(up_txt, 1)
        up_sw = ToggleSwitch(self._win.settings.auto_check_updates, self._win.palette_data)
        up_sw.toggled.connect(self._on_auto_update)
        up_row.addWidget(up_sw)
        cl.addLayout(up_row)

        # UI Sound Effects
        snd_row = QHBoxLayout()
        snd_txt = QVBoxLayout()
        snd_txt.setSpacing(1)
        snd_txt.addWidget(self._field_label("UI Sound Effects"))
        snd_txt.addWidget(self._hint_label("Play original synthesized chimes on clicks, tabs & completion."))
        snd_row.addLayout(snd_txt, 1)
        snd_sw = ToggleSwitch(self._win.settings.ui_sounds, self._win.palette_data)
        snd_sw.toggled.connect(self._on_ui_sounds)
        snd_row.addWidget(snd_sw)
        cl.addLayout(snd_row)

        root.addWidget(card)

        # Action row
        actions = QHBoxLayout()
        actions.setSpacing(8)
        check_btn = QPushButton("CHECK UPDATES")
        check_btn.setObjectName("GhostBtn")
        check_btn.clicked.connect(lambda: self._win.trigger_update_check(interactive=True))
        actions.addWidget(check_btn)

        whats_btn = QPushButton("WHAT'S NEW")
        whats_btn.setObjectName("GhostBtn")
        whats_btn.clicked.connect(self._win.show_whats_new)
        actions.addWidget(whats_btn)

        diag_btn = QPushButton("COPY DIAGNOSTICS")
        diag_btn.setObjectName("GhostBtn")
        diag_btn.clicked.connect(self._win.copy_diagnostics)
        actions.addWidget(diag_btn)

        actions.addStretch(1)
        close_btn = QPushButton("DONE")
        close_btn.setObjectName("ChipBtn")
        close_btn.setProperty("active", "true")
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


class _CommandPalette(QDialog):
    """Quick command launcher (Ctrl+K)."""

    def __init__(self, parent: "MainWindow") -> None:
        super().__init__(parent)
        self._win = parent
        self.setWindowTitle("Command Palette")
        self.setMinimumWidth(420)
        self._commands: List[Tuple[str, callable]] = [
            ("Add Video Files (Ctrl+O)", parent.add_files_dialog),
            ("Add Video Folder", parent.add_folder_dialog),
            ("Start / Stop Conversion", parent.toggle_conversion),
            ("Tab: Video Settings", lambda: parent.select_tab(StudioTab.VIDEO)),
            ("Tab: Audio & Surround", lambda: parent.select_tab(StudioTab.AUDIO)),
            ("Tab: Subtitles", lambda: parent.select_tab(StudioTab.SUBTITLES)),
            ("Tab: Output & Library", lambda: parent.select_tab(StudioTab.OUTPUT)),
            ("Tab: Pipeline", lambda: parent.select_tab(StudioTab.PIPELINE)),
            ("Toggle Engine Log Drawer", parent.toggle_log_drawer),
            ("Open Settings & Themes", parent.open_settings_dialog),
            ("What's New in v2.6.0", parent.show_whats_new),
            ("Check for Updates", lambda: parent.trigger_update_check(interactive=True)),
            ("Export FFmpeg JSON Profile (.iv300.json)", parent.export_profile_json),
            ("Import FFmpeg JSON Profile (.iv300.json)", parent.import_profile_json),
            ("Export Plex Rename Script (.sh)", parent.export_plex_rename_script),
            ("Export Batch FFmpeg Script (.sh)", parent.export_batch_ffmpeg_script),
            ("Check Total Batch USB Size (FAT32 / exFAT)", parent.show_usb_summary),
            ("Validate SRT / VTT Subtitle File", parent.validate_subtitle_file),
            ("Auto-Fix & Export Shifted SRT Copy", parent.export_fixed_subtitle_file),
            ("Copy Selected Item FFmpeg Check", parent.inspect_selected_item),
            *[
                (
                    f"Preset: {p['label']} — {p['description']}",
                    (lambda pid=p["id"]: parent.apply_preset_by_id(pid)),
                )
                for p in CINEMA_PRESETS
            ],
            ("Copy Local Diagnostics", parent.copy_diagnostics),
            ("Retry Failed Items", parent.retry_failed_items),
            ("Clear Completed Items", parent.clear_done_items),
        ]

        layout = QVBoxLayout(self)
        layout.setContentsMargins(12, 12, 12, 12)
        layout.setSpacing(8)

        self._search = QLineEdit()
        self._search.setPlaceholderText("Type a command...")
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
        for label, fn in self._commands:
            if not q or q in label.lower():
                item = QListWidgetItem(label)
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
    """IV300 Converter v2.6.0 desktop studio (Python / PySide6)."""

    def __init__(self) -> None:
        super().__init__()
        self.settings: ConversionSettings = load_prefs()
        self.palette_data: ThemePalette = build_palette(
            self.settings.theme, self.settings.accent_index
        )
        self.ffmpeg_pair: Optional[FfmpegPair] = None
        self.queue: List[QueueItem] = []
        self.selected_index: int = -1
        self.active_tab: StudioTab = StudioTab.VIDEO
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
        self._queue_cards: dict[int, QueueItemCard] = {}
        self._force_quit = False
        self._log_lines: List[str] = [
            f"[engine] {APP_NAME} v{APP_VERSION} (Python / Qt 6) initialized"
        ]

        self._bridge = _WorkerBridge(self)
        self._bridge.ffmpeg_ready.connect(self._on_ffmpeg_ready)
        self._bridge.probe_done.connect(self._on_probe_done)
        self._bridge.batch_event.connect(self._on_batch_event)
        self._bridge.update_ready.connect(self._on_update_ready)

        self.setWindowTitle(f"IV300 Converter v{APP_VERSION}")
        self.resize(980, 820)
        self.setMinimumSize(760, 620)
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

        # Detect FFmpeg off the UI thread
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

        # 1. Chrome Specular Filament
        self._filament = ChromeFilament(self.palette_data)
        root.addWidget(self._filament)

        # 2. Top Header Rail
        top_rail = QFrame()
        top_rail.setObjectName("TopRail")
        top_rail.setFixedHeight(64)
        top_outer = QHBoxLayout(top_rail)
        top_outer.setContentsMargins(20, 0, 20, 0)

        top_inner = QWidget()
        top_inner.setMaximumWidth(920)
        tl = QHBoxLayout(top_inner)
        tl.setContentsMargins(0, 0, 0, 0)
        tl.setSpacing(12)

        self._brand_badge = BrandBadgeWidget(self.palette_data)
        tl.addWidget(self._brand_badge)

        brand_lbl = QLabel("IV300 CONVERTER")
        brand_lbl.setObjectName("BrandTitle")
        tl.addWidget(brand_lbl)
        tl.addStretch(1)

        self._settings_btn = QPushButton()
        self._settings_btn.setObjectName("RailIconBtn")
        self._settings_btn.setCursor(Qt.PointingHandCursor)
        self._settings_btn.setToolTip("System Settings, Themes & Updates")
        self._settings_btn.clicked.connect(self.open_settings_dialog)
        tl.addWidget(self._settings_btn)

        top_outer.addWidget(top_inner, 1, Qt.AlignHCenter)
        root.addWidget(top_rail)

        # 3. Centered Obsidian Scrollable Workbench
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll_body = QWidget()
        scroll_outer = QHBoxLayout(scroll_body)
        scroll_outer.setContentsMargins(20, 16, 20, 18)

        wb = QWidget()
        wb.setMaximumWidth(920)
        wbl = QVBoxLayout(wb)
        wbl.setContentsMargins(0, 0, 0, 0)
        wbl.setSpacing(12)

        # 3a. VFD Display Cavity
        self._vfd = VfdPanelWidget(self.palette_data)
        self._vfd.clicked.connect(self.toggle_conversion)
        wbl.addWidget(self._vfd)

        # 3b. Prominent Hero Upload Card
        hero = QFrame()
        hero.setObjectName("HeroCard")
        hl = QVBoxLayout(hero)
        hl.setContentsMargins(12, 12, 12, 10)
        hl.setSpacing(8)

        hbtn_row = QHBoxLayout()
        hbtn_row.setSpacing(8)
        upload_btn = QPushButton("UPLOAD VIDEOS")
        upload_btn.setObjectName("HeroPrimary")
        upload_btn.setCursor(Qt.PointingHandCursor)
        upload_btn.clicked.connect(self.add_files_dialog)
        hbtn_row.addWidget(upload_btn, 1)

        folder_btn = QPushButton("+ FOLDER")
        folder_btn.setObjectName("HeroSecondary")
        folder_btn.setFixedWidth(120)
        folder_btn.setCursor(Qt.PointingHandCursor)
        folder_btn.clicked.connect(self.add_folder_dialog)
        hbtn_row.addWidget(folder_btn)
        hl.addLayout(hbtn_row)

        save_row = QHBoxLayout()
        save_row.setContentsMargins(4, 0, 4, 0)
        self._save_to_lbl = QLabel("SAVE TO · Auto · IV300 Library")
        self._save_to_lbl.setObjectName("MonoLabel")
        save_row.addWidget(self._save_to_lbl, 1)

        pick_out = QPushButton("FOLDER")
        pick_out.setObjectName("LinkBtn")
        pick_out.setCursor(Qt.PointingHandCursor)
        pick_out.clicked.connect(self.choose_output_folder)
        save_row.addWidget(pick_out)
        hl.addLayout(save_row)
        wbl.addWidget(hero)

        # 3c. Open Horizontal XMB Category Bar
        self._xmb = XmbBarWidget(self.palette_data)
        self._xmb.tab_changed.connect(self.select_tab)
        wbl.addWidget(self._xmb)

        # 3d. Single Settings Card with Smooth Fade Transition
        settings_card = QFrame()
        settings_card.setObjectName("Card")
        scl = QVBoxLayout(settings_card)
        scl.setContentsMargins(16, 14, 16, 16)
        scl.setSpacing(12)

        sc_hdr = QHBoxLayout()
        sc_titles = QVBoxLayout()
        sc_titles.setSpacing(2)
        self._tab_title_lbl = QLabel("VIDEO SETTINGS")
        self._tab_title_lbl.setObjectName("CardTitle")
        self._tab_sub_lbl = QLabel("Encoder & 1080p Settings")
        self._tab_sub_lbl.setObjectName("CardSubtitle")
        sc_titles.addWidget(self._tab_title_lbl)
        sc_titles.addWidget(self._tab_sub_lbl)
        sc_hdr.addLayout(sc_titles, 1)

        reset_btn = QPushButton("RESET")
        reset_btn.setObjectName("GhostBtn")
        reset_btn.setCursor(Qt.PointingHandCursor)
        reset_btn.clicked.connect(self.reset_settings)
        sc_hdr.addWidget(reset_btn)
        scl.addLayout(sc_hdr)

        div = QFrame()
        div.setObjectName("SectionDivider")
        scl.addWidget(div)

        self._tab_stack = QStackedWidget()
        self._tab_opacity = QGraphicsOpacityEffect(self._tab_stack)
        self._tab_opacity.setOpacity(1.0)
        self._tab_stack.setGraphicsEffect(self._tab_opacity)
        self._tab_fade_anim = QPropertyAnimation(self._tab_opacity, b"opacity", self)
        self._tab_fade_anim.setDuration(220)
        self._tab_fade_anim.setEasingCurve(QEasingCurve.OutQuart)

        self._tab_stack.addWidget(self._build_video_tab())
        self._tab_stack.addWidget(self._build_audio_tab())
        self._tab_stack.addWidget(self._build_subtitles_tab())
        self._tab_stack.addWidget(self._build_output_tab())
        self._tab_stack.addWidget(self._build_pipeline_tab())
        scl.addWidget(self._tab_stack)
        wbl.addWidget(settings_card)

        # 3e. Conversion Queue Card
        wbl.addWidget(self._build_queue_card())

        # 3f. Undo Toast Banner (hidden unless item removed)
        self._toast_frame = QFrame()
        self._toast_frame.setObjectName("Card")
        self._toast_frame.setVisible(False)
        toast_l = QHBoxLayout(self._toast_frame)
        toast_l.setContentsMargins(14, 8, 14, 8)
        self._toast_lbl = QLabel("")
        self._toast_lbl.setObjectName("MonoValue")
        toast_l.addWidget(self._toast_lbl, 1)
        undo_btn = QPushButton("UNDO")
        undo_btn.setObjectName("ChipBtn")
        undo_btn.setProperty("active", "true")
        undo_btn.setCursor(Qt.PointingHandCursor)
        undo_btn.clicked.connect(self._undo_remove)
        toast_l.addWidget(undo_btn)
        wbl.addWidget(self._toast_frame)

        # 3g. Collapsible Engine Log Drawer
        self._log_drawer = QFrame()
        self._log_drawer.setObjectName("LogDrawer")
        self._log_drawer.setVisible(False)
        ldl = QVBoxLayout(self._log_drawer)
        ldl.setContentsMargins(12, 10, 12, 10)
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
        self._log_view.setFixedHeight(140)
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
        strip_outer.setContentsMargins(20, 8, 20, 8)
        strip_inner = QWidget()
        strip_inner.setMaximumWidth(920)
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

        # 5. Pinned Bottom Hardware Transport Rail
        transport = QFrame()
        transport.setObjectName("BottomTransport")
        tr_outer = QHBoxLayout(transport)
        tr_outer.setContentsMargins(20, 9, 20, 10)
        tr_inner = QWidget()
        tr_inner.setMaximumWidth(920)
        trl = QHBoxLayout(tr_inner)
        trl.setContentsMargins(0, 0, 0, 0)
        trl.setSpacing(8)

        self._log_btn = QPushButton("LOG")
        self._log_btn.setObjectName("LogBtn")
        self._log_btn.setCursor(Qt.PointingHandCursor)
        self._log_btn.clicked.connect(self.toggle_log_drawer)
        trl.addWidget(self._log_btn)

        self._start_btn = QPushButton("START CONVERSION")
        self._start_btn.setObjectName("StartBtn")
        self._start_btn.setCursor(Qt.PointingHandCursor)
        self._start_btn.clicked.connect(self.toggle_conversion)
        trl.addWidget(self._start_btn, 1)

        tr_outer.addWidget(tr_inner, 1, Qt.AlignHCenter)
        root.addWidget(transport)

    # ------------------------------------------------------------------ Tab builders

    def _toggle_row(self, title: str, hint: str, initial: bool, cb) -> Tuple[QHBoxLayout, ToggleSwitch]:
        row = QHBoxLayout()
        col = QVBoxLayout()
        col.setSpacing(1)
        tl = QLabel(title)
        tl.setObjectName("FieldLabel")
        hl = QLabel(hint)
        hl.setObjectName("FieldHint")
        col.addWidget(tl)
        col.addWidget(hl)
        row.addLayout(col, 1)
        sw = ToggleSwitch(initial, self.palette_data)
        sw.toggled.connect(cb)
        row.addWidget(sw)
        return row, sw

    def _build_video_tab(self) -> QWidget:
        w = QWidget()
        l = QVBoxLayout(w)
        l.setContentsMargins(0, 0, 0, 0)
        l.setSpacing(12)

        l.addWidget(self._mk_label("Target Scaling"))
        self._scale_seg = SegmentedControl(
            [(ScaleMode.MAX_1080P, "Max 1080p (Keep ≤1080p)"), (ScaleMode.ALWAYS_1080P, "Always 1080p")],
            self.palette_data,
        )
        self._scale_seg.value_changed.connect(lambda v: self._set_cfg("scale_mode", v))
        l.addWidget(self._scale_seg)

        qh = QHBoxLayout()
        qh.addWidget(self._mk_label("Quality (CRF / CQ)"))
        self._quality_val_lbl = QLabel("")
        self._quality_val_lbl.setObjectName("MonoValue")
        qh.addWidget(self._quality_val_lbl)
        l.addLayout(qh)

        self._quality_slider = QSlider(Qt.Horizontal)
        self._quality_slider.setRange(14, 30)
        self._quality_slider.setValue(self.settings.quality)
        self._quality_slider.valueChanged.connect(lambda v: self._set_cfg("quality", int(v)))
        l.addWidget(self._quality_slider)

        l.addWidget(self._mk_label("Speed Preset"))
        self._preset_seg = SegmentedControl(
            [(p, p.label()) for p in SpeedPreset.ordered()],
            self.palette_data,
        )
        self._preset_seg.value_changed.connect(lambda v: self._set_cfg("preset", v))
        l.addWidget(self._preset_seg)

        l.addWidget(self._mk_label("Target Frame Rate"))
        self._fps_seg = SegmentedControl(
            [(f, f.label()) for f in TargetFps.ordered()],
            self.palette_data,
        )
        self._fps_seg.value_changed.connect(lambda v: self._set_cfg("target_fps", v))
        l.addWidget(self._fps_seg)

        r1, self._sw_tonemap = self._toggle_row(
            "4K HDR → SDR Tone Mapping",
            "Convert BT.2020 HDR10/HLG to clean BT.709 using Hable.",
            self.settings.tonemap_hdr,
            lambda v: self._set_cfg("tonemap_hdr", v),
        )
        l.addLayout(r1)

        r2, self._sw_deint = self._toggle_row(
            "Deinterlace (yadif)",
            "Remove interlacing artifacts from TV broadcasts / DVDs.",
            self.settings.deinterlace,
            lambda v: self._set_cfg("deinterlace", v),
        )
        l.addLayout(r2)

        r3, self._sw_sharp = self._toggle_row(
            "Subtle Sharpen (unsharp)",
            "Gentle crispness recovery after 4K → 1080p downscaling.",
            self.settings.sharpen,
            lambda v: self._set_cfg("sharpen", v),
        )
        l.addLayout(r3)
        return w

    def _build_audio_tab(self) -> QWidget:
        w = QWidget()
        l = QVBoxLayout(w)
        l.setContentsMargins(0, 0, 0, 0)
        l.setSpacing(12)

        l.addWidget(self._mk_label("Audio Track Mode"))
        self._amode_seg = SegmentedControl(
            [
                (AudioMode.CONVERT_AND_KEEP, "Keep Both"),
                (AudioMode.KEEP_ORIGINAL, "Keep Original"),
                (AudioMode.CONVERT, "Convert"),
            ],
            self.palette_data,
        )
        self._amode_seg.value_changed.connect(lambda v: self._set_cfg("audio_mode", v))
        l.addWidget(self._amode_seg)

        l.addWidget(self._mk_label("Output Codec"))
        self._afmt_seg = SegmentedControl(
            [
                (AudioFormat.AC3, "AC-3 5.1"),
                (AudioFormat.EAC3, "E-AC-3 (DD+)"),
                (AudioFormat.DTS, "DTS 5.1"),
            ],
            self.palette_data,
        )
        self._afmt_seg.value_changed.connect(lambda v: self._set_cfg("audio_format", v))
        l.addWidget(self._afmt_seg)

        l.addWidget(self._mk_label("Audio Bitrate"))
        self._abps_seg = SegmentedControl(
            [(AudioBitrate.STANDARD, "Standard"), (AudioBitrate.MAXIMUM, "Maximum")],
            self.palette_data,
        )
        self._abps_seg.value_changed.connect(lambda v: self._set_cfg("audio_bitrate", v))
        l.addWidget(self._abps_seg)

        l.addWidget(self._mk_label("Surround Upmix (Stereo → 5.1)"))
        self._upmix_seg = SegmentedControl(
            [(u, u.label()) for u in UpmixMode.ordered()],
            self.palette_data,
        )
        self._upmix_seg.value_changed.connect(lambda v: self._set_cfg("upmix_mode", v))
        l.addWidget(self._upmix_seg)

        l.addWidget(self._mk_label("Dialogue Boost (Voice Presence)"))
        self._dlg_seg = SegmentedControl(
            [(d, d.label()) for d in DialogueBoost.ordered()],
            self.palette_data,
        )
        self._dlg_seg.value_changed.connect(lambda v: self._set_cfg("dialogue_boost", v))
        l.addWidget(self._dlg_seg)

        r1, self._sw_night = self._toggle_row(
            "Night Mode DRC",
            "Lift quiet dialogue and tame loud peaks for late-night viewing.",
            self.settings.night_mode,
            lambda v: self._set_cfg("night_mode", v),
        )
        l.addLayout(r1)

        r2, self._sw_bass = self._toggle_row(
            "Subwoofer Bass Boost",
            "Gentle 90 Hz low-shelf punch with peak safety limiter.",
            self.settings.bass_boost,
            lambda v: self._set_cfg("bass_boost", v),
        )
        l.addLayout(r2)

        r3, self._sw_downmix = self._toggle_row(
            "Stereo 2.0 Downmix",
            "Force multichannel audio down to clean 2.0 stereo.",
            self.settings.downmix_stereo,
            lambda v: self._set_cfg("downmix_stereo", v),
        )
        l.addLayout(r3)

        dh = QHBoxLayout()
        dh.addWidget(self._mk_label("Audio Sync Offset (Lip-Sync)"))
        self._delay_val_lbl = QLabel("0 ms")
        self._delay_val_lbl.setObjectName("MonoValue")
        dh.addWidget(self._delay_val_lbl)
        l.addLayout(dh)

        self._delay_slider = QSlider(Qt.Horizontal)
        self._delay_slider.setRange(-500, 500)
        self._delay_slider.setSingleStep(10)
        self._delay_slider.setValue(self.settings.audio_delay_ms)
        self._delay_slider.valueChanged.connect(lambda v: self._set_cfg("audio_delay_ms", int(v)))
        l.addWidget(self._delay_slider)
        return w

    def _build_subtitles_tab(self) -> QWidget:
        w = QWidget()
        l = QVBoxLayout(w)
        l.setContentsMargins(0, 0, 0, 0)
        l.setSpacing(12)

        l.addWidget(self._mk_label("Subtitle Handling Policy"))
        self._sub_seg = SegmentedControl(
            [
                (SubtitleMode.KEEP_EXTERNAL, "Keep + External (.srt/.ass/.vtt)"),
                (SubtitleMode.BURN_IN, "Burn Into Video"),
            ],
            self.palette_data,
        )
        self._sub_seg.value_changed.connect(lambda v: self._set_cfg("subtitle_mode", v))
        l.addWidget(self._sub_seg)

        l.addWidget(self._mk_label("Detected Subtitles (Selected Item)"))
        self._subs_info_lbl = QLabel("Select a video in the queue to inspect embedded & sidecar tracks.")
        self._subs_info_lbl.setObjectName("FieldHint")
        self._subs_info_lbl.setWordWrap(True)
        l.addWidget(self._subs_info_lbl)
        return w

    def _build_output_tab(self) -> QWidget:
        w = QWidget()
        l = QVBoxLayout(w)
        l.setContentsMargins(0, 0, 0, 0)
        l.setSpacing(12)

        l.addWidget(self._mk_label("Destination Folder"))
        fr = QHBoxLayout()
        fr.setSpacing(8)
        self._out_dir_edit = QLineEdit(self.settings.save_to_dir)
        self._out_dir_edit.setPlaceholderText("Auto (<source folder>/IV300 Library)")
        self._out_dir_edit.textChanged.connect(lambda t: self._set_cfg("save_to_dir", t))
        fr.addWidget(self._out_dir_edit, 1)

        browse = QPushButton("BROWSE")
        browse.setObjectName("GhostBtn")
        browse.clicked.connect(self.choose_output_folder)
        fr.addWidget(browse)

        auto = QPushButton("AUTO")
        auto.setObjectName("GhostBtn")
        auto.clicked.connect(lambda: self._out_dir_edit.setText(""))
        fr.addWidget(auto)
        l.addLayout(fr)

        r1, self._sw_plex = self._toggle_row(
            "Media Library Folder Naming",
            "Organize output as Title (Year)/Title (Year).mkv for clean browsing.",
            self.settings.plex_layout,
            lambda v: self._set_cfg("plex_layout", v),
        )
        l.addLayout(r1)

        l.addWidget(self._mk_label("Live Output Preview"))
        self._out_preview_lbl = QLabel("")
        self._out_preview_lbl.setObjectName("MonoValue")
        self._out_preview_lbl.setWordWrap(True)
        l.addWidget(self._out_preview_lbl)
        return w

    def _build_pipeline_tab(self) -> QWidget:
        w = QWidget()
        l = QVBoxLayout(w)
        l.setContentsMargins(0, 0, 0, 0)
        l.setSpacing(12)

        l.addWidget(self._mk_label("Active FFmpeg Pipeline"))
        self._pipe_list_lbl = QLabel("")
        self._pipe_list_lbl.setObjectName("MonoLabel")
        self._pipe_list_lbl.setWordWrap(True)
        l.addWidget(self._pipe_list_lbl)

        l.addWidget(self._mk_label("GPU Backend"))
        self._encoder_combo = QComboBox()
        for m in EncoderMode.ordered():
            self._encoder_combo.addItem(m.label(), m)
        self._encoder_combo.currentIndexChanged.connect(
            lambda _: self._set_cfg("encoder", self._encoder_combo.currentData())
        )
        l.addWidget(self._encoder_combo)

        l.addWidget(self._mk_label("CPU Thread Limit"))
        self._threads_seg = SegmentedControl(
            [(t, t.label()) for t in CpuThreadLimit.ordered()],
            self.palette_data,
        )
        self._threads_seg.value_changed.connect(lambda v: self._set_cfg("cpu_threads", v))
        l.addWidget(self._threads_seg)

        r1, self._sw_hwdec = self._toggle_row(
            "Hardware Decode Assist (-hwaccel auto)",
            "Offload video decoding to GPU when supported.",
            self.settings.hw_decode,
            lambda v: self._set_cfg("hw_decode", v),
        )
        l.addLayout(r1)

        r2, self._sw_lowprio = self._toggle_row(
            "Background CPU Priority",
            "Run FFmpeg below normal priority so your PC stays responsive.",
            self.settings.low_priority,
            lambda v: self._set_cfg("low_priority", v),
        )
        l.addLayout(r2)

        r3, self._sw_tray = self._toggle_row(
            "Close to System Tray",
            "Hide window to the tray on close so encoding continues.",
            self.settings.minimize_to_tray,
            lambda v: self._set_cfg("minimize_to_tray", v),
        )
        l.addLayout(r3)

        r4, self._sw_tray_only = self._toggle_row(
            "Tray Only While Converting",
            "Quit normally when idle; hide to tray only during active jobs.",
            self.settings.tray_only_when_converting,
            lambda v: self._set_cfg("tray_only_when_converting", v),
        )
        l.addLayout(r4)
        return w

    def _build_queue_card(self) -> QFrame:
        card = QFrame()
        card.setObjectName("Card")
        l = QVBoxLayout(card)
        l.setContentsMargins(16, 14, 16, 14)
        l.setSpacing(10)

        hdr = QHBoxLayout()
        tl = QLabel("CONVERSION QUEUE")
        tl.setObjectName("CardTitle")
        hdr.addWidget(tl)
        self._queue_count_lbl = QLabel("0 items")
        self._queue_count_lbl.setObjectName("MonoLabel")
        hdr.addWidget(self._queue_count_lbl)
        hdr.addStretch(1)

        for label, cb in (
            ("RETRY FAILED", self.retry_failed_items),
            ("CLEAR DONE", self.clear_done_items),
            ("EXPORT", self.export_queue),
            ("IMPORT", self.import_queue),
        ):
            b = QPushButton(label)
            b.setObjectName("GhostBtn")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(cb)
            hdr.addWidget(b)
        l.addLayout(hdr)

        ctrl = QHBoxLayout()
        ctrl.setSpacing(8)
        self._search_edit = QLineEdit()
        self._search_edit.setPlaceholderText("Search queue...")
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

        self._queue_list_layout = QVBoxLayout()
        self._queue_list_layout.setSpacing(7)
        l.addLayout(self._queue_list_layout)
        return card

    def _mk_label(self, text: str) -> QLabel:
        lbl = QLabel(text)
        lbl.setObjectName("FieldLabel")
        return lbl

    # ------------------------------------------------------------------ Shortcuts & Tray

    def _setup_shortcuts(self) -> None:
        for i, tab in enumerate(StudioTab.ordered(), start=1):
            sc = QShortcut(QKeySequence(str(i)), self)
            sc.activated.connect(lambda t=tab: self._shortcut_tab(t))
        QShortcut(QKeySequence("Ctrl+K"), self).activated.connect(self.open_command_palette)
        QShortcut(QKeySequence("Ctrl+O"), self).activated.connect(self.add_files_dialog)
        QShortcut(QKeySequence("Escape"), self).activated.connect(self._handle_escape)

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
        act_show = QAction("Show IV300 Converter", self)
        act_show.triggered.connect(self._restore_from_tray)
        act_stop = QAction("Stop Conversion", self)
        act_stop.triggered.connect(self.stop_conversion)
        act_quit = QAction("Quit", self)
        act_quit.triggered.connect(self._quit_app)
        menu.addAction(act_show)
        menu.addAction(act_stop)
        menu.addSeparator()
        menu.addAction(act_quit)
        tray.setContextMenu(menu)
        tray.activated.connect(
            lambda reason: self._restore_from_tray()
            if reason in (QSystemTrayIcon.Trigger, QSystemTrayIcon.DoubleClick)
            else None
        )
        tray.show()
        self._tray = tray

    def _restore_from_tray(self) -> None:
        self.showNormal()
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
        for url in event.mimeData().urls():
            p = Path(url.toLocalFile())
            if p.is_dir():
                paths.extend(scan_folder_videos(p))
            elif p.is_file() and is_video_file(p):
                paths.append(p)
        if paths:
            self._enqueue_paths(paths)

    # ------------------------------------------------------------------ Theme & Motion

    def apply_theme(self) -> None:
        self.palette_data = build_palette(self.settings.theme, self.settings.accent_index)
        self.setStyleSheet(build_stylesheet(self.palette_data))
        self._filament.set_palette_data(self.palette_data)
        self._brand_badge.set_palette_data(self.palette_data)
        self._vfd.set_palette_data(self.palette_data)
        self._xmb.set_palette_data(self.palette_data)
        self._pb_cur.set_style_data(self.palette_data.accent, self.palette_data)
        self._pb_all.set_style_data(self.palette_data.text_secondary, self.palette_data)

        for seg in (
            self._scale_seg,
            self._preset_seg,
            self._fps_seg,
            self._amode_seg,
            self._afmt_seg,
            self._abps_seg,
            self._upmix_seg,
            self._dlg_seg,
            self._sub_seg,
            self._threads_seg,
        ):
            seg.set_palette_data(self.palette_data)

        for sw in (
            self._sw_tonemap,
            self._sw_deint,
            self._sw_sharp,
            self._sw_night,
            self._sw_bass,
            self._sw_downmix,
            self._sw_plex,
            self._sw_hwdec,
            self._sw_lowprio,
            self._sw_tray,
            self._sw_tray_only,
        ):
            sw.set_palette_data(self.palette_data)

        # Render crisp gear icon onto Settings button
        from PySide6.QtGui import QColor, QPainter, QPixmap
        from PySide6.QtCore import QRectF

        pm = QPixmap(24, 24)
        pm.fill(Qt.transparent)
        painter = QPainter(pm)
        _draw_mono_icon(painter, "gear", QRectF(3, 3, 18, 18), QColor(self.palette_data.text_primary))
        painter.end()
        self._settings_btn.setIcon(QIcon(pm))
        self._refresh_queue_ui()

    def apply_motion_setting(self) -> None:
        rm = self.settings.reduce_motion
        self._vfd.set_reduce_motion(rm)
        self._xmb.set_reduce_motion(rm)
        for seg in (
            self._scale_seg,
            self._preset_seg,
            self._fps_seg,
            self._amode_seg,
            self._afmt_seg,
            self._abps_seg,
            self._upmix_seg,
            self._dlg_seg,
            self._sub_seg,
            self._threads_seg,
        ):
            seg.set_reduce_motion(rm)
        for sw in (
            self._sw_tonemap,
            self._sw_deint,
            self._sw_sharp,
            self._sw_night,
            self._sw_bass,
            self._sw_downmix,
            self._sw_plex,
            self._sw_hwdec,
            self._sw_lowprio,
            self._sw_tray,
            self._sw_tray_only,
        ):
            sw.set_reduce_motion(rm)

    # ------------------------------------------------------------------ State & Sync

    def _set_cfg(self, field_name: str, value) -> None:
        if getattr(self.settings, field_name) == value:
            return
        setattr(self.settings, field_name, value)
        self.persist_settings()
        skip_queue_rebuild = field_name in (
            "save_to_dir",
            "plex_layout",
            "hw_decode",
            "low_priority",
            "minimize_to_tray",
            "tray_only_when_converting",
            "subtitle_mode",
            "tonemap_hdr",
            "deinterlace",
            "sharpen",
            "target_fps",
            "upmix_mode",
            "dialogue_boost",
            "night_mode",
            "bass_boost",
            "downmix_stereo",
            "audio_delay_ms",
            "cpu_threads",
            "encoder",
        )
        self._refresh_all(rebuild_queue=not skip_queue_rebuild)

    def persist_settings(self) -> None:
        save_prefs(self.settings)

    def reset_settings(self) -> None:
        theme = self.settings.theme
        accent = self.settings.accent_index
        self.settings = ConversionSettings(theme=theme, accent_index=accent)
        self.persist_settings()
        self._refresh_all()

    def select_tab(self, tab: StudioTab) -> None:
        self.active_tab = tab
        idx = StudioTab.ordered().index(tab)
        self._xmb.set_active_tab(tab, emit=False)
        self._tab_title_lbl.setText(tab.card_title())
        self._tab_sub_lbl.setText(tab.subtitle())
        if self._tab_stack.currentIndex() != idx:
            play_ui_sound("nav", self.settings.ui_sounds)
            self._tab_stack.setCurrentIndex(idx)
            if not self.settings.reduce_motion:
                self._tab_fade_anim.stop()
                self._tab_fade_anim.setStartValue(0.25)
                self._tab_fade_anim.setEndValue(1.0)
                self._tab_fade_anim.start()
            else:
                self._tab_opacity.setOpacity(1.0)

    def _refresh_all(self, rebuild_queue: bool = True) -> None:
        s = self.settings
        self._scale_seg.set_value(s.scale_mode)
        self._quality_slider.blockSignals(True)
        self._quality_slider.setValue(s.quality)
        self._quality_slider.blockSignals(False)
        self._quality_val_lbl.setText(f"CQ {s.quality} · {s.quality_label(s.quality)}")
        self._preset_seg.set_value(s.preset)
        self._fps_seg.set_value(s.target_fps)
        self._sw_tonemap.set_checked(s.tonemap_hdr)
        self._sw_deint.set_checked(s.deinterlace)
        self._sw_sharp.set_checked(s.sharpen)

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

        # Pipeline tab
        enc_idx = self._encoder_combo.findData(s.encoder)
        if enc_idx >= 0 and enc_idx != self._encoder_combo.currentIndex():
            self._encoder_combo.blockSignals(True)
            self._encoder_combo.setCurrentIndex(enc_idx)
            self._encoder_combo.blockSignals(False)
        self._threads_seg.set_value(s.cpu_threads)
        self._sw_hwdec.set_checked(s.hw_decode)
        self._sw_lowprio.set_checked(s.low_priority)
        self._sw_tray.set_checked(s.minimize_to_tray)
        self._sw_tray_only.set_checked(s.tray_only_when_converting)

        pipe_lines = [
            f"{'●' if avail else '○'}  {label}  —  {'READY' if avail else 'UNAVAILABLE'}"
            for label, avail in pipeline_entries(self.ffmpeg_pair, s)
        ]
        self._pipe_list_lbl.setText("\n".join(pipe_lines))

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

        # VFD panel update using real probed resolution when available
        src_item = (
            self.queue[self.selected_index]
            if 0 <= self.selected_index < len(self.queue)
            else None
        )
        for it in self.queue:
            if it.status == QueueStatusKind.CONVERTING:
                src_item = it
                break
        sw = src_item.info.width if (src_item and src_item.info and src_item.info.width) else 3840
        sh = src_item.info.height if (src_item and src_item.info and src_item.info.height) else 2160
        tw, th, _ = compute_target_dimensions(sw, sh, s.scale_mode)
        active_pct = 0.0
        for it in self.queue:
            if it.status == QueueStatusKind.CONVERTING:
                active_pct = it.progress_pct
                break
        self._vfd.update_state(
            pipeline=pipeline_primary_name(self.ffmpeg_pair, s),
            resolution=f"{tw}×{th}",
            audio_summary=s.audio_summary(),
            running=self.converting,
            pct=active_pct,
            status_text="ENCODING ACTIVE" if self.converting else ("READY · FFMPEG OK" if self.ffmpeg_pair else "STANDBY · NO FFMPEG"),
        )
        if rebuild_queue:
            self._refresh_queue_ui()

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
            hdr = "HDR" if it.info.is_hdr else "SDR"
            meta_parts.append(f"{it.info.width}×{it.info.height} · {hdr}")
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
        self._queue_count_lbl.setText(f"{len(self.queue)} item{'s' if len(self.queue) != 1 else ''}")

        if not idxs:
            empty = QLabel(
                "Drop video files or folders anywhere, or click UPLOAD VIDEOS above."
                if not self.queue
                else "No queue items match your current filter."
            )
            empty.setObjectName("FieldHint")
            empty.setAlignment(Qt.AlignCenter)
            empty.setContentsMargins(16, 22, 16, 22)
            self._queue_list_layout.addWidget(empty)
            return

        for idx in idxs:
            it = self.queue[idx]
            row = QueueItemCard(
                idx,
                it,
                idx == self.selected_index,
                self._item_meta_text(it),
                self.palette_data,
            )
            row.clicked.connect(self._select_queue_item)
            row.context_requested.connect(self._show_queue_context)
            self._queue_list_layout.addWidget(row)
            self._queue_cards[idx] = row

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
        self._toast_lbl.setText(f"Removed {removed.file_name}")
        self._toast_frame.setVisible(True)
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

    def add_folder_dialog(self) -> None:
        folder = QFileDialog.getExistingDirectory(self, "Select Video Folder — IV300 Studio")
        if folder:
            self._enqueue_paths(scan_folder_videos(Path(folder)))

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
            self._append_log(f"[queue] Exported to {path}")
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

        pair = self.ffmpeg_pair
        cfg = self.settings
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

    # ------------------------------------------------------------------ Worker callbacks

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
                self._pb_label.setText(
                    f"CURRENT FILE // {self.queue[idx].file_name} ({self.queue[idx].pipeline})"
                )
            self._refresh_queue_ui()
        elif etype == "item_progress":
            idx = int(ev["index"])
            pct = float(ev.get("pct", 0.0))
            if 0 <= idx < len(self.queue):
                it = self.queue[idx]
                it.progress_pct = pct
                it.speed = str(ev.get("speed", ""))
                eta = format_eta(float(ev.get("eta_secs", 0.0)))
                self._pb_label.setText(
                    f"CURRENT FILE // {it.pipeline} · {pct:.1f}% · {it.speed} · ETA {eta}"
                )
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
                    status_text=f"ENCODING · {it.speed or '--'}",
                )
                card = self._queue_cards.get(idx)
                if card is not None:
                    card.update_live_progress(
                        it, self._item_meta_text(it), instant=self.settings.reduce_motion
                    )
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
                overall = (self._batch_done / max(1, self._batch_total)) * 100.0
                self._pb_all.set_progress(overall, instant=self.settings.reduce_motion)
            self._refresh_queue_ui()
        elif etype == "batch_finished":
            self.converting = False
            self._start_btn.setText("START CONVERSION")
            self._start_btn.setObjectName("StartBtn")
            self._start_btn.style().unpolish(self._start_btn)
            self._start_btn.style().polish(self._start_btn)
            stopped = bool(ev.get("stopped", False))
            done_n = int(ev.get("done", 0))
            total_n = int(ev.get("total", 0))
            if stopped:
                play_ui_sound("back", self.settings.ui_sounds)
            elif total_n > 0 and done_n == 0:
                play_ui_sound("error", self.settings.ui_sounds)
            else:
                play_ui_sound("complete", self.settings.ui_sounds)
            elapsed = format_eta(float(ev.get("elapsed_secs", 0.0)))
            self._pb_label.setText(
                f"BATCH {'STOPPED' if stopped else 'COMPLETE'} // {done_n}/{total_n} · {elapsed}"
            )
            self._pb_cur.set_progress(0.0 if stopped else 100.0)
            if self._tray:
                self._tray.setToolTip("IV300 Converter — Idle")
            self._refresh_all()

    # ------------------------------------------------------------------ Dialogs & Updates

    def open_settings_dialog(self) -> None:
        dlg = _SettingsDialog(self)
        dlg.setStyleSheet(build_stylesheet(self.palette_data))
        dlg.exec()

    def open_command_palette(self) -> None:
        dlg = _CommandPalette(self)
        dlg.setStyleSheet(build_stylesheet(self.palette_data))
        dlg.exec()

    def apply_preset_by_id(self, preset_id: str) -> None:
        self.settings = apply_cinema_preset(self.settings, preset_id)
        self.persist_settings()
        self._refresh_all()
        self._toast_lbl.setText(f"Applied preset: {preset_id}")
        self._toast_frame.setVisible(True)
        self._append_log(f"[preset] Applied Cinema Preset '{preset_id}'")

    def export_profile_json(self) -> None:
        path, _ = QFileDialog.getSaveFileName(
            self,
            "Export FFmpeg JSON Profile",
            "iv300-profile.iv300.json",
            "IV300 Profile (*.json)",
        )
        if not path:
            return
        try:
            payload = export_profile_template(self.settings)
            Path(path).write_text(json.dumps(payload, indent=2), encoding="utf-8")
            self._append_log(f"[profile] Exported iv300-ffmpeg-profile/v1 to {path}")
            self._toast_lbl.setText("Exported JSON profile template")
            self._toast_frame.setVisible(True)
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    def export_plex_rename_script(self) -> None:
        if not self.queue:
            QMessageBox.information(self, "Queue Empty", "Add video files first to generate a Plex rename script.")
            return
        path, _ = QFileDialog.getSaveFileName(
            self,
            "Export Plex Rename Script",
            "iv300-organize-library.sh",
            "Shell Script (*.sh)",
        )
        if not path:
            return
        try:
            script = build_plex_rename_script([item.file_name for item in self.queue])
            Path(path).write_text(script, encoding="utf-8")
            self._append_log(f"[plex] Exported rename script for {len(self.queue)} item(s) to {path}")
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
            f"Pipeline: {pipeline_primary_name(self.settings, self.ffmpeg_pair)}\n"
            f"Output: {out_path}\n"
            f"Estimated Size: {format_byte_size(est_bytes)} · {fat32_note}"
        )
        QApplication.clipboard().setText(summary)
        self._toast_lbl.setText("Copied item path & FAT32 check")
        self._toast_frame.setVisible(True)
        self._append_log(f"[inspect] {summary.replace(chr(10), ' | ')}")

    def import_profile_json(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Import FFmpeg JSON Profile", "", "IV300 Profile (*.json)"
        )
        if not path:
            return
        try:
            raw = Path(path).read_text(encoding="utf-8")
            settings, name = import_profile_template(raw)
            self.settings = settings
            self.persist_settings()
            self._refresh_all()
            self._toast_lbl.setText(f"Imported profile: {name}")
            self._toast_frame.setVisible(True)
            self._append_log(f"[profile] Imported '{name}' from {path}")
        except Exception as exc:
            QMessageBox.warning(self, "Import Failed", str(exc))

    def export_batch_ffmpeg_script(self) -> None:
        if not self.queue:
            QMessageBox.information(self, "Queue Empty", "Add video files first to export a batch FFmpeg script.")
            return
        path, _ = QFileDialog.getSaveFileName(
            self,
            "Export Batch FFmpeg Script",
            "iv300-batch-convert.sh",
            "Shell Script (*.sh)",
        )
        if not path:
            return
        try:
            codec = "libx264" if self.settings.encoder == EncoderMode.CPU_X264 else "h264_nvenc"
            jobs = []
            for item in self.queue:
                out_path = str(compute_output_path(item.path, self.settings.save_to_dir, self.settings.plex_layout))
                cmd_body = f'ffmpeg -i "input.mkv" -c:v {codec} -cq {self.settings.quality} -c:a {self.settings.audio_format.ffmpeg_codec()} "output.mkv"'
                jobs.append((item.file_name, out_path, cmd_body))
            Path(path).write_text(build_batch_ffmpeg_script(jobs), encoding="utf-8")
            self._append_log(f"[batch] Exported FFmpeg script for {len(jobs)} item(s) to {path}")
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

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
        path, _ = QFileDialog.getOpenFileName(
            self, "Validate SRT / VTT Subtitle", "", "Subtitles (*.srt *.vtt *.txt)"
        )
        if not path:
            return
        try:
            raw = Path(path).read_text(encoding="utf-8", errors="replace")
            res = validate_subtitle_text(raw)
            issues_txt = "\n• ".join(res["issues"][:8]) if res["issues"] else "None — UTF-8 clean and timing verified."
            QMessageBox.information(
                self,
                "Subtitle Validation",
                f"File: {Path(path).name}\n"
                f"Format: {res['format'].upper()} · Cues: {res['cue_count']} · Max Line: {res['max_line_chars']} chars\n\n"
                f"Issues:\n• {issues_txt}",
            )
        except OSError as exc:
            QMessageBox.warning(self, "Read Failed", str(exc))

    def export_fixed_subtitle_file(self) -> None:
        src, _ = QFileDialog.getOpenFileName(
            self, "Select SRT / VTT to Auto-Fix (Non-Destructive)", "", "Subtitles (*.srt *.vtt *.txt)"
        )
        if not src:
            return
        from PySide6.QtWidgets import QInputDialog
        shift_ms, ok = QInputDialog.getInt(
            self, "Subtitle Time Shift (ms)", "Shift timing (-5000 to +5000 ms):", 0, -5000, 5000, 100
        )
        if not ok:
            return
        try:
            raw = Path(src).read_text(encoding="utf-8", errors="replace")
            fixed = build_auto_fixed_srt(raw, shift_ms=shift_ms, fix_overlaps=True, wrap_lines=True)
            if not fixed["srt"]:
                QMessageBox.warning(self, "No Cues Found", "Could not find valid SRT/VTT cues to export.")
                return
            suggested = str(Path(src).with_name(Path(src).stem + ".fixed.srt"))
            dst, _ = QFileDialog.getSaveFileName(self, "Save Fixed SRT Copy", suggested, "SRT (*.srt)")
            if not dst:
                return
            Path(dst).write_text(fixed["srt"], encoding="utf-8")
            note = ", ".join(fixed["changes"]) if fixed["changes"] else "Normalized formatting"
            self._append_log(f"[subtitle] Saved fixed copy to {dst} ({note})")
            self._toast_lbl.setText("Exported fixed SRT (original kept intact)")
            self._toast_frame.setVisible(True)
        except OSError as exc:
            QMessageBox.warning(self, "Export Failed", str(exc))

    def show_whats_new(self) -> None:
        QMessageBox.information(
            self,
            f"What's New in v{APP_VERSION}",
            f"{APP_NAME} v{APP_VERSION} (Python / Qt 6)\n\n"
            "• Import & export iv300-ffmpeg-profile/v1 JSON presets + queue session backup/restore\n"
            "• Cinema Presets in Ctrl+K: Fast USB, HDR Archival, Late Night, DTS Cinema, CPU Safe\n"
            "• Batch USB summary (FAT32 vs exFAT/NTFS), full-queue FFmpeg .sh & Plex rename scripts\n"
            "• SRT/VTT validator with non-destructive ±5s time-shift & Auto-Fix export copy\n"
            "• Live queue search, filter, sort, undo delete, system tray, and in-app updater",
        )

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
        self._toast_lbl.setText("Copied local diagnostics to clipboard")
        self._toast_frame.setVisible(True)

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
