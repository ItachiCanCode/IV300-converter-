package com.iv300.converter.ui

import android.annotation.SuppressLint
import android.view.MotionEvent
import android.view.View
import android.view.animation.OvershootInterpolator
import android.view.animation.PathInterpolator
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * 120Hz iOS/macOS-grade damped harmonic spring solver & magnetic touch-hover physics helper.
 */
class Spring1D(
    initial: Float = 0f,
    private val stiffness: Float = 420f,
    private val dampingRatio: Float = 0.78f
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
        // Sub-step twice for ultra-stable 120Hz integration
        val h = dt * 0.5f
        for (i in 0 until 2) {
            val force = -stiffness * (value - target) - c * velocity
            velocity += force * h
            value += velocity * h
        }
        val settled = abs(value - target) < 0.0015f && abs(velocity) < 0.01f
        if (settled) {
            value = target
            velocity = 0f
            return false
        }
        return true
    }
}

object FluidTouchPhysics {
    // Classic Apple iOS fluid spring-like cubic bezier
    val iosFluidInterpolator = PathInterpolator(0.22f, 1.0f, 0.36f, 1.0f)
    val macHoverInterpolator = OvershootInterpolator(1.35f)

    /**
     * Attaches macOS-like magnetic hover lift + iOS rubber-band press spring to any interactive view.
     */
    @SuppressLint("ClickableViewAccessibility")
    fun attach(view: View, liftDp: Float = 2f, pressScale: Float = 0.955f) {
        val density = view.resources.displayMetrics.density
        val liftPx = liftDp * density

        view.setOnHoverListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_HOVER_ENTER -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(1.045f)
                        .scaleY(1.045f)
                        .translationY(-liftPx)
                        .setDuration(190L)
                        .setInterpolator(macHoverInterpolator)
                        .start()
                }
                MotionEvent.ACTION_HOVER_MOVE -> {
                    if (v.width > 0 && v.height > 0) {
                        val nx = ((ev.x / v.width) - 0.5f).coerceIn(-0.5f, 0.5f)
                        val ny = ((ev.y / v.height) - 0.5f).coerceIn(-0.5f, 0.5f)
                        v.translationX = nx * 4.5f * density
                        v.translationY = -liftPx + ny * 2.5f * density
                    }
                }
                MotionEvent.ACTION_HOVER_EXIT -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(1f)
                        .scaleY(1f)
                        .translationX(0f)
                        .translationY(0f)
                        .setDuration(240L)
                        .setInterpolator(iosFluidInterpolator)
                        .start()
                }
            }
            false
        }

        view.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    v.animate().cancel()
                    v.animate()
                        .scaleX(pressScale)
                        .scaleY(pressScale)
                        .translationY(0.8f * density)
                        .setDuration(110L)
                        .setInterpolator(iosFluidInterpolator)
                        .start()
                }
                MotionEvent.ACTION_MOVE -> {
                    if (v.width > 0 && v.height > 0) {
                        val nx = ((ev.x / v.width) - 0.5f).coerceIn(-0.5f, 0.5f)
                        val ny = ((ev.y / v.height) - 0.5f).coerceIn(-0.5f, 0.5f)
                        v.translationX = nx * 3.5f * density
                        v.translationY = ny * 2.0f * density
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
                        .start()
                }
            }
            false
        }
    }

    fun spinGear(view: View) {
        view.animate().cancel()
        view.animate()
            .rotationBy(90f)
            .setDuration(360L)
            .setInterpolator(iosFluidInterpolator)
            .start()
    }

    fun animateModalIn(decorView: View?) {
        val v = decorView ?: return
        val density = v.resources.displayMetrics.density
        v.alpha = 0f
        v.scaleX = 0.92f
        v.scaleY = 0.92f
        v.translationY = 24f * density
        v.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .translationY(0f)
            .setDuration(280L)
            .setInterpolator(iosFluidInterpolator)
            .start()
    }
}
