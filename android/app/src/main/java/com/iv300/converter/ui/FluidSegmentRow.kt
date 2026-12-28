package com.iv300.converter.ui

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.Choreographer
import android.view.MotionEvent
import android.widget.LinearLayout
import kotlin.math.min

/**
 * iOS/macOS-style 120Hz fluid segmented control container.
 * Renders a spring-gliding obsidian glass pill with pure-white chrome specular top edge
 * behind the selected segment and lifts hovered/pressed segments smoothly.
 */
class FluidSegmentRow @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : LinearLayout(context, attrs), Choreographer.FrameCallback {

    private val density = resources.displayMetrics.density
    private fun dp(v: Float) = v * density

    private val trackBgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(232, 3, 4, 7)
    }
    private val trackBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(1f)
        color = Color.argb(40, 255, 255, 255)
    }
    private val pillFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(22, 27, 36)
    }
    private val pillBorderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = dp(1f)
        color = Color.argb(230, 232, 238, 245)
    }
    private val pillTopHighlightPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(235, 255, 255, 255)
    }
    private val hoverGlowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.argb(24, 255, 255, 255)
    }

    private val leftSpring = Spring1D(0f, stiffness = 440f, dampingRatio = 0.87f)
    private val rightSpring = Spring1D(0f, stiffness = 440f, dampingRatio = 0.87f)
    private val pillRect = RectF()
    private val trackRect = RectF()

    private var activeIndex = 0
    private var initialized = false
    private var animating = false
    private var lastFrameNanos = 0L
    private var hoverX: Float = -1f
    private var lightMode = false

    init {
        setWillNotDraw(false)
        clipChildren = false
        clipToPadding = false
    }

    fun setLightMode(light: Boolean) {
        if (lightMode == light) return
        lightMode = light
        if (light) {
            trackBgPaint.color = Color.argb(242, 226, 232, 240)
            trackBorderPaint.color = Color.argb(66, 15, 23, 42)
            pillFillPaint.color = Color.rgb(15, 23, 42)
            pillBorderPaint.color = Color.argb(255, 15, 23, 42)
            pillTopHighlightPaint.color = Color.argb(72, 255, 255, 255)
            hoverGlowPaint.color = Color.argb(26, 15, 23, 42)
        } else {
            trackBgPaint.color = Color.argb(232, 3, 4, 7)
            trackBorderPaint.color = Color.argb(40, 255, 255, 255)
            pillFillPaint.color = Color.rgb(22, 27, 36)
            pillBorderPaint.color = Color.argb(230, 232, 238, 245)
            pillTopHighlightPaint.color = Color.argb(235, 255, 255, 255)
            hoverGlowPaint.color = Color.argb(24, 255, 255, 255)
        }
        invalidate()
    }

    fun setActiveIndex(index: Int, animate: Boolean = true) {
        if (index < 0 || index >= childCount) return
        activeIndex = index
        val child = getChildAt(index) ?: return
        if (child.width <= 0) {
            post { setActiveIndex(index, animate = false) }
            return
        }
        val targetL = child.left.toFloat()
        val targetR = child.right.toFloat()
        if (!initialized || !animate || FluidTouchPhysics.isReducedMotion(this)) {
            leftSpring.snap(targetL)
            rightSpring.snap(targetR)
            initialized = true
            invalidate()
            return
        }
        leftSpring.target = targetL
        rightSpring.target = targetR
        startLoop()
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        val child = getChildAt(activeIndex)
        if (child != null && child.width > 0) {
            if (!initialized) {
                leftSpring.snap(child.left.toFloat())
                rightSpring.snap(child.right.toFloat())
                initialized = true
            } else if (!animating) {
                leftSpring.snap(child.left.toFloat())
                rightSpring.snap(child.right.toFloat())
            }
        }
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                hoverX = ev.x
                updateChildHoverScales(ev.x, true)
                invalidate()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                hoverX = -1f
                updateChildHoverScales(-1f, false)
                invalidate()
            }
        }
        return false
    }

    override fun onHoverEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE -> {
                hoverX = event.x
                updateChildHoverScales(event.x, true)
                invalidate()
            }
            MotionEvent.ACTION_HOVER_EXIT -> {
                hoverX = -1f
                updateChildHoverScales(-1f, false)
                invalidate()
            }
        }
        return super.onHoverEvent(event)
    }

    private fun updateChildHoverScales(px: Float, active: Boolean) {
        if (FluidTouchPhysics.isReducedMotion(this)) return
        for (i in 0 until childCount) {
            val child = getChildAt(i) ?: continue
            val isHit = active && px >= child.left && px <= child.right
            val targetScale = if (isHit) 1.035f else 1.0f
            val targetLift = if (isHit) -dp(1.0f) else 0f
            child.animate().cancel()
            child.animate()
                .scaleX(targetScale)
                .scaleY(targetScale)
                .translationY(targetLift)
                .setDuration(180L)
                .setInterpolator(FluidTouchPhysics.iosDecelInterpolator)
                .withLayer()
                .start()
        }
    }

    private fun startLoop() {
        if (!animating) {
            animating = true
            lastFrameNanos = 0L
            Choreographer.getInstance().postFrameCallback(this)
        }
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility != VISIBLE) {
            animating = false
            hoverX = -1f
            Choreographer.getInstance().removeFrameCallback(this)
        }
    }

    override fun onDetachedFromWindow() {
        animating = false
        Choreographer.getInstance().removeFrameCallback(this)
        super.onDetachedFromWindow()
    }

    override fun doFrame(frameTimeNanos: Long) {
        if (!animating) return
        val dt = if (lastFrameNanos == 0L) 0.0083f else min(0.032f, (frameTimeNanos - lastFrameNanos) / 1_000_000_000f)
        lastFrameNanos = frameTimeNanos
        val movingL = leftSpring.step(dt)
        val movingR = rightSpring.step(dt)
        invalidate()
        if (movingL || movingR) {
            Choreographer.getInstance().postFrameCallback(this)
        } else {
            animating = false
        }
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        trackRect.set(0.5f, 0.5f, w - 0.5f, h - 0.5f)
        canvas.drawRoundRect(trackRect, dp(2f), dp(2f), trackBgPaint)
        canvas.drawRoundRect(trackRect, dp(2f), dp(2f), trackBorderPaint)

        // macOS subtle specular glow following pointer/touch X
        if (hoverX >= 0f) {
            val glowHalf = (w / childCount.coerceAtLeast(1)) * 0.52f
            canvas.drawRoundRect(
                (hoverX - glowHalf).coerceAtLeast(dp(1f)),
                dp(1f),
                (hoverX + glowHalf).coerceAtMost(w - dp(1f)),
                h - dp(1f),
                dp(1.5f),
                dp(1.5f),
                hoverGlowPaint
            )
        }

        if (initialized && rightSpring.value > leftSpring.value) {
            val inset = dp(1f)
            pillRect.set(leftSpring.value + inset, inset, rightSpring.value - inset, h - inset)
            canvas.drawRoundRect(pillRect, dp(1.5f), dp(1.5f), pillFillPaint)
            canvas.drawRoundRect(pillRect, dp(1.5f), dp(1.5f), pillBorderPaint)
            // Pure white 1px top specular chrome filament matching desktop
            canvas.drawRect(
                pillRect.left + dp(1f),
                pillRect.top + dp(0.5f),
                pillRect.right - dp(1f),
                pillRect.top + dp(1.5f),
                pillTopHighlightPaint
            )
        }
        super.onDraw(canvas)
    }
}
