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

    const val FAT32_LIMIT_BYTES: Long = 4_294_967_295L

    fun exceedsFat32Limit(bytes: Long): Boolean = bytes > FAT32_LIMIT_BYTES

    private fun escapeShSingle(value: String): String =
        "'" + value.replace("'", "'\\''") + "'"

    fun batchParse(rawLines: List<String>, maxItems: Int = 60): List<Pair<String, ParsedMediaName>> {
        val out = mutableListOf<Pair<String, ParsedMediaName>>()
        for (raw in rawLines) {
            val clean = raw.trim()
            if (clean.isEmpty()) continue
            out.add(clean to parsePlexMediaName(clean))
            if (out.size >= maxItems) break
        }
        return out
    }

    fun buildBatchRenameScript(rawLines: List<String>, maxItems: Int = 60): String {
        val rows = batchParse(rawLines, maxItems)
        val lines = mutableListOf(
            "#!/usr/bin/env bash",
            "# Generated by IV300 Converter v2.6.0 Batch Library Parser",
            "set -euo pipefail",
            ""
        )
        for ((source, parsed) in rows) {
            val dest = parsed.relativePath
            val folder = if (dest.contains('/')) dest.substringBeforeLast('/') else "."
            lines.add("mkdir -p ${escapeShSingle(folder)} && mv -n -- ${escapeShSingle(source)} ${escapeShSingle(dest)}")
        }
        lines.add("")
        return lines.joinToString("\n")
    }

    data class BatchUsbSummary(
        val totalBytes: Long,
        val overflowCount: Int,
        val recommendedFs: String
    )

    fun batchUsbSummary(estimatedSizes: List<Long>): BatchUsbSummary {
        val total = estimatedSizes.fold(0L) { acc, s -> acc + max(0L, s) }
        val overflow = estimatedSizes.count { exceedsFat32Limit(it) }
        val fs = if (overflow > 0) "exFAT / NTFS" else "FAT32 Safe"
        return BatchUsbSummary(total, overflow, fs)
    }

    fun buildBatchFfmpegScript(jobs: List<Triple<String, String, String>>): String {
        val lines = mutableListOf(
            "#!/usr/bin/env bash",
            "# Generated by IV300 Converter v2.6.0 Batch Conversion Queue",
            "set -euo pipefail",
            ""
        )
        for ((srcName, outPath, cmdBody) in jobs) {
            val folder = if (outPath.contains('/')) outPath.substringBeforeLast('/') else "."
            lines.add("mkdir -p ${escapeShSingle(folder)}")
            lines.add(
                cmdBody
                    .replace("\"input.mkv\"", escapeShSingle(srcName))
                    .replace("\"output.mkv\"", escapeShSingle(outPath))
            )
        }
        lines.add("")
        return lines.joinToString("\n")
    }

    data class SubtitleValidationSummary(
        val format: String,
        val cueCount: Int,
        val hasBom: Boolean,
        val maxLineChars: Int,
        val issues: List<String>
    )

    private val SRT_TS_REGEX =
        Regex("""(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})""")
    private val SUB_TAG_REGEX = Regex("""<[^>]+>|\{[^}]+\}""")

    private fun tsToSeconds(h: String, m: String, s: String, ms: String): Double =
        h.toDouble() * 3600.0 + m.toDouble() * 60.0 + s.toDouble() + ms.toDouble() / 1000.0

    fun validateSubtitleText(raw: String): SubtitleValidationSummary {
        val hasBom = raw.startsWith('\uFEFF')
        val cleaned = raw.removePrefix("\uFEFF").replace("\r\n", "\n").replace("\r", "\n").trim()
        val issues = mutableListOf<String>()
        if (hasBom) issues.add("UTF-8 BOM detected — strip BOM before burn-in.")
        if (cleaned.contains('\uFFFD')) issues.add("Invalid UTF-8 replacement characters detected.")
        if (cleaned.isEmpty()) {
            return SubtitleValidationSummary("unknown", 0, hasBom, 0, listOf("Subtitle file is empty."))
        }
        val isVtt = Regex("""^WEBVTT(?:\s|$)""", RegexOption.IGNORE_CASE).containsMatchIn(cleaned)
        var prevEnd = -1.0
        var cueCount = 0
        var maxLineChars = 0

        for (block in cleaned.split(Regex("""\n{2,}"""))) {
            val lines = block.split('\n')
            var tsIdx = -1
            var match: MatchResult? = null
            for (i in 0 until min(2, lines.size)) {
                val cand = SRT_TS_REGEX.find(lines[i])
                if (cand != null) {
                    match = cand
                    tsIdx = i
                    break
                }
            }
            if (match == null) continue
            cueCount += 1
            val g = match.groupValues
            val startS = tsToSeconds(g[1], g[2], g[3], g[4])
            val endS = tsToSeconds(g[5], g[6], g[7], g[8])
            if (endS <= startS) issues.add("Cue #$cueCount ends before it starts.")
            if (prevEnd >= 0.0 && startS < prevEnd - 0.02) issues.add("Cue #$cueCount overlaps previous cue.")
            prevEnd = endS
            val textLines = lines.drop(tsIdx + 1).filter { it.isNotBlank() }
            for (ln in textLines) {
                val plain = SUB_TAG_REGEX.replace(ln, "").trim()
                if (plain.length > maxLineChars) maxLineChars = plain.length
                if (plain.length > 46) issues.add("Cue #$cueCount exceeds 46 chars/line.")
            }
            if (textLines.size > 2) issues.add("Cue #$cueCount has ${textLines.size} lines (>2 recommended).")
        }
        if (cueCount == 0) issues.add("No valid SRT or WebVTT cues found.")
        val fmt = if (isVtt) "vtt" else if (cueCount > 0) "srt" else "unknown"
        return SubtitleValidationSummary(fmt, cueCount, hasBom, maxLineChars, issues)
    }

    data class AutoFixedSrtResult(
        val cueCount: Int,
        val srtText: String,
        val changes: List<String>
    )

    private fun formatSrtTimestamp(totalSec: Double): String {
        val clamped = max(0.0, totalSec)
        val whole = clamped.toLong()
        val h = whole / 3600L
        val m = (whole % 3600L) / 60L
        val s = whole % 60L
        val ms = ((clamped - whole) * 1000.0).roundToInt() % 1000
        return String.format(java.util.Locale.US, "%02d:%02d:%02d,%03d", h, m, s, ms)
    }

    fun buildAutoFixedSrt(
        raw: String,
        shiftMs: Int = 0,
        fixOverlaps: Boolean = true,
        wrapLines: Boolean = true,
        maxChars: Int = 46
    ): AutoFixedSrtResult {
        val hasBom = raw.startsWith('\uFEFF')
        val cleaned = raw.removePrefix("\uFEFF").replace("\r\n", "\n").replace("\r", "\n").trim()
        val shiftSec = shiftMs.coerceIn(-5000, 5000) / 1000.0
        val changes = mutableListOf<String>()
        if (hasBom) changes.add("Stripped UTF-8 BOM")
        if (shiftSec != 0.0) {
            changes.add(String.format(java.util.Locale.US, "Shifted timing by %+.2fs", shiftSec))
        }

        val cues = mutableListOf<String>()
        var prevEnd = -1.0
        var overlaps = 0
        var wrapped = 0
        var idx = 0

        for (block in cleaned.split(Regex("""\n{2,}"""))) {
            val lines = block.split('\n')
            var tsIdx = -1
            var match: MatchResult? = null
            for (i in 0 until min(2, lines.size)) {
                val cand = SRT_TS_REGEX.find(lines[i])
                if (cand != null) {
                    match = cand
                    tsIdx = i
                    break
                }
            }
            if (match == null) continue
            idx += 1
            val g = match.groupValues
            var startS = max(0.0, tsToSeconds(g[1], g[2], g[3], g[4]) + shiftSec)
            var endS = max(0.0, tsToSeconds(g[5], g[6], g[7], g[8]) + shiftSec)
            if (fixOverlaps && prevEnd >= 0.0 && startS < prevEnd + 0.02) {
                startS = prevEnd + 0.02
                overlaps += 1
            }
            if (endS <= startS + 0.1) endS = startS + 0.8
            prevEnd = endS

            var textLines = lines.drop(tsIdx + 1).map { it.trim() }.filter { it.isNotEmpty() }
            if (wrapLines) {
                val outLines = mutableListOf<String>()
                var didWrap = false
                for (ln in textLines) {
                    val plain = SUB_TAG_REGEX.replace(ln, "").trim()
                    if (plain.length > maxChars) {
                        var cur = ""
                        for (w in ln.split(Regex("""\s+"""))) {
                            if (cur.isEmpty()) cur = w
                            else if (cur.length + 1 + w.length <= maxChars) cur = "$cur $w"
                            else {
                                outLines.add(cur)
                                cur = w
                                didWrap = true
                            }
                        }
                        if (cur.isNotEmpty()) outLines.add(cur)
                    } else {
                        outLines.add(ln)
                    }
                }
                if (outLines.size > 2) {
                    didWrap = true
                    textLines = listOf(outLines.first(), outLines.drop(1).joinToString(" "))
                } else {
                    textLines = outLines
                }
                if (didWrap) wrapped += 1
            }
            cues.add("$idx\n${formatSrtTimestamp(startS)} --> ${formatSrtTimestamp(endS)}\n${textLines.joinToString("\n")}")
        }
        if (overlaps > 0) changes.add("Resolved $overlaps overlap(s)")
        if (wrapped > 0) changes.add("Wrapped $wrapped long cue(s)")
        val srt = if (cues.isNotEmpty()) cues.joinToString("\n\n") + "\n" else ""
        return AutoFixedSrtResult(idx, srt, changes)
    }
}
