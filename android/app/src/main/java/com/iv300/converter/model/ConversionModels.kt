package com.iv300.converter.model

enum class XmbTab(val title: String, val subtitle: String) {
    VIDEO("Video", "Encoder & 1080p Settings"),
    AUDIO("Audio", "Dolby & AAC Settings"),
    SUBTITLES("Subtitles", "Track & Embed Policy"),
    OUTPUT("Output", "Plex & USB Destination")
}

enum class AppThemeMode(val title: String, val badge: String) {
    SONY("Sony", "Default"),
    APPLE("Apple", "Liquid Glass"),
    DARK("Dark", "Solid / OLED"),
    LIGHT("Light", "Daylight")
}

enum class PerformancePreset(val label: String, val shortDesc: String) {
    LOW("Low", "Static backdrop, no glass blur, zero-lag battery saver"),
    MEDIUM("Medium", "Balanced 30fps motion & moderate frosted blur"),
    HIGH("High", "60fps fluid waves, full glass refraction & springs"),
    EXTREME("Extreme", "Uncapped 120Hz native refresh & max optical depth")
}

enum class EncoderMode(val label: String) {
    SNAPDRAGON_QTI("Snapdragon QTI"),
    COMPAT_AVC("Compat AVC")
}

enum class QualityPreset(val label: String) {
    FAST("Fast"),
    BALANCED("Balanced"),
    BEST("Best")
}

enum class ScaleMode(val label: String) {
    MAX_1080P("Max 1080p"),
    ALWAYS_1080P("Always 1080p")
}

enum class TargetFpsMode(val label: String, val fpsCap: Float) {
    SOURCE("Match Source", 0f),
    FPS_60("60 FPS", 60f),
    FPS_120("120 FPS", 120f)
}

enum class AudioMode(val label: String) {
    AUTO_COMPATIBLE("Keep Compatible"),
    CONVERT_AAC("Convert AAC"),
    KEEP_ORIGINAL("Keep Original")
}

enum class AudioBitrateTier(val label: String, val stereoKbps: Int, val surroundKbps: Int) {
    STANDARD("Standard", 192, 384),
    MAXIMUM("Maximum", 320, 512)
}

enum class SubtitleMode(val label: String) {
    KEEP_EXTERNAL("Keep + External"),
    STRIP_NONE("Video + Audio Only")
}

enum class UiAnimationTier(val label: String) {
    FULL_120HZ("120Hz Full Fluid"),
    BALANCED_60HZ("60Hz Balanced"),
    REDUCED("Battery Saver")
}

data class ConversionConfig(
    val encoderMode: EncoderMode = EncoderMode.SNAPDRAGON_QTI,
    val preset: QualityPreset = QualityPreset.BALANCED,
    val cq: Int = 20,
    val scaleMode: ScaleMode = ScaleMode.MAX_1080P,
    val targetFpsMode: TargetFpsMode = TargetFpsMode.SOURCE,
    val force8BitSdr: Boolean = true,
    val audioMode: AudioMode = AudioMode.AUTO_COMPATIBLE,
    val audioBitrate: AudioBitrateTier = AudioBitrateTier.STANDARD,
    val downmixStereo: Boolean = false,
    val subtitleMode: SubtitleMode = SubtitleMode.KEEP_EXTERNAL,
    val plexLayout: Boolean = true,
    val outputTreeUri: String? = null,
    val outputTreeLabel: String = "Movies/IV300 Library",
    val ps5SfxEnabled: Boolean = true,
    val lock120HzUi: Boolean = true,
    val conversionThreads: Int = 4,
    val ioCacheSizeMb: Int = 64,
    val uiAnimationTier: UiAnimationTier = UiAnimationTier.FULL_120HZ,
    val hardwareOptimized: Boolean = false,
    val lastOptimizedSummary: String = "",
    // Theme & per-theme customization (Apple Liquid Glass default across all platforms)
    val themeMode: AppThemeMode = AppThemeMode.APPLE,
    val performancePreset: PerformancePreset = PerformancePreset.HIGH,
    val performancePresetManual: Boolean = false,
    val sonyWaveIntensity: Int = 68,
    val sonyAccentIndex: Int = 0, // 0=Sony Blue, 1=PS Pulse, 2=Walkman Amber
    val sonyElevated: Boolean = true,
    val appleGlassOpacity: Int = 42, // 10..95
    val appleSpecularIntensity: Int = 82, // 0..100
    val appleFrostedTint: Boolean = false,
    val darkOledBlack: Boolean = false,
    val darkSurfaceContrast: Int = 55, // 0..100
    val darkAccentIndex: Int = 0, // 0=Silver, 1=Emerald, 2=Crimson, 3=Indigo
    val lightWarmth: Int = 30, // 0..100
    val lightHighBorder: Boolean = false,
    val lightAccentIndex: Int = 0 // 0=Sky, 1=Coral, 2=Sage, 3=Graphite
)

data class DeviceHardwareReport(
    val deviceName: String,
    val socName: String,
    val gpuAndArch: String,
    val cpuCores: Int,
    val totalRamMb: Long,
    val availableRamMb: Long,
    val availableStorageGb: Double,
    val maxDisplayHz: Float,
    val isSnapdragon: Boolean,
    val isQtiAvcEncoder: Boolean,
    val avcEncoderName: String?,
    val hevcDecoderName: String?
)

data class OptimizationRecommendation(
    val conversionThreads: Int,
    val ioCacheSizeMb: Int,
    val encoderMode: EncoderMode,
    val preset: QualityPreset,
    val uiAnimationTier: UiAnimationTier,
    val lock120HzUi: Boolean,
    val tierLabel: String,
    val summaryMessage: String
)

data class GoogleAccountProfile(
    val isSignedIn: Boolean = false,
    val displayName: String = "",
    val email: String = "",
    val accountId: String = "",
    val lastSyncedEpochMs: Long = 0L,
    val syncModeLabel: String = "Not synced"
)

enum class QueueItemStatus {
    PENDING,
    CONVERTING,
    DONE,
    ERROR,
    STOPPED
}

data class QueueItem(
    val id: String,
    val uriString: String,
    val displayName: String,
    val sizeBytes: Long,
    val srcWidth: Int,
    val srcHeight: Int,
    val srcFps: Float,
    val durationMs: Long,
    val videoMime: String,
    val audioMime: String?,
    val audioChannels: Int,
    val plexRelativePath: String,
    val status: QueueItemStatus = QueueItemStatus.PENDING,
    val progressPct: Float = 0f,
    val speedText: String = "--",
    val outputPathLabel: String = "",
    val errorMessage: String? = null
)

data class VfdUiState(
    val active: Boolean = false,
    val statusLabel: String = "STANDBY",
    val subLabel: String = "READY - QUEUE EMPTY",
    val progressPct: Float = 0f,
    val speedText: String = "--",
    val activeFileIndex: Int = 0,
    val totalFiles: Int = 0,
    val pipelineLabel: String = "SNAPDRAGON QTI AVC",
    val audioSummary: String = "DIGITAL CINEMA AUTO · 5.1CH",
    val activeChannels: Int = 6,
    val isRunning: Boolean = false
)
