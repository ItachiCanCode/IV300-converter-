package com.iv300.converter

import com.iv300.converter.core.PlexMediaParser
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.ScaleMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlexMediaParserTest {

    @Test
    fun batchParseUsesThePlexParserForEveryName() {
        val rows = PlexMediaParser.batchParse(
            listOf("Inception.2010.1080p.BluRay.x264-GROUP.mkv", "", "Breaking.Bad.S02E10.mkv"),
            maxItems = 2
        )

        assertEquals(2, rows.size)
        assertEquals("Inception", rows[0].second.title)
        assertEquals("2010", rows[0].second.year)
        assertEquals("IV300 Library/Inception (2010)/Inception (2010).mp4", rows[0].second.relativePath)
        assertEquals("Breaking Bad", rows[1].second.title)
    }

    @Test
    fun parsesAll18MovieAndTvReleaseFilenamesCleanly() {
        val cases = listOf(
            "Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv" to
                "IV300 Library/Inception (2010)/Inception (2010).mp4",
            "2001.A.Space.Odyssey.1968.1080p.BluRay.x265-SPARKS.mkv" to
                "IV300 Library/2001 A Space Odyssey (1968)/2001 A Space Odyssey (1968).mp4",
            "Blade.Runner.2049.2017.2160p.WEB-DL.H.265-FGT.mkv" to
                "IV300 Library/Blade Runner 2049 (2017)/Blade Runner 2049 (2017).mp4",
            "1917.2019.2160p.BluRay.HEVC.10bit.HDR.mkv" to
                "IV300 Library/1917 (2019)/1917 (2019).mp4",
            "Wonder.Woman.1984.2020.1080p.WEB-DL.x265.mkv" to
                "IV300 Library/Wonder Woman 1984 (2020)/Wonder Woman 1984 (2020).mp4",
            "Dune (2021) [2160p] [HDR] [YTS.MX].mkv" to
                "IV300 Library/Dune (2021)/Dune (2021).mp4",
            "Spider-Man.No.Way.Home.2021.2160p.WEB-DL.DDP5.1.x265.mkv" to
                "IV300 Library/Spider-Man No Way Home (2021)/Spider-Man No Way Home (2021).mp4",
            "The.Matrix.1999.REMASTERED.2160p.UHD.BluRay.x265-GROUP.mkv" to
                "IV300 Library/The Matrix (1999)/The Matrix (1999).mp4",
            "Everything.Everywhere.All.at.Once.2022.1080p.BluRay.x264-YIFY.mkv" to
                "IV300 Library/Everything Everywhere All at Once (2022)/Everything Everywhere All at Once (2022).mp4",
            "Oppenheimer.2023.IMAX.2160p.UHD.BluRay.x265.10bit.HDR.DTS-HD.MA.5.1.mkv" to
                "IV300 Library/Oppenheimer (2023)/Oppenheimer (2023).mp4",
            "Se7en.1995.1080p.BluRay.x265.10bit-GROUP.mkv" to
                "IV300 Library/Se7en (1995)/Se7en (1995).mp4",
            "Interstellar.2014-FGT.mkv" to
                "IV300 Library/Interstellar (2014)/Interstellar (2014).mp4",
            "Breaking.Bad.S02E10.1080p.BluRay.x265-GROUP.mkv" to
                "IV300 Library/Breaking Bad/Season 02/Breaking Bad - S02E10.mp4",
            "Doctor.Who.2005.S02E10.1080p.BluRay.x265.mkv" to
                "IV300 Library/Doctor Who (2005)/Season 02/Doctor Who (2005) - S02E10.mp4",
            "The.Last.of.Us.S01E01-E02.2160p.WEB-DL.H.265.mkv" to
                "IV300 Library/The Last of Us/Season 01/The Last of Us - S01E01-E02.mp4",
            "Chernobyl.1x03.1080p.BluRay.x265.mkv" to
                "IV300 Library/Chernobyl/Season 01/Chernobyl - S01E03.mp4",
            "Severance.Season.1.Episode.9.2160p.WEB-DL.mkv" to
                "IV300 Library/Severance/Season 01/Severance - S01E09.mp4",
            "My.Home.Video.mkv" to
                "IV300 Library/My Home Video/My Home Video.mp4"
        )

        for ((input, expected) in cases) {
            val parsed = PlexMediaParser.parsePlexMediaName(input, ext = "mp4")
            assertEquals("Mismatch for $input", expected, parsed.relativePath)
        }
    }

    @Test
    fun parsesTitleYearsWithoutMistakingThemForReleaseYear() {
        val parsed2001 = PlexMediaParser.parsePlexMediaName("2001.A.Space.Odyssey.1968.mkv", "mp4")
        assertEquals("movie", parsed2001.kind)
        assertEquals("1968", parsed2001.year)

        val noYear = PlexMediaParser.parsePlexMediaName("Sample.Clip.mkv", "mp4")
        assertNull(noYear.year)
        assertEquals("Sample Clip", noYear.title)
    }

    @Test
    fun computes1080pAspectPreservingDimensions() {
        val uhdWide = PlexMediaParser.computeTargetDimensions(3840, 1600, ScaleMode.MAX_1080P)
        assertEquals(1920, uhdWide.width)
        assertEquals(800, uhdWide.height)
        assertTrue(uhdWide.needsResize)

        val hdMax = PlexMediaParser.computeTargetDimensions(1280, 720, ScaleMode.MAX_1080P)
        assertEquals(1280, hdMax.width)
        assertEquals(720, hdMax.height)
        assertEquals(false, hdMax.needsResize)

        val hdAlways = PlexMediaParser.computeTargetDimensions(1280, 720, ScaleMode.ALWAYS_1080P)
        assertEquals(1920, hdAlways.width)
        assertEquals(1080, hdAlways.height)
        assertTrue(hdAlways.needsResize)
    }

    @Test
    fun computesH264LevelAndBitrateWithinIv300Limits() {
        assertEquals("4.1", PlexMediaParser.computeH264Level(23.976f))
        assertEquals("4.1", PlexMediaParser.computeH264Level(30.0f))
        assertEquals("4.2", PlexMediaParser.computeH264Level(59.94f))
        assertEquals("5.1", PlexMediaParser.computeH264Level(120.0f))

        val brLowCq = PlexMediaParser.computeTargetVideoBitrateBps(1920, 1080, 24f, 16, QualityPreset.BALANCED)
        val brHighCq = PlexMediaParser.computeTargetVideoBitrateBps(1920, 1080, 24f, 26, QualityPreset.BALANCED)
        val br120 = PlexMediaParser.computeTargetVideoBitrateBps(1920, 1080, 120f, 18, QualityPreset.BALANCED)
        assertTrue(brLowCq > brHighCq)
        assertTrue(br120 > brLowCq)
        assertTrue(brLowCq in 1_500_000..32_000_000)
        assertTrue(br120 in 1_500_000..32_000_000)
    }

    @Test
    fun estimatesOutputSizeAndFormatsBytesCleanly() {
        val zero = PlexMediaParser.estimateOutputSizeBytes(1920, 1080, 24f, 0L, 20, QualityPreset.BALANCED)
        assertEquals(0L, zero)

        val tenMinLowCq = PlexMediaParser.estimateOutputSizeBytes(1920, 1080, 24f, 600_000L, 16, QualityPreset.BALANCED)
        val tenMinHighCq = PlexMediaParser.estimateOutputSizeBytes(1920, 1080, 24f, 600_000L, 26, QualityPreset.BALANCED)
        assertTrue(tenMinLowCq > tenMinHighCq)
        assertTrue(tenMinLowCq > 100_000_000L)

        val twoHourMovie = PlexMediaParser.estimateOutputSizeBytes(1920, 1080, 24f, 7_200_000L, 14, QualityPreset.BALANCED)
        assertTrue(twoHourMovie > Int.MAX_VALUE.toLong())

        assertEquals("512 B", PlexMediaParser.formatByteSize(512L))
        assertEquals("2 KB", PlexMediaParser.formatByteSize(2048L))
        assertEquals("1.5 MB", PlexMediaParser.formatByteSize((1.5 * 1024 * 1024).toLong()))
        assertEquals("2.00 GB", PlexMediaParser.formatByteSize(2L * 1024 * 1024 * 1024))
    }
}
