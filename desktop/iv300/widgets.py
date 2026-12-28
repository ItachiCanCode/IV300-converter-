"""Custom QPainter widgets with 60fps smooth animations matching the web preview 1:1."""

from __future__ import annotations

import math
from typing import List, Optional, Tuple

from PySide6.QtCore import (
    QEasingCurve,
    QPointF,
    QPropertyAnimation,
    QRectF,
    Qt,
    QTimer,
    Property,
    Signal,
)
from PySide6.QtGui import (
    QColor,
    QFont,
    QLinearGradient,
    QPainter,
    QPainterPath,
    QPen,
    QRadialGradient,
)
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QSizePolicy,
    QVBoxLayout,
    QWidget,
)

from .models import QueueItem, QueueStatusKind, StudioTab
from .plex import format_byte_size
from .theme import ThemePalette


def _draw_mono_icon(
    painter: QPainter,
    kind: str,
    rect: QRectF,
    color: QColor,
    stroke: float = 1.6,
) -> None:
    """Crisp anti-aliased vector icons matching the Lucide line icons in the web preview."""
    painter.save()
    painter.setRenderHint(QPainter.Antialiasing, True)
    pen = QPen(color, stroke, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin)
    painter.setPen(pen)
    painter.setBrush(Qt.NoBrush)

    cx, cy = rect.center().x(), rect.center().y()
    s = min(rect.width(), rect.height()) * 0.44

    if kind == "video":
        box = QRectF(cx - s, cy - s * 0.78, s * 2.0, s * 1.56)
        painter.drawRoundedRect(box, 2.5, 2.5)
        painter.drawLine(QPointF(box.left() + box.width() * 0.25, box.top()), QPointF(box.left() + box.width() * 0.25, box.bottom()))
        painter.drawLine(QPointF(box.left() + box.width() * 0.75, box.top()), QPointF(box.left() + box.width() * 0.75, box.bottom()))
        painter.drawLine(QPointF(box.left(), cy), QPointF(box.left() + box.width() * 0.25, cy))
        painter.drawLine(QPointF(box.left() + box.width() * 0.75, cy), QPointF(box.right(), cy))
    elif kind == "audio":
        painter.drawEllipse(QPointF(cx - s * 0.42, cy + s * 0.48), s * 0.28, s * 0.24)
        painter.drawEllipse(QPointF(cx + s * 0.48, cy + s * 0.36), s * 0.28, s * 0.24)
        path = QPainterPath()
        path.moveTo(cx - s * 0.14, cy + s * 0.48)
        path.lineTo(cx - s * 0.14, cy - s * 0.56)
        path.lineTo(cx + s * 0.76, cy - s * 0.72)
        path.lineTo(cx + s * 0.76, cy + s * 0.36)
        painter.drawPath(path)
    elif kind == "subtitles":
        box = QRectF(cx - s, cy - s * 0.72, s * 2.0, s * 1.44)
        painter.drawRoundedRect(box, 2.5, 2.5)
        painter.drawLine(QPointF(box.left() + s * 0.35, cy + s * 0.08), QPointF(box.left() + s * 0.9, cy + s * 0.08))
        painter.drawLine(QPointF(box.left() + s * 1.15, cy + s * 0.08), QPointF(box.right() - s * 0.35, cy + s * 0.08))
        painter.drawLine(QPointF(box.left() + s * 0.35, cy + s * 0.38), QPointF(box.left() + s * 1.25, cy + s * 0.38))
    elif kind == "output":
        path = QPainterPath()
        path.moveTo(cx - s, cy - s * 0.58)
        path.lineTo(cx - s * 0.22, cy - s * 0.58)
        path.lineTo(cx + s * 0.02, cy - s * 0.32)
        path.lineTo(cx + s, cy - s * 0.32)
        path.lineTo(cx + s, cy + s * 0.68)
        path.lineTo(cx - s, cy + s * 0.68)
        path.closeSubpath()
        painter.drawPath(path)
    elif kind == "pipeline":
        for dy in (-0.48, 0.0, 0.48):
            painter.drawLine(QPointF(cx - s * 0.85, cy + s * dy), QPointF(cx + s * 0.85, cy + s * dy))
    elif kind == "play":
        tri = QPainterPath()
        tri.moveTo(cx - s * 0.45, cy - s * 0.68)
        tri.lineTo(cx + s * 0.68, cy)
        tri.lineTo(cx - s * 0.45, cy + s * 0.68)
        tri.closeSubpath()
        painter.setBrush(color)
        painter.setPen(Qt.NoPen)
        painter.drawPath(tri)
    elif kind == "stop":
        sq = QRectF(cx - s * 0.52, cy - s * 0.52, s * 1.04, s * 1.04)
        painter.setBrush(color)
        painter.setPen(Qt.NoPen)
        painter.drawRoundedRect(sq, 2.0, 2.0)
    elif kind == "gear":
        painter.drawEllipse(QPointF(cx, cy), s * 0.34, s * 0.34)
        for i in range(8):
            ang = i * (math.pi / 4.0)
            x1 = cx + math.cos(ang) * s * 0.58
            y1 = cy + math.sin(ang) * s * 0.58
            x2 = cx + math.cos(ang) * s * 0.88
            y2 = cy + math.sin(ang) * s * 0.88
            painter.drawLine(QPointF(x1, y1), QPointF(x2, y2))
    painter.restore()


class ChromeFilament(QWidget):
    """1.5px specular chrome hairline across the top window edge."""

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self.setFixedHeight(2)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        grad = QLinearGradient(0, 0, self.width(), 0)
        if self._palette.is_light:
            grad.setColorAt(0.0, QColor(15, 23, 42, 40))
            grad.setColorAt(0.5, QColor(15, 23, 42, 145))
            grad.setColorAt(1.0, QColor(15, 23, 42, 40))
        else:
            grad.setColorAt(0.0, QColor(232, 238, 245, 70))
            grad.setColorAt(0.5, QColor(232, 238, 245, 185))
            grad.setColorAt(1.0, QColor(232, 238, 245, 70))
        p.fillRect(self.rect(), grad)


class BrandBadgeWidget(QWidget):
    """Minimal rounded square play emblem matching the website's top rail."""

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self.setFixedSize(26, 26)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        r = QRectF(0.75, 0.75, self.width() - 1.5, self.height() - 1.5)
        p.setBrush(QColor(self._palette.control_hover))
        p.setPen(QPen(QColor(255, 255, 255, 65) if not self._palette.is_light else QColor(15, 23, 42, 55), 1.0))
        p.drawRoundedRect(r, 6.0, 6.0)
        _draw_mono_icon(p, "play", QRectF(6, 5, 15, 16), QColor(self._palette.text_primary))


class VfdPanelWidget(QWidget):
    """HT-IV300 recessed monochrome phosphor VFD display cavity."""

    clicked = Signal()

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._pipeline = "AUTO → x264 · CQ 20"
        self._resolution = "1920×1080"
        self._audio_summary = "AC-3 5.1 · 448k"
        self._status_text = "STANDBY"
        self._running = False
        self._target_pct = 0.0
        self._smooth_pct = 0.0
        self._ch_glow = [0.18, 0.18, 0.18, 0.18, 0.18, 0.18]
        self._phase = 0.0
        self._reduce_motion = False

        self.setFixedHeight(106)
        self.setCursor(Qt.PointingHandCursor)

        self._timer = QTimer(self)
        self._timer.setInterval(16)
        self._timer.timeout.connect(self._tick)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._reduce_motion = reduce_motion
        if reduce_motion:
            self._smooth_pct = self._target_pct
        self.update()

    def update_state(
        self,
        *,
        pipeline: str,
        resolution: str,
        audio_summary: str,
        running: bool,
        pct: float,
        status_text: str,
    ) -> None:
        self._pipeline = pipeline
        self._resolution = resolution
        self._audio_summary = audio_summary
        self._running = running
        self._target_pct = max(0.0, min(100.0, pct))
        self._status_text = status_text
        if self._reduce_motion:
            self._smooth_pct = self._target_pct
        if running or abs(self._smooth_pct - self._target_pct) > 0.1:
            if not self._timer.isActive():
                self._timer.start()
        self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            self.clicked.emit()
        super().mousePressEvent(event)

    def _tick(self) -> None:
        dt = 0.016
        self._phase += dt * 3.8
        if self._reduce_motion:
            self._smooth_pct = self._target_pct
        else:
            alpha = 1.0 - math.exp(-dt * 10.0)
            self._smooth_pct += (self._target_pct - self._smooth_pct) * alpha

        need_more = self._running or abs(self._smooth_pct - self._target_pct) > 0.08
        for i in range(6):
            if self._running:
                wave = 0.55 + 0.45 * math.sin(self._phase + i * 0.85)
                target = 0.45 + 0.55 * wave
            else:
                target = 0.20 if i in (0, 2) else 0.12
            alpha = 1.0 - math.exp(-dt * (12.0 if target > self._ch_glow[i] else 6.0))
            self._ch_glow[i] += (target - self._ch_glow[i]) * alpha
            if abs(self._ch_glow[i] - target) > 0.02:
                need_more = True

        if not need_more:
            self._timer.stop()
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        rect = QRectF(0.75, 0.75, w - 1.5, h - 1.5)

        # Outer recessed bezel
        p.setBrush(QColor(self._palette.vfd_bg))
        border_col = QColor(255, 255, 255, 48 if self._running else 34)
        p.setPen(QPen(border_col, 1.0))
        p.drawRoundedRect(rect, 14.0, 14.0)

        # Subtle phosphor radial glow
        glow = QRadialGradient(QPointF(w * 0.5, h * 0.18), w * 0.55)
        alpha = 32 if self._running else 14
        glow.setColorAt(0.0, QColor(225, 236, 255, alpha))
        glow.setColorAt(1.0, QColor(0, 0, 0, 0))
        p.setBrush(glow)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(rect, 14.0, 14.0)

        mono_families = ["Cascadia Mono", "JetBrains Mono", "Consolas", "Menlo", "monospace"]
        mono = QFont()
        mono.setFamilies(mono_families)
        mono.setPointSize(9)
        mono.setStyleHint(QFont.Monospace)
        mono_bold = QFont()
        mono_bold.setFamilies(mono_families)
        mono_bold.setPointSize(9)
        mono_bold.setBold(True)
        mono_bold.setStyleHint(QFont.Monospace)
        big_mono = QFont()
        big_mono.setFamilies(mono_families)
        big_mono.setPointSize(22)
        big_mono.setBold(True)
        big_mono.setStyleHint(QFont.Monospace)

        # Top row: status lamp + pipeline + 6 channel lamps
        pad = 16.0
        dot_color = QColor(242, 245, 248) if self._running else QColor(154, 163, 174)
        p.setBrush(dot_color)
        p.setPen(Qt.NoPen)
        p.drawEllipse(QPointF(pad + 4, 20), 3.4, 3.4)

        p.setFont(mono_bold)
        p.setPen(QColor("#f2f5f8" if self._running else "#b8c2ce"))
        p.drawText(QRectF(pad + 14, 10, 290, 20), Qt.AlignVCenter | Qt.AlignLeft, self._status_text)

        # 6 channel phosphor lamps
        labels = ("L", "C", "R", "SL", "SR", "SW")
        lamp_w, lamp_h, gap = 28.0, 18.0, 5.0
        total_lw = 6 * lamp_w + 5 * gap
        lx = w - pad - total_lw
        chip_font = QFont()
        chip_font.setFamilies(mono_families)
        chip_font.setPointSize(7)
        chip_font.setBold(True)
        p.setFont(chip_font)
        for i, lbl in enumerate(labels):
            g = self._ch_glow[i]
            lr = QRectF(lx + i * (lamp_w + gap), 11.0, lamp_w, lamp_h)
            p.setBrush(QColor(235, 242, 250, int(18 + g * 52)))
            p.setPen(QPen(QColor(242, 245, 248, int(35 + g * 130)), 0.9))
            p.drawRoundedRect(lr, 4.0, 4.0)
            p.setPen(QColor(242, 245, 248, int(90 + g * 165)))
            p.drawText(lr, Qt.AlignCenter, lbl)

        # Middle row: pipeline readout left + % box right
        p.setFont(mono)
        p.setPen(QColor("#9aa3ae"))
        p.drawText(
            QRectF(pad, 36, w - 150, 18),
            Qt.AlignVCenter | Qt.AlignLeft,
            f"PIPE  {self._pipeline}",
        )
        p.setPen(QColor("#d4dce6"))
        p.drawText(
            QRectF(pad, 54, w - 150, 18),
            Qt.AlignVCenter | Qt.AlignLeft,
            f"{self._resolution}  ·  H.264 L4.1  ·  {self._audio_summary}",
        )

        # Right percentage readout
        pct_rect = QRectF(w - pad - 108, 35, 108, 36)
        p.setFont(big_mono)
        p.setPen(QColor("#f2f5f8"))
        pct_str = f"{int(round(self._smooth_pct)):02d}%"
        p.drawText(pct_rect, Qt.AlignVCenter | Qt.AlignRight, pct_str)

        # Bottom 32-segment LED bar
        segs = 32
        seg_gap = 3.0
        bar_y = h - 22.0
        bar_h = 8.0
        usable_w = w - pad * 2.0
        seg_w = (usable_w - (segs - 1) * seg_gap) / segs
        lit = (self._smooth_pct / 100.0) * segs
        for i in range(segs):
            sr = QRectF(pad + i * (seg_w + seg_gap), bar_y, seg_w, bar_h)
            if self._running and self._smooth_pct <= 0.1:
                pulse = 0.5 + 0.5 * math.sin(self._phase * 1.4 - i * 0.25)
                fill = QColor(242, 245, 248, int(35 + pulse * 145))
            elif i < lit:
                alpha = 240 if i < segs - 4 else 205
                fill = QColor(242, 245, 248, alpha)
            else:
                fill = QColor(255, 255, 255, 20)
            p.setBrush(fill)
            p.setPen(Qt.NoPen)
            p.drawRoundedRect(sr, 1.5, 1.5)


class XmbBarWidget(QWidget):
    """5-category horizontal XMB bar with gliding halo ring and chrome underline."""

    tab_changed = Signal(object)

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._tabs = StudioTab.ordered()
        self._active_idx = 0
        self._hover_idx = -1
        self._slide_pos = 0.0
        self._reduce_motion = False

        self.setFixedHeight(86)
        self.setMouseTracking(True)
        self.setCursor(Qt.PointingHandCursor)

        self._anim = QPropertyAnimation(self, b"slidePos", self)
        self._anim.setDuration(260)
        self._anim.setEasingCurve(QEasingCurve.OutQuart)

    def get_slide_pos(self) -> float:
        return self._slide_pos

    def set_slide_pos(self, val: float) -> None:
        self._slide_pos = float(val)
        self.update()

    slidePos = Property(float, get_slide_pos, set_slide_pos)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._reduce_motion = reduce_motion

    def set_active_tab(self, tab: StudioTab, emit: bool = False) -> None:
        try:
            idx = self._tabs.index(tab)
        except ValueError:
            return
        if idx == self._active_idx and not emit:
            return
        self._active_idx = idx
        self._anim.stop()
        if self._reduce_motion:
            self._slide_pos = float(idx)
            self.update()
        else:
            self._anim.setStartValue(self._slide_pos)
            self._anim.setEndValue(float(idx))
            self._anim.start()
        if emit:
            self.tab_changed.emit(tab)

    def _slot_width(self) -> float:
        return max(1.0, float(self.width()) / float(len(self._tabs)))

    def mouseMoveEvent(self, event) -> None:
        idx = int(event.position().x() // self._slot_width())
        idx = max(0, min(len(self._tabs) - 1, idx))
        if idx != self._hover_idx:
            self._hover_idx = idx
            self.update()

    def leaveEvent(self, _event) -> None:
        if self._hover_idx != -1:
            self._hover_idx = -1
            self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            idx = int(event.position().x() // self._slot_width())
            idx = max(0, min(len(self._tabs) - 1, idx))
            if idx != self._active_idx:
                self.set_active_tab(self._tabs[idx], emit=True)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        slot_w = self._slot_width()
        ring_cy = 34.0

        # Full-width horizontal XMB axis hairline
        axis_col = QColor(15, 23, 42, 26) if self._palette.is_light else QColor(255, 255, 255, 26)
        p.setPen(QPen(axis_col, 1.0))
        p.drawLine(QPointF(0, ring_cy), QPointF(w, ring_cy))

        # Gliding halo glow + active circular ring
        gx = (self._slide_pos + 0.5) * slot_w
        accent_q = QColor(self._palette.accent)
        halo = QRadialGradient(QPointF(gx, ring_cy), 34.0)
        halo_c = QColor(accent_q)
        halo_c.setAlpha(46 if not self._palette.is_light else 32)
        halo.setColorAt(0.0, halo_c)
        halo.setColorAt(1.0, QColor(0, 0, 0, 0))
        p.setBrush(halo)
        p.setPen(Qt.NoPen)
        p.drawEllipse(QPointF(gx, ring_cy), 34.0, 34.0)

        ring_fill = QColor(255, 255, 255, 26) if not self._palette.is_light else QColor(15, 23, 42, 16)
        ring_border = QColor(accent_q)
        ring_border.setAlpha(180)
        p.setBrush(ring_fill)
        p.setPen(QPen(ring_border, 1.15))
        p.drawEllipse(QPointF(gx, ring_cy), 24.5, 24.5)

        # Gliding bottom chrome filament underline
        ul_w = 56.0
        ul_rect = QRectF(gx - ul_w / 2.0, h - 3.0, ul_w, 2.2)
        p.setBrush(accent_q)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(ul_rect, 1.1, 1.1)

        # Draw each category icon & label
        for i, tab in enumerate(self._tabs):
            cx = (i + 0.5) * slot_w
            active = i == self._active_idx
            hovered = i == self._hover_idx
            if hovered and not active:
                p.setBrush(QColor(255, 255, 255, 16) if not self._palette.is_light else QColor(15, 23, 42, 12))
                p.setPen(Qt.NoPen)
                p.drawEllipse(QPointF(cx, ring_cy), 23.0, 23.0)

            icon_col = (
                QColor(self._palette.text_primary)
                if active
                else QColor(self._palette.text_secondary if hovered else self._palette.text_muted)
            )
            icon_rect = QRectF(cx - 10.5, ring_cy - 10.5, 21.0, 21.0)
            _draw_mono_icon(p, tab.value, icon_rect, icon_col, stroke=1.9 if active else 1.6)

            f = QFont(self.font())
            f.setPointSizeF(9.5)
            f.setBold(active)
            p.setFont(f)
            p.setPen(icon_col)
            p.drawText(
                QRectF(i * slot_w, 60.0, slot_w, 20.0),
                Qt.AlignCenter,
                tab.title(),
            )


class SegmentedControl(QWidget):
    """Rounded segmented pill bar with smooth gliding active indicator."""

    value_changed = Signal(object)

    def __init__(
        self,
        options: List[Tuple[object, str]],
        palette: ThemePalette,
        parent: Optional[QWidget] = None,
    ) -> None:
        super().__init__(parent)
        self._options = options
        self._palette = palette
        self._idx = 0
        self._slide = 0.0
        self._hover = -1
        self._reduce_motion = False

        self.setFixedHeight(34)
        self.setCursor(Qt.PointingHandCursor)
        self.setMouseTracking(True)
        self.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)

        self._anim = QPropertyAnimation(self, b"pillPos", self)
        self._anim.setDuration(210)
        self._anim.setEasingCurve(QEasingCurve.OutQuart)

    def get_pill_pos(self) -> float:
        return self._slide

    def set_pill_pos(self, val: float) -> None:
        self._slide = float(val)
        self.update()

    pillPos = Property(float, get_pill_pos, set_pill_pos)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._reduce_motion = reduce_motion

    def set_value(self, value: object, emit: bool = False) -> None:
        for i, (val, _) in enumerate(self._options):
            if val == value:
                self._idx = i
                self._anim.stop()
                if self._reduce_motion:
                    self._slide = float(i)
                    self.update()
                else:
                    self._anim.setStartValue(self._slide)
                    self._anim.setEndValue(float(i))
                    self._anim.start()
                if emit:
                    self.value_changed.emit(val)
                return

    def _slot_w(self) -> float:
        return max(1.0, float(self.width() - 6) / max(1, len(self._options)))

    def mouseMoveEvent(self, event) -> None:
        idx = int((event.position().x() - 3.0) // self._slot_w())
        idx = max(0, min(len(self._options) - 1, idx))
        if idx != self._hover:
            self._hover = idx
            self.update()

    def leaveEvent(self, _event) -> None:
        if self._hover != -1:
            self._hover = -1
            self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            idx = int((event.position().x() - 3.0) // self._slot_w())
            idx = max(0, min(len(self._options) - 1, idx))
            if idx != self._idx:
                val = self._options[idx][0]
                self.set_value(val, emit=True)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        bg_rect = QRectF(0.5, 0.5, w - 1.0, h - 1.0)
        p.setBrush(QColor(self._palette.control))
        b_col = QColor(15, 23, 42, 28) if self._palette.is_light else QColor(255, 255, 255, 28)
        p.setPen(QPen(b_col, 1.0))
        p.drawRoundedRect(bg_rect, 9.0, 9.0)

        slot_w = self._slot_w()
        pill_rect = QRectF(3.0 + self._slide * slot_w, 3.0, slot_w, h - 6.0)
        p.setBrush(QColor(self._palette.accent))
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(pill_rect, 6.5, 6.5)

        f = QFont(self.font())
        f.setPointSizeF(9.0)
        for i, (_, label) in enumerate(self._options):
            active = i == self._idx
            f.setBold(active)
            p.setFont(f)
            if active:
                p.setPen(QColor(self._palette.accent_text))
            elif i == self._hover:
                p.setPen(QColor(self._palette.text_primary))
            else:
                p.setPen(QColor(self._palette.text_muted))
            r = QRectF(3.0 + i * slot_w, 0.0, slot_w, h)
            p.drawText(r, Qt.AlignCenter, label)


class ToggleSwitch(QWidget):
    """Smoothly animated pill toggle switch."""

    toggled = Signal(bool)

    def __init__(self, checked: bool, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._checked = checked
        self._palette = palette
        self._pos = 1.0 if checked else 0.0
        self._reduce_motion = False

        self.setFixedSize(42, 24)
        self.setCursor(Qt.PointingHandCursor)

        self._anim = QPropertyAnimation(self, b"thumbPos", self)
        self._anim.setDuration(190)
        self._anim.setEasingCurve(QEasingCurve.OutQuart)

    def get_thumb_pos(self) -> float:
        return self._pos

    def set_thumb_pos(self, val: float) -> None:
        self._pos = float(val)
        self.update()

    thumbPos = Property(float, get_thumb_pos, set_thumb_pos)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._reduce_motion = reduce_motion

    def is_checked(self) -> bool:
        return self._checked

    def set_checked(self, checked: bool, emit: bool = False) -> None:
        if self._checked == checked and not emit:
            return
        self._checked = checked
        self._anim.stop()
        end = 1.0 if checked else 0.0
        if self._reduce_motion:
            self._pos = end
            self.update()
        else:
            self._anim.setStartValue(self._pos)
            self._anim.setEndValue(end)
            self._anim.start()
        if emit:
            self.toggled.emit(checked)

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            self.set_checked(not self._checked, emit=True)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        track_rect = QRectF(0.5, 0.5, w - 1.0, h - 1.0)
        accent = QColor(self._palette.accent)
        off_bg = QColor(15, 23, 42, 34) if self._palette.is_light else QColor(255, 255, 255, 32)
        bg = QColor(
            int(off_bg.red() + (accent.red() - off_bg.red()) * self._pos),
            int(off_bg.green() + (accent.green() - off_bg.green()) * self._pos),
            int(off_bg.blue() + (accent.blue() - off_bg.blue()) * self._pos),
            int(off_bg.alpha() + (255 - off_bg.alpha()) * self._pos),
        )
        p.setBrush(bg)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(track_rect, h / 2.0, h / 2.0)

        thumb_d = h - 6.0
        tx = 3.0 + self._pos * (w - thumb_d - 6.0)
        thumb_col = QColor(self._palette.accent_text) if self._pos > 0.5 else QColor(self._palette.text_primary)
        p.setBrush(thumb_col)
        p.drawEllipse(QRectF(tx, 3.0, thumb_d, thumb_d))


class SmoothProgressBar(QWidget):
    """Crisp thin progress strip with smooth interpolated fill."""

    def __init__(
        self,
        height: int,
        color_hex: str,
        palette: ThemePalette,
        parent: Optional[QWidget] = None,
    ) -> None:
        super().__init__(parent)
        self._color_hex = color_hex
        self._palette = palette
        self._value = 0.0
        self.setFixedHeight(height)

        self._anim = QPropertyAnimation(self, b"barValue", self)
        self._anim.setDuration(240)
        self._anim.setEasingCurve(QEasingCurve.OutQuart)

    def get_bar_value(self) -> float:
        return self._value

    def set_bar_value(self, val: float) -> None:
        self._value = max(0.0, min(100.0, float(val)))
        self.update()

    barValue = Property(float, get_bar_value, set_bar_value)

    def set_style_data(self, color_hex: str, palette: ThemePalette) -> None:
        self._color_hex = color_hex
        self._palette = palette
        self.update()

    def set_progress(self, pct: float, instant: bool = False) -> None:
        target = max(0.0, min(100.0, float(pct)))
        self._anim.stop()
        if instant:
            self._value = target
            self.update()
        else:
            self._anim.setStartValue(self._value)
            self._anim.setEndValue(target)
            self._anim.start()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        r = self.height() / 2.0
        track = QColor(15, 23, 42, 24) if self._palette.is_light else QColor(255, 255, 255, 26)
        p.setBrush(track)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(QRectF(0, 0, self.width(), self.height()), r, r)
        if self._value > 0.2:
            fw = max(self.height(), self.width() * (self._value / 100.0))
            p.setBrush(QColor(self._color_hex))
            p.drawRoundedRect(QRectF(0, 0, min(self.width(), fw), self.height()), r, r)


class QueueItemCard(QFrame):
    """Single queue row styled 1:1 with the web preview queue card."""

    clicked = Signal(int)
    context_requested = Signal(int, object)

    def __init__(
        self,
        index: int,
        item: QueueItem,
        selected: bool,
        meta_text: str,
        palette: ThemePalette,
        parent: Optional[QWidget] = None,
    ) -> None:
        super().__init__(parent)
        self._index = index
        self._palette = palette
        self.setCursor(Qt.PointingHandCursor)

        active = item.status == QueueStatusKind.CONVERTING
        done = item.status in (QueueStatusKind.DONE, QueueStatusKind.SKIPPED)
        err = item.status == QueueStatusKind.ERROR
        border = palette.border_strong if (active or selected) else palette.border
        bg = palette.control_hover if (active or selected) else palette.control
        self.setStyleSheet(
            f"QFrame {{ background-color: {bg}; border: 1px solid {border}; border-radius: 9px; }}"
        )

        outer = QVBoxLayout(self)
        outer.setContentsMargins(12, 9, 12, 9)
        outer.setSpacing(6)

        top = QHBoxLayout()
        top.setSpacing(10)

        left = QVBoxLayout()
        left.setSpacing(2)
        self._name_lbl = QLabel(item.file_name)
        self._name_lbl.setStyleSheet(
            f"border: none; background: transparent; font-size: 12px; font-weight: 600; color: {palette.text_primary};"
        )
        self._meta_lbl = QLabel(meta_text)
        self._meta_lbl.setObjectName("MonoLabel")
        self._meta_lbl.setStyleSheet(
            f"border: none; background: transparent; font-family: 'Cascadia Mono','Consolas','Menlo',monospace; font-size: 10px; color: {palette.text_muted};"
        )
        left.addWidget(self._name_lbl)
        left.addWidget(self._meta_lbl)
        top.addLayout(left, 1)

        status_col = palette.success if done else (palette.danger if err else (palette.accent if active else palette.text_muted))
        self._st_lbl = QLabel(item.status_label())
        self._st_lbl.setStyleSheet(
            f"border: none; background: transparent; font-family: 'Cascadia Mono','Consolas','Menlo',monospace; font-size: 10px; font-weight: 700; color: {status_col};"
        )
        top.addWidget(self._st_lbl, 0, Qt.AlignRight | Qt.AlignVCenter)
        outer.addLayout(top)

        self._bar: Optional[SmoothProgressBar] = None
        if active or done or err:
            bar_color = palette.success if done else (palette.danger if err else palette.accent)
            self._bar = SmoothProgressBar(3, bar_color, palette, self)
            self._bar.set_progress(100.0 if done else (item.progress_pct if active else 100.0), instant=True)
            outer.addWidget(self._bar)

    def update_live_progress(self, item: QueueItem, meta_text: str, instant: bool = False) -> None:
        self._meta_lbl.setText(meta_text)
        self._st_lbl.setText(item.status_label())
        if self._bar is not None:
            self._bar.set_progress(item.progress_pct, instant=instant)

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            self.clicked.emit(self._index)
        super().mousePressEvent(event)

    def contextMenuEvent(self, event) -> None:
        self.context_requested.emit(self._index, event.globalPos())
