package com.iv300.converter.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import com.iv300.converter.R
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max

enum class Ps5SfxEvent(val rawResId: Int, val volume: Float) {
    NAV(R.raw.ui_nav, 0.72f),
    SELECT(R.raw.ui_select, 0.78f),
    BACK(R.raw.ui_back, 0.44f),
    START(R.raw.ui_start, 0.34f),
    COMPLETE(R.raw.ui_complete, 0.42f),
    ERROR(R.raw.ui_error, 0.48f),
    STARTUP(R.raw.ui_startup, 0.85f)
}

class Ps5SfxManager(
    context: Context,
    private val playStartupOnLoad: Boolean = false
) {
    private val prefs = context.applicationContext.getSharedPreferences("iv300_prefs", Context.MODE_PRIVATE)
    private val soundIds = ConcurrentHashMap<Ps5SfxEvent, Int>()
    private val loadedIds = ConcurrentHashMap<Int, Boolean>()
    private val startupPlayed = AtomicBoolean(false)
    private val released = AtomicBoolean(false)

    @Volatile
    private var lastNavAtMs = 0L

    var enabled: Boolean
        get() = prefs.getBoolean(PREF_KEY, true)
        private set(value) {
            prefs.edit().putBoolean(PREF_KEY, value).apply()
        }

    private val soundPool: SoundPool? = runCatching {
        SoundPool.Builder()
            .setMaxStreams(6)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .build()
    }.getOrNull()

    init {
        val appCtx = context.applicationContext
        val pool = soundPool
        if (pool != null) {
            pool.setOnLoadCompleteListener { _, sampleId, status ->
                if (released.get()) return@setOnLoadCompleteListener
                if (status == 0) {
                    loadedIds[sampleId] = true
                    if (playStartupOnLoad &&
                        sampleId == soundIds[Ps5SfxEvent.STARTUP] &&
                        enabled &&
                        startupPlayed.compareAndSet(false, true)
                    ) {
                        val v = Ps5SfxEvent.STARTUP.volume
                        runCatching { pool.play(sampleId, v, v, 1, 0, 1.0f) }
                    }
                }
            }
            for (ev in Ps5SfxEvent.entries) {
                runCatching { pool.load(appCtx, ev.rawResId, 1) }
                    .onSuccess { id -> soundIds[ev] = id }
            }
        }
    }

    fun setEnabled(next: Boolean, playChime: Boolean = true): Boolean {
        enabled = next
        if (next && playChime) {
            play(Ps5SfxEvent.STARTUP)
        }
        return enabled
    }

    fun play(event: Ps5SfxEvent) {
        if (released.get() || !enabled) return
        if (event == Ps5SfxEvent.NAV) {
            val now = android.os.SystemClock.elapsedRealtime()
            if (now - lastNavAtMs < 38L) return
            lastNavAtMs = now
        }
        val sid = soundIds[event] ?: return
        if (loadedIds[sid] != true) return
        val v = max(0.05f, event.volume)
        runCatching { soundPool?.play(sid, v, v, 1, 0, 1.0f) }
    }

    fun release() {
        if (released.compareAndSet(false, true)) {
            runCatching { soundPool?.release() }
        }
    }

    companion object {
        private const val PREF_KEY = "ps5_sfx_enabled"
    }
}
