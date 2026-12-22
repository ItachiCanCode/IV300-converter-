package com.iv300.converter.core

import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.ScaleMode
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

data class ParsedMediaName(
    val kind: String, // "movie" or "tv"
    val title: String,
    val year: String?,
    val folderSegments: List<String>,
    val outputFilename: String,
    val relativePath: String
)

data class TargetDimensions(
    val width: Int,
    val height: Int,
    val needsResize: Boolean
)

object PlexMediaParser {
    private val junkTokenRe = Regex(
        "^(?:480[pi]|576[pi]|720[pi]|1080[pi]|2160[pi]|4320[pi]|4k|8k|uhd|fhd|hd|bluray|blu-ray|bdrip|brrip|bdremux|remux|web-?dl|webrip|web|hdrip|dvdrip|hdtv|pdtv|sdtv|tvrip|cam|ts|telesync|x265|h\\.?265|hevc|x264|h\\.?264|avc|xvid|divx|mpeg2|vc-?1|vp9|av1|10bit|10-bit|8bit|8-bit|hi10p?|hdr|hdr10|hdr10\\+|hlg|dv|dovi|dolby\\.?vision|sdr|3d|hsbs|hou|ddp\\d?(?:\\.\\d)?|dd\\+?\\d?(?:\\.\\d)?|e-?ac-?3|ac-?3|dolby|dts-?hd(?:\\.?ma|\\.?hra)?|dts-?x|dts-?ma|dts|truehd|atmos|aac\\d?(?:\\.\\d)?|flac|opus|mp3|lpcm|pcm|vorbis|7\\.1|5\\.1|2\\.0|2\\.1|ch|amzn|nf|netflix|dsnp|atvp|hmax|pmtp|hulu|pcok|stan|crav|it|proper|repack|rerip|real|extended|unrated|theatrical|internal|multi|dual|hybrid|imax|subbed|dubbed|criterion|dc|dir\\.?cut|directors\\.?cut|uncut|remastered|open\\.?matte|yts|yify|rarbg|fgt|sparks|geckos|rovers|amiable|ntb|flux|cakes|successfulcrab|tigole|qxr|joy|lama|galaxyrg|pahe)$",
        RegexOption.IGNORE_CASE
    )

    private val dottedProtectRe = Regex(
        "\\b([Hh]\\.26[45]|(?:DDP?|AAC)\\s?\\d\\.\\d|[257]\\.[01]|DTS[.\\-]HD(?:\\.MA|\\.HRA)?|WEB[.\\-]DL|Blu[.\\-]Ray|Dolby[.\\-]Vision|E[.\\-]AC[.\\-]?3|HDR10\\+)\\b",
        RegexOption.IGNORE_CASE
    )

    private val releaseGroupYearRe = Regex("^([(\\[]?(?:19\\d\\d|20[0-3]\\d)[)\\]]?)-[A-Za-z0-9]{2,16}$")
    private val yearTokenRe = Regex("^[(\\[]?(19\\d\\d|20[0-3]\\d)[)\\]]?$")
    private val exactYearRe = Regex("^(19\\d\\d|20[0-3]\\d)$")
    private val bracketedRe = Regex("\\[([^\\]]+)\\]")

    // Matches S01E02, S01E02-E03, 1x02, or Season 1 Episode 2
    private val tvPattern = Regex(
        "(?:^|[\\s._\\-(\\[])(?:[Ss](\\d{1,2})[ ._-]?[Ee](\\d{1,3})(?:[-Ee]+(\\d{1,3}))?|(\\d{1,2})[xX](\\d{2,3})|[Ss]eason[ ._]?(\\d{1,2})[ ._]+[Ee]pisode[ ._]?(\\d{1,3}))(?=$|[\\s._\\-)\\]])",
        RegexOption.IGNORE_CASE
    )

    fun sanitizeFilename(name: String): String {
        val cleaned = name
            .replace(Regex("[<>:\"/\\\\|?*]"), "")
            .replace(Regex("\\s+"), " ")
            .trim { it == ' ' || it == '.' }
        return cleaned.ifEmpty { "Untitled" }
    }

    private fun tokenizeReleaseName(stem: String): List<String> {
        var s = bracketedRe.replace(stem) { mr ->
            val inner = mr.groupValues[1].trim()
            if (exactYearRe.matches(inner)) " $inner " else " "
        }
        s = dottedProtectRe.replace(s) { mr -> mr.value.replace('.', '\u0000') }
        s = s.replace('.', ' ').replace('_', ' ').replace('\u0000', '.')
        val out = ArrayList<String>()
        for (raw in s.split(Regex("\\s+"))) {
            val tok = raw.trim()
            if (tok.isEmpty()) continue
            val ym = releaseGroupYearRe.matchEntire(tok)
            if (ym != null) {
                out.add(ym.groupValues[1])
                out.add("x265")
                continue
            }
            out.add(tok)
        }
        return out
    }

    private fun cleanTitleTokens(tokens: List<String>): String {
        val trimChars = charArrayOf('(', ')', '[', ']', '{', '}', '.', ',', '-')
        val cleaned = tokens.map { it.trim(*trimChars) }.filter { it.isNotEmpty() }
        val joined = cleaned.joinToString(" ").replace(Regex("[\\s\\-]+$"), "")
        return if (joined.isEmpty()) "" else sanitizeFilename(joined)
    }

    fun parsePlexMediaName(filename: String, ext: String = "mp4"): ParsedMediaName {
        val base = filename.substringAfterLast('/').substringAfterLast('\\')
        val dotIdx = base.lastIndexOf('.')
        val stem = if (dotIdx > 0) base.substring(0, dotIdx) else base

        val tvMatch = tvPattern.find(stem)
        if (tvMatch != null) {
            var season = 1
            var ep = 1
            var epEnd: Int? = null
            if (tvMatch.groupValues[1].isNotEmpty()) {
                season = tvMatch.groupValues[1].toInt()
                ep = tvMatch.groupValues[2].toInt()
                epEnd = tvMatch.groupValues[3].takeIf { it.isNotEmpty() }?.toInt()
            } else if (tvMatch.groupValues[4].isNotEmpty()) {
                season = tvMatch.groupValues[4].toInt()
                ep = tvMatch.groupValues[5].toInt()
            } else {
                season = tvMatch.groupValues[6].toInt()
                ep = tvMatch.groupValues[7].toInt()
            }

            val prefix = stem.substring(0, tvMatch.range.first)
            val tokens = tokenizeReleaseName(prefix)
            val preJunk = ArrayList<String>()
            val trimBrackets = charArrayOf('(', ')', '[', ']')
            for (tok in tokens) {
                if (junkTokenRe.matches(tok.trim(*trimBrackets))) break
                preJunk.add(tok)
            }

            var year: String? = null
            if (preJunk.size >= 2) {
                for (i in preJunk.size - 1 downTo 1) {
                    val ym = yearTokenRe.matchEntire(preJunk[i])
                    if (ym != null) {
                        year = ym.groupValues[1]
                        preJunk.removeAt(i)
                        break
                    }
                }
            }

            val show = cleanTitleTokens(preJunk).ifEmpty { "Unknown Show" }
            val showFolder = if (year != null) "$show ($year)" else show
            val sStr = season.toString().padStart(2, '0')
            val eStr = ep.toString().padStart(2, '0')
            val epTag = if (epEnd != null && epEnd > ep) {
                "S${sStr}E${eStr}-E${epEnd.toString().padStart(2, '0')}"
            } else {
                "S${sStr}E${eStr}"
            }
            val outName = "$showFolder - $epTag.$ext"
            val folders = listOf("IV300 Library", showFolder, "Season $sStr")
            return ParsedMediaName(
                kind = "tv",
                title = show,
                year = year,
                folderSegments = folders,
                outputFilename = outName,
                relativePath = (folders + outName).joinToString("/")
            )
        }

        val tokens = tokenizeReleaseName(stem)
        val preJunk = ArrayList<String>()
        val trimBrackets = charArrayOf('(', ')', '[', ']')
        for (tok in tokens) {
            val c = tok.trim(*trimBrackets)
            if (junkTokenRe.matches(c)) break
            val parts = c.split('-', '+').filter { it.isNotEmpty() }
            if (parts.size >= 2 && parts.any { junkTokenRe.matches(it) }) break
            preJunk.add(tok)
        }

        var year: String? = null
        var yearIdx: Int? = null
        for (i in preJunk.size - 1 downTo 0) {
            val ym = yearTokenRe.matchEntire(preJunk[i])
            if (ym != null) {
                val hasRemainingTitle = preJunk.indices.any { j ->
                    j != i && preJunk[j].replace(Regex("[()\\[\\].,\\-]"), "").isNotEmpty()
                }
                if (hasRemainingTitle) {
                    year = ym.groupValues[1]
                    yearIdx = i
                    break
                }
            }
        }

        val titleTokens = if (yearIdx != null) preJunk.subList(0, yearIdx) else preJunk
        val title = cleanTitleTokens(titleTokens).ifEmpty { sanitizeFilename(stem) }
        val folderStem = if (year != null) "$title ($year)" else title
        val outName = "$folderStem.$ext"
        val folders = listOf("IV300 Library", folderStem)
        return ParsedMediaName(
            kind = "movie",
            title = title,
            year = year,
            folderSegments = folders,
            outputFilename = outName,
            relativePath = (folders + outName).joinToString("/")
        )
    }

    fun computeTargetDimensions(srcWidth: Int, srcHeight: Int, mode: ScaleMode): TargetDimensions {
        val safeW = max(2, srcWidth)
        val safeH = max(2, srcHeight)
        fun roundEven(v: Double): Int = max(2, ((v / 2.0).roundToInt() * 2))

        if (mode == ScaleMode.MAX_1080P && safeW <= 1920 && safeH <= 1080) {
            val ew = roundEven(safeW.toDouble())
            val eh = roundEven(safeH.toDouble())
            return TargetDimensions(ew, eh, ew != safeW || eh != safeH)
        }
        val scale = min(1920.0 / safeW.toDouble(), 1080.0 / safeH.toDouble())
        val width = min(1920, roundEven(safeW * scale))
        val height = min(1080, roundEven(safeH * scale))
        return TargetDimensions(width, height, width != safeW || height != safeH)
    }

    fun computeH264Level(srcFps: Float): String = when {
        srcFps > 62.0f -> "5.1"
        srcFps > 30.05f -> "4.2"
        else -> "4.1"
    }

    /**
     * Maps CQ (14-30), resolution, frame rate (24-120fps), and quality preset into an optimal
     * H.264 High@L4.1/L4.2/L5.1 target bitrate for sharp 1080p video without compression blocking.
     */
    fun computeTargetVideoBitrateBps(
        width: Int,
        height: Int,
        fps: Float,
        cq: Int,
        preset: QualityPreset
    ): Int {
        val pixels = max(640 * 360, width * height).toDouble()
        val pixelRatio = pixels / (1920.0 * 1080.0)
        val fpsFactor = (max(23.976f, min(120f, fps)) / 24.0f).toDouble().let {
            1.0 + (it - 1.0) * 0.48
        }
        val cqDelta = (20 - cq.coerceIn(14, 30)) / 6.0
        val presetFactor = when (preset) {
            QualityPreset.FAST -> 1.15
            QualityPreset.BALANCED -> 1.0
            QualityPreset.BEST -> 0.94
        }
        val rawBps = 8_000_000.0 * pixelRatio * fpsFactor * presetFactor * Math.pow(2.0, cqDelta * 0.55)
        return rawBps.roundToInt().coerceIn(1_500_000, 32_000_000)
    }

    fun formatByteSize(bytes: Long): String {
        val b = max(0L, bytes).toDouble()
        return when {
            b >= 1024.0 * 1024.0 * 1024.0 -> String.format(java.util.Locale.US, "%.2f GB", b / (1024.0 * 1024.0 * 1024.0))
            b >= 1024.0 * 1024.0 -> String.format(java.util.Locale.US, "%.1f MB", b / (1024.0 * 1024.0))
            b >= 1024.0 -> "${(b / 1024.0).roundToInt()} KB"
            else -> "${bytes.coerceAtLeast(0L)} B"
        }
    }

    fun estimateOutputSizeBytes(
        width: Int,
        height: Int,
        fps: Float,
        durationMs: Long,
        cq: Int,
        preset: QualityPreset,
        scaleMode: ScaleMode = ScaleMode.MAX_1080P,
        audioBitrateBps: Int = 384_000
    ): Long {
        if (durationMs <= 0L) return 0L
        val dims = computeTargetDimensions(width, height, scaleMode)
        val videoBps = computeTargetVideoBitrateBps(dims.width, dims.height, fps, cq, preset).toDouble()
        val durationSec = durationMs / 1000.0
        val totalBytes = ((videoBps + max(0, audioBitrateBps).toDouble()) / 8.0) * durationSec * 1.03
        return totalBytes.roundToLong().coerceAtLeast(0L)
    }
}
