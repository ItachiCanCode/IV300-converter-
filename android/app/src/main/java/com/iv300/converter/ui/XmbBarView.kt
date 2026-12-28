package com.iv300.converter.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import com.iv300.converter.model.XmbTab
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min

/**
 * macOS Dock-style Finger-Glide & Hover Magnification + iOS 120Hz Spring PS3 XMB 4-Category Bar.
 * Gliding a finger or pointer across Video / Audio / Subtitles / Output magnifies the icon under
 * the finger up to 1.34x in a Gaussian bell curve, lifts it smoothly upward, and gently parts
 * neighboring icons — snapping with real damped spring physics on release.
 */
class XmbBarView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs), Choreographer.FrameCallback {

    var onTabSelected: ((XmbTab) -> Unit)? = null
    var onHoverIndexChanged: (() -> Unit)? = null

    private val tabCount = XmbTab.entries.size
    private var activeIndex = 0
    private var pointerActive = false
    private var pointerX = -1f
    private var lastHoveredIdx = -1
    private var lightMode = false

    fun setLightMode(light: Boolean) {
        if (lightMode == light) return
        lightMode = light
        linePaint.color = if (light) Color.argb(46, 15, 23, 42) else Color.argb(44, 255, 255, 255)
        auraFill.color = if (light) Color.argb(24, 15, 23, 42) else Color.argb(28, 255, 255, 255)
        auraStroke.color = if (light) Color.argb(128, 15, 23, 42) else Color.argb(145, 255, 255, 255)
        hoverPillPaint.color = if (light) Color.argb(42, 15, 23, 42) else Color.argb(38, 232, 240, 252)
        filamentPaint.color = if (light) Color.rgb(15, 23, 42) else Color.WHITE
        invalidate()
    }

    private val posSpring = Spring1D(0f, stiffness = 380f, dampingRatio = 0.86f)
    private val scaleSprings = Array(tabCount) { i ->
        Spring1D(if (i == 0) 1.12f else 0.94f, stiffness = 420f, dampingRatio = 0.84f)
    }
    private val liftSprings = Array(tabCount) { i ->
        Spring1D(if (i == 0) -2f else 0f, stiffness = 400f, dampingRatio = 0.85f)
    }
    private val shiftSprings = Array(tabCount) {
        Spring1D(0f, stiffness = 360f, dampingRatio = 0.88f)
    }
    private val iconRect = RectF()
    private val iconPath = Path()

    private var animRunning = false
    private var lastFrameNanos = 0L

    private val density = resources.displayMetrics.density
    private fun dp(v: Float) = v * density

    private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(44, 255, 255, 255)
        strokeWidth = dp(1f)
    }
    private val auraFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(28, 255, 255, 255)
    }
    private val auraStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(1.15f)
        color = Color.argb(145, 255, 255, 255)
    }
    private val hoverPillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(38, 232, 240, 252)
    }
    private val iconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val iconFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }
    private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        textAlign = Paint.Align.CENTER
        textSize = dp(10.5f)
        typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    }
    private val filamentPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
    }

    fun setActiveTab(tab: XmbTab, animate: Boolean = true) {
        val nextIdx = XmbTab.entries.indexOf(tab).coerceAtLeast(0)
        activeIndex = nextIdx
        posSpring.target = nextIdx.toFloat()
        updateSpringTargets()
        if (!animate || FluidTouchPhysics.isReducedMotion(this)) {
            posSpring.snap(nextIdx.toFloat())
            for (i in 0 until tabCount) {
                scaleSprings[i].snap(scaleSprings[i].target)
                liftSprings[i].snap(liftSprings[i].target)
                shiftSprings[i].snap(0f)
            }
            animRunning = false
            Choreographer.getInstance().removeFrameCallback(this)
            invalidate()
            return
        }
        startAnimLoop()
    }

    private fun updateSpringTargets() {
        val w = width.toFloat()
        val colW = if (w > 0f) w / tabCount else 100f
        for (i in 0 until tabCount) {
            val isActive = i == activeIndex
            val baseScale = if (isActive) 1.12f else 0.94f
            val baseLift = if (isActive) -dp(1.8f) else 0f

            if (pointerActive && w > 0f) {
                val cx = colW * (i + 0.5f)
                val distCols = (cx - pointerX) / colW
                // Smooth macOS Dock Gaussian magnification curve
                val dockBoost = exp(-(distCols * distCols) * 1.85f)
                scaleSprings[i].target = baseScale + 0.34f * dockBoost
                liftSprings[i].target = baseLift - dp(7.5f) * dockBoost
                // Subtle neighbor parting away from magnified center icon
                val neighborPush = if (abs(distCols) < 0.08f) {
                    0f
                } else {
                    (if (distCols > 0f) 1f else -1f) * dp(5.5f) * exp(-((abs(distCols) - 0.85f) * (abs(distCols) - 0.85f)) * 2.4f)
                }
                shiftSprings[i].target = neighborPush
            } else {
                scaleSprings[i].target = baseScale
                liftSprings[i].target = baseLift
                shiftSprings[i].target = 0f
            }
        }
        startAnimLoop()
    }

    private fun startAnimLoop() {
        if (!animRunning) {
            animRunning = true
            lastFrameNanos = 0L
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onDetachedFromWindow() {
        pointerActive = false
        lastHoveredIdx = -1
        animRunning = false
        Choreographer.getInstance().removeFrameCallback(this)
        super.onDetachedFromWindow()
    }

    override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
        super.onWindowFocusChanged(hasWindowFocus)
        if (!hasWindowFocus && pointerActive) {
            pointerActive = false
            lastHoveredIdx = -1
            posSpring.target = activeIndex.toFloat()
            updateSpringTargets()
        }
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility != VISIBLE) {
            pointerActive = false
            lastHoveredIdx = -1
            animRunning = false
            Choreographer.getInstance().removeFrameCallback(this)
        }
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!animRunning) return
        val dt = if (lastFrameNanos == 0L) 0.0083f else min(0.032f, (frameTimeNanos - lastFrameNanos) / 1_000_000_000f)
        lastFrameNanos = frameTimeNanos

        var anyMoving = posSpring.step(dt)
        for (i in 0 until tabCount) {
            if (scaleSprings[i].step(dt)) anyMoving = true
            if (liftSprings[i].step(dt)) anyMoving = true
            if (shiftSprings[i].step(dt)) anyMoving = true
        }
        invalidate()
        if (anyMoving) {
            Choreographer.getInstance().postFrameCallback(this)
        } else {
            animRunning = false
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(w, dp(96f).toInt())
    }

    override fun onHoverEvent(event: MotionEvent): Boolean {
        if (width <= 0) return super.onHoverEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE -> {
                pointerActive = true
                pointerX = event.x.coerceIn(0f, width.toFloat())
                val idx = ((pointerX / width.toFloat()) * tabCount).toInt().coerceIn(0, tabCount - 1)
                if (idx != lastHoveredIdx) {
                    lastHoveredIdx = idx
                    onHoverIndexChanged?.invoke()
                }
                updateSpringTargets()
                return true
            }
            MotionEvent.ACTION_HOVER_EXIT -> {
                pointerActive = false
                lastHoveredIdx = -1
                updateSpringTargets()
                return true
            }
        }
        return super.onHoverEvent(event)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (width <= 0) return super.onTouchEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                parent?.requestDisallowInterceptTouchEvent(true)
                pointerActive = true
                pointerX = event.x.coerceIn(0f, width.toFloat())
                lastHoveredIdx = ((pointerX / width.toFloat()) * tabCount).toInt().coerceIn(0, tabCount - 1)
                updateSpringTargets()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                pointerActive = true
                pointerX = event.x.coerceIn(0f, width.toFloat())
                val idx = ((pointerX / width.toFloat()) * tabCount).toInt().coerceIn(0, tabCount - 1)
                // Smoothly track hovered icon during macOS dock finger-glide
                posSpring.target = idx.toFloat()
                if (idx != lastHoveredIdx) {
                    lastHoveredIdx = idx
                    performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    onHoverIndexChanged?.invoke()
                }
                updateSpringTargets()
                return true
            }
            MotionEvent.ACTION_UP -> {
                parent?.requestDisallowInterceptTouchEvent(false)
                val idx = ((event.x.coerceIn(0f, width.toFloat()) / width.toFloat()) * tabCount)
                    .toInt()
                    .coerceIn(0, tabCount - 1)
                pointerActive = false
                lastHoveredIdx = -1
                val tab = XmbTab.entries[idx]
                val changed = idx != activeIndex
                setActiveTab(tab, animate = true)
                if (changed) {
                    performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                    onTabSelected?.invoke(tab)
                }
                performClick()
                return true
            }
            MotionEvent.ACTION_CANCEL -> {
                parent?.requestDisallowInterceptTouchEvent(false)
                pointerActive = false
                lastHoveredIdx = -1
                posSpring.target = activeIndex.toFloat()
                updateSpringTargets()
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    override fun performClick(): Boolean = super.performClick()

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        val tabs = XmbTab.entries
        val colW = w / tabs.size
        val baseCy = dp(38f)

        canvas.drawLine(0f, baseCy, w, baseCy, linePaint)

        for ((i, tab) in tabs.withIndex()) {
            val scale = scaleSprings[i].value
            val liftY = liftSprings[i].value
            val cx = colW * (i + 0.5f) + shiftSprings[i].value
            val cy = baseCy + liftY
            val focusFactor = (1f - abs(posSpring.value - i)).coerceIn(0f, 1f)
            val hoverFactor = ((scale - 1.0f) / 0.36f).coerceIn(0f, 1f)
            val glowStrength = maxOf(focusFactor, hoverFactor * 0.85f)

            if (glowStrength > 0.04f) {
                val r = dp(24.5f) * (0.88f + 0.18f * glowStrength)
                auraFill.alpha = (30 * glowStrength).toInt()
                auraStroke.alpha = (155 * glowStrength).toInt()
                canvas.drawCircle(cx, cy, r, auraFill)
                canvas.drawCircle(cx, cy, r, auraStroke)
            }

            val bright = glowStrength > 0.45f
            val color = if (lightMode) {
                if (bright) Color.rgb(15, 23, 42) else Color.rgb(100, 116, 139)
            } else {
                if (bright) Color.WHITE else Color.rgb(142, 152, 166)
            }
            iconPaint.color = color
            iconPaint.strokeWidth = dp(1.45f)
            iconFill.color = color

            canvas.save()
            canvas.translate(cx, cy)
            canvas.scale(scale, scale)
            drawXmbIcon(canvas, tab)
            canvas.restore()

            labelPaint.color = if (lightMode) {
                if (bright) Color.rgb(15, 23, 42) else Color.rgb(100, 116, 139)
            } else {
                if (bright) Color.WHITE else Color.rgb(142, 152, 164)
            }
            labelPaint.typeface = if (bright) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            canvas.drawText(tab.title.uppercase(), cx, dp(79f) + liftY * 0.18f, labelPaint)
        }

        // Gliding specular chrome active filament at bottom
        val filW = dp(48f)
        val filCx = colW * (posSpring.value + 0.5f)
        hoverPillPaint.alpha = 56
        canvas.drawRect(filCx - filW * 0.65f, h - dp(4.2f), filCx + filW * 0.65f, h, hoverPillPaint)
        canvas.drawRect(filCx - filW * 0.5f, h - dp(2.4f), filCx + filW * 0.5f, h - dp(0.4f), filamentPaint)
    }

    private fun drawXmbIcon(canvas: Canvas, tab: XmbTab) {
        val s = dp(11.5f)
        when (tab) {
            XmbTab.VIDEO -> {
                iconRect.set(-s, -s * 0.78f, s, s * 0.78f)
                canvas.drawRect(iconRect, iconPaint)
                canvas.drawLine(-s * 0.45f, -s * 0.78f, -s * 0.45f, s * 0.78f, iconPaint)
                canvas.drawLine(s * 0.45f, -s * 0.78f, s * 0.45f, s * 0.78f, iconPaint)
                iconPath.reset()
                iconPath.moveTo(-s * 0.16f, -s * 0.34f)
                iconPath.lineTo(s * 0.24f, 0f)
                iconPath.lineTo(-s * 0.16f, s * 0.34f)
                iconPath.close()
                canvas.drawPath(iconPath, iconFill)
            }
            XmbTab.AUDIO -> {
                val stemL = -s * 0.38f
                val stemR = s * 0.46f
                canvas.drawLine(stemL, s * 0.45f, stemL, -s * 0.65f, iconPaint)
                canvas.drawLine(stemR, s * 0.3f, stemR, -s * 0.8f, iconPaint)
                canvas.drawLine(stemL, -s * 0.65f, stemR, -s * 0.8f, iconPaint)
                canvas.drawCircle(stemL - s * 0.18f, s * 0.48f, s * 0.22f, iconFill)
                canvas.drawCircle(stemR - s * 0.18f, s * 0.34f, s * 0.22f, iconFill)
            }
            XmbTab.SUBTITLES -> {
                iconRect.set(-s, -s * 0.68f, s, s * 0.68f)
                canvas.drawRect(iconRect, iconPaint)
                canvas.drawLine(-s * 0.6f, s * 0.05f, s * 0.25f, s * 0.05f, iconPaint)
                canvas.drawLine(-s * 0.6f, s * 0.35f, s * 0.6f, s * 0.35f, iconPaint)
            }
            XmbTab.OUTPUT -> {
                iconPath.reset()
                iconPath.moveTo(-s, -s * 0.55f)
                iconPath.lineTo(-s * 0.3f, -s * 0.55f)
                iconPath.lineTo(-s * 0.08f, -s * 0.3f)
                iconPath.lineTo(s, -s * 0.3f)
                iconPath.lineTo(s, s * 0.65f)
                iconPath.lineTo(-s, s * 0.65f)
                iconPath.close()
                canvas.drawPath(iconPath, iconPaint)
            }
        }
    }
}
