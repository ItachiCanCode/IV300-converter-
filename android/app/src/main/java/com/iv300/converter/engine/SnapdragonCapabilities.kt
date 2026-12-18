package com.iv300.converter.engine

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.os.Build

data class HardwareCodecProfile(
    val socName: String,
    val deviceName: String,
    val isSnapdragon: Boolean,
    val avcEncoderName: String?,
    val isQtiAvcEncoder: Boolean,
    val supports1080p120Encoder: Boolean,
    val hevcDecoderName: String?
)

object SnapdragonCapabilities {
    @Volatile
    private var cachedProfile: HardwareCodecProfile? = null

    fun detect(forceRefresh: Boolean = false): HardwareCodecProfile {
        if (!forceRefresh) {
            cachedProfile?.let { return it }
        }
        val soc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Build.SOC_MODEL.takeIf { it.isNotBlank() && it != "UNKNOWN" } ?: Build.HARDWARE
        } else {
            Build.HARDWARE
        }
        val manuf = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Build.SOC_MANUFACTURER.orEmpty()
        } else ""

        val codecs = runCatching { MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos }
            .getOrDefault(emptyArray())
        var qtiAvcEnc: String? = null
        var fallbackHwAvcEnc: String? = null
        var supports120 = false
        var qtiHevcDec: String? = null
        var fallbackHwHevcDec: String? = null

        for (info in codecs) {
            if (info.isEncoder && info.supportedTypes.any { it.equals(MediaFormat.MIMETYPE_VIDEO_AVC, true) }) {
                val name = info.name
                val lower = name.lowercase()
                val isSw = lower.startsWith("omx.google.") || lower.startsWith("c2.android.")
                if (lower.contains("qti") || lower.contains("qcom")) {
                    if (qtiAvcEnc == null) qtiAvcEnc = name
                    val caps = runCatching {
                        info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities
                    }.getOrNull()
                    if (caps != null && caps.areSizeAndRateSupported(1920, 1080, 120.0)) {
                        supports120 = true
                    }
                } else if (!isSw && fallbackHwAvcEnc == null) {
                    fallbackHwAvcEnc = name
                    val caps = runCatching {
                        info.getCapabilitiesForType(MediaFormat.MIMETYPE_VIDEO_AVC).videoCapabilities
                    }.getOrNull()
                    if (caps != null && caps.areSizeAndRateSupported(1920, 1080, 120.0)) {
                        supports120 = true
                    }
                }
            } else if (!info.isEncoder && info.supportedTypes.any { it.equals(MediaFormat.MIMETYPE_VIDEO_HEVC, true) }) {
                val lower = info.name.lowercase()
                val isSw = lower.startsWith("omx.google.") || lower.startsWith("c2.android.")
                if (lower.contains("qti") || lower.contains("qcom")) {
                    if (qtiHevcDec == null) qtiHevcDec = info.name
                } else if (!isSw && fallbackHwHevcDec == null) {
                    fallbackHwHevcDec = info.name
                }
            }
        }

        val isSnap = manuf.contains("qualcomm", true) ||
            manuf.contains("qti", true) ||
            soc.startsWith("SM", true) ||
            soc.contains("qcom", true) ||
            soc.contains("snapdragon", true) ||
            qtiAvcEnc != null

        val profile = HardwareCodecProfile(
            socName = soc.ifBlank { Build.BOARD },
            deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
            isSnapdragon = isSnap,
            avcEncoderName = qtiAvcEnc ?: fallbackHwAvcEnc,
            isQtiAvcEncoder = qtiAvcEnc != null,
            supports1080p120Encoder = supports120,
            hevcDecoderName = qtiHevcDec ?: fallbackHwHevcDec
        )
        cachedProfile = profile
        return profile
    }
}
