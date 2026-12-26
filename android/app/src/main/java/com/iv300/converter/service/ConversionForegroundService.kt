package com.iv300.converter.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.iv300.converter.MainActivity
import com.iv300.converter.R
import com.iv300.converter.audio.Ps5SfxEvent
import com.iv300.converter.audio.Ps5SfxManager
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.QueueItem
import com.iv300.converter.model.QueueItemStatus
import com.iv300.converter.model.VfdUiState
import com.iv300.converter.engine.ConversionStoppedException
import com.iv300.converter.engine.MediaCodecTranscoder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.atomic.AtomicBoolean

object ConversionSessionStore {
    private val _config = MutableStateFlow(ConversionConfig())
    val config: StateFlow<ConversionConfig> = _config.asStateFlow()

    private val _queue = MutableStateFlow<List<QueueItem>>(emptyList())
    val queue: StateFlow<List<QueueItem>> = _queue.asStateFlow()

    private val _vfd = MutableStateFlow(VfdUiState())
    val vfd: StateFlow<VfdUiState> = _vfd.asStateFlow()

    private val _logs = MutableStateFlow<List<String>>(listOf("[BOOT] IV300 Converter Android v2.5.0 Universal ready"))
    val logs: StateFlow<List<String>> = _logs.asStateFlow()

    private val _lastEvent = MutableStateFlow<Ps5SfxEvent?>(null)
    val lastEvent: StateFlow<Ps5SfxEvent?> = _lastEvent.asStateFlow()

    fun updateConfig(transform: (ConversionConfig) -> ConversionConfig) {
        _config.update(transform)
        refreshIdleVfd()
    }

    fun setQueue(items: List<QueueItem>) {
        _queue.value = items
        refreshIdleVfd()
    }

    fun addItems(newItems: List<QueueItem>) {
        _queue.update { current ->
            val existing = current.mapTo(HashSet(current.size)) { it.uriString }
            val merged = current.toMutableList()
            for (it in newItems) {
                if (existing.add(it.uriString)) {
                    merged.add(it)
                }
            }
            merged
        }
        refreshIdleVfd()
    }

    fun clearQueue() {
        if (_vfd.value.isRunning) return
        _queue.value = emptyList()
        refreshIdleVfd()
    }

    fun retryFailed(): Int {
        if (_vfd.value.isRunning) return 0
        var count = 0
        _queue.update { current ->
            current.map { item ->
                if (item.status == QueueItemStatus.ERROR || item.status == QueueItemStatus.STOPPED) {
                    count++
                    item.copy(status = QueueItemStatus.PENDING, progressPct = 0f, speedText = "--", errorMessage = null)
                } else {
                    item
                }
            }
        }
        if (count > 0) {
            appendLog("[QUEUE] Re-queued $count failed/stopped item(s) for retry")
            refreshIdleVfd()
        }
        return count
    }

    fun clearCompleted(): Int {
        if (_vfd.value.isRunning) return 0
        var removed = 0
        _queue.update { current ->
            val kept = current.filter { item ->
                val done = item.status == QueueItemStatus.DONE
                if (done) removed++
                !done
            }
            kept
        }
        if (removed > 0) {
            appendLog("[QUEUE] Cleared $removed completed item(s)")
            refreshIdleVfd()
        }
        return removed
    }

    fun updateQueueItem(id: String, transform: (QueueItem) -> QueueItem) {
        _queue.update { current ->
            current.map { if (it.id == id) transform(it) else it }
        }
    }

    fun appendLog(line: String) {
        _logs.update { current -> (current + line).takeLast(250) }
    }

    fun updateVfd(state: VfdUiState) {
        _vfd.value = state
    }

    fun emitSfxEvent(event: Ps5SfxEvent) {
        _lastEvent.value = event
    }

    fun clearSfxEvent() {
        _lastEvent.value = null
    }

    fun refreshIdleVfd() {
        if (_vfd.value.isRunning) return
        val cfg = _config.value
        val q = _queue.value
        val isStereo = cfg.audioChannelMode.name == "DOWNMIX_2_0" || (cfg.audioChannelMode.name == "AUTO" && cfg.downmixStereo)
        val isUpmix = cfg.audioChannelMode.name == "UPMIX_5_1"
        val dspTags = buildList {
            if (isUpmix) add("UPMIX 5.1")
            if (cfg.dialogueBoost.name != "OFF") add("DLG ${cfg.dialogueBoost.label}")
            if (cfg.nightModeDrc) add("DRC")
            if (cfg.bassBoost) add("BASS")
        }
        val audioSummary = when {
            cfg.audioMode.name == "KEEP_ORIGINAL" -> "AUDIO PASSTHROUGH"
            isStereo -> "AAC-LC (${cfg.audioBitrate.stereoKbps}K) · 2.0" + if (dspTags.isNotEmpty()) " · ${dspTags.joinToString(" ")}" else ""
            isUpmix -> "AAC-LC (${cfg.audioBitrate.surroundKbps}K) · ${dspTags.joinToString(" · ")}"
            dspTags.isNotEmpty() -> "${cfg.audioMode.label.uppercase()} · ${dspTags.joinToString(" · ")}"
            else -> "${cfg.audioMode.label.uppercase()} · 5.1/STEREO"
        }
        val sub = if (q.isEmpty()) "READY - QUEUE EMPTY" else "${q.size} FILE${if (q.size == 1) "" else "S"} QUEUED"
        _vfd.value = VfdUiState(
            active = false,
            statusLabel = "STANDBY",
            subLabel = sub,
            progressPct = 0f,
            speedText = "--",
            activeFileIndex = 0,
            totalFiles = q.size,
            pipelineLabel = if (cfg.encoderMode.name == "SNAPDRAGON_QTI") "SOC HARDWARE AVC" else "COMPAT AVC L4.1",
            audioSummary = audioSummary,
            activeChannels = if (isStereo) 2 else 6,
            isRunning = false
        )
    }
}

class ConversionForegroundService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var activeJob: Job? = null
    private val stopRequested = AtomicBoolean(false)
    private var wakeLock: PowerManager.WakeLock? = null
    private var sfxManager: Ps5SfxManager? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        sfxManager = Ps5SfxManager(applicationContext)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopRequested.set(true)
                ConversionSessionStore.appendLog("[STOP] User requested cancellation")
                return START_NOT_STICKY
            }
            ACTION_START -> {
                if (activeJob?.isActive == true) return START_STICKY
                startForegroundSafe("Preparing conversion queue...", 0)
                launchQueueWorker()
                return START_STICKY
            }
        }
        return START_NOT_STICKY
    }

    private fun startForegroundSafe(text: String, progressPct: Int) {
        val notif = buildNotification(text, progressPct)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun launchQueueWorker() {
        stopRequested.set(false)
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "IV300::TranscodeWakeLock").apply {
            acquire(3 * 60 * 60 * 1000L)
        }

        activeJob = serviceScope.launch {
            val snapshot = ConversionSessionStore.queue.value.filter {
                it.status != QueueItemStatus.DONE
            }
            val total = snapshot.size
            if (total == 0) {
                ConversionSessionStore.refreshIdleVfd()
                finishService()
                return@launch
            }

            var hadError = false
            for ((idx, item) in snapshot.withIndex()) {
                if (stopRequested.get()) break
                val cfg = ConversionSessionStore.config.value

                ConversionSessionStore.updateQueueItem(item.id) {
                    it.copy(status = QueueItemStatus.CONVERTING, progressPct = 0f, errorMessage = null)
                }
                ConversionSessionStore.updateVfd(
                    ConversionSessionStore.vfd.value.copy(
                        active = true,
                        isRunning = true,
                        statusLabel = "ACTIVE",
                        subLabel = "FILE ${idx + 1}/$total · ${item.displayName}",
                        progressPct = 0f,
                        speedText = "--",
                        activeFileIndex = idx + 1,
                        totalFiles = total
                    )
                )
                updateNotification("File ${idx + 1}/$total: ${item.displayName}", 0)

                try {
                    val outPath = MediaCodecTranscoder.transcodeItem(
                        context = applicationContext,
                        item = item,
                        cfg = cfg,
                        stopRequested = stopRequested,
                        onProgress = { pct, spd, pipe ->
                            ConversionSessionStore.updateQueueItem(item.id) {
                                it.copy(progressPct = pct, speedText = spd)
                            }
                            ConversionSessionStore.updateVfd(
                                ConversionSessionStore.vfd.value.copy(
                                    active = true,
                                    isRunning = true,
                                    statusLabel = "ACTIVE",
                                    subLabel = "FILE ${idx + 1}/$total · ${item.displayName}",
                                    progressPct = pct,
                                    speedText = spd,
                                    pipelineLabel = pipe,
                                    activeFileIndex = idx + 1,
                                    totalFiles = total
                                )
                            )
                            updateNotification("${item.displayName} (${pct.toInt()}%)", pct.toInt())
                        },
                        onLog = { msg -> ConversionSessionStore.appendLog(msg) }
                    )
                    ConversionSessionStore.updateQueueItem(item.id) {
                        it.copy(
                            status = QueueItemStatus.DONE,
                            progressPct = 100f,
                            speedText = "DONE",
                            outputPathLabel = outPath
                        )
                    }
                } catch (_: ConversionStoppedException) {
                    ConversionSessionStore.updateQueueItem(item.id) {
                        it.copy(status = QueueItemStatus.STOPPED, speedText = "STOPPED")
                    }
                    break
                } catch (t: Throwable) {
                    hadError = true
                    val msg = t.message ?: t.javaClass.simpleName
                    ConversionSessionStore.appendLog("ERROR ${item.displayName}: $msg")
                    ConversionSessionStore.updateQueueItem(item.id) {
                        it.copy(status = QueueItemStatus.ERROR, speedText = "ERR", errorMessage = msg)
                    }
                }
            }

            if (stopRequested.get()) {
                sfxManager?.play(Ps5SfxEvent.BACK)
                ConversionSessionStore.updateVfd(
                    ConversionSessionStore.vfd.value.copy(
                        active = false,
                        isRunning = false,
                        statusLabel = "STOPPED",
                        subLabel = "USER CANCELLED · TEMP CLEANED",
                        speedText = "--"
                    )
                )
            } else if (hadError) {
                sfxManager?.play(Ps5SfxEvent.ERROR)
                ConversionSessionStore.updateVfd(
                    ConversionSessionStore.vfd.value.copy(
                        active = false,
                        isRunning = false,
                        statusLabel = "CHECK LOG",
                        subLabel = "COMPLETED WITH ITEM ERRORS",
                        progressPct = 100f,
                        speedText = "ERR"
                    )
                )
            } else {
                sfxManager?.play(Ps5SfxEvent.COMPLETE)
                ConversionSessionStore.updateVfd(
                    ConversionSessionStore.vfd.value.copy(
                        active = false,
                        isRunning = false,
                        statusLabel = "COMPLETE",
                        subLabel = "USB H.264 HIGH@L4.1 READY",
                        progressPct = 100f,
                        speedText = "DONE"
                    )
                )
            }
            finishService()
        }
    }

    private fun finishService() {
        runCatching {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
            mgr.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(text: String, progressPct: Int) {
        runCatching {
            val mgr = getSystemService(NotificationManager::class.java)
            mgr?.notify(NOTIF_ID, buildNotification(text, progressPct))
        }
    }

    private fun buildNotification(text: String, progressPct: Int): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            1,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            2,
            Intent(this, ConversionForegroundService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("IV300 Converter · H.264 1080p")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(100, progressPct.coerceIn(0, 100), progressPct <= 0)
            .setContentIntent(openIntent)
            .addAction(0, "STOP", stopIntent)
            .build()
    }

    override fun onDestroy() {
        runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
        runCatching { sfxManager?.release() }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_START = "com.iv300.converter.action.START"
        const val ACTION_STOP = "com.iv300.converter.action.STOP"
        private const val CHANNEL_ID = "iv300_conversion"
        private const val NOTIF_ID = 3001
    }
}
