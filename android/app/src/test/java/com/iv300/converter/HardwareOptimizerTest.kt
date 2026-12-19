package com.iv300.converter

import com.iv300.converter.hardware.HardwareOptimizer
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.DeviceHardwareReport
import com.iv300.converter.model.EncoderMode
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.UiAnimationTier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HardwareOptimizerTest {

    @Test
    fun optimizesFlagship12GbAndroidPhone() {
        val report = DeviceHardwareReport(
            deviceName = "Android Flagship (8-core)",
            socName = "SM7635",
            gpuAndArch = "Adreno GPU · arm64-v8a",
            cpuCores = 8,
            totalRamMb = 12288L,
            availableRamMb = 6200L,
            availableStorageGb = 64.5,
            maxDisplayHz = 120f,
            isSnapdragon = true,
            isQtiAvcEncoder = true,
            avcEncoderName = "c2.qti.avc.encoder",
            hevcDecoderName = "c2.qti.hevc.decoder"
        )

        val rec = HardwareOptimizer.computeOptimization(report)
        assertEquals(6, rec.conversionThreads)
        assertEquals(192, rec.ioCacheSizeMb)
        assertEquals(EncoderMode.SNAPDRAGON_QTI, rec.encoderMode)
        assertEquals(QualityPreset.BALANCED, rec.preset)
        assertEquals(UiAnimationTier.FULL_120HZ, rec.uiAnimationTier)
        assertTrue(rec.lock120HzUi)

        val applied = HardwareOptimizer.applyRecommendation(ConversionConfig(), rec)
        assertTrue(applied.hardwareOptimized)
        assertEquals(6, applied.conversionThreads)
        assertEquals(192, applied.ioCacheSizeMb)
    }

    @Test
    fun optimizesMidRange8GbSnapdragonPhone() {
        val report = DeviceHardwareReport(
            deviceName = "Android Mid-Range (8-core)",
            socName = "SM7550",
            gpuAndArch = "Adreno GPU · arm64-v8a",
            cpuCores = 8,
            totalRamMb = 8192L,
            availableRamMb = 3400L,
            availableStorageGb = 18.0,
            maxDisplayHz = 120f,
            isSnapdragon = true,
            isQtiAvcEncoder = true,
            avcEncoderName = "c2.qti.avc.encoder",
            hevcDecoderName = "c2.qti.hevc.decoder"
        )

        val rec = HardwareOptimizer.computeOptimization(report)
        assertEquals(4, rec.conversionThreads)
        assertEquals(128, rec.ioCacheSizeMb)
        assertEquals(UiAnimationTier.FULL_120HZ, rec.uiAnimationTier)
    }

    @Test
    fun optimizesLowRamLowStorageBudgetDeviceSafely() {
        val report = DeviceHardwareReport(
            deviceName = "Generic Budget Phone",
            socName = "MT6765",
            gpuAndArch = "Mali GPU · armeabi-v7a",
            cpuCores = 4,
            totalRamMb = 3072L,
            availableRamMb = 900L,
            availableStorageGb = 2.1,
            maxDisplayHz = 60f,
            isSnapdragon = false,
            isQtiAvcEncoder = false,
            avcEncoderName = null,
            hevcDecoderName = null
        )

        val rec = HardwareOptimizer.computeOptimization(report)
        assertEquals(2, rec.conversionThreads)
        assertEquals(32, rec.ioCacheSizeMb)
        assertEquals(EncoderMode.COMPAT_AVC, rec.encoderMode)
        assertEquals(QualityPreset.FAST, rec.preset)
        assertEquals(UiAnimationTier.REDUCED, rec.uiAnimationTier)
        assertFalse(rec.lock120HzUi)
        assertEquals(
            com.iv300.converter.model.PerformancePreset.LOW,
            HardwareOptimizer.recommendPerformancePreset(report)
        )
    }

    @Test
    fun recommendsPerformancePresetAndStepsDownGracefully() {
        val flagship = DeviceHardwareReport(
            deviceName = "Android Flagship (8-core)",
            socName = "SM7635",
            gpuAndArch = "Adreno GPU · arm64-v8a",
            cpuCores = 8,
            totalRamMb = 12288L,
            availableRamMb = 6400L,
            availableStorageGb = 80.0,
            maxDisplayHz = 120f,
            isSnapdragon = true,
            isQtiAvcEncoder = true,
            avcEncoderName = "c2.qti.avc.encoder",
            hevcDecoderName = "c2.qti.hevc.decoder"
        )
        assertEquals(
            com.iv300.converter.model.PerformancePreset.EXTREME,
            HardwareOptimizer.recommendPerformancePreset(flagship)
        )
        assertEquals(
            com.iv300.converter.model.PerformancePreset.HIGH,
            HardwareOptimizer.stepDownPreset(com.iv300.converter.model.PerformancePreset.EXTREME)
        )
        assertEquals(
            com.iv300.converter.model.PerformancePreset.MEDIUM,
            HardwareOptimizer.stepDownPreset(com.iv300.converter.model.PerformancePreset.HIGH)
        )
        assertEquals(
            com.iv300.converter.model.PerformancePreset.LOW,
            HardwareOptimizer.stepDownPreset(com.iv300.converter.model.PerformancePreset.MEDIUM)
        )
        assertEquals(
            null,
            HardwareOptimizer.stepDownPreset(com.iv300.converter.model.PerformancePreset.LOW)
        )
    }
}
