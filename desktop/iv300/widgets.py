"""Custom QPainter widgets matching the Obsidian Crystal-Black web Desktop Studio 1:1."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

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
    QPixmap,
    QPolygonF,
    QRadialGradient,
)
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSizePolicy,
    QSlider,
    QVBoxLayout,
    QWidget,
)

from .models import (
    AudioBitrate,
    AudioFormat,
    AudioMode,
    ConversionSettings,
    DialogueBoost,
    QueueItem,
    QueueStatusKind,
    StudioTab,
    UpmixMode,
)
from .plex import exceeds_fat32_limit
from .theme import ThemePalette


def _mono_font(point_size: float = 9.0, bold: bool = False) -> QFont:
    f = QFont()
    f.setFamilies(["SF Mono", "JetBrains Mono", "Cascadia Mono", "Consolas", "Menlo", "monospace"])
    f.setPointSizeF(point_size)
    f.setBold(bold)
    f.setStyleHint(QFont.Monospace)
    return f


def _draw_mono_icon(
    painter: QPainter,
    kind: str,
    rect: QRectF,
    color: QColor,
    stroke: float = 1.6,
) -> None:
    """Anti-aliased vector line icons matching the preview XMB/Lucide category icons."""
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
    elif kind == "queue":
        for dy in (-0.5, 0.0, 0.5):
            painter.drawEllipse(QPointF(cx - s * 0.72, cy + s * dy), 1.1, 1.1)
            painter.drawLine(QPointF(cx - s * 0.35, cy + s * dy), QPointF(cx + s * 0.85, cy + s * dy))
    elif kind == "pipeline":
        painter.drawRect(QRectF(cx - s * 0.82, cy - s * 0.65, s * 0.65, s * 0.52))
        painter.drawRect(QRectF(cx + s * 0.17, cy + s * 0.13, s * 0.65, s * 0.52))
        painter.drawLine(QPointF(cx - s * 0.17, cy - s * 0.39), QPointF(cx + s * 0.49, cy - s * 0.39))
        painter.drawLine(QPointF(cx + s * 0.49, cy - s * 0.39), QPointF(cx + s * 0.49, cy + s * 0.13))
    elif kind == "play":
        tri = QPainterPath()
        tri.moveTo(cx - s * 0.45, cy - s * 0.68)
        tri.lineTo(cx + s * 0.68, cy)
        tri.lineTo(cx - s * 0.45, cy + s * 0.68)
        tri.closeSubpath()
        painter.setBrush(color)
        painter.setPen(Qt.NoPen)
        painter.drawPath(tri)
    elif kind == "gear":
        painter.drawEllipse(QPointF(cx, cy), s * 0.34, s * 0.34)
        for i in range(8):
            ang = i * (math.pi / 4.0)
            painter.drawLine(
                QPointF(cx + math.cos(ang) * s * 0.58, cy + math.sin(ang) * s * 0.58),
                QPointF(cx + math.cos(ang) * s * 0.88, cy + math.sin(ang) * s * 0.88),
            )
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
            grad.setColorAt(0.5, QColor(232, 238, 245, 195))
            grad.setColorAt(1.0, QColor(232, 238, 245, 70))
        p.fillRect(self.rect(), grad)


class BrandBadgeWidget(QWidget):
    """Rounded app emblem loading desktop/icon-256.png (1:1 to preview icon-rounded.png)."""

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._icon_pm: Optional[QPixmap] = None
        for cand in (
            Path(__file__).resolve().parent.parent / "icon-256.png",
            Path(__file__).resolve().parent.parent.parent / "public" / "icon-rounded.png",
        ):
            if cand.is_file():
                pm = QPixmap(str(cand))
                if not pm.isNull():
                    self._icon_pm = pm
                    break
        self.setFixedSize(28, 28)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        p.setRenderHint(QPainter.SmoothPixmapTransform, True)
        r = QRectF(0.75, 0.75, self.width() - 1.5, self.height() - 1.5)
        if self._icon_pm is not None:
            clip = QPainterPath()
            clip.addRoundedRect(r, 8.0, 8.0)
            p.save()
            p.setClipPath(clip)
            p.drawPixmap(r.toRect(), self._icon_pm)
            p.restore()
            p.setBrush(Qt.NoBrush)
            p.setPen(QPen(QColor(255, 255, 255, 38) if not self._palette.is_light else QColor(15, 23, 42, 38), 1.0))
            p.drawRoundedRect(r, 8.0, 8.0)
            return
        grad = QLinearGradient(0, 0, 0, self.height())
        if self._palette.is_light:
            grad.setColorAt(0.0, QColor("#1f2937"))
            grad.setColorAt(1.0, QColor("#090d16"))
        else:
            grad.setColorAt(0.0, QColor("#1f2530"))
            grad.setColorAt(1.0, QColor("#07090d"))
        p.setBrush(grad)
        p.setPen(QPen(QColor(255, 255, 255, 60) if not self._palette.is_light else QColor(15, 23, 42, 60), 1.0))
        p.drawRoundedRect(r, 8.0, 8.0)
        _draw_mono_icon(p, "play", QRectF(7, 6, 15, 16), QColor("#ffffff"))


class _VfdCanvas(QWidget):
    """Recessed black crystal glass cavity with lamps, digits, spectrum/wave & LED strip."""

    clicked = Signal()

    peak_db_changed = Signal(str)

    _BAND_WEIGHTS = {
        "all": (0.62, 0.56, 0.32),
        "sub": (1.18, 0.28, 0.08),
        "mid": (0.32, 1.14, 0.34),
        "high": (0.14, 0.36, 1.12),
    }

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._pipeline = "AUTO → x264 · CQ 20"
        self._resolution = "1920×1080"
        self._audio_summary = "AC-3 5.1 · 448k"
        self._queue_label = "READY FOR QUEUE"
        self._running = False
        self._animate = True
        self._viz_mode = "waveform"  # "spectrum" | "waveform"
        self._band_focus = "all"
        self._band_gains: Tuple[float, float, float] = (0.62, 0.56, 0.32)
        self._gain = 1.0
        self._peak_hold_mode = "decay"  # "decay" | "latch" | "off"
        self._global_peak = 0.0
        self._pct = 64.8
        self._smooth_pct = 64.8
        self._phase = 1.25
        self._tick_idx = 0
        self._bands = [0.0] * 32
        self._peaks = [0.0] * 32
        self._peak_hold = [0.0] * 32
        self._reduce_motion = False

        self.setFixedHeight(196)
        self.setCursor(Qt.PointingHandCursor)

        self._timer = QTimer(self)
        self._timer.setInterval(33)  # ~30fps silky & light CPU overhead
        self._timer.timeout.connect(self._tick)
        self._timer.start()

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._reduce_motion = reduce_motion
        if reduce_motion:
            self._timer.stop()
        elif self._animate or self._running:
            self._timer.start()
        self.update()

    def set_viz_mode(self, mode: str) -> None:
        self._viz_mode = "spectrum" if mode == "spectrum" else "waveform"
        self.update()

    def set_band_focus(self, focus: str) -> None:
        if focus in self._BAND_WEIGHTS:
            self._band_focus = focus
            self._band_gains = self._BAND_WEIGHTS[focus]
            self.update()

    def set_band_gains(self, sub: float, mid: float, high: float) -> None:
        self._band_gains = (
            max(0.0, min(1.5, float(sub))),
            max(0.0, min(1.5, float(mid))),
            max(0.0, min(1.5, float(high))),
        )
        self.update()

    def set_gain(self, gain: float) -> None:
        self._gain = max(0.5, min(1.5, float(gain)))
        self.update()

    def set_peak_hold_mode(self, mode: str) -> None:
        self._peak_hold_mode = mode if mode in ("decay", "latch", "off") else "decay"
        if self._peak_hold_mode == "off":
            self.reset_peaks()
        self.update()

    def reset_peaks(self) -> None:
        self._peaks = [0.0] * 32
        self._peak_hold = [0.0] * 32
        self._global_peak = 0.0
        self.peak_db_changed.emit("PK -∞")
        self.update()

    def set_animate(self, enabled: bool) -> None:
        self._animate = enabled
        if enabled and not self._reduce_motion:
            if not self._timer.isActive():
                self._timer.start()
        elif not self._running:
            self._timer.stop()
        self.update()

    def update_state(
        self,
        *,
        pipeline: str,
        resolution: str,
        audio_summary: str,
        running: bool,
        pct: float,
        queue_label: str,
    ) -> None:
        self._pipeline = pipeline
        self._resolution = resolution
        self._audio_summary = audio_summary
        self._running = running
        self._queue_label = queue_label
        if running:
            self._pct = max(0.0, min(100.0, pct))
            if not self._timer.isActive() and not self._reduce_motion:
                self._timer.start()
        self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            self.clicked.emit()
        super().mousePressEvent(event)

    def _active(self) -> bool:
        return self._running or self._animate

    def _tick(self) -> None:
        dt = 0.033
        if not self._active():
            self._timer.stop()
            self.update()
            return
        self._phase += dt * (1.55 if self._running else 1.1)
        if not self._running:
            self._pct = 10.0 + ((self._pct - 10.0 + dt * 2.8) % 89.6)
        self._smooth_pct += (self._pct - self._smooth_pct) * (1.0 - math.exp(-dt * 10.0))
        self._tick_idx = int(self._phase * 2.8) % 6

        g_sub, g_mid, g_high = self._band_gains
        frame_peak = 0.0
        for i in range(32):
            norm = i / 31.0
            sub = math.exp(-((norm - 0.1) / 0.14) ** 2) * (0.62 + 0.34 * math.sin(self._phase * 3.1 + 0.4) + 0.16 * math.sin(self._phase * 6.4)) * g_sub
            mid = math.exp(-((norm - 0.45) / 0.22) ** 2) * (0.48 + 0.28 * math.sin(self._phase * 4.3 + i * 0.48)) * g_mid
            high = math.exp(-((norm - 0.80) / 0.20) ** 2) * (0.34 + 0.24 * math.sin(self._phase * 6.1 + i * 0.72)) * g_high
            ripple = 0.05 + 0.04 * math.sin(self._phase * 8.5 + i * 1.37)
            target = max(0.03, min(0.98, (sub + mid + high + ripple) * 1.15 * self._gain))
            cur = self._bands[i]
            rate = min(1.0, dt * (16.0 if target > cur else 5.5))
            nxt = cur + (target - cur) * rate
            self._bands[i] = nxt
            if nxt > frame_peak:
                frame_peak = nxt
            if self._peak_hold_mode == "off":
                self._peaks[i] = 0.0
            elif nxt >= self._peaks[i]:
                self._peaks[i] = nxt
                self._peak_hold[i] = 0.45
            elif self._peak_hold_mode == "decay":
                if self._peak_hold[i] > 0:
                    self._peak_hold[i] -= dt
                else:
                    self._peaks[i] = max(nxt, self._peaks[i] - dt * 0.42)
        if frame_peak >= self._global_peak or self._peak_hold_mode == "off":
            self._global_peak = frame_peak
        elif self._peak_hold_mode == "decay":
            self._global_peak = max(frame_peak, self._global_peak - dt * 0.18)
        if self._global_peak <= 0.015:
            pk_text = "PK -∞"
        else:
            db = 20.0 * math.log10(min(1.0, self._global_peak))
            pk_text = "PK -∞" if db <= -48.0 else f"PK {db:.1f} dB"
        self.peak_db_changed.emit(pk_text)
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        rect = QRectF(0.75, 0.75, w - 1.5, h - 1.5)
        active = self._active()
        is_cpu = "X264" in self._pipeline.upper() or "CPU" in self._pipeline.upper()
        main_col = QColor("#ffb000") if is_cpu else QColor("#ffffff")
        mid_col = QColor("#e09818") if is_cpu else QColor("#bfc8d4")

        # Recessed crystal-black glass cavity
        bg_grad = QLinearGradient(0, 0, 0, h)
        bg_grad.setColorAt(0.0, QColor("#040507"))
        bg_grad.setColorAt(0.4, QColor("#010203"))
        bg_grad.setColorAt(1.0, QColor("#000000"))
        p.setBrush(bg_grad)
        p.setPen(QPen(QColor(255, 255, 255, 48 if active else 30), 1.0))
        p.drawRoundedRect(rect, 8.0, 8.0)

        # Subtle crystalline diagonal facets matching VfdPanel.tsx SVG
        p.save()
        clip = QPainterPath()
        clip.addRoundedRect(rect, 8.0, 8.0)
        p.setClipPath(clip)
        p.setPen(Qt.NoPen)
        p.setBrush(QColor(255, 255, 255, 8))
        p.drawPolygon(QPolygonF([QPointF(0, 0), QPointF(w * 0.3, 0), QPointF(w * 0.14, h), QPointF(0, h * 0.66)]))
        p.drawPolygon(QPolygonF([QPointF(w * 0.7, 0), QPointF(w, 0), QPointF(w, h * 0.75), QPointF(w * 0.84, h)]))
        # Subtle flowing silk-wave ribbon matching VfdPanel.tsx SVG
        shift = math.sin(self._phase * 0.45) * 18.0 if active and not self._reduce_motion else 0.0
        ribbon_fill = QPainterPath()
        ribbon_fill.moveTo(-40.0 + shift, h * 0.617)
        ribbon_fill.cubicTo(w * 0.262 + shift, h * 0.30, w * 0.525 + shift, h * 0.867, w + 40.0 + shift, h * 0.433)
        ribbon_fill.lineTo(w + 40.0 + shift, h * 0.55)
        ribbon_fill.cubicTo(w * 0.525 + shift, h * 0.983, w * 0.262 + shift, h * 0.417, -40.0 + shift, h * 0.733)
        ribbon_fill.closeSubpath()
        p.setBrush(QColor(255, 255, 255, 11))
        p.drawPath(ribbon_fill)
        ribbon_stroke = QPainterPath()
        ribbon_stroke.moveTo(-40.0 + shift, h * 0.667)
        ribbon_stroke.cubicTo(w * 0.30 + shift, h * 0.40, w * 0.60 + shift, h * 0.90, w + 40.0 + shift, h * 0.533)
        p.setBrush(Qt.NoBrush)
        p.setPen(QPen(QColor(255, 255, 255, 26), 1.0))
        p.drawPath(ribbon_stroke)
        p.restore()

        pad = 18.0

        # Top row: USB 5.1CH PLAYBACK + pipeline readout + right tabular digits
        p.setFont(_mono_font(7.5, bold=False))
        p.setPen(QColor("#9aa3ae"))
        p.drawText(QRectF(pad, 14, 240, 14), Qt.AlignVCenter | Qt.AlignLeft, "USB 5.1CH PLAYBACK")

        p.setFont(_mono_font(12.5, bold=True))
        p.setPen(main_col if active else QColor("#9aa3ae"))
        p.drawText(
            QRectF(pad, 28, w - 240, 22),
            Qt.AlignVCenter | Qt.AlignLeft,
            self._pipeline if active else "STANDBY",
        )

        # Queue status label centered/right of status row
        p.setFont(_mono_font(8.0, bold=False))
        p.setPen(QColor("#9aa3ae"))
        p.drawText(
            QRectF(pad, 52, w - 210, 14),
            Qt.AlignVCenter | Qt.AlignLeft,
            self._queue_label if active else "READY FOR QUEUE",
        )

        # Framed big tabular percentage readout box on top-right
        box_w, box_h = 114.0, 40.0
        box_rect = QRectF(w - pad - box_w, 16.0, box_w, box_h)
        p.setBrush(QColor("#101319") if active else QColor("#040507"))
        p.setPen(QPen(QColor("#7e8898") if active else QColor("#181c24"), 1.0))
        p.drawRoundedRect(box_rect, 2.0, 2.0)

        p.setFont(_mono_font(20.0, bold=False))
        p.setPen(QColor("#ffffff") if active else QColor("#9aa3ae"))
        pct_str = f"{self._smooth_pct:04.1f}%" if active else "0.0%"
        p.drawText(box_rect.adjusted(0, 0, -8, 0), Qt.AlignVCenter | Qt.AlignRight, pct_str)

        p.setFont(_mono_font(8.0, bold=False))
        p.setPen(QColor("#e8eef5") if active else QColor("#7e8898"))
        spd_txt = (
            "SPD 4.8x" if (active and "NVENC" in self._pipeline.upper())
            else ("SPD 1.4x" if (active and is_cpu) else ("SPD 3.2x" if active else "SPD --"))
        )
        p.drawText(QRectF(w - pad - box_w, 59, box_w, 14), Qt.AlignVCenter | Qt.AlignRight, spd_txt)

        # 6 channel phosphor lamps (L C R LS LFE RS)
        channels = ("L", "C", "R", "LS", "LFE", "RS")
        lamp_w, lamp_h, gap = 36.0, 20.0, 7.0
        lamp_y = 74.0
        p.setFont(_mono_font(7.5, bold=True))
        for i, ch in enumerate(channels):
            lit = active and (
                i == self._tick_idx
                or i == (self._tick_idx + 1) % 6
                or (ch in ("L", "C", "R") and self._tick_idx % 2 == 0)
            )
            lr = QRectF(pad + i * (lamp_w + gap), lamp_y, lamp_w, lamp_h)
            if lit:
                p.setBrush(QColor("#161b24"))
                p.setPen(QPen(QColor("#ffffff"), 1.0))
                p.drawRoundedRect(lr, 1.5, 1.5)
                p.setPen(QColor("#ffffff"))
            else:
                p.setBrush(QColor("#07080b"))
                p.setPen(QPen(QColor("#1c212b"), 1.0))
                p.drawRoundedRect(lr, 1.5, 1.5)
                p.setPen(QColor("#525b67"))
            p.drawText(lr, Qt.AlignCenter, ch)

        # Hairline divider above visualizer
        viz_top = 104.0
        viz_h = 56.0
        p.setPen(QPen(QColor(255, 255, 255, 22), 1.0))
        p.drawLine(QPointF(pad, viz_top - 4), QPointF(w - pad, viz_top - 4))

        # Horizontal faint grid lines inside visualizer
        usable_w = w - pad * 2.0
        p.setPen(QPen(QColor(255, 255, 255, 14), 1.0))
        for g in (1, 2, 3):
            gy = viz_top + (viz_h / 4.0) * g
            p.drawLine(QPointF(pad, gy), QPointF(w - pad, gy))

        if self._viz_mode == "spectrum":
            # 32-band segmented LED spectrum with peak-hold caps
            segs = 10
            gx = 3.0
            bw = (usable_w - gx * 31.0) / 32.0
            sy_gap = 1.6
            sh = (viz_h - sy_gap * (segs - 1)) / segs
            p.setPen(Qt.NoPen)
            for i in range(32):
                val = self._bands[i] if active else 0.0
                pk = self._peaks[i] if active else 0.0
                lit_n = int(round(val * segs))
                pk_idx = min(segs - 1, int(pk * segs)) if active else -1
                bx = pad + i * (bw + gx)
                for s in range(segs):
                    by = viz_top + viz_h - (s + 1) * sh - s * sy_gap
                    if s == pk_idx and pk_idx > 0:
                        c = QColor(main_col)
                        c.setAlpha(245)
                    elif s < lit_n:
                        c = QColor(main_col if s >= 7 else mid_col)
                        c.setAlpha(225 if s >= 7 else (175 if s >= 4 else 115))
                    else:
                        c = QColor(255, 255, 255, 12)
                    p.setBrush(c)
                    p.drawRect(QRectF(bx, by, max(1.5, bw), max(1.5, sh)))
        else:
            # Dual-trace phosphor oscilloscope waveform
            mid_y = viz_top + viz_h * 0.5
            max_amp = viz_h * 0.44
            samples = 120
            # Center zero axis
            c_axis = QColor(main_col)
            c_axis.setAlpha(35)
            p.setPen(QPen(c_axis, 1.0))
            p.drawLine(QPointF(pad, mid_y), QPointF(w - pad, mid_y))

            def _eval(u: float, secondary: bool = False) -> float:
                if not active:
                    return 0.0
                env = math.sin(u * math.pi) ** 0.72
                amp_scale = self._gain * (0.85 if self._band_focus == "all" else 1.05)
                if secondary:
                    v = (
                        0.46 * math.sin(u * math.pi * 2.8 - self._phase * 1.9 + 0.7)
                        + 0.36 * math.sin(u * math.pi * 6.4 + self._phase * 3.1 - 0.5)
                        + 0.20 * math.cos(u * math.pi * 15.0 - self._phase * 6.5)
                    ) * 0.48 * env * amp_scale
                else:
                    v = (
                        0.62 * math.sin(u * math.pi * 3.4 - self._phase * 2.5)
                        + 0.52 * math.sin(u * math.pi * 8.2 + self._phase * 4.4)
                        + 0.24 * math.sin(u * math.pi * 19.5 - self._phase * 8.6)
                    ) * 0.56 * env * amp_scale
                return max(-0.96, min(0.96, v))

            # Secondary echo trace
            sec_path = QPainterPath()
            for i in range(samples + 1):
                u = i / samples
                x = pad + u * usable_w
                y = mid_y + _eval(u, True) * max_amp
                sec_path.moveTo(x, y) if i == 0 else sec_path.lineTo(x, y)
            c_sec = QColor(mid_col)
            c_sec.setAlpha(105 if active else 38)
            p.setBrush(Qt.NoBrush)
            p.setPen(QPen(c_sec, 1.15))
            p.drawPath(sec_path)

            # Primary phosphor fill + bright trace
            pri_path = QPainterPath()
            fill_path = QPainterPath()
            fill_path.moveTo(pad, mid_y)
            for i in range(samples + 1):
                u = i / samples
                x = pad + u * usable_w
                y = mid_y + _eval(u, False) * max_amp
                pri_path.moveTo(x, y) if i == 0 else pri_path.lineTo(x, y)
                fill_path.lineTo(x, y)
            fill_path.lineTo(pad + usable_w, mid_y)
            fill_path.closeSubpath()

            if active:
                f_grad = QLinearGradient(0, viz_top, 0, viz_top + viz_h)
                fc = QColor(main_col)
                fc.setAlpha(42)
                f_grad.setColorAt(0.0, fc)
                f_grad.setColorAt(0.5, QColor(0, 0, 0, 0))
                f_grad.setColorAt(1.0, fc)
                p.setBrush(f_grad)
                p.setPen(Qt.NoPen)
                p.drawPath(fill_path)

            c_pri = QColor(main_col)
            c_pri.setAlpha(245 if active else 70)
            p.setBrush(Qt.NoBrush)
            p.setPen(QPen(c_pri, 1.8 if active else 1.1))
            p.drawPath(pri_path)

        # Bottom 32-block LED progress strip
        segs = 32
        seg_gap = 3.0
        bar_y = h - 18.0
        bar_h = 6.0
        seg_w = (usable_w - (segs - 1) * seg_gap) / segs
        lit = int(round((self._smooth_pct / 100.0) * segs)) if active else 0
        p.setPen(Qt.NoPen)
        for i in range(segs):
            sr = QRectF(pad + i * (seg_w + seg_gap), bar_y, seg_w, bar_h)
            if i < lit:
                c = QColor(main_col)
                c.setAlpha(235 if i < segs - 4 else 195)
            else:
                c = QColor(255, 255, 255, 22)
            p.setBrush(c)
            p.drawRoundedRect(sr, 1.0, 1.0)


class VfdPanelWidget(QFrame):
    """Outer Obsidian VFD card matching VfdPanel.tsx (header controls + glass cavity)."""

    clicked = Signal()

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self.setObjectName("Card")
        self._palette = palette
        self._viz_mode = "waveform"
        self._animate = True

        root = QVBoxLayout(self)
        root.setContentsMargins(16, 12, 16, 14)
        root.setSpacing(10)

        # Header strip matching VfdPanel.tsx lines 1015-1075
        hdr = QHBoxLayout()
        hdr.setSpacing(8)
        self._meta_lbl = QLabel("●  HT-IV300 DISPLAY  ·  1920×1080  ·  AC-3 5.1")
        self._meta_lbl.setObjectName("MonoLabel")
        hdr.addWidget(self._meta_lbl, 1)

        self._spec_btn = QPushButton("Spectrum")
        self._spec_btn.setObjectName("ChipBtn")
        self._spec_btn.setCursor(Qt.PointingHandCursor)
        self._spec_btn.clicked.connect(lambda: self._set_mode("spectrum"))
        hdr.addWidget(self._spec_btn)

        self._wave_btn = QPushButton("Wave")
        self._wave_btn.setObjectName("ChipBtn")
        self._wave_btn.setProperty("active", "true")
        self._wave_btn.setCursor(Qt.PointingHandCursor)
        self._wave_btn.clicked.connect(lambda: self._set_mode("waveform"))
        hdr.addWidget(self._wave_btn)

        self._anim_btn = QPushButton("Pause Display")
        self._anim_btn.setObjectName("SecondaryBtn")
        self._anim_btn.setCursor(Qt.PointingHandCursor)
        self._anim_btn.clicked.connect(self._toggle_animate)
        hdr.addWidget(self._anim_btn)
        root.addLayout(hdr)

        div = QFrame()
        div.setObjectName("SectionDivider")
        root.addWidget(div)

        self._canvas = _VfdCanvas(palette, self)
        self._canvas.clicked.connect(self.clicked.emit)
        self._canvas.peak_db_changed.connect(self._on_peak_db)
        root.addWidget(self._canvas)

        # Compact visualizer EQ/gain/peak-hold strip matching VfdPanel.tsx lines 1256-1344
        eq_row = QHBoxLayout()
        eq_row.setSpacing(6)
        self._band_mode_lbl = QLabel("WAVEFORM · FULL REACTIVE")
        self._band_mode_lbl.setObjectName("MonoLabel")
        eq_row.addWidget(self._band_mode_lbl, 1)

        self._band_btns: List[Tuple[str, QPushButton]] = []
        for key, label in (("all", "All"), ("sub", "Sub"), ("mid", "Mid"), ("high", "High")):
            b = QPushButton(label)
            b.setObjectName("ChipBtn")
            b.setProperty("active", "true" if key == "all" else "false")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(lambda _=False, k=key: self._set_band(k))
            eq_row.addWidget(b)
            self._band_btns.append((key, b))

        self._gain_steps = (0.7, 1.0, 1.35)
        self._gain_idx = 1
        self._gain_btn = QPushButton("1.0×")
        self._gain_btn.setObjectName("ChipBtn")
        self._gain_btn.setCursor(Qt.PointingHandCursor)
        self._gain_btn.clicked.connect(self._cycle_gain)
        eq_row.addWidget(self._gain_btn)

        self._hold_steps = ("decay", "latch", "off")
        self._hold_labels = {"decay": "Hold: Decay", "latch": "Hold: Latch", "off": "Hold: Off"}
        self._hold_idx = 0
        self._hold_btn = QPushButton("Hold: Decay")
        self._hold_btn.setObjectName("ChipBtn")
        self._hold_btn.setCursor(Qt.PointingHandCursor)
        self._hold_btn.clicked.connect(self._cycle_hold)
        eq_row.addWidget(self._hold_btn)

        self._reset_pk_btn = QPushButton("Reset")
        self._reset_pk_btn.setObjectName("ChipBtn")
        self._reset_pk_btn.setCursor(Qt.PointingHandCursor)
        self._reset_pk_btn.clicked.connect(self._canvas.reset_peaks)
        eq_row.addWidget(self._reset_pk_btn)

        self._peak_lbl = QLabel("PK -1.8 dB · 48 KHZ")
        self._peak_lbl.setObjectName("MonoValue")
        eq_row.addWidget(self._peak_lbl)
        root.addLayout(eq_row)

        # Spectrum frequency axis labels (1:1 to VfdPanel.tsx FREQ_LABELS)
        self._freq_row_w = QWidget()
        freq_lay = QHBoxLayout(self._freq_row_w)
        freq_lay.setContentsMargins(6, 0, 6, 0)
        freq_lay.setSpacing(0)
        for i, hz in enumerate(("32", "125", "500", "2K", "8K", "16K", "HZ")):
            lbl = QLabel(hz)
            lbl.setObjectName("MonoLabel")
            lbl.setAlignment(Qt.AlignLeft if i == 0 else (Qt.AlignRight if i == 6 else Qt.AlignHCenter))
            freq_lay.addWidget(lbl, 1)
        self._freq_row_w.setVisible(False)
        root.addWidget(self._freq_row_w)

        # Custom per-band reactivity sliders (1:1 to VfdPanel.tsx BAND_SLIDERS)
        band_box = QFrame()
        band_box.setObjectName("MetricCard")
        bl = QHBoxLayout(band_box)
        bl.setContentsMargins(12, 8, 12, 8)
        bl.setSpacing(14)
        self._band_sliders: Dict[str, Tuple[QSlider, QLabel]] = {}
        for key, title, freq, default_pct in (
            ("sub", "SUB", "32–250 HZ", 41),
            ("mid", "MID", "250–4 KHZ", 37),
            ("high", "HIGH", "4–16 KHZ", 21),
        ):
            col = QVBoxLayout()
            col.setSpacing(3)
            hdr_s = QHBoxLayout()
            tl = QLabel(f"{title}  {freq}")
            tl.setObjectName("MonoLabel")
            vl = QLabel(f"{default_pct}%")
            vl.setObjectName("MonoValue")
            hdr_s.addWidget(tl, 1)
            hdr_s.addWidget(vl)
            col.addLayout(hdr_s)
            sl = QSlider(Qt.Horizontal)
            sl.setRange(0, 100)
            sl.setValue(default_pct)
            sl.valueChanged.connect(lambda _v: self._on_band_slider_changed())
            col.addWidget(sl)
            bl.addLayout(col, 1)
            self._band_sliders[key] = (sl, vl)
        root.addWidget(band_box)

        self._band_focus = "all"
        self._is_running = False

    def _on_band_slider_changed(self) -> None:
        g_sub = (self._band_sliders["sub"][0].value() / 100.0) * 1.5
        g_mid = (self._band_sliders["mid"][0].value() / 100.0) * 1.5
        g_high = (self._band_sliders["high"][0].value() / 100.0) * 1.5
        for key in ("sub", "mid", "high"):
            sl, lbl = self._band_sliders[key]
            lbl.setText(f"{sl.value()}%")
        self._canvas.set_band_gains(g_sub, g_mid, g_high)

    def _update_band_caption(self) -> None:
        ranges = {"all": "FULL", "sub": "32–250 HZ", "mid": "250–4 KHZ", "high": "4–16 KHZ"}
        rng = ranges.get(self._band_focus, "FULL")
        if self._viz_mode == "spectrum":
            self._band_mode_lbl.setText(f"AUDIO SPECTRUM · {rng}")
        else:
            self._band_mode_lbl.setText(f"WAVEFORM · {rng} REACTIVE")

    def _set_mode(self, mode: str) -> None:
        self._viz_mode = mode
        self._canvas.set_viz_mode(mode)
        self._freq_row_w.setVisible(mode == "spectrum")
        for btn, key in ((self._spec_btn, "spectrum"), (self._wave_btn, "waveform")):
            btn.setProperty("active", "true" if key == mode else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        self._update_band_caption()

    def _set_band(self, band: str) -> None:
        self._band_focus = band
        self._canvas.set_band_focus(band)
        weights = _VfdCanvas._BAND_WEIGHTS.get(band, (0.62, 0.56, 0.32))
        for key, w_val in zip(("sub", "mid", "high"), weights):
            sl, lbl = self._band_sliders[key]
            pct = max(0, min(100, int(round((w_val / 1.5) * 100.0))))
            sl.blockSignals(True)
            sl.setValue(pct)
            sl.blockSignals(False)
            lbl.setText(f"{pct}%")
        for key, btn in self._band_btns:
            btn.setProperty("active", "true" if key == band else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        self._update_band_caption()

    def _cycle_gain(self) -> None:
        self._gain_idx = (self._gain_idx + 1) % len(self._gain_steps)
        g = self._gain_steps[self._gain_idx]
        self._gain_btn.setText(f"{g:.2g}×" if g != 1.0 else "1.0×")
        self._canvas.set_gain(g)

    def _cycle_hold(self) -> None:
        self._hold_idx = (self._hold_idx + 1) % len(self._hold_steps)
        m = self._hold_steps[self._hold_idx]
        self._hold_btn.setText(self._hold_labels[m])
        self._hold_btn.setProperty("active", "true" if m == "latch" else "false")
        self._hold_btn.style().unpolish(self._hold_btn)
        self._hold_btn.style().polish(self._hold_btn)
        self._reset_pk_btn.setEnabled(m != "off")
        self._canvas.set_peak_hold_mode(m)

    def _on_peak_db(self, text: str) -> None:
        tail = "48 KHZ" if (self._is_running or self._animate) else "IDLE"
        self._peak_lbl.setText(f"{text} · {tail}")

    def _toggle_animate(self) -> None:
        self._animate = not self._animate
        self._canvas.set_animate(self._animate)
        self._anim_btn.setText("Pause Display" if self._animate else "Animate Display")

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self._canvas.set_palette_data(palette)

    def set_reduce_motion(self, reduce_motion: bool) -> None:
        self._canvas.set_reduce_motion(reduce_motion)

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
        self._is_running = running
        dot = "●" if (running or self._animate) else "○"
        self._meta_lbl.setText(f"{dot}  HT-IV300 DISPLAY  ·  {resolution}  ·  {audio_summary}")
        self._canvas.update_state(
            pipeline=pipeline,
            resolution=resolution,
            audio_summary=audio_summary,
            running=running,
            pct=pct,
            queue_label=status_text,
        )


class XmbBarWidget(QWidget):
    """6-tab rounded pill navigation bar matching src/App.tsx Desktop Studio 1:1."""

    tab_changed = Signal(object)

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._tabs = StudioTab.ordered()
        self._active_idx = 0
        self._hover_idx = -1
        self._slide_pos = 0.0
        self._queue_count = 0
        self._reduce_motion = False

        self.setFixedHeight(44)
        self.setMouseTracking(True)
        self.setCursor(Qt.PointingHandCursor)

        self._anim = QPropertyAnimation(self, b"slidePos", self)
        self._anim.setDuration(220)
        self._anim.setEasingCurve(QEasingCurve.OutQuart)

    def get_slide_pos(self) -> float:
        return self._slide_pos

    def set_slide_pos(self, val: float) -> None:
        self._slide_pos = float(val)
        self.update()

    slidePos = Property(float, get_slide_pos, set_slide_pos)

    def set_queue_count(self, count: int) -> None:
        if self._queue_count != count:
            self._queue_count = count
            self.update()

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
        idx = max(0, min(len(self._tabs) - 1, int(event.position().x() // self._slot_width())))
        if idx != self._hover_idx:
            self._hover_idx = idx
            self.update()

    def leaveEvent(self, _event) -> None:
        if self._hover_idx != -1:
            self._hover_idx = -1
            self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            idx = max(0, min(len(self._tabs) - 1, int(event.position().x() // self._slot_width())))
            if idx != self._active_idx:
                self.set_active_tab(self._tabs[idx], emit=True)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        slot_w = self._slot_width()

        # Bottom hairline border matching preview tablist border-b border-white/10
        p.setPen(QPen(QColor(15, 23, 42, 26) if self._palette.is_light else QColor(255, 255, 255, 26), 1.0))
        p.drawLine(QPointF(0, h - 0.5), QPointF(w, h - 0.5))

        pill_h = h - 10.0
        # Gliding solid white active pill matching layoutId="xmb-active-tab"
        gx = self._slide_pos * slot_w + 3.0
        pill_rect = QRectF(gx, 2.0, slot_w - 6.0, pill_h)
        p.setBrush(QColor(self._palette.accent))
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(pill_rect, 11.0, 11.0)

        for i, tab in enumerate(self._tabs):
            sx = i * slot_w
            active = i == self._active_idx
            hovered = i == self._hover_idx
            if hovered and not active:
                p.setBrush(QColor(15, 23, 42, 12) if self._palette.is_light else QColor(255, 255, 255, 16))
                p.setPen(Qt.NoPen)
                p.drawRoundedRect(QRectF(sx + 3.0, 2.0, slot_w - 6.0, pill_h), 11.0, 11.0)

            fg = (
                QColor(self._palette.accent_text)
                if active
                else QColor(self._palette.text_primary if hovered else self._palette.text_secondary)
            )
            f = QFont(self.font())
            f.setPointSizeF(9.5)
            f.setBold(active)
            p.setFont(f)
            fm = p.fontMetrics()
            label = tab.title()
            text_w = fm.horizontalAdvance(label)
            badge_str = str(self._queue_count) if (tab == StudioTab.QUEUE and self._queue_count > 0) else ""
            badge_w = (fm.horizontalAdvance(badge_str) + 12.0) if badge_str else 0.0
            total_w = 18.0 + 6.0 + text_w + (6.0 + badge_w if badge_str else 0.0)
            start_x = sx + (slot_w - total_w) * 0.5
            cy = 2.0 + pill_h * 0.5

            _draw_mono_icon(p, tab.value, QRectF(start_x, cy - 8.5, 17.0, 17.0), fg, stroke=1.8 if active else 1.5)
            p.setPen(fg)
            p.drawText(QRectF(start_x + 22.0, 2.0, text_w + 4.0, pill_h), Qt.AlignVCenter | Qt.AlignLeft, label)

            if badge_str:
                br = QRectF(start_x + 22.0 + text_w + 6.0, cy - 8.5, badge_w, 17.0)
                if active:
                    b_bg = QColor(4, 5, 7, 32) if not self._palette.is_light else QColor(255, 255, 255, 45)
                else:
                    b_bg = QColor(15, 23, 42, 22) if self._palette.is_light else QColor(255, 255, 255, 32)
                p.setBrush(b_bg)
                p.setPen(Qt.NoPen)
                p.drawRoundedRect(br, 4.0, 4.0)
                p.setFont(_mono_font(7.5, bold=True))
                p.setPen(fg)
                p.drawText(br, Qt.AlignCenter, badge_str)


class _SurroundCanvas(QWidget):
    """5.1 Speaker room diagram + 6 segmented LED level meters matching SurroundMeterPanel.tsx."""

    _CHANNELS: Tuple[Tuple[str, str, float, float], ...] = (
        ("L", "Front Left", 0.20, 0.26),
        ("C", "Center", 0.50, 0.14),
        ("R", "Front Right", 0.80, 0.26),
        ("LFE", "Subwoofer", 0.50, 0.50),
        ("Ls", "Surr Left", 0.16, 0.78),
        ("Rs", "Surr Right", 0.84, 0.78),
    )
    _SWEEP_ORDER = ("L", "C", "R", "Rs", "Ls", "LFE")

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._settings: Optional[ConversionSettings] = None
        self._scene = "cinema"
        self._bypass_dsp = False
        self._running = True
        self._t = 0.0
        self._levels: Dict[str, float] = {c[0]: 0.0 for c in self._CHANNELS}
        self._peaks: Dict[str, float] = {c[0]: 0.0 for c in self._CHANNELS}
        self._muted: Dict[str, bool] = {c[0]: False for c in self._CHANNELS}
        self._solo: Optional[str] = None
        self.setFixedHeight(186)
        self.setCursor(Qt.PointingHandCursor)

        self._timer = QTimer(self)
        self._timer.setInterval(40)
        self._timer.timeout.connect(self._tick)
        self._timer.start()

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_config(self, settings: ConversionSettings) -> None:
        self._settings = settings
        self.update()

    def set_scene(self, scene: str) -> None:
        self._scene = scene
        self.update()

    def set_bypass(self, bypass: bool) -> None:
        self._bypass_dsp = bypass
        self.update()

    def set_running(self, running: bool) -> None:
        self._running = running
        if running:
            self._timer.start()
        else:
            self._timer.stop()
        self.update()

    def set_mixer(self, muted: Dict[str, bool], solo: Optional[str]) -> None:
        self._muted = dict(muted)
        self._solo = solo
        self.update()

    def _is_audible(self, ch: str) -> bool:
        if self._solo is not None:
            return self._solo == ch
        return not self._muted.get(ch, False)

    def _compute_level(self, ch: str, t: float) -> float:
        if not self._running:
            return 0.0
        s = self._scene
        l_w = 0.24 + 0.20 * abs(math.sin(t * 2.9 + 0.2)) if s == "dialogue" else (0.48 + 0.34 * abs(math.sin(t * 4.4)) if s == "music" else 0.42 + 0.40 * abs(math.sin(t * 3.1 + 0.4)))
        r_w = 0.22 + 0.20 * abs(math.sin(t * 2.9 + 0.5)) if s == "dialogue" else (0.46 + 0.36 * abs(math.sin(t * 4.4 + 0.6)) if s == "music" else 0.40 + 0.42 * abs(math.sin(t * 3.1 + 0.95)))
        c_v = 0.54 + 0.34 * abs(math.sin(t * 4.1)) if s == "dialogue" else (0.30 + 0.26 * abs(math.sin(t * 3.7)) if s == "music" else 0.38 + 0.34 * abs(math.sin(t * 2.6)))
        sub = 0.14 + 0.14 * (abs(math.sin(t * 1.4)) ** 3) if s == "dialogue" else (0.34 + 0.54 * (abs(math.sin(t * 2.2)) ** 4) if s == "music" else 0.24 + 0.64 * (abs(math.sin(t * 1.35)) ** 3))
        sl = 0.08 + 0.10 * abs(math.sin(t * 1.9 + 1.1)) if s == "dialogue" else (0.28 + 0.32 * abs(math.sin(t * 2.7 + 1.4)) if s == "music" else 0.24 + 0.44 * abs(math.sin(t * 2.1 + 1.8)))
        sr = 0.08 + 0.10 * abs(math.sin(t * 1.9 + 2.0)) if s == "dialogue" else (0.27 + 0.33 * abs(math.sin(t * 2.7 + 2.5)) if s == "music" else 0.24 + 0.44 * abs(math.sin(t * 2.1 + 2.9)))

        if s == "sweep":
            step = int(t * 1.15) % len(self._SWEEP_ORDER)
            active_ch = self._SWEEP_ORDER[step]
            env = math.sin(((t * 1.15) % 1.0) * math.pi)
            return max(0.06, 0.9 * env) if ch == active_ch else 0.015

        if self._bypass_dsp:
            return l_w if ch == "L" else (r_w if ch == "R" else 0.01)

        cfg = self._settings
        upmix = cfg.upmix_mode if cfg else UpmixMode.OFF
        if upmix == UpmixMode.CINEMA_51:
            raw = {"L": 0.9 * l_w, "R": 0.9 * r_w, "C": 0.5 * (l_w + r_w), "LFE": 0.35 * (l_w + r_w) * (0.65 + 0.65 * sub), "Ls": abs(0.55 * l_w - 0.4 * r_w) + 0.28 * sl, "Rs": abs(0.55 * r_w - 0.4 * l_w) + 0.28 * sr}[ch]
        elif upmix == UpmixMode.AMBIENT_WIDE:
            raw = {"L": 0.86 * l_w, "R": 0.86 * r_w, "C": 0.42 * c_v + 0.12 * (l_w + r_w), "LFE": 0.84 * sub, "Ls": 0.42 * l_w + 0.54 * sl, "Rs": 0.42 * r_w + 0.54 * sr}[ch]
        else:
            raw = {"L": l_w, "R": r_w, "C": c_v, "LFE": sub * 0.9, "Ls": sl * 0.85, "Rs": sr * 0.85}[ch]

        if cfg:
            if ch == "C" and cfg.dialogue_boost != DialogueBoost.OFF:
                raw *= 1.45 if cfg.dialogue_boost == DialogueBoost.HIGH else 1.24
            if ch == "LFE" and cfg.bass_boost:
                raw *= 1.32
            if cfg.night_mode:
                raw = 0.28 + raw * 0.62
        return max(0.0, min(1.0, raw))

    def _tick(self) -> None:
        self._t += 0.04
        for ch, *_ in self._CHANNELS:
            target = self._compute_level(ch, self._t)
            cur = self._levels[ch]
            nxt = cur + (target - cur) * (0.45 if target > cur else 0.18)
            self._levels[ch] = nxt
            if nxt >= self._peaks[ch]:
                self._peaks[ch] = nxt
            else:
                self._peaks[ch] = max(nxt, self._peaks[ch] - 0.014)
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        accent = QColor(self._palette.accent)
        border = QColor(15, 23, 42, 30) if self._palette.is_light else QColor(255, 255, 255, 28)

        # Left room speaker ring diagram
        diag_w = min(190.0, w * 0.28)
        dr = QRectF(0.5, 4.0, diag_w, h - 8.0)
        p.setBrush(QColor("#eef2f7") if self._palette.is_light else QColor("#04060a"))
        p.setPen(QPen(border, 1.0))
        p.drawRoundedRect(dr, 10.0, 10.0)

        cx, cy = dr.center().x(), dr.center().y() - 2.0
        p.setPen(QPen(QColor(255, 255, 255, 26) if not self._palette.is_light else QColor(15, 23, 42, 26), 1.0, Qt.DashLine))
        p.setBrush(Qt.NoBrush)
        p.drawEllipse(QPointF(cx, cy), min(dr.width(), dr.height()) * 0.34, min(dr.width(), dr.height()) * 0.34)

        p.setFont(_mono_font(7.0, bold=True))
        for ch, _, rx, ry in self._CHANNELS:
            audible = self._is_audible(ch)
            lv = self._levels[ch] if audible else 0.0
            px = dr.left() + dr.width() * rx
            py = dr.top() + (dr.height() - 16.0) * ry
            glow_r = 10.0 + lv * 10.0
            rad = QRadialGradient(QPointF(px, py), glow_r)
            gc = QColor(accent)
            gc.setAlpha(int((18 + lv * 120) if audible else 0))
            rad.setColorAt(0.0, gc)
            rad.setColorAt(1.0, QColor(0, 0, 0, 0))
            p.setBrush(rad)
            p.setPen(Qt.NoPen)
            p.drawEllipse(QPointF(px, py), glow_r, glow_r)

            node_r = 12.0 if ch == "LFE" else 11.0
            fill = QColor(accent) if (audible and lv > 0.45) else (QColor("#e2e8f0") if self._palette.is_light else QColor("#0d121b"))
            p.setBrush(fill)
            is_solo = self._solo == ch
            p.setPen(QPen(accent if (is_solo or (audible and lv > 0.2)) else border, 1.8 if is_solo else 1.1))
            p.drawEllipse(QPointF(px, py), node_r, node_r)
            p.setPen(
                QColor(self._palette.accent_text) if (audible and lv > 0.45)
                else QColor(self._palette.text_secondary if audible else self._palette.text_muted)
            )
            p.drawText(QRectF(px - node_r, py - node_r, node_r * 2, node_r * 2), Qt.AlignCenter, ch)

        p.setFont(_mono_font(6.5, bold=False))
        p.setPen(QColor(self._palette.text_muted))
        upmix_lbl = (
            f"SOLO: {self._solo}"
            if self._solo
            else ("NATIVE" if (not self._settings or self._settings.upmix_mode == UpmixMode.OFF) else self._settings.upmix_mode.label().upper())
        )
        p.drawText(QRectF(dr.left(), dr.bottom() - 18.0, dr.width(), 14.0), Qt.AlignCenter, upmix_lbl)

        # Right 6-channel 18-segment LED meters + dBFS scale axis
        mx = diag_w + 18.0
        mw = max(80.0, w - mx - 4.0)
        row_h = (h - 32.0) / 6.0
        segs = 18
        seg_gap = 3.0
        lbl_w = 34.0
        db_w = 50.0
        bar_x = mx + lbl_w
        bar_w = max(40.0, mw - lbl_w - db_w - 8.0)
        seg_w = (bar_w - (segs - 1) * seg_gap) / segs

        for i, (ch, _, _, _) in enumerate(self._CHANNELS):
            audible = self._is_audible(ch)
            ry = 8.0 + i * row_h
            lv = self._levels[ch] if audible else 0.0
            pk = self._peaks[ch] if audible else 0.0
            lit_n = int(round(lv * segs))
            pk_idx = min(segs - 1, int(pk * segs)) if pk > 0.04 else -1

            p.setFont(_mono_font(8.0, bold=True))
            p.setPen(QColor(self._palette.text_primary if audible else self._palette.text_muted))
            p.drawText(QRectF(mx, ry, lbl_w - 4.0, row_h), Qt.AlignVCenter | Qt.AlignLeft, ch)

            p.setPen(Qt.NoPen)
            bh = min(10.0, row_h - 10.0)
            by = ry + (row_h - bh) * 0.5
            for s in range(segs):
                sr = QRectF(bar_x + s * (seg_w + seg_gap), by, max(1.5, seg_w), bh)
                if s == pk_idx and audible:
                    c = QColor("#ffffff") if not self._palette.is_light else QColor("#0b1018")
                elif s < lit_n and audible:
                    c = QColor("#ef4444" if s >= 16 else ("#ffb000" if s >= 13 else self._palette.accent))
                    c.setAlpha(235 if s >= 10 else 190)
                else:
                    c = QColor(15, 23, 42, 22) if self._palette.is_light else QColor(255, 255, 255, 18)
                p.setBrush(c)
                p.drawRoundedRect(sr, 1.5, 1.5)

            db_txt = "MUTE" if not audible else ("-∞ dB" if lv <= 0.015 else f"{max(-48.0, 20.0 * math.log10(min(1.0, lv))):+.1f}")
            p.setFont(_mono_font(7.5, bold=False))
            p.setPen(QColor(self._palette.text_muted))
            p.drawText(QRectF(bar_x + bar_w + 6.0, ry, db_w, row_h), Qt.AlignVCenter | Qt.AlignRight, db_txt)

        # dBFS scale rail matching SurroundMeterPanel.tsx DB_TICKS
        axis_y = h - 20.0
        p.setFont(_mono_font(6.5, bold=False))
        p.setPen(QColor(self._palette.text_muted))
        for frac, tick_lbl in ((0.0, "-48"), (0.25, "-24"), (0.50, "-12"), (0.75, "-6"), (1.0, "0 dB")):
            tx = bar_x + frac * bar_w
            p.drawText(QRectF(tx - 16.0, axis_y, 32.0, 14.0), Qt.AlignCenter, tick_lbl)


class SurroundMeterWidget(QFrame):
    """6-channel surround meter card matching SurroundMeterPanel.tsx 1:1."""

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self.setObjectName("SubCard")
        self._palette = palette
        self._settings: Optional[ConversionSettings] = None
        self._bypass = False
        self._running = True
        self._scene = "cinema"
        self._muted: Dict[str, bool] = {c: False for c in ("L", "C", "R", "LFE", "Ls", "Rs")}
        self._solo: Optional[str] = None

        root = QVBoxLayout(self)
        root.setContentsMargins(16, 14, 16, 14)
        root.setSpacing(10)

        hdr = QHBoxLayout()
        hdr.setSpacing(6)
        titles = QVBoxLayout()
        titles.setSpacing(1)
        t_row = QHBoxLayout()
        t_row.setSpacing(8)
        t = QLabel("5.1 Surround Output Meter")
        t.setObjectName("CardTitle")
        t_row.addWidget(t)
        self._fmt_badge = QLabel("5.1 · 448k")
        self._fmt_badge.setObjectName("ModeBadge")
        t_row.addWidget(self._fmt_badge)
        t_row.addStretch(1)
        titles.addLayout(t_row)

        self._sub = QLabel("Simulated preview of active DSP routing · Use M/S buttons below to mute or solo")
        self._sub.setObjectName("FieldHint")
        titles.addWidget(self._sub)
        hdr.addLayout(titles, 1)

        self._scene_btns: Dict[str, QPushButton] = {}
        for key, label in (("cinema", "Cinema"), ("dialogue", "Dialogue"), ("music", "Music"), ("sweep", "Ch. Sweep")):
            b = QPushButton(label)
            b.setObjectName("ChipBtn")
            b.setProperty("active", "true" if key == "cinema" else "false")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(lambda _=False, k=key: self._set_scene(k))
            hdr.addWidget(b)
            self._scene_btns[key] = b

        self._ab_btn = QPushButton("B · DSP")
        self._ab_btn.setObjectName("ChipBtn")
        self._ab_btn.setProperty("active", "true")
        self._ab_btn.setCursor(Qt.PointingHandCursor)
        self._ab_btn.clicked.connect(self._toggle_bypass)
        hdr.addWidget(self._ab_btn)

        self._pause_btn = QPushButton("Pause")
        self._pause_btn.setObjectName("SecondaryBtn")
        self._pause_btn.setCursor(Qt.PointingHandCursor)
        self._pause_btn.clicked.connect(self._toggle_running)
        hdr.addWidget(self._pause_btn)

        self._unmute_btn = QPushButton("Unmute")
        self._unmute_btn.setObjectName("SecondaryBtn")
        self._unmute_btn.setCursor(Qt.PointingHandCursor)
        self._unmute_btn.setVisible(False)
        self._unmute_btn.clicked.connect(self._reset_mixer)
        hdr.addWidget(self._unmute_btn)
        root.addLayout(hdr)

        self._canvas = _SurroundCanvas(palette, self)
        root.addWidget(self._canvas)

        # Per-channel Mute / Solo mixer strip
        mix_row = QHBoxLayout()
        mix_row.setSpacing(6)
        mix_lbl = QLabel("MIXER:")
        mix_lbl.setObjectName("MonoLabel")
        mix_row.addWidget(mix_lbl)
        self._ch_mute_btns: Dict[str, QPushButton] = {}
        self._ch_solo_btns: Dict[str, QPushButton] = {}
        for ch in ("L", "C", "R", "LFE", "Ls", "Rs"):
            mb = QPushButton(ch)
            mb.setObjectName("ChipBtn")
            mb.setProperty("active", "false")
            mb.setCursor(Qt.PointingHandCursor)
            mb.setToolTip(f"Mute/unmute {ch}")
            mb.clicked.connect(lambda _=False, c=ch: self._toggle_mute(c))
            mix_row.addWidget(mb)
            self._ch_mute_btns[ch] = mb

            sb = QPushButton("S")
            sb.setObjectName("ChipBtn")
            sb.setProperty("active", "false")
            sb.setFixedWidth(22)
            sb.setCursor(Qt.PointingHandCursor)
            sb.setToolTip(f"Solo {ch}")
            sb.clicked.connect(lambda _=False, c=ch: self._toggle_solo(c))
            mix_row.addWidget(sb)
            self._ch_solo_btns[ch] = sb
        mix_row.addStretch(1)
        root.addLayout(mix_row)

        # Active DSP chain strip matching SurroundMeterPanel.tsx lines 834-847
        dsp_row = QHBoxLayout()
        dsp_row.setSpacing(6)
        dsp_lbl = QLabel("DSP CHAIN:")
        dsp_lbl.setObjectName("MonoLabel")
        dsp_row.addWidget(dsp_lbl)
        self._dsp_chips_lbl = QLabel("Discrete 5.1")
        self._dsp_chips_lbl.setObjectName("MonoValue")
        self._dsp_chips_lbl.setWordWrap(True)
        dsp_row.addWidget(self._dsp_chips_lbl, 1)
        root.addLayout(dsp_row)

    def _set_scene(self, scene: str) -> None:
        self._scene = scene
        self._canvas.set_scene(scene)
        for k, btn in self._scene_btns.items():
            btn.setProperty("active", "true" if k == scene else "false")
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        self._sub.setText(f"{'A · Raw Stereo Bypass' if self._bypass else 'B · Active DSP'} · {scene.capitalize()} scene")

    def _toggle_bypass(self) -> None:
        self._bypass = not self._bypass
        self._canvas.set_bypass(self._bypass)
        self._ab_btn.setText("A · RAW" if self._bypass else "B · DSP")
        self._ab_btn.setProperty("active", "false" if self._bypass else "true")
        self._ab_btn.style().unpolish(self._ab_btn)
        self._ab_btn.style().polish(self._ab_btn)
        self._refresh_dsp_chips()

    def _toggle_running(self) -> None:
        self._running = not self._running
        self._canvas.set_running(self._running)
        self._pause_btn.setText("Pause" if self._running else "Resume")

    def _sync_mixer_buttons(self) -> None:
        any_active = self._solo is not None or any(self._muted.values())
        self._unmute_btn.setVisible(any_active)
        for ch, mb in self._ch_mute_btns.items():
            is_m = self._muted[ch] or (self._solo is not None and self._solo != ch)
            mb.setText(f"{ch}×" if is_m else ch)
            mb.setProperty("active", "false")
            mb.style().unpolish(mb)
            mb.style().polish(mb)
        for ch, sb in self._ch_solo_btns.items():
            sb.setProperty("active", "true" if self._solo == ch else "false")
            sb.style().unpolish(sb)
            sb.style().polish(sb)
        self._canvas.set_mixer(self._muted, self._solo)

    def _toggle_mute(self, ch: str) -> None:
        if self._solo == ch:
            self._solo = None
        else:
            self._muted[ch] = not self._muted[ch]
        self._sync_mixer_buttons()

    def _toggle_solo(self, ch: str) -> None:
        self._solo = None if self._solo == ch else ch
        self._sync_mixer_buttons()

    def _reset_mixer(self) -> None:
        self._solo = None
        self._muted = {c: False for c in self._muted}
        self._sync_mixer_buttons()

    def _refresh_dsp_chips(self) -> None:
        cfg = self._settings
        if not cfg:
            return
        if cfg.audio_mode == AudioMode.KEEP_ORIGINAL:
            self._fmt_badge.setText("Copy · Original")
        elif cfg.downmix_stereo:
            self._fmt_badge.setText(f"2.0 · {cfg.audio_bitrate.kbps_str(cfg.audio_format)}")
        else:
            self._fmt_badge.setText(f"5.1 · {cfg.audio_bitrate.kbps_str(cfg.audio_format)}")

        if self._bypass:
            self._dsp_chips_lbl.setText("Passthrough · No DSP")
            return
        chips: List[str] = []
        if cfg.upmix_mode == UpmixMode.CINEMA_51:
            chips.append("pan=5.1 matrix")
        elif cfg.upmix_mode == UpmixMode.AMBIENT_WIDE:
            chips.append("surround 120–220 Hz")
        if cfg.dialogue_boost != DialogueBoost.OFF:
            chips.append(f"C {cfg.dialogue_boost.label()}")
        if cfg.bass_boost:
            chips.append("LFE +3.5 dB")
        if cfg.night_mode:
            chips.append("Night DRC")
        if cfg.audio_delay_ms:
            chips.append(f"Delay {cfg.audio_delay_ms:+d} ms")
        if chips:
            chips.append("Limiter -0.4 dB")
        else:
            chips.append("Discrete 5.1")
        self._dsp_chips_lbl.setText("  ·  ".join(chips))

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self._canvas.set_palette_data(palette)

    def set_config(self, settings: ConversionSettings) -> None:
        self._settings = settings
        self._canvas.set_config(settings)
        self._refresh_dsp_chips()


class SubtitlePreviewWidget(QWidget):
    """16:9 1080p burn-in preview frame matching SubtitleValidatorPanel.tsx."""

    def __init__(self, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._palette = palette
        self._cue_text = "We used to look up at the sky\nand wonder at our place in the stars."
        self._meta = "1080p BURN-IN SAFE FRAME · CUE #1 · 0.00s"
        self.setFixedHeight(148)

    def set_palette_data(self, palette: ThemePalette) -> None:
        self._palette = palette
        self.update()

    def set_preview(self, cue_text: str, meta: str) -> None:
        self._cue_text = cue_text.strip() or "(No subtitle cue loaded)"
        self._meta = meta
        self.update()

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        r = QRectF(0.75, 0.75, w - 1.5, h - 1.5)

        grad = QLinearGradient(0, 0, 0, h)
        grad.setColorAt(0.0, QColor("#0d121a"))
        grad.setColorAt(0.55, QColor("#06080d"))
        grad.setColorAt(1.0, QColor("#020305"))
        p.setBrush(grad)
        p.setPen(QPen(QColor(255, 255, 255, 34), 1.0))
        p.drawRoundedRect(r, 12.0, 12.0)

        # Safe-title dashed border
        safe = r.adjusted(20.0, 14.0, -20.0, -14.0)
        p.setPen(QPen(QColor(255, 255, 255, 26), 1.0, Qt.DashLine))
        p.setBrush(Qt.NoBrush)
        p.drawRoundedRect(safe, 6.0, 6.0)

        # Meta caption top-left
        p.setFont(_mono_font(7.5, bold=False))
        p.setPen(QColor("#9aa3ae"))
        p.drawText(QRectF(26.0, 18.0, w - 52.0, 16.0), Qt.AlignVCenter | Qt.AlignLeft, self._meta)

        # Subtle dark backdrop pill behind cue text
        sub_f = QFont(self.font())
        sub_f.setPointSizeF(11.5)
        sub_f.setBold(True)
        p.setFont(sub_f)
        text_rect = QRectF(36.0, h - 66.0, w - 72.0, 48.0)
        p.setPen(QColor("#000000"))
        p.drawText(text_rect.translated(1.2, 1.4), Qt.AlignHCenter | Qt.AlignBottom | Qt.TextWordWrap, self._cue_text)
        p.setPen(QColor("#ffffff"))
        p.drawText(text_rect, Qt.AlignHCenter | Qt.AlignBottom | Qt.TextWordWrap, self._cue_text)


class SegmentedControl(QWidget):
    """Rounded segmented pill bar matching SegmentedChoice in the web preview."""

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
        self._anim.setDuration(200)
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
        idx = max(0, min(len(self._options) - 1, int((event.position().x() - 3.0) // self._slot_w())))
        if idx != self._hover:
            self._hover = idx
            self.update()

    def leaveEvent(self, _event) -> None:
        if self._hover != -1:
            self._hover = -1
            self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.LeftButton:
            idx = max(0, min(len(self._options) - 1, int((event.position().x() - 3.0) // self._slot_w())))
            if idx != self._idx:
                self.set_value(self._options[idx][0], emit=True)

    def paintEvent(self, _event) -> None:
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = float(self.width()), float(self.height())
        bg_rect = QRectF(0.5, 0.5, w - 1.0, h - 1.0)
        p.setBrush(QColor("#eef2f7") if self._palette.is_light else QColor("#04060a"))
        b_col = QColor(15, 23, 42, 26) if self._palette.is_light else QColor(255, 255, 255, 26)
        p.setPen(QPen(b_col, 1.0))
        p.drawRoundedRect(bg_rect, 10.0, 10.0)

        slot_w = self._slot_w()
        pill_rect = QRectF(3.0 + self._slide * slot_w, 3.0, slot_w, h - 6.0)
        p.setBrush(QColor(self._palette.accent))
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(pill_rect, 7.0, 7.0)

        f = QFont(self.font())
        f.setPointSizeF(8.6)
        for i, (_, label) in enumerate(self._options):
            active = i == self._idx
            f.setBold(active)
            p.setFont(f)
            p.setPen(
                QColor(self._palette.accent_text)
                if active
                else QColor(self._palette.text_primary if i == self._hover else self._palette.text_secondary)
            )
            p.drawText(QRectF(3.0 + i * slot_w, 0.0, slot_w, h), Qt.AlignCenter, label)


class ToggleSwitch(QWidget):
    """Smoothly animated pill toggle switch."""

    toggled = Signal(bool)

    def __init__(self, checked: bool, palette: ThemePalette, parent: Optional[QWidget] = None) -> None:
        super().__init__(parent)
        self._checked = checked
        self._palette = palette
        self._pos = 1.0 if checked else 0.0
        self._reduce_motion = False

        self.setFixedSize(40, 22)
        self.setCursor(Qt.PointingHandCursor)

        self._anim = QPropertyAnimation(self, b"thumbPos", self)
        self._anim.setDuration(180)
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
        accent = QColor(self._palette.accent)
        off_bg = QColor(15, 23, 42, 34) if self._palette.is_light else QColor(255, 255, 255, 34)
        bg = QColor(
            int(off_bg.red() + (accent.red() - off_bg.red()) * self._pos),
            int(off_bg.green() + (accent.green() - off_bg.green()) * self._pos),
            int(off_bg.blue() + (accent.blue() - off_bg.blue()) * self._pos),
            int(off_bg.alpha() + (255 - off_bg.alpha()) * self._pos),
        )
        p.setBrush(bg)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(QRectF(0.5, 0.5, w - 1.0, h - 1.0), h / 2.0, h / 2.0)

        thumb_d = h - 6.0
        tx = 3.0 + self._pos * (w - thumb_d - 6.0)
        p.setBrush(QColor(self._palette.accent_text) if self._pos > 0.5 else QColor(self._palette.text_primary))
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
        track = QColor(15, 23, 42, 24) if self._palette.is_light else QColor(255, 255, 255, 24)
        p.setBrush(track)
        p.setPen(Qt.NoPen)
        p.drawRoundedRect(QRectF(0, 0, self.width(), self.height()), r, r)
        if self._value > 0.2:
            fw = max(self.height(), self.width() * (self._value / 100.0))
            p.setBrush(QColor(self._color_hex))
            p.drawRoundedRect(QRectF(0, 0, min(self.width(), fw), self.height()), r, r)


class QueueItemCard(QFrame):
    """Single queue row styled 1:1 with BatchQueueTable.tsx including FAT32 tag & inline actions."""

    clicked = Signal(int)
    context_requested = Signal(int, object)
    inspect_requested = Signal(int)
    retry_requested = Signal(int)
    remove_requested = Signal(int)

    def __init__(
        self,
        index: int,
        item: QueueItem,
        selected: bool,
        meta_text: str,
        palette: ThemePalette,
        est_bytes: int = 0,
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
        bg = palette.control_hover if (active or selected) else ("#f8fafc" if palette.is_light else "#090d14")
        self.setStyleSheet(
            f"QFrame {{ background-color: {bg}; border: 1px solid {border}; border-radius: 12px; }}"
        )

        outer = QVBoxLayout(self)
        outer.setContentsMargins(14, 10, 14, 10)
        outer.setSpacing(6)

        top = QHBoxLayout()
        top.setSpacing(8)

        left = QVBoxLayout()
        left.setSpacing(2)
        self._name_lbl = QLabel(item.file_name)
        self._name_lbl.setStyleSheet(
            f"border: none; background: transparent; font-size: 12px; font-weight: 600; color: {palette.text_primary};"
        )
        fat32_suffix = "  ·  >4GB FAT32" if exceeds_fat32_limit(est_bytes) else ""
        self._meta_lbl = QLabel(meta_text + fat32_suffix)
        meta_col = palette.warning if exceeds_fat32_limit(est_bytes) else palette.text_muted
        self._meta_lbl.setStyleSheet(
            f"border: none; background: transparent; font-family: 'SF Mono','JetBrains Mono','Cascadia Mono','Consolas',monospace; font-size: 10px; color: {meta_col};"
        )
        left.addWidget(self._name_lbl)
        left.addWidget(self._meta_lbl)
        top.addLayout(left, 1)

        status_col = palette.success if done else (palette.danger if err else (palette.accent if active else palette.text_muted))
        self._st_lbl = QLabel(item.status_label())
        self._st_lbl.setStyleSheet(
            f"border: none; background: transparent; font-family: 'SF Mono','JetBrains Mono','Cascadia Mono','Consolas',monospace; font-size: 10px; font-weight: 700; color: {status_col};"
        )
        top.addWidget(self._st_lbl, 0, Qt.AlignRight | Qt.AlignVCenter)

        # Inline per-row actions matching BatchQueueTable.tsx
        insp_btn = QPushButton("Cmd")
        insp_btn.setObjectName("ChipBtn")
        insp_btn.setCursor(Qt.PointingHandCursor)
        insp_btn.setToolTip("Inspect FFmpeg command & FAT32 estimate")
        insp_btn.clicked.connect(lambda: self.inspect_requested.emit(self._index))
        top.addWidget(insp_btn)

        if item.is_failed_or_stopped or done:
            retry_btn = QPushButton("Retry")
            retry_btn.setObjectName("ChipBtn")
            retry_btn.setCursor(Qt.PointingHandCursor)
            retry_btn.setToolTip("Re-queue item")
            retry_btn.clicked.connect(lambda: self.retry_requested.emit(self._index))
            top.addWidget(retry_btn)

        rem_btn = QPushButton("×")
        rem_btn.setObjectName("ChipBtn")
        rem_btn.setFixedWidth(24)
        rem_btn.setCursor(Qt.PointingHandCursor)
        rem_btn.setToolTip("Remove from queue")
        rem_btn.clicked.connect(lambda: self.remove_requested.emit(self._index))
        top.addWidget(rem_btn)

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
