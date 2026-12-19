package com.iv300.converter.hardware

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.StatFs
import com.iv300.converter.engine.SnapdragonCapabilities
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.DeviceHardwareReport
import com.iv300.converter.model.EncoderMode
import com.iv300.converter.model.OptimizationRecommendation
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.UiAnimationTier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * Inspects real Android device hardware (RAM, CPU cores, available storage, GPU/SoC/ABI,
 * and hardware H.264 codecs across Snapdragon, Tensor, Exynos, MediaTek, Kirin, and x86)
 * off the main thread and computes an optimal runtime tuning profile for IV300 Converter.
 */
object HardwareOptimizer {

    @Volatile
    private var cachedReport: DeviceHardwareReport? = null

    suspend fun detectHardware(
        context: Context,
        maxDisplayHz: Float,
        forceRefresh: Boolean = false
    ): DeviceHardwareReport = withContext(Dispatchers.Default) {
        if (!forceRefresh) {
            cachedReport?.let { return@withContext it }
        }

        val appCtx = context.applicationContext
        val am = appCtx.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val totalRamMb = (memInfo.totalMem / (1024L * 1024L)).coerceAtLeast(1024L)
        val availRamMb = (memInfo.availMem / (1024L * 1024L)).coerceAtLeast(256L)

        val cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(2)

        val availStorageGb = runCatching {
            val stat = StatFs(Environment.getDataDirectory().path)
            stat.availableBytes.toDouble() / (1024.0 * 1024.0 * 1024.0)
        }.getOrDefault(8.0)

        val abi = Build.SUPPORTED_ABIS.firstOrNull().orEmpty().ifBlank { "arm64-v8a" }
        val hwProfile = SnapdragonCapabilities.detect()
        val hwLower = "${Build.HARDWARE} ${hwProfile.socName}".lowercase()
        val gpuHint = when {
            hwProfile.isSnapdragon -> "Adreno GPU · $abi"
            hwLower.contains("tensor") || hwLower.contains("gs101") || hwLower.contains("gs201") || hwLower.contains("zuma") -> "Tensor Mali/Immortalis GPU · $abi"
            hwLower.contains("exynos") || hwLower.contains("s5e") -> "Xclipse/Mali GPU · $abi"
            hwLower.contains("mt") || hwLower.contains("dimensity") || hwLower.contains("helio") -> "Immortalis/Mali GPU · $abi"
            hwLower.contains("kirin") || hwLower.contains("hi36") || hwLower.contains("hi62") -> "Maleoon/Mali GPU · $abi"
            abi.startsWith("x86") -> "x86/Desktop GPU · $abi"
            else -> "${Build.HARDWARE.uppercase()} · $abi"
        }

        val report = DeviceHardwareReport(
            deviceName = hwProfile.deviceName,
            socName = hwProfile.socName,
            gpuAndArch = gpuHint,
            cpuCores = cpuCores,
            totalRamMb = totalRamMb,
            availableRamMb = availRamMb,
            availableStorageGb = (availStorageGb * 10.0).roundToInt() / 10.0,
            maxDisplayHz = maxDisplayHz.coerceAtLeast(60f),
            isSnapdragon = hwProfile.isSnapdragon,
            isQtiAvcEncoder = hwProfile.isQtiAvcEncoder,
            avcEncoderName = hwProfile.avcEncoderName,
            hevcDecoderName = hwProfile.hevcDecoderName
        )
        cachedReport = report
        report
    }

    /**
     * Pure deterministic hardware tuning heuristic — unit-tested across low-end,
     * mid-range (8-core 8–12GB Android devices), and flagship tiers.
     */
    fun computeOptimization(report: DeviceHardwareReport): OptimizationRecommendation {
        val ramGb = report.totalRamMb / 1024.0
        val highRam = ramGb >= 10.0
        val midRam = ramGb >= 6.0
        val lowStorage = report.availableStorageGb < 4.0

        val threads = when {
            report.cpuCores >= 8 && highRam -> 6
            report.cpuCores >= 8 && midRam -> 4
            report.cpuCores >= 6 -> 4
            else -> 2
        }

        val cacheMb = when {
            lowStorage -> 32
            highRam && report.availableStorageGb >= 16.0 -> 192
            midRam && report.availableStorageGb >= 8.0 -> 128
            ramGb >= 4.0 -> 64
            else -> 32
        }

        val hasHardwareAvc = report.isQtiAvcEncoder || report.isSnapdragon || !report.avcEncoderName.isNullOrBlank()
        val encoderMode = if (hasHardwareAvc) {
            EncoderMode.SNAPDRAGON_QTI
        } else {
            EncoderMode.COMPAT_AVC
        }

        val preset = when {
            hasHardwareAvc && report.cpuCores >= 8 && midRam -> QualityPreset.BALANCED
            report.cpuCores <= 4 || ramGb < 4.0 -> QualityPreset.FAST
            else -> QualityPreset.BALANCED
        }

        val animTier = when {
            report.maxDisplayHz >= 90f && midRam -> UiAnimationTier.FULL_120HZ
            ramGb >= 4.0 -> UiAnimationTier.BALANCED_60HZ
            else -> UiAnimationTier.REDUCED
        }

        val tierLabel = when {
            highRam && report.cpuCores >= 8 -> "FLAGSHIP · 120HZ"
            midRam && report.cpuCores >= 6 -> "HIGH PERFORMANCE"
            else -> "EFFICIENCY TUNED"
        }

        val encShort = when {
            report.isQtiAvcEncoder || report.isSnapdragon -> "Snapdragon QTI"
            !report.avcEncoderName.isNullOrBlank() -> "HW AVC"
            else -> "Compat AVC"
        }
        val summary = "Tuned for ${report.cpuCores}-core · ${ramGb.roundToInt()}GB RAM: " +
            "$threads threads, ${cacheMb}MB cache, $encShort, ${animTier.label}"

        return OptimizationRecommendation(
            conversionThreads = threads,
            ioCacheSizeMb = cacheMb,
            encoderMode = encoderMode,
            preset = preset,
            uiAnimationTier = animTier,
            lock120HzUi = animTier == UiAnimationTier.FULL_120HZ,
            tierLabel = tierLabel,
            summaryMessage = summary
        )
    }

    fun applyRecommendation(
        current: ConversionConfig,
        rec: OptimizationRecommendation
    ): ConversionConfig {
        return current.copy(
            encoderMode = rec.encoderMode,
            preset = rec.preset,
            conversionThreads = rec.conversionThreads,
            ioCacheSizeMb = rec.ioCacheSizeMb,
            uiAnimationTier = rec.uiAnimationTier,
            lock120HzUi = rec.lock120HzUi,
            hardwareOptimized = true,
            lastOptimizedSummary = rec.summaryMessage
        )
    }

    /**
     * Scores hardware specs into Low / Medium / High / Extreme performance presets.
     */
    fun recommendPerformancePreset(report: DeviceHardwareReport): com.iv300.converter.model.PerformancePreset {
        val ramGb = report.totalRamMb / 1024.0
        if (report.cpuCores <= 4 || ramGb < 4.0) {
            return com.iv300.converter.model.PerformancePreset.LOW
        }
        var score = 0
        if (report.cpuCores >= 8) score += 2 else if (report.cpuCores >= 6) score += 1
        if (ramGb >= 10.0) score += 3 else if (ramGb >= 7.5) score += 2 else if (ramGb >= 5.5) score += 1
        if (report.isQtiAvcEncoder || report.isSnapdragon || !report.avcEncoderName.isNullOrBlank()) score += 2
        if (report.maxDisplayHz >= 110f) score += 2 else if (report.maxDisplayHz >= 85f) score += 1

        return when {
            score >= 8 -> com.iv300.converter.model.PerformancePreset.EXTREME
            score >= 5 -> com.iv300.converter.model.PerformancePreset.HIGH
            score >= 3 -> com.iv300.converter.model.PerformancePreset.MEDIUM
            else -> com.iv300.converter.model.PerformancePreset.LOW
        }
    }

    fun stepDownPreset(
        current: com.iv300.converter.model.PerformancePreset
    ): com.iv300.converter.model.PerformancePreset? = when (current) {
        com.iv300.converter.model.PerformancePreset.EXTREME -> com.iv300.converter.model.PerformancePreset.HIGH
        com.iv300.converter.model.PerformancePreset.HIGH -> com.iv300.converter.model.PerformancePreset.MEDIUM
        com.iv300.converter.model.PerformancePreset.MEDIUM -> com.iv300.converter.model.PerformancePreset.LOW
        com.iv300.converter.model.PerformancePreset.LOW -> null
    }
}
