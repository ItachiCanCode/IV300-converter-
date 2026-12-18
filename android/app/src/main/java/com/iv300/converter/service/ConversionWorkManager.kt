package com.iv300.converter.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.iv300.converter.MainActivity
import com.iv300.converter.R
import com.iv300.converter.audio.Ps5SfxEvent
import com.iv300.converter.audio.Ps5SfxManager
import com.iv300.converter.engine.ConversionStoppedException
import com.iv300.converter.engine.MediaCodecTranscoder
import com.iv300.converter.model.QueueItemStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * WorkManager-backed asynchronous batch conversion worker.
 * Runs hardware-accelerated MediaCodec transcoding off the main thread on Dispatchers.Default/IO,
 * updates ForegroundInfo notifications, and gracefully responds to cancellation.
 */
class ConversionWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val stopFlag = ConversionWorkScheduler.beginRunStopFlag()
        val cancelHandle = coroutineContext.job.invokeOnCompletion {
            if (isStopped) stopFlag.set(true)
        }
        val sfx = Ps5SfxManager(applicationContext)
        try {
            val snapshot = ConversionSessionStore.queue.value.filter {
                it.status != QueueItemStatus.DONE
            }
            val total = snapshot.size
            if (total == 0) {
                ConversionSessionStore.refreshIdleVfd()
                return@withContext Result.success()
            }

            runCatching { setForeground(createForegroundInfo("Preparing $total file(s)...", 0)) }

            var hadError = false
            for ((idx, item) in snapshot.withIndex()) {
                if (stopFlag.get() || isStopped) break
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
                setProgress(workDataOf("fileIndex" to (idx + 1), "totalFiles" to total, "pct" to 0))
                runCatching { setForeground(createForegroundInfo("File ${idx + 1}/$total: ${item.displayName}", 0)) }

                try {
                    val outPath = MediaCodecTranscoder.transcodeItem(
                        context = applicationContext,
                        item = item,
                        cfg = cfg,
                        stopRequested = stopFlag,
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
                            updateProgressNotification("${item.displayName} (${pct.toInt()}%)", pct.toInt())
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

            if (stopFlag.get() || isStopped) {
                sfx.play(Ps5SfxEvent.BACK)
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
                sfx.play(Ps5SfxEvent.ERROR)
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
                sfx.play(Ps5SfxEvent.COMPLETE)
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
            Result.success()
        } finally {
            cancelHandle.dispose()
            ConversionWorkScheduler.finishRunStopFlag(stopFlag)
            runCatching { sfx.release() }
        }
    }

    private fun createForegroundInfo(text: String, progressPct: Int): ForegroundInfo {
        ensureChannel()
        val notif = buildNotification(text, progressPct)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIF_ID, notif)
        }
    }

    private fun updateProgressNotification(text: String, progressPct: Int) {
        runCatching {
            val mgr = applicationContext.getSystemService(NotificationManager::class.java)
            mgr?.notify(NOTIF_ID, buildNotification(text, progressPct))
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = applicationContext.getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                applicationContext.getString(R.string.channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
            mgr.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(text: String, progressPct: Int): Notification {
        val openIntent = PendingIntent.getActivity(
            applicationContext,
            10,
            Intent(applicationContext, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("IV300 Converter · Fast Hardware Engine")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(100, progressPct.coerceIn(0, 100), progressPct <= 0)
            .setContentIntent(openIntent)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "iv300_conversion"
        private const val NOTIF_ID = 3002
    }
}

object ConversionWorkScheduler {
    private const val UNIQUE_WORK_NAME = "iv300_batch_conversion"
    private val activeStopFlag = AtomicReference<AtomicBoolean?>(null)
    private val pendingCancel = AtomicBoolean(false)

    fun beginRunStopFlag(): AtomicBoolean {
        val flag = AtomicBoolean(pendingCancel.getAndSet(false))
        activeStopFlag.getAndSet(flag)?.set(true)
        return flag
    }

    fun finishRunStopFlag(flag: AtomicBoolean) {
        activeStopFlag.compareAndSet(flag, null)
    }

    fun enqueueBatch(context: Context) {
        if (ConversionSessionStore.vfd.value.isRunning) return
        pendingCancel.set(false)
        val req = OneTimeWorkRequestBuilder<ConversionWorker>()
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .build()
        WorkManager.getInstance(context.applicationContext)
            .enqueueUniqueWork(UNIQUE_WORK_NAME, ExistingWorkPolicy.KEEP, req)
    }

    fun cancelBatch(context: Context) {
        pendingCancel.set(true)
        activeStopFlag.get()?.set(true)
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(UNIQUE_WORK_NAME)
        ConversionSessionStore.appendLog("[STOP] User cancelled WorkManager conversion batch")
    }
}
