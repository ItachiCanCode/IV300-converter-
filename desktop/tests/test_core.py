"""Unit tests for IV300 Converter Python core modules (stdlib only)."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from iv300.ffmpeg import build_audio_filter, build_pipeline_command_preview, build_video_filter
from iv300.models import (
    AudioBitrate,
    AudioFormat,
    ConversionSettings,
    DialogueBoost,
    EncoderMode,
    MediaInfo,
    QueueItem,
    ScaleMode,
    SubtitleMode,
    UpmixMode,
    apply_cinema_preset,
    export_profile_template,
    import_profile_template,
)
from iv300.plex import (
    FAT32_LIMIT_BYTES,
    batch_parse_plex_names,
    batch_usb_summary,
    build_auto_fixed_srt,
    build_batch_ffmpeg_script,
    build_plex_rename_script,
    compute_target_dimensions,
    estimate_output_size_bytes,
    exceeds_fat32_limit,
    format_byte_size,
    format_eta,
    parse_plex_media_name,
    validate_subtitle_text,
)
from iv300.updater import is_newer_version, is_safe_github_url


class TestPlexParser(unittest.TestCase):
    def test_parses_movie_and_tv(self) -> None:
        m = parse_plex_media_name(
            "Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv"
        )
        self.assertEqual(m.kind, "movie")
        self.assertEqual(m.relative_path, "Inception (2010)/Inception (2010).mkv")

        t = parse_plex_media_name("Breaking.Bad.S02E10.1080p.BluRay.x265-GROUP.mkv")
        self.assertEqual(t.kind, "tv")
        self.assertEqual(t.relative_path, "Breaking Bad/Season 02/Breaking Bad - S02E10.mkv")

        y = parse_plex_media_name("2001.A.Space.Odyssey.1968.1080p.BluRay.x265.mkv")
        self.assertEqual(y.year, "1968")
        self.assertEqual(
            y.relative_path,
            "2001 A Space Odyssey (1968)/2001 A Space Odyssey (1968).mkv",
        )

    def test_dimensions_and_size_estimates(self) -> None:
        self.assertEqual(
            compute_target_dimensions(3840, 1600, ScaleMode.MAX_1080P),
            (1920, 800, True),
        )
        self.assertEqual(
            compute_target_dimensions(1280, 720, ScaleMode.MAX_1080P),
            (1280, 720, False),
        )

        info = MediaInfo(duration_secs=7200.0, width=1920, height=1080, fps=24.0)
        s_low = ConversionSettings(quality=14)
        s_high = ConversionSettings(quality=26)
        s_dts = ConversionSettings(
            quality=26, audio_format=AudioFormat.DTS, audio_bitrate=AudioBitrate.MAXIMUM
        )
        low = estimate_output_size_bytes(info, s_low)
        high = estimate_output_size_bytes(info, s_high)
        dts = estimate_output_size_bytes(info, s_dts)
        self.assertGreater(low, 2**32 - 1)
        self.assertGreater(low, high)
        self.assertGreater(dts, high)
        self.assertEqual(format_byte_size(512), "512 B")
        self.assertEqual(format_byte_size(2048), "2 KB")
        self.assertEqual(format_byte_size(2 * 1024 * 1024 * 1024), "2.00 GB")
        self.assertEqual(format_eta(125), "02:05")
        self.assertEqual(format_eta(3661), "1:01:01")


class TestFilters(unittest.TestCase):
    def test_video_and_audio_filters(self) -> None:
        item = QueueItem(path=Path("Movie.mkv"))
        info = MediaInfo(width=3840, height=2160, fps=24.0, is_hdr=True)
        cfg = ConversionSettings(
            tonemap_hdr=True,
            sharpen=True,
            subtitle_mode=SubtitleMode.KEEP_EXTERNAL,
        )
        vf, burned = build_video_filter(item, info, cfg)
        self.assertFalse(burned)
        self.assertIn("tonemap=tonemap=hable", vf)
        self.assertIn("scale=1920:1080:flags=lanczos", vf)
        self.assertIn("unsharp=", vf)
        self.assertTrue(vf.endswith("format=yuv420p"))

        acfg = ConversionSettings(
            upmix_mode=UpmixMode.CINEMA_51,
            dialogue_boost=DialogueBoost.MEDIUM,
            night_mode=True,
            bass_boost=True,
            audio_delay_ms=40,
        )
        af, ch = build_audio_filter(acfg, 2)
        self.assertEqual(ch, 6)
        assert af is not None
        self.assertIn("pan=5.1", af)
        self.assertIn("equalizer=f=1800", af)
        self.assertIn("dynaudnorm=", af)
        self.assertIn("adelay=40:all=1", af)
        self.assertIn("alimiter=limit=0.95", af)


class TestUpdater(unittest.TestCase):
    def test_semver_and_allowlist(self) -> None:
        self.assertTrue(is_newer_version("2.4.0", "v2.5.0"))
        self.assertTrue(is_newer_version("2.5.0", "2.5.1"))
        self.assertTrue(is_newer_version("2.5.0", "v3.0.0"))
        self.assertFalse(is_newer_version("2.5.0", "v2.5.0"))
        self.assertFalse(is_newer_version("2.5.0", "v2.4.9"))
        self.assertFalse(is_newer_version("2.5.0", "invalid"))

        self.assertTrue(is_safe_github_url("https://github.com/ItachiCanCode/IV300-converter-/releases"))
        self.assertFalse(is_safe_github_url("http://github.com/ItachiCanCode/IV300-converter-"))
        self.assertFalse(is_safe_github_url("https://evil.example/IV300.exe"))


class TestSettingsRoundtrip(unittest.TestCase):
    def test_roundtrip_serialization(self) -> None:
        orig = ConversionSettings(
            quality=18,
            audio_format=AudioFormat.DTS,
            audio_bitrate=AudioBitrate.MAXIMUM,
            upmix_mode=UpmixMode.AMBIENT_WIDE,
            reduce_motion=True,
        )
        restored = ConversionSettings.from_dict(orig.to_dict())
        self.assertEqual(restored.quality, 18)
        self.assertEqual(restored.audio_format, AudioFormat.DTS)
        self.assertEqual(restored.audio_bitrate, AudioBitrate.MAXIMUM)
        self.assertEqual(restored.upmix_mode, UpmixMode.AMBIENT_WIDE)
        self.assertTrue(restored.reduce_motion)


class TestV26Parity(unittest.TestCase):
    def test_presets_profile_fat32_and_batch_script(self) -> None:
        base = ConversionSettings()
        dts = apply_cinema_preset(base, "dts-cinema")
        self.assertEqual(dts.audio_format, AudioFormat.DTS)
        self.assertEqual(dts.audio_bitrate, AudioBitrate.MAXIMUM)
        self.assertEqual(dts.upmix_mode, UpmixMode.CINEMA_51)

        cpu = apply_cinema_preset(base, "cpu-safe")
        self.assertEqual(cpu.encoder, EncoderMode.CPU_X264)

        tpl = export_profile_template(dts, name="Cinema", width=1920, height=800, primary_pipeline="GPU FAST PATH")
        self.assertEqual(tpl["schema"], "iv300-ffmpeg-profile/v1")
        self.assertEqual(tpl["appVersion"], "2.6.0")
        self.assertEqual(tpl["target"]["videoCodec"], "h264_nvenc")
        self.assertEqual(tpl["target"]["resolution"], "1920×800")
        self.assertIn("exportedAt", tpl)
        self.assertEqual(tpl["pipelines"]["primary"], "GPU FAST PATH")

        self.assertFalse(exceeds_fat32_limit(FAT32_LIMIT_BYTES))
        self.assertTrue(exceeds_fat32_limit(FAT32_LIMIT_BYTES + 1))

        rows = batch_parse_plex_names(["Inception.2010.2160p.mkv", "  ", "Lost.S01E01.mkv"])
        self.assertEqual(len(rows), 2)
        script = build_plex_rename_script(["It's.A.Test.2020.mkv"])
        self.assertIn("set -euo pipefail", script)
        self.assertIn("mv -n --", script)
        self.assertIn("'It'\\''s.A.Test.2020.mkv'", script)

        import json as _json
        imported, name = import_profile_template(_json.dumps(tpl))
        self.assertEqual(name, "Cinema")
        self.assertEqual(imported.audio_format, AudioFormat.DTS)

        web_payload = _json.dumps({
            "schema": "iv300-ffmpeg-profile/v1",
            "name": "Web Export Test",
            "config": {
                "encoder": "CPU x264",
                "preset": "Best",
                "quality": 18,
                "scaleMode": "Always 1080p",
                "audioMode": "Convert and keep the original",
                "audioFormat": "Dolby Digital Plus",
                "audioBitrate": "Maximum",
                "upmixMode": "Ambient Wide",
                "dialogueBoost": "+6 dB",
                "subtitleMode": "Burn in",
                "nightMode": True,
                "bassBoost": True,
                "tonemapHdr": True,
            },
        })
        w_cfg, w_name = import_profile_template(web_payload)
        self.assertEqual(w_name, "Web Export Test")
        self.assertEqual(w_cfg.encoder, EncoderMode.CPU_X264)
        self.assertEqual(w_cfg.quality, 18)
        self.assertEqual(w_cfg.scale_mode, ScaleMode.ALWAYS_1080P)
        self.assertEqual(w_cfg.audio_format, AudioFormat.EAC3)
        self.assertEqual(w_cfg.audio_bitrate, AudioBitrate.MAXIMUM)
        self.assertEqual(w_cfg.upmix_mode, UpmixMode.AMBIENT_WIDE)
        self.assertEqual(w_cfg.dialogue_boost, DialogueBoost.HIGH)
        self.assertEqual(w_cfg.subtitle_mode, SubtitleMode.BURN_IN)
        self.assertTrue(w_cfg.night_mode)
        self.assertTrue(w_cfg.bass_boost)

        usb = batch_usb_summary([1024, FAT32_LIMIT_BYTES + 10])
        self.assertEqual(usb["overflow_count"], 1)
        self.assertEqual(usb["recommended_fs"], "exFAT / NTFS")

        bscript = build_batch_ffmpeg_script([("a.mkv", "A/a.mkv", 'ffmpeg -i "input.mkv" "output.mkv"')])
        self.assertIn("'a.mkv'", bscript)
        self.assertIn("'A/a.mkv'", bscript)

        sub = validate_subtitle_text("\ufeff1\n00:00:01,000 --> 00:00:03,000\nHello world\n")
        self.assertEqual(sub["format"], "srt")
        self.assertEqual(sub["cue_count"], 1)
        self.assertTrue(sub["has_bom"])

        fixed = build_auto_fixed_srt(
            "\ufeff1\n00:00:01,000 --> 00:00:04,000\nThis subtitle line is definitely way too long to stay on a single 1080p line.\n\n"
            "2\n00:00:03,000 --> 00:00:03,000\nOverlap\n",
            shift_ms=1500,
        )
        self.assertEqual(fixed["cue_count"], 2)
        self.assertIn("00:00:02,500", fixed["srt"])
        self.assertTrue(any("BOM" in c for c in fixed["changes"]))
        self.assertTrue(any("overlap" in c.lower() for c in fixed["changes"]))

    def test_pipeline_command_preview_matches_real_filters(self) -> None:
        cfg = ConversionSettings(
            quality=19,
            tonemap_hdr=True,
            deinterlace=True,
            sharpen=True,
            upmix_mode=UpmixMode.CINEMA_51,
            dialogue_boost=DialogueBoost.HIGH,
            bass_boost=True,
            night_mode=True,
            audio_delay_ms=120,
            subtitle_mode=SubtitleMode.BURN_IN,
        )
        info = MediaInfo(width=3840, height=2160, fps=60.0, is_hdr=True)
        nv_cmd = build_pipeline_command_preview(cfg, "NVENC (h264_nvenc)", info=info, input_name="demo.mkv", output_name="out.mkv")
        self.assertIn("h264_nvenc", nv_cmd)
        self.assertIn("-level:v 4.2", nv_cmd)
        self.assertIn("yadif=0:-1:0", nv_cmd)
        self.assertIn("tonemap=tonemap=hable", nv_cmd)
        self.assertIn("unsharp=", nv_cmd)
        self.assertIn("pan=5.1", nv_cmd)
        self.assertIn("equalizer=f=1800", nv_cmd)
        self.assertIn("bass=g=3.5", nv_cmd)
        self.assertIn("dynaudnorm=", nv_cmd)
        self.assertIn("adelay=120:all=1", nv_cmd)
        self.assertIn("-sn", nv_cmd)

        vaapi_cmd = build_pipeline_command_preview(ConversionSettings(), "VAAPI")
        self.assertIn("h264_vaapi", vaapi_cmd)

        x264_cmd = build_pipeline_command_preview(ConversionSettings(), "CPU x264 (libx264)")
        self.assertIn("libx264", x264_cmd)
        self.assertNotIn("-hwaccel", x264_cmd)


if __name__ == "__main__":
    unittest.main()
