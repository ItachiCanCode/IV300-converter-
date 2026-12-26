package com.iv300.converter.engine

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.documentfile.provider.DocumentFile
import com.iv300.converter.core.PlexMediaParser
import com.iv300.converter.model.AudioChannelMode
import com.iv300.converter.model.AudioMode
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.DialogueBoostMode
import com.iv300.converter.model.EncoderMode
import com.iv300.converter.model.QueueItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

class ConversionStoppedException : RuntimeException("Conversion stopped by user")

data class ProbeMetadata(
    val displayName: String,
    val sizeBytes: Long,
    val width: Int,
    val height: Int,
    val fps: Float,
    val durationMs: Long,
    val videoMime: String,
    val audioMime: String?,
    val audioChannels: Int
)

object MediaCodecTranscoder {
    private const val TIMEOUT_US = 1_000L
    private const val DRAIN_TIMEOUT_US = 0L

    /**
     * Probes multiple selected video URIs concurrently on Dispatchers.IO bounded by the
     * hardware-optimized thread budget so multi-file uploads ingest instantaneously.
     */
    suspend fun probeUrisParallel(
        context: Context,
        uris: List<Uri>,
        maxConcurrency: Int = 4,
        onError: (Uri, Throwable) -> Unit = { _, _ -> }
    ): List<Pair<Uri, ProbeMetadata>> = coroutineScope {
        val gate = Semaphore(maxConcurrency.coerceIn(1, 8))
        uris.map { uri ->
            async(Dispatchers.IO) {
                gate.withPermit {
                    runCatching { uri to probeUri(context, uri) }
                        .onFailure { err -> onError(uri, err) }
                        .getOrNull()
                }
            }
        }.awaitAll().filterNotNull()
    }

    fun probeUri(context: Context, uri: Uri): ProbeMetadata {
        val resolver = context.contentResolver
        var displayName = uri.lastPathSegment?.substringAfterLast('/') ?: "video.mkv"
        var sizeBytes = 0L

        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
                if (nIdx >= 0 && !c.isNull(nIdx)) displayName = c.getString(nIdx)
                if (sIdx >= 0 && !c.isNull(sIdx)) sizeBytes = c.getLong(sIdx)
            }
        }

        var width = 1920
        var height = 1080
        var fps = 24f
        var durationMs = 0L
        var videoMime = MediaFormat.MIMETYPE_VIDEO_AVC
        var foundVideo = false
        var audioMime: String? = null
        var audioChannels = 2

        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(context, uri, null)
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("video/") && !foundVideo) {
                    foundVideo = true
                    videoMime = mime
                    if (fmt.containsKey(MediaFormat.KEY_WIDTH)) width = fmt.getInteger(MediaFormat.KEY_WIDTH)
                    if (fmt.containsKey(MediaFormat.KEY_HEIGHT)) height = fmt.getInteger(MediaFormat.KEY_HEIGHT)
                    if (fmt.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                        fps = runCatching { fmt.getFloat(MediaFormat.KEY_FRAME_RATE) }
                            .getOrElse { fmt.getInteger(MediaFormat.KEY_FRAME_RATE).toFloat() }
                    }
                    if (fmt.containsKey(MediaFormat.KEY_DURATION)) {
                        durationMs = max(durationMs, fmt.getLong(MediaFormat.KEY_DURATION) / 1000L)
                    }
                } else if (mime.startsWith("audio/") && audioMime == null) {
                    audioMime = mime
                    if (fmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                        audioChannels = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                    }
                    if (fmt.containsKey(MediaFormat.KEY_DURATION)) {
                        durationMs = max(durationMs, fmt.getLong(MediaFormat.KEY_DURATION) / 1000L)
                    }
                }
            }
        } finally {
            runCatching { extractor.release() }
        }

        if (durationMs <= 0L || width <= 0 || height <= 0) {
            val mmr = MediaMetadataRetriever()
            try {
                mmr.setDataSource(context, uri)
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.let {
                    if (it > 0L) durationMs = it
                }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()?.let {
                    if (it > 0) width = it
                }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()?.let {
                    if (it > 0) height = it
                }
            } catch (_: Throwable) {
            } finally {
                runCatching { mmr.release() }
            }
        }

        return ProbeMetadata(
            displayName = displayName,
            sizeBytes = sizeBytes,
            width = width,
            height = height,
            fps = fps.coerceIn(15f, 120f),
            durationMs = durationMs,
            videoMime = videoMime,
            audioMime = audioMime,
            audioChannels = audioChannels
        )
    }

    fun transcodeItem(
        context: Context,
        item: QueueItem,
        cfg: ConversionConfig,
        stopRequested: AtomicBoolean,
        onProgress: (pct: Float, speedText: String, pipelineLabel: String) -> Unit,
        onLog: (String) -> Unit
    ): String {
        val uri = Uri.parse(item.uriString)
        val parsed = PlexMediaParser.parsePlexMediaName(item.displayName, ext = "mp4")
        val targetDims = PlexMediaParser.computeTargetDimensions(item.srcWidth, item.srcHeight, cfg.scaleMode)
        val hwProfile = SnapdragonCapabilities.detect()
        val targetFps = if (cfg.targetFpsMode.fpsCap > 0f) cfg.targetFpsMode.fpsCap else item.srcFps
        val targetBitrate = PlexMediaParser.computeTargetVideoBitrateBps(
            targetDims.width,
            targetDims.height,
            targetFps,
            cfg.cq,
            cfg.preset
        )
        val levelLabel = PlexMediaParser.computeH264Level(targetFps)
        val preferredEnc = hwProfile.avcEncoderName
        val preferredDec = hwProfile.hevcDecoderName
        val useHighProfile = cfg.encoderMode == EncoderMode.SNAPDRAGON_QTI || !preferredEnc.isNullOrBlank()
        val pipelineLabel = when {
            hwProfile.isQtiAvcEncoder -> "QTI AVC L$levelLabel · ${targetFps.toInt()}FPS"
            !preferredEnc.isNullOrBlank() -> "HW AVC L$levelLabel · ${targetFps.toInt()}FPS"
            else -> "COMPAT AVC L$levelLabel"
        }

        onLog("SOC=${hwProfile.socName} (${hwProfile.deviceName}) QTI=${hwProfile.isQtiAvcEncoder} enc=${preferredEnc ?: "system"} threads=${cfg.conversionThreads} cache=${cfg.ioCacheSizeMb}MB")
        onLog("START ${item.displayName} -> ${targetDims.width}x${targetDims.height} @ ${targetFps.toInt()}fps H.264 High@L$levelLabel (${targetBitrate / 1000}kbps)")

        val partFile = File(context.cacheDir, "iv300_${UUID.randomUUID()}.mp4.part")
        var partVideoOnlyFile: File? = null
        var audioTempFile: File? = null
        val audioExecutor = Executors.newSingleThreadExecutor()

        try {
            val audioPlan = inspectAudioPlan(context, uri, item, cfg, onLog)
            var audioFuture: Future<Result<PreparedAudio>>? = null

            val directPreparedAudio: PreparedAudio = if (audioPlan.needsTranscode && audioPlan.audioFormat != null) {
                val aacTmp = File(context.cacheDir, "iv300_aud_${UUID.randomUUID()}.m4a")
                audioTempFile = aacTmp
                val vTmp = File(context.cacheDir, "iv300_vid_${UUID.randomUUID()}.mp4.part")
                partVideoOnlyFile = vTmp
                onLog("AUDIO transcoding AAC-LC in parallel with video encode")
                audioFuture = audioExecutor.submit<Result<PreparedAudio>> {
                    runCatching {
                        transcodeAudioToM4a(
                            context, uri, audioPlan.trackIndex, audioPlan.audioFormat,
                            aacTmp, cfg, stopRequested, onLog
                        )
                        val aacEx = MediaExtractor()
                        try {
                            aacEx.setDataSource(aacTmp.absolutePath)
                            if (aacEx.trackCount > 0) {
                                val outFmt = aacEx.getTrackFormat(0)
                                onLog("AUDIO encoded AAC-LC (${outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)}ch)")
                                PreparedAudio(aacTmp.absolutePath, aacTmp, false, 0, outFmt)
                            } else {
                                error("Encoded AAC file has no tracks")
                            }
                        } finally {
                            runCatching { aacEx.release() }
                        }
                    }
                }
                // Video encodes directly into temp file while audio runs concurrently
                PreparedAudio(null, null, false, -1, null)
            } else {
                PreparedAudio(
                    audioFilePath = null,
                    tempAudioFile = null,
                    useVideoUriDirectly = audioPlan.directPassthrough,
                    trackIndex = audioPlan.trackIndex,
                    audioFormat = audioPlan.audioFormat
                )
            }

            val videoOutTarget = partVideoOnlyFile ?: partFile
            transcodeAndMux(
                context = context,
                videoUri = uri,
                preparedAudio = directPreparedAudio,
                partFile = videoOutTarget,
                targetWidth = targetDims.width,
                targetHeight = targetDims.height,
                targetFps = targetFps,
                targetBitrate = targetBitrate,
                durationMs = item.durationMs,
                cfg = cfg,
                useHighProfile = useHighProfile,
                preferredEncoderName = preferredEnc,
                preferredHevcDecoderName = preferredDec,
                pipelineLabel = pipelineLabel,
                stopRequested = stopRequested,
                onProgress = onProgress,
                onLog = onLog
            )

            if (stopRequested.get()) throw ConversionStoppedException()

            if (audioFuture != null && partVideoOnlyFile != null) {
                val audioResult = audioFuture.get()
                if (stopRequested.get()) throw ConversionStoppedException()
                val finalAudio: PreparedAudio = if (audioResult.isSuccess) {
                    audioResult.getOrThrow()
                } else {
                    val err = audioResult.exceptionOrNull()?.message ?: "unknown audio codec"
                    onLog("AUDIO AAC transcode skipped ($err); attempting passthrough fallback")
                    runCatching { if (audioTempFile?.exists() == true) audioTempFile?.delete() }
                    if (audioPlan.canFallbackPassthrough && audioPlan.audioFormat != null) {
                        PreparedAudio(null, null, true, audioPlan.trackIndex, audioPlan.audioFormat)
                    } else {
                        PreparedAudio(null, null, false, -1, null)
                    }
                }
                remuxVideoAndAudio(
                    context = context,
                    videoOnlyFile = partVideoOnlyFile,
                    srcVideoUri = uri,
                    audio = finalAudio,
                    outPartFile = partFile,
                    cacheMb = cfg.ioCacheSizeMb,
                    stopRequested = stopRequested,
                    onLog = onLog
                )
            }

            if (stopRequested.get()) throw ConversionStoppedException()

            val finalLabel = writePartToDestination(
                context = context,
                partFile = partFile,
                displayName = item.displayName,
                parsed = parsed,
                cfg = cfg,
                stopRequested = stopRequested
            )
            onLog("DONE  ${item.displayName} -> $finalLabel")
            return finalLabel
        } finally {
            audioExecutor.shutdownNow()
            runCatching { if (partFile.exists()) partFile.delete() }
            runCatching { if (partVideoOnlyFile != null && partVideoOnlyFile.exists()) partVideoOnlyFile.delete() }
            runCatching { if (audioTempFile != null && audioTempFile.exists()) audioTempFile.delete() }
        }
    }

    private data class AudioPlan(
        val needsTranscode: Boolean,
        val directPassthrough: Boolean,
        val canFallbackPassthrough: Boolean,
        val trackIndex: Int,
        val audioFormat: MediaFormat?
    )

    private data class PreparedAudio(
        val audioFilePath: String?,
        val tempAudioFile: File?,
        val useVideoUriDirectly: Boolean,
        val trackIndex: Int,
        val audioFormat: MediaFormat?
    )

    private fun inspectAudioPlan(
        context: Context,
        srcUri: Uri,
        item: QueueItem,
        cfg: ConversionConfig,
        onLog: (String) -> Unit
    ): AudioPlan {
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(context, srcUri, null)
            var audioTrack = -1
            var audioFormat: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("audio/")) {
                    audioTrack = i
                    audioFormat = fmt
                    break
                }
            }
            if (audioTrack < 0 || audioFormat == null) {
                onLog("AUDIO none detected; producing video-only MP4")
                return AudioPlan(false, false, false, -1, null)
            }

            val mime = audioFormat.getString(MediaFormat.KEY_MIME) ?: ""
            val isMp4NativeAudio = mime.equals(MediaFormat.MIMETYPE_AUDIO_AAC, true)
            val isDolbyPassAllowed = mime.equals(MediaFormat.MIMETYPE_AUDIO_AC3, true) ||
                mime.equals(MediaFormat.MIMETYPE_AUDIO_EAC3, true)
            val canPass = isMp4NativeAudio || isDolbyPassAllowed

            val needsAudioDsp = cfg.downmixStereo ||
                cfg.audioChannelMode != AudioChannelMode.AUTO ||
                cfg.dialogueBoost != DialogueBoostMode.OFF ||
                cfg.nightModeDrc ||
                cfg.bassBoost

            val wantsDirectPassthrough = when (cfg.audioMode) {
                AudioMode.KEEP_ORIGINAL -> canPass
                AudioMode.AUTO_COMPATIBLE -> !needsAudioDsp && canPass
                AudioMode.CONVERT_AAC -> false
            }

            if (wantsDirectPassthrough) {
                onLog("AUDIO passthrough ($mime, ${item.audioChannels}ch)")
                return AudioPlan(false, true, true, audioTrack, audioFormat)
            }

            return AudioPlan(true, false, canPass, audioTrack, audioFormat)
        } finally {
            runCatching { extractor.release() }
        }
    }

    private fun remuxVideoAndAudio(
        context: Context,
        videoOnlyFile: File,
        srcVideoUri: Uri,
        audio: PreparedAudio,
        outPartFile: File,
        cacheMb: Int,
        stopRequested: AtomicBoolean,
        onLog: (String) -> Unit
    ) {
        val vEx = MediaExtractor()
        var aEx: MediaExtractor? = null
        var muxer: MediaMuxer? = null
        try {
            vEx.setDataSource(videoOnlyFile.absolutePath)
            var vTrack = -1
            var vFmt: MediaFormat? = null
            for (i in 0 until vEx.trackCount) {
                val fmt = vEx.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("video/")) {
                    vTrack = i
                    vFmt = fmt
                    break
                }
            }
            require(vTrack >= 0 && vFmt != null) { "Encoded video track missing for remux" }
            vEx.selectTrack(vTrack)

            muxer = MediaMuxer(outPartFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            val muxVideo = muxer.addTrack(vFmt)
            var muxAudio = -1
            if (audio.audioFormat != null && (audio.useVideoUriDirectly || audio.audioFilePath != null)) {
                val extractor = MediaExtractor()
                aEx = extractor
                if (audio.useVideoUriDirectly) {
                    extractor.setDataSource(context, srcVideoUri, null)
                    extractor.selectTrack(audio.trackIndex)
                } else {
                    extractor.setDataSource(audio.audioFilePath!!)
                    extractor.selectTrack(0)
                }
                val added = runCatching { muxer.addTrack(audio.audioFormat) }
                if (added.isSuccess) {
                    muxAudio = added.getOrThrow()
                } else {
                    onLog("MUXER rejected audio track (${added.exceptionOrNull()?.message}); continuing video-only")
                }
            }
            muxer.start()

            val poolBytes = (cacheMb.coerceIn(32, 256) * 4096).coerceIn(262_144, 1_048_576)
            val buf = ByteBuffer.allocateDirect(max(poolBytes, 2 * 1024 * 1024))
            val info = MediaCodec.BufferInfo()
            var audioDone = muxAudio < 0 || aEx == null

            while (true) {
                if (stopRequested.get()) throw ConversionStoppedException()
                val pts = vEx.sampleTime
                if (pts < 0L) break
                buf.clear()
                val size = try {
                    vEx.readSampleData(buf, 0)
                } catch (_: IllegalArgumentException) {
                    vEx.advance()
                    continue
                }
                if (size < 0) break
                info.offset = 0
                info.size = size
                info.presentationTimeUs = pts
                info.flags = if ((vEx.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                    MediaCodec.BUFFER_FLAG_KEY_FRAME
                } else 0
                muxer.writeSampleData(muxVideo, buf, info)
                if (!audioDone && aEx != null && muxAudio >= 0) {
                    audioDone = pumpAudioUpToPts(aEx, muxer, muxAudio, pts, buf, info, stopRequested)
                }
                vEx.advance()
            }
            if (!audioDone && aEx != null && muxAudio >= 0) {
                pumpAudioUpToPts(aEx, muxer, muxAudio, Long.MAX_VALUE, buf, info, stopRequested)
            }
        } finally {
            runCatching { muxer?.stop() }
            runCatching { muxer?.release() }
            runCatching { vEx.release() }
            runCatching { aEx?.release() }
        }
    }

    private fun transcodeAudioToM4a(
        context: Context,
        srcUri: Uri,
        audioTrack: Int,
        srcFormat: MediaFormat,
        outFile: File,
        cfg: ConversionConfig,
        stopRequested: AtomicBoolean,
        onLog: (String) -> Unit
    ) {
        val srcMime = srcFormat.getString(MediaFormat.KEY_MIME) ?: error("No audio mime")
        val sampleRate = if (srcFormat.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
            srcFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE).coerceIn(8000, 48000)
        } else 48000
        val inChannels = if (srcFormat.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
            srcFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
        } else 2
        val effectiveChannelMode = if (cfg.audioChannelMode != AudioChannelMode.AUTO) {
            cfg.audioChannelMode
        } else if (cfg.downmixStereo) {
            AudioChannelMode.DOWNMIX_2_0
        } else {
            AudioChannelMode.AUTO
        }
        val outChannels = when (effectiveChannelMode) {
            AudioChannelMode.UPMIX_5_1 -> 6
            AudioChannelMode.DOWNMIX_2_0 -> min(2, inChannels).coerceAtLeast(1)
            AudioChannelMode.AUTO -> if (inChannels <= 2) min(2, inChannels).coerceAtLeast(1) else min(6, inChannels)
        }
        val targetBitrateKbps = if (outChannels > 2) cfg.audioBitrate.surroundKbps else cfg.audioBitrate.stereoKbps
        val dspState = AudioDspState(
            sampleRate = sampleRate,
            dialogueGain = cfg.dialogueBoost.gainFactor,
            nightModeDrc = cfg.nightModeDrc,
            bassBoost = cfg.bassBoost
        )
        onLog("AUDIO DSP mode=${effectiveChannelMode.label} out=${outChannels}ch dlg=${cfg.dialogueBoost.label} drc=${cfg.nightModeDrc} bass=${cfg.bassBoost}")

        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null

        try {
            extractor.setDataSource(context, srcUri, null)
            extractor.selectTrack(audioTrack)

            decoder = MediaCodec.createDecoderByType(srcMime)
            runCatching { srcFormat.setInteger(MediaFormat.KEY_PRIORITY, 0) }
            decoder.configure(srcFormat, null, null, 0)
            decoder.start()

            val encFmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, sampleRate, outChannels).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, targetBitrateKbps * 1000)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536)
                setInteger(MediaFormat.KEY_PRIORITY, 0)
            }
            encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            encoder.configure(encFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            encoder.start()

            muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            var muxTrack = -1
            var muxStarted = false

            val decInfo = MediaCodec.BufferInfo()
            val encInfo = MediaCodec.BufferInfo()
            var decInputDone = false
            var decOutputDone = false
            var encInputEosSent = false
            var encOutputDone = false
            var lastDecPtsUs = 0L
            var actualInChannels = inChannels

            while (!encOutputDone) {
                if (stopRequested.get() || Thread.currentThread().isInterrupted) throw ConversionStoppedException()

                if (!decInputDone) {
                    val inIdx = decoder.dequeueInputBuffer(TIMEOUT_US)
                    if (inIdx >= 0) {
                        val buf = decoder.getInputBuffer(inIdx)
                        if (buf != null) {
                            val sampleSize = extractor.readSampleData(buf, 0)
                            if (sampleSize < 0) {
                                decoder.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                decInputDone = true
                            } else {
                                decoder.queueInputBuffer(inIdx, 0, sampleSize, extractor.sampleTime, 0)
                                extractor.advance()
                            }
                        }
                    }
                }

                if (!decOutputDone) {
                    val outIdx = decoder.dequeueOutputBuffer(decInfo, TIMEOUT_US)
                    if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        val fmt = decoder.outputFormat
                        if (fmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                            actualInChannels = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceIn(1, 8)
                        }
                    } else if (outIdx >= 0) {
                        val pcmBuf = decoder.getOutputBuffer(outIdx)
                        if (pcmBuf != null && decInfo.size > 0) {
                            lastDecPtsUs = decInfo.presentationTimeUs
                            pcmBuf.position(decInfo.offset)
                            pcmBuf.limit(decInfo.offset + decInfo.size)
                            val pcmBytes = processAudioPcm16(pcmBuf, actualInChannels, outChannels, dspState)
                            var offset = 0
                            while (offset < pcmBytes.size) {
                                if (stopRequested.get() || Thread.currentThread().isInterrupted) throw ConversionStoppedException()
                                val encInIdx = encoder.dequeueInputBuffer(TIMEOUT_US)
                                if (encInIdx >= 0) {
                                    val encInBuf = encoder.getInputBuffer(encInIdx)
                                    if (encInBuf != null) {
                                        val chunk = min(encInBuf.remaining(), pcmBytes.size - offset)
                                        encInBuf.clear()
                                        encInBuf.put(pcmBytes, offset, chunk)
                                        encoder.queueInputBuffer(encInIdx, 0, chunk, decInfo.presentationTimeUs, 0)
                                        offset += chunk
                                    }
                                } else {
                                    val status = drainAudioEncoder(encoder, muxer, encInfo, muxStarted, muxTrack) { fmt ->
                                        muxTrack = muxer.addTrack(fmt)
                                        muxer.start()
                                        muxStarted = true
                                    }
                                    if (status) {
                                        encOutputDone = true
                                        break
                                    }
                                }
                            }
                        }
                        decoder.releaseOutputBuffer(outIdx, false)
                        if ((decInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            decOutputDone = true
                            lastDecPtsUs = decInfo.presentationTimeUs
                        }
                    }
                }

                if (decOutputDone && !encInputEosSent) {
                    val encInIdx = encoder.dequeueInputBuffer(TIMEOUT_US)
                    if (encInIdx >= 0) {
                        encoder.queueInputBuffer(encInIdx, 0, 0, lastDecPtsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        encInputEosSent = true
                    }
                }

                val eos = drainAudioEncoder(encoder, muxer, encInfo, muxStarted, muxTrack) { fmt ->
                    muxTrack = muxer.addTrack(fmt)
                    muxer.start()
                    muxStarted = true
                }
                if (eos) encOutputDone = true
            }
            onLog("AUDIO AAC pre-encode complete (${outFile.length() / 1024} KB)")
        } finally {
            runCatching { decoder?.stop() }
            runCatching { decoder?.release() }
            runCatching { encoder?.stop() }
            runCatching { encoder?.release() }
            runCatching { muxer?.stop() }
            runCatching { muxer?.release() }
            runCatching { extractor.release() }
        }
    }

    private fun drainAudioEncoder(
        encoder: MediaCodec,
        muxer: MediaMuxer,
        info: MediaCodec.BufferInfo,
        muxStarted: Boolean,
        muxTrack: Int,
        onFormatReady: (MediaFormat) -> Unit
    ): Boolean {
        while (true) {
            val idx = encoder.dequeueOutputBuffer(info, DRAIN_TIMEOUT_US)
            if (idx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                return false
            } else if (idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!muxStarted) onFormatReady(encoder.outputFormat)
            } else if (idx >= 0) {
                val outBuf = encoder.getOutputBuffer(idx)
                if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                    info.size = 0
                }
                if (outBuf != null && info.size > 0 && muxStarted && muxTrack >= 0) {
                    outBuf.position(info.offset)
                    outBuf.limit(info.offset + info.size)
                    muxer.writeSampleData(muxTrack, outBuf, info)
                }
                val eos = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                encoder.releaseOutputBuffer(idx, false)
                if (eos) return true
            }
        }
    }

    private class AudioDspState(
        sampleRate: Int,
        val dialogueGain: Float,
        val nightModeDrc: Boolean,
        val bassBoost: Boolean
    ) {
        // Single-pole 120 Hz low-pass coefficient for LFE / bass shelf extraction
        val lpAlpha: Float = (2.0 * Math.PI * 120.0 / sampleRate.coerceAtLeast(8000)).toFloat().coerceIn(0.005f, 0.25f)
        var lfeState: Float = 0f
        var bassStateL: Float = 0f
        var bassStateR: Float = 0f
        // Fast-attack, slow-release envelope follower for Night Mode DRC
        var env: Float = 0.05f
        val attackCoeff: Float = 0.015f
        val releaseCoeff: Float = 0.00025f

        val hasProcessing: Boolean
            get() = dialogueGain > 1.01f || nightModeDrc || bassBoost
    }

    private fun processAudioPcm16(
        pcmBuf: ByteBuffer,
        inCh: Int,
        outCh: Int,
        dsp: AudioDspState
    ): ByteArray {
        val len = pcmBuf.remaining()
        val raw = ByteArray(len)
        pcmBuf.get(raw)
        if (len == 0 || inCh <= 0 || outCh <= 0) return raw
        if (inCh == outCh && !dsp.hasProcessing) return raw

        val frames = len / (2 * inCh)
        val out = ByteArray(frames * 2 * outCh)
        val chSamples = FloatArray(max(6, outCh))

        for (f in 0 until frames) {
            val baseIn = f * 2 * inCh
            val baseOut = f * 2 * outCh

            fun readIn(ch: Int): Float {
                val idx = baseIn + ch * 2
                if (idx + 1 >= raw.size) return 0f
                return (((raw[idx + 1].toInt() shl 8) or (raw[idx].toInt() and 0xFF)).toShort().toInt()) / 32768f
            }

            if (outCh == 2 && inCh >= 6) {
                // ITU 5.1 -> Stereo downmix with optional dialogue focus on center channel
                val c = readIn(2) * 0.707f * dsp.dialogueGain
                chSamples[0] = readIn(0) + c + readIn(4) * 0.707f
                chSamples[1] = readIn(1) + c + readIn(5) * 0.707f
            } else if (outCh == 6 && inCh <= 2) {
                // Real matrix Stereo -> 5.1 Cinema Surround upmix
                val l = readIn(0)
                val r = if (inCh >= 2) readIn(1) else l
                val mid = (l + r) * 0.5f
                val side = (l - r) * 0.5f
                // Low-pass filter mono sum for dedicated LFE subwoofer channel
                dsp.lfeState += dsp.lpAlpha * (mid - dsp.lfeState)
                chSamples[0] = l * 0.88f
                chSamples[1] = r * 0.88f
                chSamples[2] = mid * dsp.dialogueGain
                chSamples[3] = dsp.lfeState * (if (dsp.bassBoost) 1.35f else 0.9f)
                chSamples[4] = side * 0.65f
                chSamples[5] = -side * 0.65f
            } else {
                for (c in 0 until outCh) {
                    var s = readIn(min(c, inCh - 1))
                    if (outCh == 6 && c == 2) {
                        s *= dsp.dialogueGain
                    } else if (outCh == 6 && c == 3 && dsp.bassBoost) {
                        s *= 1.4f
                    }
                    chSamples[c] = s
                }
                if (outCh == 2 && dsp.dialogueGain > 1.01f) {
                    val mid = (chSamples[0] + chSamples[1]) * 0.5f
                    val boost = mid * (dsp.dialogueGain - 1.0f) * 0.7f
                    chSamples[0] += boost
                    chSamples[1] += boost
                }
            }

            if (dsp.bassBoost && outCh == 2) {
                dsp.bassStateL += dsp.lpAlpha * (chSamples[0] - dsp.bassStateL)
                dsp.bassStateR += dsp.lpAlpha * (chSamples[1] - dsp.bassStateR)
                chSamples[0] += dsp.bassStateL * 0.45f
                chSamples[1] += dsp.bassStateR * 0.45f
            }

            if (dsp.nightModeDrc) {
                var peak = 0f
                for (c in 0 until outCh) {
                    val a = kotlin.math.abs(chSamples[c])
                    if (a > peak) peak = a
                }
                val coeff = if (peak > dsp.env) dsp.attackCoeff else dsp.releaseCoeff
                dsp.env += coeff * (peak - dsp.env)
                // Gentle target-RMS leveler: boosts quiet speech up to ~2.4x, tames loud peaks cleanly
                val target = 0.22f
                val gain = (target / dsp.env.coerceAtLeast(0.06f)).coerceIn(0.45f, 2.4f)
                for (c in 0 until outCh) {
                    chSamples[c] *= gain
                }
            }

            for (c in 0 until outCh) {
                // Soft-knee limiter to prevent harsh digital clipping
                val s = chSamples[c]
                val limited = when {
                    s > 0.92f -> 0.92f + (s - 0.92f) / (1f + (s - 0.92f) * 4f) * 0.08f
                    s < -0.92f -> -0.92f + (s + 0.92f) / (1f + (-s - 0.92f) * 4f) * 0.08f
                    else -> s
                }
                val pcm = (limited * 32767f).toInt().coerceIn(-32768, 32767)
                val idxOut = baseOut + c * 2
                out[idxOut] = (pcm and 0xFF).toByte()
                out[idxOut + 1] = ((pcm ushr 8) and 0xFF).toByte()
            }
        }
        return out
    }

    private fun transcodeAndMux(
        context: Context,
        videoUri: Uri,
        preparedAudio: PreparedAudio,
        partFile: File,
        targetWidth: Int,
        targetHeight: Int,
        targetFps: Float,
        targetBitrate: Int,
        durationMs: Long,
        cfg: ConversionConfig,
        useHighProfile: Boolean,
        preferredEncoderName: String?,
        preferredHevcDecoderName: String?,
        pipelineLabel: String,
        stopRequested: AtomicBoolean,
        onProgress: (pct: Float, speedText: String, pipelineLabel: String) -> Unit,
        onLog: (String) -> Unit
    ) {
        val videoExtractor = MediaExtractor()
        var audioExtractor: MediaExtractor? = null
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var glPipeline: GlSurfacePipeline? = null
        var muxer: MediaMuxer? = null

        try {
            videoExtractor.setDataSource(context, videoUri, null)
            var videoTrackIndex = -1
            var inputVideoFormat: MediaFormat? = null
            for (i in 0 until videoExtractor.trackCount) {
                val fmt = videoExtractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("video/")) {
                    videoTrackIndex = i
                    inputVideoFormat = fmt
                    break
                }
            }
            require(videoTrackIndex >= 0 && inputVideoFormat != null) { "No video track found in source" }
            videoExtractor.selectTrack(videoTrackIndex)

            val encFormat = buildAvcOutputFormat(targetWidth, targetHeight, targetFps, targetBitrate, useHighProfile)
            val fallbackEncFormat = buildFallbackAvcFormat(targetWidth, targetHeight, targetFps, targetBitrate)
            encoder = if (!preferredEncoderName.isNullOrBlank()) {
                runCatching { MediaCodec.createByCodecName(preferredEncoderName) }
                    .getOrElse { MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC) }
            } else {
                MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            }
            try {
                encoder.configure(encFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            } catch (_: Throwable) {
                onLog("AVC High explicit constraint rejected by chip; falling back to universal AVC profile")
                try {
                    encoder.reset()
                    encoder.configure(fallbackEncFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                } catch (_: Throwable) {
                    runCatching { encoder?.release() }
                    onLog("Vendor encoder rejected config; switching to Android system AVC encoder")
                    encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
                    encoder.configure(fallbackEncFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                }
            }

            val encInputSurface = encoder.createInputSurface()
            glPipeline = GlSurfacePipeline(
                encoderInputSurface = encInputSurface,
                applySoftTonemap = cfg.force8BitSdr
            )
            encoder.start()

            val srcMime = inputVideoFormat.getString(MediaFormat.KEY_MIME)!!
            decoder = if (srcMime.equals(MediaFormat.MIMETYPE_VIDEO_HEVC, true) && !preferredHevcDecoderName.isNullOrBlank()) {
                runCatching { MediaCodec.createByCodecName(preferredHevcDecoderName) }
                    .getOrElse { MediaCodec.createDecoderByType(srcMime) }
            } else {
                MediaCodec.createDecoderByType(srcMime)
            }
            // Request maximum hardware decode clock rate when supported, with clean API 24+ fallback
            runCatching {
                inputVideoFormat.setInteger(MediaFormat.KEY_OPERATING_RATE, Short.MAX_VALUE.toInt())
                inputVideoFormat.setInteger(MediaFormat.KEY_PRIORITY, 0)
            }
            try {
                decoder.configure(inputVideoFormat, glPipeline.decoderOutputSurface, null, 0)
            } catch (_: Throwable) {
                val cleanInputFormat = videoExtractor.getTrackFormat(videoTrackIndex)
                try {
                    decoder.reset()
                    decoder.configure(cleanInputFormat, glPipeline.decoderOutputSurface, null, 0)
                } catch (_: Throwable) {
                    runCatching { decoder?.release() }
                    decoder = MediaCodec.createDecoderByType(srcMime)
                    decoder.configure(cleanInputFormat, glPipeline.decoderOutputSurface, null, 0)
                }
            }
            decoder.start()

            muxer = MediaMuxer(partFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            var muxVideoTrack = -1
            var muxAudioTrack = -1
            var muxStarted = false

            if (preparedAudio.audioFormat != null && (preparedAudio.useVideoUriDirectly || preparedAudio.audioFilePath != null)) {
                val aex = MediaExtractor()
                audioExtractor = aex
                if (preparedAudio.useVideoUriDirectly) {
                    aex.setDataSource(context, videoUri, null)
                    aex.selectTrack(preparedAudio.trackIndex)
                } else {
                    aex.setDataSource(preparedAudio.audioFilePath!!)
                    aex.selectTrack(0)
                }
            }

            val decInfo = MediaCodec.BufferInfo()
            val encInfo = MediaCodec.BufferInfo()
            // Single pooled direct ByteBuffer + BufferInfo reused across the entire transcode (zero GC churn)
            val audioPoolBytes = (cfg.ioCacheSizeMb.coerceIn(32, 256) * 4096).coerceIn(262_144, 1_048_576)
            val audioScratchBuf = ByteBuffer.allocateDirect(audioPoolBytes)
            val audioScratchInfo = MediaCodec.BufferInfo()
            var decInputDone = false
            var decOutputDone = false
            var encOutputDone = false
            var audioPassthroughDone = audioExtractor == null

            val totalUs = max(1L, durationMs * 1000L)
            val wallStartMs = SystemClock.elapsedRealtime()
            var lastUiMs = 0L
            var maxReportedPct = 0f
            var emaSpeed = 0.0

            while (!encOutputDone) {
                if (stopRequested.get()) throw ConversionStoppedException()

                if (!decInputDone) {
                    val inIdx = decoder.dequeueInputBuffer(TIMEOUT_US)
                    if (inIdx >= 0) {
                        val buf = decoder.getInputBuffer(inIdx)
                        if (buf != null) {
                            val size = videoExtractor.readSampleData(buf, 0)
                            if (size < 0) {
                                decoder.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                decInputDone = true
                            } else {
                                decoder.queueInputBuffer(inIdx, 0, size, videoExtractor.sampleTime, 0)
                                videoExtractor.advance()
                            }
                        }
                    }
                }

                if (!decOutputDone) {
                    val outIdx = decoder.dequeueOutputBuffer(decInfo, TIMEOUT_US)
                    if (outIdx >= 0) {
                        val render = decInfo.size != 0
                        decoder.releaseOutputBuffer(outIdx, render)
                        if (render) {
                            if (glPipeline.awaitNewImage()) {
                                glPipeline.drawFrame(
                                    targetWidth,
                                    targetHeight,
                                    decInfo.presentationTimeUs * 1000L
                                )
                            }
                        }
                        if ((decInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            decOutputDone = true
                            encoder.signalEndOfInputStream()
                        }
                    }
                }

                while (true) {
                    if (stopRequested.get()) throw ConversionStoppedException()
                    val encIdx = encoder.dequeueOutputBuffer(encInfo, DRAIN_TIMEOUT_US)
                    if (encIdx == MediaCodec.INFO_TRY_AGAIN_LATER) break
                    if (encIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        if (!muxStarted) {
                            muxVideoTrack = muxer.addTrack(encoder.outputFormat)
                            if (audioExtractor != null && preparedAudio.audioFormat != null) {
                                val addedAudio = runCatching { muxer.addTrack(preparedAudio.audioFormat) }
                                if (addedAudio.isSuccess) {
                                    muxAudioTrack = addedAudio.getOrThrow()
                                } else {
                                    onLog("MUXER rejected audio track (${addedAudio.exceptionOrNull()?.message}); continuing video-only")
                                    audioPassthroughDone = true
                                }
                            }
                            muxer.start()
                            muxStarted = true
                        }
                    } else if (encIdx >= 0) {
                        val encodedBuf = encoder.getOutputBuffer(encIdx)
                        if ((encInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                            encInfo.size = 0
                        }
                        if (encodedBuf != null && encInfo.size > 0 && muxStarted) {
                            encodedBuf.position(encInfo.offset)
                            encodedBuf.limit(encInfo.offset + encInfo.size)
                            muxer.writeSampleData(muxVideoTrack, encodedBuf, encInfo)

                            // Interleave audio packets cleanly up to current video PTS using pooled direct buffer
                            if (!audioPassthroughDone && audioExtractor != null && muxAudioTrack >= 0) {
                                audioPassthroughDone = pumpAudioUpToPts(
                                    audioExtractor,
                                    muxer,
                                    muxAudioTrack,
                                    encInfo.presentationTimeUs,
                                    audioScratchBuf,
                                    audioScratchInfo,
                                    stopRequested
                                )
                            }

                            val nowMs = SystemClock.elapsedRealtime()
                            if (nowMs - lastUiMs >= 160L) {
                                lastUiMs = nowMs
                                val rawPct = ((encInfo.presentationTimeUs.toDouble() / totalUs.toDouble()) * 100.0)
                                    .toFloat().coerceIn(0f, 99.5f)
                                if (rawPct > maxReportedPct) {
                                    maxReportedPct = rawPct
                                }
                                val elapsedSec = max(0.25, (nowMs - wallStartMs) / 1000.0)
                                val mediaSec = encInfo.presentationTimeUs / 1_000_000.0
                                val instantSpeed = (mediaSec / elapsedSec).coerceIn(0.1, 30.0)
                                emaSpeed = if (emaSpeed <= 0.0) instantSpeed else (emaSpeed * 0.72 + instantSpeed * 0.28)
                                val speed = String.format("%.1fx", emaSpeed)
                                onProgress(maxReportedPct, speed, pipelineLabel)
                            }
                        }
                        val eos = (encInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
                        encoder.releaseOutputBuffer(encIdx, false)
                        if (eos) {
                            encOutputDone = true
                            break
                        }
                    }
                }
            }

            if (muxStarted && !audioPassthroughDone && audioExtractor != null && muxAudioTrack >= 0) {
                pumpAudioUpToPts(
                    audioExtractor,
                    muxer,
                    muxAudioTrack,
                    Long.MAX_VALUE,
                    audioScratchBuf,
                    audioScratchInfo,
                    stopRequested
                )
            }
            onProgress(100f, "DONE", pipelineLabel)
        } finally {
            runCatching { decoder?.stop() }
            runCatching { decoder?.release() }
            runCatching { encoder?.stop() }
            runCatching { encoder?.release() }
            runCatching { glPipeline?.release() }
            runCatching { muxer?.stop() }
            runCatching { muxer?.release() }
            runCatching { videoExtractor.release() }
            runCatching { audioExtractor?.release() }
        }
    }

    private fun pumpAudioUpToPts(
        extractor: MediaExtractor,
        muxer: MediaMuxer,
        muxAudioTrack: Int,
        maxPtsUs: Long,
        buf: ByteBuffer,
        info: MediaCodec.BufferInfo,
        stopRequested: AtomicBoolean
    ): Boolean {
        while (true) {
            if (stopRequested.get()) throw ConversionStoppedException()
            val pts = extractor.sampleTime
            if (pts < 0L) return true
            if (pts > maxPtsUs) return false
            buf.clear()
            val sampleSize = try {
                extractor.readSampleData(buf, 0)
            } catch (_: IllegalArgumentException) {
                // Packet larger than scratch buffer — advance cleanly without crashing muxer
                extractor.advance()
                continue
            }
            if (sampleSize < 0) return true
            info.offset = 0
            info.size = sampleSize
            info.presentationTimeUs = pts
            info.flags = if ((extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) {
                MediaCodec.BUFFER_FLAG_KEY_FRAME
            } else 0
            muxer.writeSampleData(muxAudioTrack, buf, info)
            extractor.advance()
        }
    }

    private fun buildAvcOutputFormat(
        width: Int,
        height: Int,
        fps: Float,
        bitrateBps: Int,
        useHighProfile: Boolean
    ): MediaFormat {
        val level = when {
            fps > 62.0f -> MediaCodecInfo.CodecProfileLevel.AVCLevel51
            fps > 30.05f -> MediaCodecInfo.CodecProfileLevel.AVCLevel42
            else -> MediaCodecInfo.CodecProfileLevel.AVCLevel41
        }
        val profile = if (useHighProfile) {
            MediaCodecInfo.CodecProfileLevel.AVCProfileHigh
        } else {
            MediaCodecInfo.CodecProfileLevel.AVCProfileMain
        }
        val fpsInt = fps.toInt().coerceIn(24, 120)
        return MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrateBps)
            setInteger(MediaFormat.KEY_FRAME_RATE, fpsInt)
            setInteger(MediaFormat.KEY_OPERATING_RATE, Short.MAX_VALUE.toInt())
            setInteger(MediaFormat.KEY_PRIORITY, 0)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            setInteger(MediaFormat.KEY_PROFILE, profile)
            setInteger(MediaFormat.KEY_LEVEL, level)
            setInteger(MediaFormat.KEY_BITRATE_MODE, MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR)
        }
    }

    private fun buildFallbackAvcFormat(
        width: Int,
        height: Int,
        fps: Float,
        bitrateBps: Int
    ): MediaFormat {
        val fpsInt = fps.toInt().coerceIn(24, 60)
        return MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitrateBps)
            setInteger(MediaFormat.KEY_FRAME_RATE, fpsInt)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
        }
    }

    private fun writePartToDestination(
        context: Context,
        partFile: File,
        displayName: String,
        parsed: com.iv300.converter.core.ParsedMediaName,
        cfg: ConversionConfig,
        stopRequested: AtomicBoolean
    ): String {
        val outName = if (cfg.plexLayout) {
            parsed.outputFilename
        } else {
            PlexMediaParser.sanitizeFilename(displayName.substringBeforeLast('.')) + "_iv300.mp4"
        }

        val treeUriStr = cfg.outputTreeUri
        if (!treeUriStr.isNullOrBlank()) {
            val treeUri = Uri.parse(treeUriStr)
            var dir = DocumentFile.fromTreeUri(context, treeUri)
                ?: error("Selected output folder is inaccessible")
            val folders = if (cfg.plexLayout) parsed.folderSegments else listOf("IV300 Library")
            for (seg in folders) {
                dir = dir.findFile(seg)?.takeIf { it.isDirectory }
                    ?: dir.createDirectory(seg)
                    ?: error("Failed to create folder $seg")
            }
            dir.findFile(outName)?.delete()
            val targetDoc = dir.createFile("video/mp4", outName)
                ?: error("Failed to create output file $outName")
            val ioCopyBytes = (cfg.ioCacheSizeMb.coerceIn(32, 256) * 8192).coerceIn(262_144, 2_097_152)
            var succeeded = false
            try {
                context.contentResolver.openOutputStream(targetDoc.uri)?.use { out ->
                    FileInputStream(partFile).use { inp ->
                        val buf = ByteArray(ioCopyBytes)
                        while (true) {
                            if (stopRequested.get()) throw ConversionStoppedException()
                            val n = inp.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                        }
                        out.flush()
                    }
                } ?: error("Cannot open output stream for $outName")
                succeeded = true
            } finally {
                if (!succeeded) {
                    runCatching { targetDoc.delete() }
                }
            }
            return if (cfg.plexLayout) parsed.relativePath else outName
        }

        // Default: save to Android Movies/IV300 Library via MediaStore (scoped storage safe)
        val relSubPath = if (cfg.plexLayout) {
            "Movies/" + parsed.folderSegments.joinToString("/")
        } else {
            "Movies/IV300 Library"
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, outName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, relSubPath)
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val itemUri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: error("MediaStore insert failed")
            val ioCopyBytes = (cfg.ioCacheSizeMb.coerceIn(32, 256) * 8192).coerceIn(262_144, 2_097_152)
            var ok = false
            try {
                resolver.openOutputStream(itemUri)?.use { out ->
                    FileInputStream(partFile).use { inp ->
                        val buf = ByteArray(ioCopyBytes)
                        while (true) {
                            if (stopRequested.get()) throw ConversionStoppedException()
                            val n = inp.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                        }
                        out.flush()
                    }
                } ?: error("Cannot write MediaStore output stream")
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(itemUri, values, null, null)
                ok = true
            } finally {
                if (!ok) {
                    runCatching { resolver.delete(itemUri, null, null) }
                }
            }
            return "$relSubPath/$outName"
        } else {
            @Suppress("DEPRECATION")
            val publicMovies = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES)
            val sub = if (cfg.plexLayout) parsed.folderSegments.joinToString(File.separator) else "IV300 Library"
            val candidateDir = File(publicMovies, sub)
            val destDir = if (runCatching { candidateDir.mkdirs(); candidateDir.exists() && candidateDir.canWrite() }.getOrDefault(false)) {
                candidateDir
            } else {
                val appMovies = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: context.filesDir
                File(appMovies, sub).apply { mkdirs() }
            }
            val destFile = File(destDir, outName)
            val tempDest = File(destDir, "$outName.part")
            val ioCopyBytes = (cfg.ioCacheSizeMb.coerceIn(32, 256) * 8192).coerceIn(262_144, 2_097_152)
            var ok = false
            try {
                tempDest.outputStream().use { out ->
                    FileInputStream(partFile).use { inp ->
                        val buf = ByteArray(ioCopyBytes)
                        while (true) {
                            if (stopRequested.get()) throw ConversionStoppedException()
                            val n = inp.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                        }
                        out.flush()
                    }
                }
                if (destFile.exists()) destFile.delete()
                if (!tempDest.renameTo(destFile)) {
                    tempDest.copyTo(destFile, overwrite = true)
                    tempDest.delete()
                }
                ok = true
            } finally {
                if (!ok) {
                    runCatching { if (tempDest.exists()) tempDest.delete() }
                }
            }
            return destFile.absolutePath
        }
    }
}
