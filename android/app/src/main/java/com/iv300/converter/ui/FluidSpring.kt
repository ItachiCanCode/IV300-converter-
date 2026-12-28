package com.iv300.converter.ui

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.os.Build
import android.provider.Settings
import android.view.MotionEvent
import android.view.View
import android.view.animation.OvershootInterpolator
import android.view.animation.PathInterpolator
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * 120Hz+ critically-damped harmonic spring solver & magnetic touch-hover physics helper.
 */
class Spring1D(
    initial: Float = 0f,
    private val stiffness: Float = 420f,
    private val dampingRatio: Float = 0.86f
) {
    var value: Float = initial
    var target: Float = initial
    var velocity: Float = 0f

    fun snap(v: Float) {
        value = v
        target = v
        velocity = 0f
    }

    /** Advances spring by dtSec (clamped for stability). Returns true if still in motion. */
    fun step(dtSec: Float): Boolean {
        val dt = dtSec.coerceIn(0.001f, 0.032f)
        val c = 2f * dampingRatio * sqrt(stiffness)
        // Sub-step 4x for silky, zero-jitter integration across 60/90/120/144Hz displays
        val h = dt * 0.25f
        for (i in 0 until 4) {
            val force = -stiffness * (value - target) - c * velocity
            velocity += force * h
            value += velocity * h
        }
        val settled = abs(value - target) < 0.0012f && abs(velocity) < 0.008f
        if (settled) {
            value = target
            velocity = 0f
            return false
        }
        return true
    }
}

object FluidTouchPhysics {
    // Smooth zero-bounce hardware deceleration curves
    val iosFluidInterpolator = PathInterpolator(0.22f, 1.0f, 0.36f, 1.0f)
    val iosDecelInterpolator = PathInterpolator(0.16f, 1.0f, 0.3f, 1.0f)
    val macHoverInterpolator = OvershootInterpolator(0.55f)

    fun isReducedMotion(view: View): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                !ValueAnimator.areAnimatorsEnabled()
            } else {
                Settings.Global.getFloat(
                    view.context.contentResolver,
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f
                ) == 0f
            }
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * Attaches smooth magnetic hover lift + gentle press spring (GPU-composited via withLayer()).
     */
    @SuppressLint("ClickableViewAccessibility")
    fun attach(view: View, liftDp: Float = 2f, pressScale: Float = 0.965f) {
        val density = view.resources.displayMetrics.density
        val liftPx = liftDp * density

        view.setOnHoverListener { v, ev ->
            if (isReducedMotion(v)) return@setOnHoverListener false
            when (ev.actionMasked) {
                MotionEvent.ACTION_HOVER_ENTER -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(1.035f)
                        .scaleY(1.035f)
                        .translationY(-liftPx)
                        .setDuration(220L)
                        .setInterpolator(iosDecelInterpolator)
                        .withLayer()
                        .start()
                }
                MotionEvent.ACTION_HOVER_MOVE -> {
                    if (v.width > 0 && v.height > 0) {
                        val nx = ((ev.x / v.width) - 0.5f).coerceIn(-0.5f, 0.5f)
                        val ny = ((ev.y / v.height) - 0.5f).coerceIn(-0.5f, 0.5f)
                        v.translationX = nx * 4.0f * density
                        v.translationY = -liftPx + ny * 2.0f * density
                    }
                }
                MotionEvent.ACTION_HOVER_EXIT -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(1f)
                        .scaleY(1f)
                        .translationX(0f)
                        .translationY(0f)
                        .setDuration(260L)
                        .setInterpolator(iosDecelInterpolator)
                        .withLayer()
                        .start()
                }
            }
            false
        }

        view.setOnTouchListener { v, ev ->
            if (isReducedMotion(v)) return@setOnTouchListener false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(pressScale)
                        .scaleY(pressScale)
                        .translationY(0.6f * density)
                        .setDuration(110L)
                        .setInterpolator(iosFluidInterpolator)
                        .withLayer()
                        .start()
                }
                MotionEvent.ACTION_MOVE -> {
                    if (v.width > 0 && v.height > 0) {
                        val nx = ((ev.x / v.width) - 0.5f).coerceIn(-0.5f, 0.5f)
                        val ny = ((ev.y / v.height) - 0.5f).coerceIn(-0.5f, 0.5f)
                        v.translationX = nx * 3.0f * density
                        v.translationY = ny * 1.6f * density
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(1f)
                        .scaleY(1f)
                        .translationX(0f)
                        .translationY(0f)
                        .setDuration(260L)
                        .setInterpolator(macHoverInterpolator)
                        .withLayer()
                        .start()
                }
            }
            false
        }
    }

    fun spinGear(view: View) {
        if (isReducedMotion(view)) return
        view.animate().cancel()
        view.animate()
            .rotationBy(90f)
            .setDuration(380L)
            .setInterpolator(iosDecelInterpolator)
            .withLayer()
            .start()
    }

    fun animateModalIn(decorView: View?) {
        val v = decorView ?: return
        if (isReducedMotion(v)) {
            v.alpha = 1f
            v.scaleX = 1f
            v.scaleY = 1f
            v.translationY = 0f
            return
        }
        val density = v.resources.displayMetrics.density
        v.alpha = 0f
        v.scaleX = 0.94f
        v.scaleY = 0.94f
        v.translationY = 20f * density
        v.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .translationY(0f)
            .setDuration(300L)
            .setInterpolator(iosDecelInterpolator)
            .withLayer()
            .start()
    }
}
