package com.iv300.converter.engine

import android.content.Context
import com.arthenica.ffmpegkit.AbiDetect
import com.arthenica.ffmpegkit.FFmpegKitConfig
import com.arthenica.ffmpegkit.FFprobeKit
import com.arthenica.ffmpegkit.Packages
import java.io.File

/**
 * Runtime bridge for the bundled full-GPL FFmpegKit 16KB native engine
 * (x264, x265, libass, freetype, harfbuzz, fontconfig, zimg, dav1d, opus, vorbis)
 * and bundled Noto Sans CJK subtitle burn-in fonts.
 */
object FfmpegRuntime {

    fun isAvailable(): Boolean = runCatching {
        FFmpegKitConfig.getFFmpegVersion().isNotBlank()
    }.getOrDefault(false)

    fun runtimeSummary(): String = runCatching {
        val ffmpegVer = FFmpegKitConfig.getFFmpegVersion()
        val pkg = Packages.getPackageName()
        val abi = AbiDetect.getAbi()
        "FFmpeg $ffmpegVer ($pkg · $abi · 16KB-aligned)"
    }.getOrDefault("FFmpeg runtime unavailable (MediaCodec active)")

    /**
     * Extracts bundled subtitle fonts (e.g., NotoSansCJK Regular & Bold) from APK assets
     * once into app internal storage and registers them with libass / fontconfig.
     */
    fun registerSubtitleFonts(context: Context): String? = runCatching {
        val assetManager = context.assets
        val bundledFonts = assetManager.list("fonts")
            ?.filter { it.endsWith(".ttc", true) || it.endsWith(".ttf", true) || it.endsWith(".otf", true) }
            .orEmpty()
        if (bundledFonts.isEmpty()) return@runCatching null

        val targetDir = File(context.filesDir, "fonts").apply { mkdirs() }
        for (name in bundledFonts) {
            val outFile = File(targetDir, name)
            if (!outFile.exists() || outFile.length() == 0L) {
                assetManager.open("fonts/$name").use { input ->
                    outFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
            }
        }

        FFmpegKitConfig.setFontDirectory(context, targetDir.absolutePath, emptyMap())
        targetDir.absolutePath
    }.getOrNull()

    /**
     * Uses bundled FFprobe to inspect full container/HDR/subtitle metadata as JSON.
     */
    fun probeMediaJson(path: String): String? = runCatching {
        val session = FFprobeKit.getMediaInformation(path)
        session.mediaInformation?.allProperties?.toString()
    }.getOrNull()
}
