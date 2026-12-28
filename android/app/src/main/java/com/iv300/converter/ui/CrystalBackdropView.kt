package com.iv300.converter.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import android.provider.Settings
import android.util.AttributeSet
import android.view.Choreographer
import android.view.View
import com.iv300.converter.model.AppThemeMode
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.PerformancePreset
import com.iv300.converter.model.UiAnimationTier
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * GPU-accelerated universal animated ambient backdrop supporting all 4 themes:
 * - SONY (Default): Crystal Black facets + PS3 XMB flowing silk ribbons + 4-point sparkles
 * - APPLE: Vibrant multi-orb Aurora mesh behind exclusive Liquid Glass surfaces
 * - DARK: Low-glare deep nebula glow, or #000000 Pure OLED Black with subtle floating particles
 * - LIGHT: Soft sunlit daylight gradient wave mesh adapting to warmth & accent color
 *
 * Honors PerformancePreset FPS targets (LOW freezes backdrop statically; MEDIUM=30fps; HIGH=60fps; EXTREME=120Hz)
 * and runs a <20 FPS sustained (>3s) Frame-Drop Watchdog to auto-step down gracefully.
 */
class CrystalBackdropView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs), Choreographer.FrameCallback {

    var onFrameDropStepDown: ((PerformancePreset) -> Unit)? = null

    private val bgPaint = Paint().apply {
        color = Color.BLACK
        isDither = true
    }
    private val auraPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val orbPaint1 = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val orbPaint2 = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val orbPaint3 = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val facetPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG)
    private val facetEdgePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 1.15f
    }
    private val waveFillPrimary = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val waveFillSecondary = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val waveStrokePrimary = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val waveStrokeSecondary = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val waveStrokeTertiary = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val starGlowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val starPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private data class Facet(val path: Path, val r: Int, val g: Int, val b: Int, val alpha: Int, val shimmerPhase: Float)

    private val facets = ArrayList<Facet>()
    private val wavePath1 = Path()
    private val wavePath2 = Path()
    private val wavePath3 = Path()
    private val waveRibbonFill1 = Path()
    private val waveRibbonFill2 = Path()
    private val sparklePath = Path()

    private val density = resources.displayMetrics.density
    private var phase = 0f
    private var lastFrameNanos = 0L
    private var lastDrawNanos = 0L
    private var isChoreographerActive = false

    // Theme & performance state
    private var themeMode: AppThemeMode = AppThemeMode.APPLE
    private var performancePreset: PerformancePreset = PerformancePreset.HIGH
    private var animTier: UiAnimationTier = UiAnimationTier.FULL_120HZ
    private var sonyWaveIntensity: Int = 68
    private var sonyAccentIndex: Int = 0
    private var appleBlurRadius: Int = 20
    private var darkOledBlack: Boolean = false
    private var darkAccentIndex: Int = 0
    private var lightWarmth: Int = 30
    private var lightAccentIndex: Int = 0

    // Frame-Drop Watchdog (<20 FPS sustained >3s on HIGH/EXTREME)
    private var watchdogWindowStartNanos = 0L
    private var watchdogFrameCount = 0
    private var watchdogLowFpsAccumMs = 0L

    private val stars = Array(28) { idx ->
        floatArrayOf(
            ((idx * 37 + 7) % 98 + 1) / 100f,
            ((idx * 53 + 11) % 94 + 3) / 100f,
            1.9f + (idx % 5) * 0.85f,
            idx * 0.61f
        )
    }

    fun setAnimationTier(tier: UiAnimationTier) {
        animTier = tier
    }

    fun applyThemeAndPerformance(cfg: ConversionConfig) {
        val prevPreset = performancePreset
        themeMode = cfg.themeMode
        performancePreset = cfg.performancePreset
        animTier = cfg.uiAnimationTier
        sonyWaveIntensity = cfg.sonyWaveIntensity.coerceIn(10, 100)
        sonyAccentIndex = cfg.sonyAccentIndex
        appleBlurRadius = ((if (cfg.appleFrostedTint) 22 else 14) + ((cfg.appleGlassOpacity.coerceIn(10, 95) - 10) / 10)).coerceIn(8, 32)
        darkOledBlack = cfg.darkOledBlack
        darkAccentIndex = cfg.darkAccentIndex
        lightWarmth = cfg.lightWarmth.coerceIn(0, 100)
        lightAccentIndex = cfg.lightAccentIndex

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching {
                if (themeMode == AppThemeMode.APPLE && performancePreset != PerformancePreset.LOW) {
                    val scale = if (performancePreset == PerformancePreset.MEDIUM) 0.6f else 1.0f
                    val blurPx = (appleBlurRadius * density * scale).coerceIn(4f, 64f)
                    setRenderEffect(RenderEffect.createBlurEffect(blurPx, blurPx, Shader.TileMode.CLAMP))
                } else {
                    setRenderEffect(null)
                }
            }.onFailure {
                runCatching { setRenderEffect(null) }
            }
        }

        if (prevPreset != performancePreset) {
            resetWatchdog()
        }

        rebuildShaders(width, height)

        if (performancePreset == PerformancePreset.LOW || isSystemReducedMotion()) {
            stopVsync()
            invalidate()
        } else {
            startVsync()
            invalidate()
        }
    }

    private fun isSystemReducedMotion(): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                !ValueAnimator.areAnimatorsEnabled()
            } else {
                Settings.Global.getFloat(
                    context.contentResolver,
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f
                ) == 0f
            }
        } catch (_: Throwable) {
            false
        }
    }

    private fun resetWatchdog() {
        watchdogWindowStartNanos = 0L
        watchdogFrameCount = 0
        watchdogLowFpsAccumMs = 0L
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (performancePreset != PerformancePreset.LOW) startVsync()
    }

    override fun onDetachedFromWindow() {
        stopVsync()
        super.onDetachedFromWindow()
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (visibility == VISIBLE && windowVisibility == VISIBLE && performancePreset != PerformancePreset.LOW) {
            startVsync()
        } else {
            stopVsync()
        }
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == VISIBLE && this.visibility == VISIBLE && performancePreset != PerformancePreset.LOW) {
            startVsync()
        } else {
            stopVsync()
        }
    }

    private fun startVsync() {
        if (!isChoreographerActive && isAttachedToWindow && visibility == VISIBLE && performancePreset != PerformancePreset.LOW && !isSystemReducedMotion()) {
            isChoreographerActive = true
            lastFrameNanos = 0L
            lastDrawNanos = 0L
            resetWatchdog()
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    private fun stopVsync() {
        if (isChoreographerActive) {
            isChoreographerActive = false
            Choreographer.getInstance().removeFrameCallback(this)
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!isChoreographerActive) return
        if (performancePreset == PerformancePreset.LOW) {
            stopVsync()
            return
        }

        val minIntervalNanos = when (performancePreset) {
            PerformancePreset.LOW -> Long.MAX_VALUE
            PerformancePreset.MEDIUM -> 29_000_000L // ~30Hz (avoids skipping to 20Hz)
            PerformancePreset.HIGH -> 14_000_000L // ~60Hz (avoids skipping to 30Hz)
            PerformancePreset.EXTREME -> 0L // Full native 90/120/144Hz OLED
        }

        if (lastDrawNanos == 0L || (frameTimeNanos - lastDrawNanos) >= minIntervalNanos) {
            if (lastFrameNanos != 0L) {
                val dtSec = min(0.05f, (frameTimeNanos - lastFrameNanos) / 1_000_000_000f)
                phase = (phase + dtSec * 0.52f) % (2f * PI.toFloat())
            }
            lastFrameNanos = frameTimeNanos
            lastDrawNanos = frameTimeNanos
            invalidate()

            // Stability Watchdog: monitor sustained <20 FPS over >3s on HIGH / EXTREME
            if (performancePreset == PerformancePreset.HIGH || performancePreset == PerformancePreset.EXTREME) {
                if (watchdogWindowStartNanos == 0L) {
                    watchdogWindowStartNanos = frameTimeNanos
                    watchdogFrameCount = 0
                }
                watchdogFrameCount++
                val windowElapsedMs = (frameTimeNanos - watchdogWindowStartNanos) / 1_000_000L
                if (windowElapsedMs >= 1000L) {
                    val fps = (watchdogFrameCount * 1000.0) / windowElapsedMs.toDouble()
                    if (fps < 20.0) {
                        watchdogLowFpsAccumMs += windowElapsedMs
                        if (watchdogLowFpsAccumMs >= 3000L) {
                            val nextPreset = if (performancePreset == PerformancePreset.EXTREME) {
                                PerformancePreset.HIGH
                            } else {
                                PerformancePreset.MEDIUM
                            }
                            resetWatchdog()
                            post { onFrameDropStepDown?.invoke(nextPreset) }
                        }
                    } else {
                        watchdogLowFpsAccumMs = 0L
                    }
                    watchdogWindowStartNanos = frameTimeNanos
                    watchdogFrameCount = 0
                }
            }
        }
        Choreographer.getInstance().postFrameCallback(this)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        facets.clear()
        if (w <= 0 || h <= 0) return

        val wf = w.toFloat()
        val hf = h.toFloat()

        val defs = listOf(
            FacetSpec(floatArrayOf(0f, 0f, wf * 0.54f, 0f, wf * 0.22f, hf * 0.30f, 0f, hf * 0.21f), 14, 19, 30, 185, 0.0f),
            FacetSpec(floatArrayOf(wf * 0.54f, 0f, wf, 0f, wf, hf * 0.25f, wf * 0.70f, hf * 0.34f, wf * 0.22f, hf * 0.30f), 9, 12, 20, 200, 1.3f),
            FacetSpec(floatArrayOf(0f, hf * 0.21f, wf * 0.22f, hf * 0.30f, wf * 0.56f, hf * 0.58f, 0f, hf * 0.68f), 6, 8, 13, 212, 2.4f),
            FacetSpec(floatArrayOf(wf * 0.70f, hf * 0.34f, wf, hf * 0.25f, wf, hf * 0.72f, wf * 0.56f, hf * 0.58f), 14, 19, 31, 182, 3.6f),
            FacetSpec(floatArrayOf(0f, hf * 0.68f, wf * 0.56f, hf * 0.58f, wf, hf * 0.72f, wf, hf, 0f, hf), 4, 6, 10, 228, 4.7f)
        )
        for (spec in defs) {
            val p = Path()
            p.moveTo(spec.pts[0], spec.pts[1])
            var i = 2
            while (i < spec.pts.size) {
                p.lineTo(spec.pts[i], spec.pts[i + 1])
                i += 2
            }
            p.close()
            facets.add(Facet(p, spec.r, spec.g, spec.b, spec.alpha, spec.phase))
        }

        rebuildShaders(w, h)
    }

    private fun sonyAccentRgb(): Triple<Int, Int, Int> = when (sonyAccentIndex) {
        1 -> Triple(129, 140, 248) // Indigo Pulse
        2 -> Triple(245, 158, 11)  // Warm Amber
        else -> Triple(56, 189, 248) // Horizon Blue
    }

    private fun darkAccentRgb(): Triple<Int, Int, Int> = when (darkAccentIndex) {
        1 -> Triple(52, 211, 153)  // Emerald
        2 -> Triple(244, 63, 94)   // Crimson
        3 -> Triple(129, 140, 248) // Indigo
        else -> Triple(203, 213, 225) // Slate Silver
    }

    private fun lightAccentRgb(): Triple<Int, Int, Int> = when (lightAccentIndex) {
        1 -> Triple(249, 115, 22)  // Coral
        2 -> Triple(16, 185, 129)  // Sage
        3 -> Triple(71, 85, 105)   // Graphite
        else -> Triple(14, 165, 233) // Sky Blue
    }

    private fun rebuildShaders(w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        val wf = w.toFloat()
        val hf = h.toFloat()
        val waveScale = (sonyWaveIntensity / 100f).coerceIn(0.15f, 1f)

        when (themeMode) {
            AppThemeMode.SONY -> {
                bgPaint.shader = null
                bgPaint.color = Color.rgb(3, 5, 10)
                val (ar, ag, ab) = sonyAccentRgb()
                auraPaint.shader = RadialGradient(
                    wf * 0.5f, hf * 0.22f, wf * 0.95f,
                    intArrayOf(
                        Color.argb((42 * waveScale).toInt().coerceIn(10, 64), ar, ag, ab),
                        Color.argb((14 * waveScale).toInt().coerceIn(4, 24), 120, 145, 178),
                        Color.TRANSPARENT
                    ),
                    floatArrayOf(0f, 0.48f, 1f),
                    Shader.TileMode.CLAMP
                )
                waveStrokePrimary.strokeWidth = 1.75f * density
                waveStrokePrimary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(
                        Color.TRANSPARENT,
                        Color.argb((140 * waveScale).toInt().coerceIn(28, 170), ar, ag, ab),
                        Color.argb((185 * waveScale).toInt().coerceIn(38, 210), 255, 255, 255),
                        Color.argb((115 * waveScale).toInt().coerceIn(24, 145), ar, ag, ab),
                        Color.TRANSPARENT
                    ),
                    floatArrayOf(0f, 0.22f, 0.5f, 0.78f, 1f),
                    Shader.TileMode.CLAMP
                )
                waveFillPrimary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(Color.TRANSPARENT, Color.argb((38 * waveScale).toInt().coerceIn(8, 52), ar, ag, ab), Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
                waveStrokeSecondary.strokeWidth = 1.15f * density
                waveStrokeSecondary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(Color.TRANSPARENT, Color.argb((92 * waveScale).toInt().coerceIn(18, 120), 220, 234, 252), Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
                waveFillSecondary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(Color.TRANSPARENT, Color.argb((22 * waveScale).toInt().coerceIn(5, 32), ar, ag, ab), Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
                waveStrokeTertiary.strokeWidth = 0.85f * density
                waveStrokeTertiary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(Color.TRANSPARENT, Color.argb((64 * waveScale).toInt().coerceIn(12, 84), 255, 255, 255), Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
            }

            AppThemeMode.APPLE -> {
                bgPaint.shader = LinearGradient(
                    0f, 0f, wf, hf,
                    intArrayOf(Color.rgb(11, 18, 36), Color.rgb(18, 26, 52), Color.rgb(12, 19, 38)),
                    floatArrayOf(0f, 0.5f, 1f),
                    Shader.TileMode.CLAMP
                )
                orbPaint1.shader = RadialGradient(
                    0f, 0f, wf * 0.72f,
                    intArrayOf(Color.argb(135, 56, 189, 248), Color.argb(45, 99, 102, 241), Color.TRANSPARENT),
                    floatArrayOf(0f, 0.55f, 1f),
                    Shader.TileMode.CLAMP
                )
                orbPaint2.shader = RadialGradient(
                    0f, 0f, wf * 0.68f,
                    intArrayOf(Color.argb(128, 192, 132, 252), Color.argb(40, 244, 114, 182), Color.TRANSPARENT),
                    floatArrayOf(0f, 0.55f, 1f),
                    Shader.TileMode.CLAMP
                )
                orbPaint3.shader = RadialGradient(
                    0f, 0f, wf * 0.65f,
                    intArrayOf(Color.argb(108, 45, 212, 191), Color.argb(32, 56, 189, 248), Color.TRANSPARENT),
                    floatArrayOf(0f, 0.55f, 1f),
                    Shader.TileMode.CLAMP
                )
            }

            AppThemeMode.DARK -> {
                val (ar, ag, ab) = darkAccentRgb()
                bgPaint.shader = null
                bgPaint.color = if (darkOledBlack) Color.BLACK else Color.rgb(11, 13, 18)
                orbPaint1.shader = RadialGradient(
                    0f, 0f, wf * 0.78f,
                    intArrayOf(Color.argb(if (darkOledBlack) 16 else 44, ar, ag, ab), Color.TRANSPARENT),
                    floatArrayOf(0f, 1f),
                    Shader.TileMode.CLAMP
                )
                orbPaint2.shader = RadialGradient(
                    0f, 0f, wf * 0.70f,
                    intArrayOf(Color.argb(if (darkOledBlack) 10 else 32, 99, 102, 241), Color.TRANSPARENT),
                    floatArrayOf(0f, 1f),
                    Shader.TileMode.CLAMP
                )
            }

            AppThemeMode.LIGHT -> {
                val wFrac = lightWarmth / 100f
                val rBase = (244 + 8 * wFrac).toInt().coerceIn(0, 255)
                val gBase = (247 + 2 * wFrac).toInt().coerceIn(0, 255)
                val bBase = (252 - 14 * wFrac).toInt().coerceIn(0, 255)
                bgPaint.shader = LinearGradient(
                    0f, 0f, wf, hf,
                    intArrayOf(
                        Color.rgb(rBase, gBase, bBase),
                        Color.rgb((rBase - 4).coerceAtLeast(225), (gBase - 3).coerceAtLeast(225), (bBase - 2).coerceAtLeast(220))
                    ),
                    null,
                    Shader.TileMode.CLAMP
                )
                val (ar, ag, ab) = lightAccentRgb()
                orbPaint1.shader = RadialGradient(
                    0f, 0f, wf * 0.78f,
                    intArrayOf(Color.argb(46, ar, ag, ab), Color.TRANSPARENT),
                    floatArrayOf(0f, 1f),
                    Shader.TileMode.CLAMP
                )
                orbPaint2.shader = RadialGradient(
                    0f, 0f, wf * 0.72f,
                    intArrayOf(Color.argb(38, 251, 191, 36), Color.TRANSPARENT),
                    floatArrayOf(0f, 1f),
                    Shader.TileMode.CLAMP
                )
                waveStrokePrimary.strokeWidth = 1.4f * density
                waveStrokePrimary.shader = LinearGradient(
                    0f, 0f, wf, 0f,
                    intArrayOf(Color.TRANSPARENT, Color.argb(66, ar, ag, ab), Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
            }
        }
    }

    private class FacetSpec(
        val pts: FloatArray,
        val r: Int,
        val g: Int,
        val b: Int,
        val alpha: Int,
        val phase: Float
    )

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        canvas.drawRect(0f, 0f, w, h, bgPaint)

        when (themeMode) {
            AppThemeMode.SONY -> drawSonyBackdrop(canvas, w, h)
            AppThemeMode.APPLE -> drawAppleAuroraBackdrop(canvas, w, h)
            AppThemeMode.DARK -> drawDarkNebulaBackdrop(canvas, w, h)
            AppThemeMode.LIGHT -> drawLightDaylightBackdrop(canvas, w, h)
        }
    }

    private fun drawSonyBackdrop(canvas: Canvas, w: Float, h: Float) {
        for (f in facets) {
            val pulse = 0.5f + 0.5f * sin(phase + f.shimmerPhase)
            facetPaint.color = Color.argb(f.alpha, f.r, f.g, f.b)
            canvas.drawPath(f.path, facetPaint)
            facetEdgePaint.color = Color.argb((20 + 22 * pulse).toInt(), 232, 238, 245)
            canvas.drawPath(f.path, facetEdgePaint)
        }

        canvas.drawRect(0f, 0f, w, h, auraPaint)

        val midY = h * 0.34f
        val scale = (sonyWaveIntensity / 100f).coerceIn(0.2f, 1f)
        val amp1 = h * 0.036f * scale
        val amp2 = h * 0.024f * scale
        val amp3 = h * 0.018f * scale
        val ribbonOffset = 14f * density

        wavePath1.reset()
        wavePath2.reset()
        wavePath3.reset()
        waveRibbonFill1.reset()
        waveRibbonFill2.reset()

        val steps = when (performancePreset) {
            PerformancePreset.EXTREME -> 96
            PerformancePreset.HIGH -> 72
            PerformancePreset.MEDIUM -> 48
            PerformancePreset.LOW -> 32
        }
        for (i in 0..steps) {
            val t = i / steps.toFloat()
            val x = t * w
            val y1 = midY + sin(t * 4.1f + phase) * amp1 + cos(t * 2.0f - phase) * amp2 * 0.45f
            val y2 = midY + ribbonOffset + cos(t * 3.5f - phase) * amp2 + sin(t * 1.8f + phase) * amp3 * 0.35f
            val y3 = midY - ribbonOffset * 0.55f + sin(t * 2.9f + phase + 1.2f) * amp3
            if (i == 0) {
                wavePath1.moveTo(x, y1)
                waveRibbonFill1.moveTo(x, y1)
                wavePath2.moveTo(x, y2)
                waveRibbonFill2.moveTo(x, y2)
                wavePath3.moveTo(x, y3)
            } else {
                wavePath1.lineTo(x, y1)
                waveRibbonFill1.lineTo(x, y1)
                wavePath2.lineTo(x, y2)
                waveRibbonFill2.lineTo(x, y2)
                wavePath3.lineTo(x, y3)
            }
        }
        for (i in steps downTo 0) {
            val t = i / steps.toFloat()
            val x = t * w
            val y2 = midY + ribbonOffset + cos(t * 3.5f - phase) * amp2 + sin(t * 1.8f + phase) * amp3 * 0.35f
            val y3 = midY + ribbonOffset * 1.85f + sin(t * 2.6f - phase + 0.7f) * amp3
            waveRibbonFill1.lineTo(x, y2)
            waveRibbonFill2.lineTo(x, y3)
        }
        waveRibbonFill1.close()
        waveRibbonFill2.close()

        canvas.drawPath(waveRibbonFill2, waveFillSecondary)
        canvas.drawPath(waveRibbonFill1, waveFillPrimary)
        canvas.drawPath(wavePath3, waveStrokeTertiary)
        canvas.drawPath(wavePath2, waveStrokeSecondary)
        canvas.drawPath(wavePath1, waveStrokePrimary)

        val starLimit = when (performancePreset) {
            PerformancePreset.EXTREME -> stars.size
            PerformancePreset.HIGH -> 20
            PerformancePreset.MEDIUM -> 12
            PerformancePreset.LOW -> 6
        }
        for (idx in 0 until starLimit) {
            val s = stars[idx]
            val twinkle = 0.5f + 0.5f * sin(phase * 2f + s[3])
            val alpha = ((0.18f + 0.82f * twinkle) * 165f * scale).toInt().coerceIn(14, 175)
            val cx = s[0] * w
            val cy = s[1] * h * 0.78f
            val r = s[2] * density * (0.62f + 0.14f * twinkle)
            val inner = r * 0.21f

            starGlowPaint.color = Color.argb((alpha * 0.28f).toInt(), 255, 255, 255)
            canvas.drawCircle(cx, cy, r * 0.52f, starGlowPaint)

            starPaint.color = Color.argb(alpha, 244, 248, 255)
            sparklePath.reset()
            sparklePath.moveTo(cx, cy - r)
            sparklePath.lineTo(cx + inner, cy - inner)
            sparklePath.lineTo(cx + r, cy)
            sparklePath.lineTo(cx + inner, cy + inner)
            sparklePath.lineTo(cx, cy + r)
            sparklePath.lineTo(cx - inner, cy + inner)
            sparklePath.lineTo(cx - r, cy)
            sparklePath.lineTo(cx - inner, cy - inner)
            sparklePath.close()
            canvas.drawPath(sparklePath, starPaint)
        }
    }

    private fun drawAppleAuroraBackdrop(canvas: Canvas, w: Float, h: Float) {
        val ox1 = w * (0.24f + 0.12f * sin(phase))
        val oy1 = h * (0.22f + 0.08f * cos(phase))
        canvas.save()
        canvas.translate(ox1, oy1)
        canvas.drawCircle(0f, 0f, w * 0.72f, orbPaint1)
        canvas.restore()

        val ox2 = w * (0.78f + 0.10f * cos(phase))
        val oy2 = h * (0.48f + 0.10f * sin(phase))
        canvas.save()
        canvas.translate(ox2, oy2)
        canvas.drawCircle(0f, 0f, w * 0.68f, orbPaint2)
        canvas.restore()

        val ox3 = w * (0.42f + 0.14f * sin(phase + 2.1f))
        val oy3 = h * (0.80f + 0.07f * cos(phase + 1.4f))
        canvas.save()
        canvas.translate(ox3, oy3)
        canvas.drawCircle(0f, 0f, w * 0.65f, orbPaint3)
        canvas.restore()
    }

    private fun drawDarkNebulaBackdrop(canvas: Canvas, w: Float, h: Float) {
        if (!darkOledBlack) {
            val ox1 = w * (0.26f + 0.08f * sin(phase))
            val oy1 = h * (0.25f + 0.06f * cos(phase))
            canvas.save()
            canvas.translate(ox1, oy1)
            canvas.drawCircle(0f, 0f, w * 0.78f, orbPaint1)
            canvas.restore()

            val ox2 = w * (0.76f + 0.07f * cos(phase))
            val oy2 = h * (0.72f + 0.06f * sin(phase))
            canvas.save()
            canvas.translate(ox2, oy2)
            canvas.drawCircle(0f, 0f, w * 0.70f, orbPaint2)
            canvas.restore()
        } else {
            // Pure OLED Black (#000000) with minimal floating accent micro-particles
            val (ar, ag, ab) = darkAccentRgb()
            val count = if (performancePreset == PerformancePreset.LOW) 6 else 12
            for (idx in 0 until count) {
                val s = stars[idx]
                val cx = ((s[0] + 0.04f * sin(phase + s[3])) * w).coerceIn(0f, w)
                val cy = ((s[1] + 0.03f * cos(phase + s[3])) * h).coerceIn(0f, h)
                val twinkle = 0.4f + 0.6f * sin(phase + s[3])
                starPaint.color = Color.argb((45 + 65 * twinkle).toInt().coerceIn(25, 115), ar, ag, ab)
                canvas.drawCircle(cx, cy, (1.4f + (idx % 3) * 0.55f) * density, starPaint)
            }
        }
    }

    private fun drawLightDaylightBackdrop(canvas: Canvas, w: Float, h: Float) {
        val ox1 = w * (0.22f + 0.10f * sin(phase))
        val oy1 = h * (0.18f + 0.06f * cos(phase))
        canvas.save()
        canvas.translate(ox1, oy1)
        canvas.drawCircle(0f, 0f, w * 0.78f, orbPaint1)
        canvas.restore()

        val ox2 = w * (0.80f + 0.09f * cos(phase))
        val oy2 = h * (0.68f + 0.07f * sin(phase))
        canvas.save()
        canvas.translate(ox2, oy2)
        canvas.drawCircle(0f, 0f, w * 0.72f, orbPaint2)
        canvas.restore()

        val midY = h * 0.36f
        val amp = h * 0.025f
        wavePath1.reset()
        val steps = if (performancePreset == PerformancePreset.LOW) 28 else 56
        for (i in 0..steps) {
            val t = i / steps.toFloat()
            val x = t * w
            val y = midY + sin(t * 3.2f + phase) * amp
            if (i == 0) wavePath1.moveTo(x, y) else wavePath1.lineTo(x, y)
        }
        canvas.drawPath(wavePath1, waveStrokePrimary)
    }
}
