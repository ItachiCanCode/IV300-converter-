package com.iv300.converter.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.Choreographer
import android.view.View
import com.iv300.converter.model.PerformancePreset
import com.iv300.converter.model.UiAnimationTier
import com.iv300.converter.model.VfdUiState
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * Zero-jitter HT-IV300 front-panel VFD display.
 * Fixes conversion flicker/tweaking completely:
 *  - Monotonic continuous phase with strictly integer harmonics (zero wrap-around jumps)
 *  - Exponential low-pass smoothing on both progress % and 28-segment VU level
 *  - Clean 5-row vertical layout (116dp) so subLabel never overlaps channel boxes or SPD
 *  - Freezes Choreographer cleanly on PerformancePreset.LOW or when offscreen
 */
class VfdPanelView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs), Choreographer.FrameCallback {

    private var state = VfdUiState()
    private var displayProgressPct = 0f
    private var smoothedVuFill = 2f
    private var vuPhase = 0f
    private var lastFrameNanos = 0L
    private var lastDrawNanos = 0L
    private var vsyncRunning = false
    private val channelLabels = arrayOf("L", "C", "R", "LS", "LFE", "RS")
    private val channelGlow = FloatArray(6) { i -> if (i < 2) 0.45f else 0.45f }
    private var animTier = UiAnimationTier.FULL_120HZ
    private var perfPreset = PerformancePreset.HIGH

    private val density = resources.displayMetrics.density
    private fun dp(v: Float) = v * density

    private val cavityBg = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(1f)
        color = Color.argb(66, 255, 255, 255)
    }
    private val topSheenPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(1f)
    }
    private val smallMono = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.MONOSPACE
        textSize = dp(9.2f)
        color = Color.rgb(154, 163, 174)
    }
    private val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
        textSize = dp(16.5f)
        color = Color.WHITE
        textAlign = Paint.Align.CENTER
    }
    private val subPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.MONOSPACE
        textSize = dp(9.2f)
        color = Color.rgb(154, 163, 174)
        textAlign = Paint.Align.CENTER
    }
    private val pctPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.create(Typeface.MONOSPACE, Typeface.NORMAL)
        textSize = dp(19f)
        color = Color.WHITE
        textAlign = Paint.Align.RIGHT
    }
    private val spdPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.MONOSPACE
        textSize = dp(9.2f)
        color = Color.rgb(154, 163, 174)
        textAlign = Paint.Align.RIGHT
    }
    private val chBoxPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val chTextPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = Typeface.MONOSPACE
        textSize = dp(8.2f)
        textAlign = Paint.Align.CENTER
    }
    private val vuPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ledPaint = Paint(Paint.ANTI_ALIAS_FLAG)

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return
        cavityBg.shader = LinearGradient(
            0f, 0f, 0f, h.toFloat(),
            intArrayOf(Color.argb(245, 7, 10, 16), Color.argb(248, 2, 3, 5)),
            null,
            Shader.TileMode.CLAMP
        )
        topSheenPaint.shader = LinearGradient(
            0f, 0f, w.toFloat(), 0f,
            intArrayOf(Color.argb(30, 232, 238, 245), Color.argb(165, 255, 255, 255), Color.argb(30, 232, 238, 245)),
            floatArrayOf(0f, 0.5f, 1f),
            Shader.TileMode.CLAMP
        )
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        startVsync()
    }

    override fun onDetachedFromWindow() {
        stopVsync()
        super.onDetachedFromWindow()
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (visibility == VISIBLE && windowVisibility == VISIBLE) startVsync() else stopVsync()
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == VISIBLE && this.visibility == VISIBLE) startVsync() else stopVsync()
    }

    private fun startVsync() {
        if (perfPreset == PerformancePreset.LOW) {
            stopVsync()
            return
        }
        if (!vsyncRunning && isAttachedToWindow && visibility == VISIBLE && windowVisibility == VISIBLE) {
            vsyncRunning = true
            lastFrameNanos = 0L
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    private fun stopVsync() {
        if (vsyncRunning) {
            vsyncRunning = false
            Choreographer.getInstance().removeFrameCallback(this)
        }
    }

    fun setAnimationTier(tier: UiAnimationTier) {
        animTier = tier
    }

    fun setPerformancePreset(preset: PerformancePreset) {
        perfPreset = preset
        if (preset == PerformancePreset.LOW) {
            stopVsync()
            displayProgressPct = state.progressPct
            smoothedVuFill = if (state.isRunning) {
                ((state.progressPct / 100f) * 28f).coerceIn(2f, 28f)
            } else if (state.statusLabel == "COMPLETE") 28f else 2f
            invalidate()
        } else {
            startVsync()
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!vsyncRunning) return
        val minIntervalNanos = when (perfPreset) {
            PerformancePreset.LOW -> {
                stopVsync()
                return
            }
            PerformancePreset.MEDIUM -> 29_000_000L // ~30Hz (avoids vsync drop)
            PerformancePreset.HIGH -> if (state.isRunning) 14_000_000L else 29_000_000L
            PerformancePreset.EXTREME -> if (state.isRunning && animTier == UiAnimationTier.FULL_120HZ) 0L else 14_000_000L
        }
        if (lastDrawNanos == 0L || (frameTimeNanos - lastDrawNanos) >= minIntervalNanos) {
            if (lastFrameNanos != 0L) {
                val dt = min(0.05f, (frameTimeNanos - lastFrameNanos) / 1_000_000_000f)
                val rate = if (state.isRunning) 2.4f else 1.1f
                // Strictly periodic integer-harmonic phase -> zero wrap discontinuity ever!
                vuPhase += dt * rate
                if (vuPhase > (200f * PI.toFloat())) vuPhase -= (200f * PI.toFloat())

                val diff = state.progressPct - displayProgressPct
                displayProgressPct = if (abs(diff) < 0.04f) {
                    state.progressPct
                } else {
                    displayProgressPct + diff * min(1f, dt * 11f)
                }

                val targetVu = if (state.isRunning) {
                    val wave = 0.5f + 0.35f * sin(vuPhase) + 0.15f * cos(vuPhase * 2f)
                    ((displayProgressPct / 100f) * 19f + 4f + wave * 5f).coerceIn(3f, 28f)
                } else if (state.statusLabel == "COMPLETE") {
                    28f
                } else {
                    1.8f + 1.1f * (0.5f + 0.5f * sin(vuPhase))
                }
                smoothedVuFill += (targetVu - smoothedVuFill) * min(1f, dt * 9f)

                val litCount = if (state.activeChannels <= 2) 2 else 6
                val chTick = ((frameTimeNanos / 333_000_000L) % 6L).toInt()
                for (i in 0 until 6) {
                    val allowed = i < litCount
                    val target = when {
                        !allowed -> 0f
                        state.isRunning && (i == chTick || i == (chTick + 1) % 6 || (i <= 2 && chTick % 2 == 0)) -> 1f
                        state.isRunning -> 0.42f
                        else -> 0.45f
                    }
                    channelGlow[i] += (target - channelGlow[i]) * min(1f, dt * 10f)
                }
            }
            lastFrameNanos = frameTimeNanos
            lastDrawNanos = frameTimeNanos
            invalidate()
        }
        Choreographer.getInstance().postFrameCallback(this)
    }

    fun setVfdState(next: VfdUiState) {
        state = next
        if (!next.isRunning && next.progressPct == 0f) {
            displayProgressPct = 0f
            smoothedVuFill = 2f
        } else if (perfPreset == PerformancePreset.LOW) {
            displayProgressPct = next.progressPct
            smoothedVuFill = if (next.isRunning) {
                ((next.progressPct / 100f) * 28f).coerceIn(2f, 28f)
            } else if (next.statusLabel == "COMPLETE") 28f else 2f
        }
        startVsync()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val h = dp(116f).toInt()
        setMeasuredDimension(w, h)
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        val pad = dp(10f)

        canvas.drawRect(0f, 0f, w, h, cavityBg)
        canvas.drawRect(0.5f, 0.5f, w - 0.5f, h - 0.5f, borderPaint)
        canvas.drawLine(0f, dp(1f), w, dp(1f), topSheenPaint)

        // Row 1: Standby/active LED + audio summary (left) + tabular percentage (right)
        val pulse = 0.5f + 0.5f * sin(vuPhase)
        ledPaint.color = if (state.isRunning) {
            Color.argb((180 + 75 * pulse).toInt(), 255, 255, 255)
        } else {
            Color.argb((95 + 55 * pulse).toInt(), 212, 220, 230)
        }
        canvas.drawCircle(pad + dp(3f), dp(14f), dp(2.4f), ledPaint)

        smallMono.textAlign = Paint.Align.LEFT
        smallMono.color = Color.rgb(212, 220, 230)
        canvas.drawText(state.audioSummary, pad + dp(10f), dp(17f), smallMono)

        smallMono.color = Color.rgb(126, 138, 152)
        canvas.drawText(state.pipelineLabel, pad, dp(29f), smallMono)

        val pctStr = String.format("%.1f%%", displayProgressPct.coerceIn(0f, 100f))
        canvas.drawText(pctStr, w - pad, dp(23f), pctPaint)
        canvas.drawText("SPD ${state.speedText}", w - pad, dp(35f), spdPaint)

        // Row 2: Centered Status + single-line truncated filename (completely clear of channel row)
        titlePaint.color = if (state.isRunning) Color.WHITE else Color.rgb(232, 238, 245)
        canvas.drawText(state.statusLabel, w * 0.5f, dp(53f), titlePaint)

        val maxSubChars = ((w - pad * 2f) / dp(5.8f)).toInt().coerceAtLeast(18)
        val subTrunc = if (state.subLabel.length > maxSubChars) {
            state.subLabel.take(maxSubChars - 1) + "…"
        } else state.subLabel
        canvas.drawText(subTrunc, w * 0.5f, dp(67f), subPaint)

        // Row 3: 5.1ch Channel Lamps with smooth phosphor decay (dedicated y=76..90dp row)
        var cx = pad
        val cy = dp(76f)
        val boxH = dp(14.5f)
        for (i in channelLabels.indices) {
            val ch = channelLabels[i]
            val boxW = if (ch.length == 3) dp(24f) else dp(18f)
            val glow = channelGlow[i].coerceIn(0f, 1f)
            chBoxPaint.style = Paint.Style.STROKE
            chBoxPaint.strokeWidth = dp(0.9f)
            chBoxPaint.color = Color.argb(
                (40 + (185 * glow)).toInt().coerceIn(0, 255),
                (154 + (84 * glow)).toInt().coerceIn(0, 255),
                (163 + (81 * glow)).toInt().coerceIn(0, 255),
                (174 + (78 * glow)).toInt().coerceIn(0, 255)
            )
            canvas.drawRect(cx, cy, cx + boxW, cy + boxH, chBoxPaint)
            chTextPaint.color = Color.rgb(
                (74 + (181 * glow)).toInt().coerceIn(0, 255),
                (82 + (173 * glow)).toInt().coerceIn(0, 255),
                (92 + (163 * glow)).toInt().coerceIn(0, 255)
            )
            canvas.drawText(ch, cx + boxW * 0.5f, cy + dp(10.2f), chTextPaint)
            cx += boxW + dp(3f)
        }

        // Row 4: 28-segment damped VFD VU meter (y=98..104dp)
        val segCount = 28
        val barTop = dp(98f)
        val barH = dp(5.5f)
        val totalBarW = w - pad * 2f
        val gap = dp(2.2f)
        val segW = (totalBarW - gap * (segCount - 1)) / segCount

        val litSegs = smoothedVuFill.toInt().coerceIn(0, segCount)
        for (i in 0 until segCount) {
            val sx = pad + i * (segW + gap)
            val activeSeg = i < litSegs
            vuPaint.color = when {
                !activeSeg -> Color.argb(42, 74, 82, 92)
                state.isRunning && i >= segCount - 4 -> Color.rgb(255, 176, 0)
                state.isRunning || state.statusLabel == "COMPLETE" -> Color.rgb(238, 244, 252)
                else -> Color.argb(122, 212, 220, 230)
            }
            canvas.drawRect(sx, barTop, sx + segW, barTop + barH, vuPaint)
        }
    }
}
