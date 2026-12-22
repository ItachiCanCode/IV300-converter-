import importlib.machinery
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import types
import unittest


def make_tkinter_stub():
    tk_mod = types.ModuleType("tkinter")

    class _Var:
        def __init__(self, value=None):
            self._val = value
            self._traces = []

        def get(self):
            return self._val

        def set(self, val):
            self._val = val
            for cb in list(self._traces):
                cb()

        def trace_add(self, _mode, cb):
            self._traces.append(cb)

    class _Widget:
        def __init__(self, parent=None, *args, **kwargs):
            self.parent = parent
            self.kwargs = kwargs
            self.children = []
            self._bindings = {}
            self._items = []
            self._selection = ()
            self._menu = _Menu()
            if parent is not None and hasattr(parent, "children"):
                parent.children.append(self)

        def pack(self, *a, **kw): return self
        def pack_forget(self): return None
        def grid(self, *a, **kw): return self
        def grid_columnconfigure(self, *a, **kw): return None
        def grid_rowconfigure(self, *a, **kw): return None
        def configure(self, **kw):
            self.kwargs.update(kw)
        config = configure
        def bind(self, ev, cb):
            self._bindings[ev] = cb
        def delete(self, first, last=None):
            if first in ("all", "dyn"):
                return None
            if last in ("end", "END"):
                if isinstance(first, int):
                    del self._items[first:]
                else:
                    self._items.clear()
            elif isinstance(first, int):
                if 0 <= first < len(self._items):
                    self._items.pop(first)
            else:
                self._items.clear()
        def insert(self, idx, val):
            if idx in ("end", "END"):
                self._items.append(val)
            elif isinstance(idx, int):
                self._items.insert(max(0, min(idx, len(self._items))), val)
            else:
                self._items.append(val)
        def size(self):
            return len(self._items)
        def selection_set(self, idx):
            if isinstance(idx, int) and idx not in self._selection:
                self._selection = tuple(sorted(set(self._selection) | {idx}))
        def curselection(self):
            return self._selection
        def winfo_children(self):
            return list(self.children)
        def destroy(self):
            if self.parent and hasattr(self.parent, "children") and self in self.parent.children:
                self.parent.children.remove(self)
        def winfo_width(self): return 600
        def winfo_height(self): return 84
        def winfo_screenwidth(self): return 1920
        def winfo_screenheight(self): return 1080
        def winfo_exists(self): return True
        def winfo_id(self): return 1
        def winfo_rootx(self): return 100
        def winfo_rooty(self): return 100
        def update_idletasks(self): return None
        def after(self, _ms, _cb=None): return "after1"
        def after_cancel(self, _job): return None
        def focus_set(self): return None
        def title(self, *a): pass
        def geometry(self, *a): pass
        def minsize(self, *a): pass
        def iconbitmap(self, *a): pass
        def protocol(self, *a): pass
        def mainloop(self): pass
        def _options(self, cnf, kw=None): return ()
        def _create(self, item_type, args, kw): return 1
        def _configure(self, cmd, cnf, kw): return None
        def _bind(self, what, sequence, func, add, needcleanup=True): return ""
        def _do(self, name, args=()): return None
        def _setup(self, master, cnf): return None
        def _register(self, func, subst=None, needcleanup=1): return ""
        def _root(self): return self
        def _nametowidget(self, name): return self
        def _substitute(self, *args): return ()
        def create_polygon(self, *a, **kw):
            self._options({}, kw)
            return self._create("polygon", a, kw)
        def create_text(self, *a, **kw):
            self._options({}, kw)
            return self._create("text", a, kw)
        def create_oval(self, *a, **kw):
            self._options({}, kw)
            return self._create("oval", a, kw)
        def yview(self, *a): pass
        def set(self, *a): pass
        def __getitem__(self, key):
            if key == "menu":
                return self._menu
            return self.kwargs.get(key)

    class _Menu:
        def __init__(self, *a, **kw):
            self.entries = []
        def delete(self, *a):
            self.entries.clear()
        def add_command(self, **kw):
            self.entries.append(kw)
        def tk_popup(self, *a):
            pass

    class _Tk(_Widget):
        pass

    class _OptionMenu(_Widget):
        def __init__(self, parent, var, *values, **kwargs):
            super().__init__(parent, **kwargs)
            self.var = var
            self.values = values

    tk_mod.Tk = _Tk
    tk_mod.Frame = _Widget
    tk_mod.Canvas = _Widget
    tk_mod.Label = _Widget
    tk_mod.Listbox = _Widget
    tk_mod.Scrollbar = _Widget
    tk_mod.Checkbutton = _Widget
    tk_mod.OptionMenu = _OptionMenu
    tk_mod.Menu = _Menu
    tk_mod.Text = _Widget
    tk_mod.Toplevel = _Widget
    tk_mod.StringVar = lambda value="": _Var(value)
    tk_mod.IntVar = lambda value=0: _Var(value)
    tk_mod.BooleanVar = lambda value=False: _Var(value)

    fd_mod = types.ModuleType("tkinter.filedialog")
    fd_mod.askdirectory = lambda **kw: ""
    fd_mod.askopenfilenames = lambda **kw: ()
    mb_mod = types.ModuleType("tkinter.messagebox")
    mb_mod.askyesno = lambda *a, **kw: False
    mb_mod.showerror = lambda *a, **kw: None
    tk_mod.filedialog = fd_mod
    tk_mod.messagebox = mb_mod
    return tk_mod, fd_mod, mb_mod


def load_iv300_with_stub():
    tk_mod, fd_mod, mb_mod = make_tkinter_stub()
    sys.modules["tkinter"] = tk_mod
    sys.modules["tkinter.filedialog"] = fd_mod
    sys.modules["tkinter.messagebox"] = mb_mod
    path = Path(__file__).resolve().parent.parent / "desktop" / "IV300Converter.pyw"
    loader = importlib.machinery.SourceFileLoader("iv300_module", str(path))
    spec = importlib.util.spec_from_loader("iv300_module", loader)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["iv300_module"] = mod
    loader.exec_module(mod)
    return mod


iv300 = load_iv300_with_stub()
# Never invoke the real Windows audio subsystem during headless unit tests;
# audio-specific tests install their own fake_winsound stub explicitly.
iv300.winsound = None
FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")


def run_ff(args):
    res = subprocess.run([FFMPEG, "-y", "-hide_banner", *args], stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg setup failed:\n{res.stderr}")


class TestIV300GUIStub(unittest.TestCase):
    def test_gui_instantiation_and_controls(self):
        root = iv300.tk.Tk()
        app = iv300.IV300ConverterApp(root)
        self.assertEqual(app.active_tab, "Video")
        app._select_tab("Audio")
        self.assertEqual(app.active_tab, "Audio")
        app._select_tab("Subtitles")
        self.assertEqual(app.active_tab, "Subtitles")
        app._select_tab("Output")
        self.assertEqual(app.active_tab, "Output")

        app.v_quality.set(18)
        app._on_quality_change(18)
        self.assertIn("18", app.lbl_quality_val.kwargs["text"])

        app.v_save_to.set("/tmp/custom_lib")
        app._refresh_save_to_label()
        self.assertEqual(app.lbl_save_to.kwargs["text"], "/tmp/custom_lib")
        app._reset_save_to()
        self.assertIn("IV300 Library", app.lbl_save_to.kwargs["text"])

        app.v_encoder.set("CPU x264")
        app._reset_defaults()
        self.assertEqual(app.v_encoder.get(), "NVIDIA NVENC")
        app.vfd.update_state(45.5, 1, 3, "GPU FAST PATH", "4.2x", active=True)
        app.vfd.step_animation()

        # Hardware profile & queue remove/close checks
        self.assertGreaterEqual(app.system_profile.encode_threads, 1)
        self.assertIn(app.system_profile.filter_threads, (2, 4))
        app.items.append(iv300.QueueItem(path=Path("a.mkv")))
        app.items.append(iv300.QueueItem(path=Path("b.mkv")))
        app.queue_listbox._selection = (0,)
        app._remove_selected()
        self.assertEqual(len(app.items), 1)
        self.assertEqual(app.items[0].path.name, "b.mkv")

        # Verify coalesced progress queue polling & full _clear_list state reset
        app.settings.track_mode_overrides[0] = "Keep original"
        app.ui_queue.put(("progress", (0, 1, 22.0, "2.1x", "GPU", 12.0)))
        app.ui_queue.put(("progress", (0, 1, 55.0, "3.4x", "GPU", 5.0)))
        app._poll_ui_queue()
        self.assertEqual(app.bar_file._pct, 55.0)
        self.assertIn("55.0%", app.lbl_file_prog.kwargs["text"])
        app._clear_list()
        self.assertEqual(len(app.items), 0)
        self.assertEqual(app.bar_file._pct, 0.0)
        self.assertEqual(app.bar_overall._pct, 0.0)
        self.assertEqual(app.lbl_file_prog.kwargs["text"], "CURRENT FILE // IDLE")
        self.assertEqual(app.settings.track_mode_overrides, {})

        # Verify CanvasSlider tick press & arrow key bindings + _cycle_tab work cleanly
        sliders = [c for c in app.tab_frames["Video"].children if isinstance(c, iv300.CanvasSlider)]
        self.assertEqual(len(sliders), 1)
        slider = sliders[0]
        self.assertEqual(slider._nudge(2), "break")
        self.assertEqual(app.v_quality.get(), 22)
        slider._on_press(types.SimpleNamespace(x=370, y=35))  # lower tick row near 24
        self.assertEqual(app.v_quality.get(), 24)

        # Verify custom CanvasCheckbox, CanvasDropdown, Video Spec, and live Plex Preview
        checkboxes = [c for c in app.tab_frames["Video"].children if isinstance(c, iv300.CanvasCheckbox)]
        self.assertEqual(len(checkboxes), 1)
        self.assertTrue(app.v_tonemap.get())
        checkboxes[0]._on_click()
        self.assertFalse(app.v_tonemap.get())
        self.assertIn("Direct 8-bit yuv420p", app.lbl_video_spec.kwargs["text"])

        self.assertIsInstance(app.burn_source_menu, iv300.CanvasDropdown)
        self.assertIn("Inception (2010)", app.lbl_plex_preview.kwargs["text"])
        app._enqueue_paths([Path("Dune.2021.2160p.x265.mkv")], preverified=True)
        self.assertIn("Dune (2021)/Dune (2021).mkv", app.lbl_plex_preview.kwargs["text"])
        app._clear_list()

        app._select_tab("Video")
        app._cycle_tab(1)
        self.assertEqual(app.active_tab, "Audio")
        app._cycle_tab(-1)
        self.assertEqual(app.active_tab, "Video")

        app._on_close()
        self.assertTrue(app._closed)
        self.assertTrue(app.tab_bar._closed)

        # Verify Windows i5-10300H / GTX 1650 4GB / 8GB RAM FFmpeg flags
        prof_win = iv300.SystemProfile(8, 8.0, "GTX 1650", 4096, 6, 2, 3)
        fake_sdr = iv300.MediaInfo(
            path=Path("movie.mkv"), duration=10.0, video_codec="hevc", width=3840, height=1600,
            fps=23.976, pix_fmt="yuv420p", color_transfer="", color_primaries="", color_space="",
            bit_depth=8, is_hdr=False,
        )
        plan = iv300.StreamPlan([], ["-map", "0", "-c", "copy"], False, False, None, True)
        attempts = iv300.build_pipeline_attempts(
            "ffmpeg", fake_sdr, iv300.ConversionSettings(), plan, Path("/tmp"), Path("out.mkv.part"), profile=prof_win
        )
        fast_name, fast_cmd, _ = attempts[0]
        self.assertEqual(fast_name, "GPU FAST PATH")
        self.assertIn("-extra_hw_frames", fast_cmd)
        self.assertIn("-dpb_size", fast_cmd)
        self.assertIn("-max_muxing_queue_size", fast_cmd)
        self.assertNotIn("-pix_fmt", fast_cmd)
        cpu_name, cpu_cmd, _ = attempts[-1]
        self.assertEqual(cpu_name, "CPU")
        self.assertIn("-filter_threads", cpu_cmd)
        self.assertIn("-refs", cpu_cmd)
        self.assertIn("6", cpu_cmd)

    def test_startup_error_reporting_and_missing_tk_guard(self):
        with tempfile.TemporaryDirectory() as d:
            orig_get_data_dir = iv300.get_app_data_dir
            orig_tk = iv300.tk
            orig_is_windows = iv300.is_windows
            orig_messagebox = iv300.messagebox
            try:
                iv300.get_app_data_dir = lambda: Path(d)
                iv300.tk = None
                iv300.is_windows = lambda: False
                iv300.messagebox = None
                rc = iv300.main()
                self.assertEqual(rc, 1)
                log_file = Path(d) / "startup_error.log"
                self.assertTrue(log_file.is_file())
                content = log_file.read_text(encoding="utf-8")
                self.assertIn("Missing Tkinter", content)
            finally:
                iv300.get_app_data_dir = orig_get_data_dir
                iv300.tk = orig_tk
                iv300.is_windows = orig_is_windows
                iv300.messagebox = orig_messagebox

    def test_ps5_sfx_decode_and_winsound_toggle(self):
        import io
        import struct
        import wave

        iv300._PS5_SFX_CACHE.clear()
        iv300._prewarm_ps5_sfx()
        expected_events = ("nav", "select", "back", "start", "complete", "error", "startup")
        self.assertEqual(set(iv300._PS5_SFX_CACHE.keys()), set(expected_events))

        for ev in expected_events:
            wav = iv300._get_ps5_wav_bytes(ev)
            self.assertIsNotNone(wav, f"Missing PS5 WAV payload for {ev}")
            self.assertEqual(wav[:4], b"RIFF")
            self.assertEqual(wav[8:12], b"WAVE")
            with wave.open(io.BytesIO(wav), "rb") as wf:
                self.assertEqual(wf.getframerate(), 22050, f"Unexpected sample rate for {ev}")
                self.assertEqual(wf.getnchannels(), 1)
                self.assertEqual(wf.getsampwidth(), 2)
                frames = wf.readframes(wf.getnframes())
                samples = struct.unpack(f"<{len(frames) // 2}h", frames)
                peak = max(abs(x) for x in samples)
                self.assertGreaterEqual(peak, 13000, f"Peak too quiet for {ev}: {peak}")
                self.assertLessEqual(peak, 32767)

        played = []
        SND_MEMORY = 0x0004
        SND_ASYNC = 0x0001
        SND_NODEFAULT = 0x0002
        SND_FILENAME = 0x00020000

        def _strict_windows_playsound(data, flags):
            if (flags & SND_MEMORY) and (flags & SND_ASYNC):
                raise RuntimeError("Cannot play asynchronously from memory")
            played.append((data, flags))

        fake_winsound = types.SimpleNamespace(
            SND_MEMORY=SND_MEMORY,
            SND_ASYNC=SND_ASYNC,
            SND_NODEFAULT=SND_NODEFAULT,
            SND_FILENAME=SND_FILENAME,
            PlaySound=_strict_windows_playsound,
        )
        orig_ws = iv300.winsound
        orig_sfx = iv300.is_ps5_sfx_enabled()
        with tempfile.TemporaryDirectory() as sfx_tmp:
            orig_data_dir = iv300.get_app_data_dir
            iv300.get_app_data_dir = lambda: Path(sfx_tmp)
            iv300._PS5_SFX_PATHS.clear()
            try:
                iv300.winsound = fake_winsound
                iv300.set_ps5_sfx_enabled(True)
                iv300.play_ps5_sfx("select")
                self.assertEqual(len(played), 1)
                wav_arg, flags_arg = played[0]
                self.assertIsInstance(wav_arg, str)
                self.assertTrue(os.path.isfile(wav_arg))
                self.assertTrue(wav_arg.endswith("select.wav"))
                self.assertTrue(bool(flags_arg & SND_FILENAME))
                self.assertTrue(bool(flags_arg & SND_ASYNC))

                root = iv300.tk.Tk()
                app = iv300.IV300ConverterApp(root)
                self.assertEqual(app.btn_sfx._text, "PS5 SFX: ON")
                self.assertTrue(app.header_strip._sfx_on)
                # Simulate clicking top-right header SFX pill toggle
                hw = max(app.header_strip.winfo_width(), 640)
                hh = max(app.header_strip.winfo_height(), app.header_strip._height)
                x1, y1, x2, y2 = app.header_strip._sfx_pill_box(hw, hh)
                app.header_strip._on_click(types.SimpleNamespace(x=(x1 + x2) / 2.0, y=(y1 + y2) / 2.0))
                self.assertEqual(app.btn_sfx._text, "PS5 SFX: OFF")
                self.assertFalse(app.header_strip._sfx_on)
                self.assertFalse(iv300.is_ps5_sfx_enabled())
                count_before_muted = len(played)
                iv300.play_ps5_sfx("start")
                self.assertEqual(len(played), count_before_muted)
                app._toggle_sfx()
                self.assertEqual(app.btn_sfx._text, "PS5 SFX: ON")
                self.assertTrue(app.header_strip._sfx_on)
                self.assertTrue(iv300.is_ps5_sfx_enabled())
                app._on_close()
            finally:
                iv300.get_app_data_dir = orig_data_dir
                iv300._PS5_SFX_PATHS.clear()
                iv300.winsound = orig_ws
                iv300.set_ps5_sfx_enabled(orig_sfx)

    def test_full_app_batch_conversion_and_queue_row_optimization(self):
        if not FFMPEG or not FFPROBE:
            self.skipTest("ffmpeg/ffprobe not installed")
        import time

        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            src = p / "App.Runner.Test.2024.1080p.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=640x360:duration=0.4",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=0.4",
                "-c:v", "libx265", "-preset", "ultrafast",
                "-c:a", "flac", "-ac", "2",
                str(src),
            ])

            played_events = []
            wav_to_ev = {iv300._get_ps5_wav_bytes(ev): ev for ev in iv300._PS5_SFX_ZLIB_B64}
            SND_MEMORY = 0x0004
            SND_ASYNC = 0x0001
            SND_NODEFAULT = 0x0002
            SND_FILENAME = 0x00020000

            def _batch_playsound(data, flags):
                if (flags & SND_MEMORY) and (flags & SND_ASYNC):
                    raise RuntimeError("Cannot play asynchronously from memory")
                if data is None:
                    played_events.append("stop")
                elif isinstance(data, str):
                    played_events.append(Path(data).stem)
                else:
                    played_events.append(wav_to_ev.get(data, "other"))

            fake_winsound = types.SimpleNamespace(
                SND_MEMORY=SND_MEMORY,
                SND_ASYNC=SND_ASYNC,
                SND_NODEFAULT=SND_NODEFAULT,
                SND_FILENAME=SND_FILENAME,
                PlaySound=_batch_playsound,
            )
            orig_ws = iv300.winsound
            orig_sfx = iv300.is_ps5_sfx_enabled()
            orig_data_dir = iv300.get_app_data_dir
            iv300.get_app_data_dir = lambda: p / "appdata"
            iv300._PS5_SFX_PATHS.clear()
            try:
                iv300.winsound = fake_winsound
                iv300.set_ps5_sfx_enabled(True)
                root = iv300.tk.Tk()
                app = iv300.IV300ConverterApp(root)
                app.ffmpeg_pair = (FFMPEG, FFPROBE)
                app.v_encoder.set("CPU x264")
                app.v_preset.set("Fast")
                app.v_quality.set(24)

                # Verify deduplication when adding the same path twice
                app._enqueue_paths([src, src])
                self.assertEqual(len(app.items), 1)
                self.assertEqual(app.queue_listbox.size(), 1)
                app.queue_listbox.selection_set(0)

                app._toggle_start_stop()
                self.assertTrue(app.is_running)

                deadline = time.monotonic() + 20.0
                while app.is_running and time.monotonic() < deadline:
                    app._poll_ui_queue()
                    app._animate_vfd()
                    time.sleep(0.03)
                app._poll_ui_queue()

                self.assertFalse(app.is_running, f"Batch timed out; logs={app.logs}")
                self.assertEqual(app.items[0].status, "Done", f"Conversion failed: {app.logs}")
                out_path = app.items[0].output_path
                self.assertIsNotNone(out_path)
                self.assertTrue(out_path.is_file())
                self.assertIn(0, app.queue_listbox.curselection())
                self.assertIn("[DONE]", app.queue_listbox._items[0])

                # Ensure output probes cleanly as H.264 + AC-3 in MKV
                out_info = iv300.probe_media(FFPROBE, out_path)
                self.assertEqual(out_info.video_codec, "h264")
                self.assertEqual(out_info.audio_streams[0].codec_name, "ac3")

                # Verify PS5 sounds fired in sequence (select -> start -> complete) via async WAV files
                self.assertIn("select", played_events)
                self.assertIn("start", played_events)
                self.assertIn("complete", played_events)
                app._on_close()
            finally:
                iv300.get_app_data_dir = orig_data_dir
                iv300._PS5_SFX_PATHS.clear()
                iv300.winsound = orig_ws
                iv300.set_ps5_sfx_enabled(orig_sfx)

    def test_async_folder_scan_and_subtitle_scandir(self):
        import time

        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            (p / "Movies" / "SciFi").mkdir(parents=True)
            (p / "IV300 Library" / "Old").mkdir(parents=True)
            (p / "$RECYCLE.BIN").mkdir(parents=True)
            vid1 = p / "Movies" / "Alpha.2022.x265.mkv"
            vid2 = p / "Movies" / "SciFi" / "Beta.2023.x265.mp4"
            ignored = p / "IV300 Library" / "Old" / "Already.Done.mkv"
            trashed = p / "$RECYCLE.BIN" / "Deleted.mkv"
            sub_dir = p / "Movies" / "Alpha.2022.x265.en.srt"
            sub_exact = p / "Movies" / "Alpha.2022.x265.srt"
            sub_other = p / "Movies" / "Unrelated.srt"
            vid1.write_bytes(b"v1")
            vid2.write_bytes(b"v2")
            ignored.write_bytes(b"old")
            trashed.write_bytes(b"del")
            sub_dir.mkdir()  # directory with .srt suffix must never be matched as file
            sub_exact.write_text("1\n00:00:00,000 --> 00:00:01,000\nExact\n", encoding="utf-8")
            sub_other.write_text("1\n00:00:00,000 --> 00:00:01,000\nOther\n", encoding="utf-8")

            subs = iv300.find_external_subtitles(vid1)
            self.assertEqual([s.path.name for s in subs], ["Alpha.2022.x265.srt"])

            root = iv300.tk.Tk()
            app = iv300.IV300ConverterApp(root)
            orig_askdir = iv300.filedialog.askdirectory
            try:
                iv300.filedialog.askdirectory = lambda **_kw: str(p)
                app._add_folder()
                self.assertTrue(app._scanning_folder)
                deadline = time.monotonic() + 5.0
                while app._scanning_folder and time.monotonic() < deadline:
                    app._poll_ui_queue()
                    time.sleep(0.01)
                self.assertFalse(app._scanning_folder)
                self.assertEqual([it.path for it in app.items], [vid1, vid2])
                app._on_close()
            finally:
                iv300.filedialog.askdirectory = orig_askdir

    def test_batch_gpu_fallback_cache_and_canvas_dyn_budgets(self):
        if not FFMPEG or not FFPROBE:
            self.skipTest("ffmpeg/ffprobe not installed")
        import time

        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            s1 = p / "Batch.One.2024.x265.mkv"
            s2 = p / "Batch.Two.2024.x265.mkv"
            for sp in (s1, s2):
                run_ff([
                    "-f", "lavfi", "-i", "testsrc2=size=320x180:duration=0.3",
                    "-f", "lavfi", "-i", "sine=frequency=440:duration=0.3",
                    "-c:v", "libx265", "-preset", "ultrafast", "-c:a", "aac",
                    str(sp),
                ])

            root = iv300.tk.Tk()
            app = iv300.IV300ConverterApp(root)
            app.ffmpeg_pair = (FFMPEG, FFPROBE)
            app.system_profile = iv300.SystemProfile(4, 16.0, "", 0, 4, 2, 2)
            app.v_encoder.set("NVIDIA NVENC")
            app.v_preset.set("Fast")
            app.v_quality.set(24)

            # Instrument VFDDisplay & CanvasProgressBar dynamic draw counts
            vfd_dyn_draws = 0
            orig_vfd_create = app.vfd._create
            def _count_vfd(item_type, args, kw):
                nonlocal vfd_dyn_draws
                if kw.get("tags") == "dyn":
                    vfd_dyn_draws += 1
                return orig_vfd_create(item_type, args, kw)
            app.vfd._create = _count_vfd
            app.vfd.update_state(50.0, 1, 2, "CPU", "2.5x", active=True)
            # Only dynamic elements (~16 lit LEDs + lit lamps + wave + readout) rather than all 38+ static sockets
            self.assertLess(vfd_dyn_draws, 36)

            app._enqueue_paths([s1, s2])
            app._toggle_start_stop()
            deadline = time.monotonic() + 30.0
            while app.is_running and time.monotonic() < deadline:
                app._poll_ui_queue()
                app._animate_vfd()
                time.sleep(0.03)
            app._poll_ui_queue()

            self.assertFalse(app.is_running, f"Batch timed out; logs={app.logs}")
            self.assertEqual([it.status for it in app.items], ["Done", "Done"], "\n".join(app.logs))
            self.assertTrue(any("[BATCH OPT]" in l for l in app.logs))
            # Verify Batch.Two skipped GPU attempts and went directly to CPU
            b2_tries = [l for l in app.logs if "[TRY] Batch.Two" in l]
            self.assertEqual(len(b2_tries), 1)
            self.assertIn("via CPU", b2_tries[0])
            app._on_close()


class TestPlexNaming(unittest.TestCase):
    def test_18_plex_cases(self):
        cases = [
            ("Inception.2010.2160p.UHD.BluRay.x265.10bit.HDR.DDP5.1.Atmos-FLUX.mkv",
             "Inception (2010)/Inception (2010).mkv"),
            ("2001.A.Space.Odyssey.1968.1080p.BluRay.x265-SPARKS.mkv",
             "2001 A Space Odyssey (1968)/2001 A Space Odyssey (1968).mkv"),
            ("Blade.Runner.2049.2017.2160p.WEB-DL.H.265-FGT.mkv",
             "Blade Runner 2049 (2017)/Blade Runner 2049 (2017).mkv"),
            ("1917.2019.1080p.BluRay.x265.mkv",
             "1917 (2019)/1917 (2019).mkv"),
            ("1917.1080p.BluRay.x265.mkv",
             "1917/1917.mkv"),
            ("2012.2009.1080p.BluRay.x265.mkv",
             "2012 (2009)/2012 (2009).mkv"),
            ("Spider-Man.No.Way.Home.2021.2160p.WEB-DL.DDP5.1.x265.mkv",
             "Spider-Man No Way Home (2021)/Spider-Man No Way Home (2021).mkv"),
            ("Spider-Man.mkv",
             "Spider-Man/Spider-Man.mkv"),
            ("[YTS.MX] Interstellar (2014) [2160p] [4K] [x265].mkv",
             "Interstellar (2014)/Interstellar (2014).mkv"),
            ("The.Lord.of.the.Rings.2001.Extended.1080p.BluRay.x265.mkv",
             "The Lord of the Rings (2001)/The Lord of the Rings (2001).mkv"),
            ("Dune.2021.DDP5.1.Atmos.H.265-NTb.mkv",
             "Dune (2021)/Dune (2021).mkv"),
            ("Parasite.2019-RARBG.mkv",
             "Parasite (2019)/Parasite (2019).mkv"),
            ("Spirited.Away.1080p.BluRay.x265.FLAC.mkv",
             "Spirited Away/Spirited Away.mkv"),
            ("Breaking.Bad.S02E10.1080p.BluRay.x265-GROUP.mkv",
             "Breaking Bad/Season 02/Breaking Bad - S02E10.mkv"),
            ("The.Office.2x10.720p.WEB-DL.x265.mkv",
             "The Office/Season 02/The Office - S02E10.mkv"),
            ("Planet.Earth.Season.2.Episode.4.2160p.HEVC.mkv",
             "Planet Earth/Season 02/Planet Earth - S02E04.mkv"),
            ("Stranger.Things.S04E07-E08.1080p.NF.WEB-DL.DDP5.1.x265.mkv",
             "Stranger Things/Season 04/Stranger Things - S04E07-E08.mkv"),
            ("Doctor.Who.2005.S02E10.1080p.BluRay.x265.mkv",
             "Doctor Who (2005)/Season 02/Doctor Who (2005) - S02E10.mkv"),
        ]
        for src_name, expected_rel in cases:
            parsed = iv300.parse_plex_media_name(src_name)
            self.assertEqual(parsed["relative_path"].as_posix(), expected_rel, f"Failed for {src_name}")

    def test_output_path_modes(self):
        src = Path("/movies/Dune.2021.2160p.x265.mkv")
        plex_default = iv300.compute_output_path(src, "", True)
        self.assertEqual(plex_default, Path("/movies/IV300 Library/Dune (2021)/Dune (2021).mkv"))
        flat_custom = iv300.compute_output_path(src, "/usb/out", False)
        self.assertEqual(flat_custom, Path("/usb/out/Dune.2021.2160p.x265.mkv"))


class TestRealFFmpegMatrices(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not FFMPEG or not FFPROBE:
            raise unittest.SkipTest("ffmpeg/ffprobe not installed")

    def test_resolution_hdr_and_nvenc_fallback_to_cpu(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            # 1) 4K-like aspect (2560x1066) 10-bit HEVC HDR + 60fps test (fast small encode 2560x1066 at 0.5s)
            src_hdr = p / "Avatar.2009.2160p.HDR.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=2560x1066:rate=60:duration=0.4",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=0.4",
                "-pix_fmt", "yuv420p10le",
                "-color_primaries", "bt2020", "-color_trc", "smpte2084", "-colorspace", "bt2020nc",
                "-c:v", "libx265", "-preset", "ultrafast",
                "-x265-params", "colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc",
                "-c:a", "aac",
                str(src_hdr),
            ])

            # Test NVENC fallback chain: no GPU here, so GPU FAST PATH is skipped (HDR),
            # GPU fails, GPU - SW DECODE fails, CPU (libx264 crf=quality+2) succeeds!
            settings = iv300.ConversionSettings(encoder="NVIDIA NVENC", preset="Fast", quality=22, tonemap_hdr=True)
            item = iv300.QueueItem(path=src_hdr)
            logs = []
            status, out_p = iv300.convert_single_file(
                FFMPEG, FFPROBE, item, settings, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(status, "Done", "\n".join(logs))
            self.assertIsNotNone(out_p)
            self.assertTrue(out_p.is_file())
            self.assertFalse(out_p.with_name(out_p.name + ".part").exists())
            self.assertTrue(any("[FALLBACK]" in l for l in logs))
            self.assertEqual(item.pipeline, "CPU")

            out_info = iv300.probe_media(FFPROBE, out_p)
            self.assertEqual(out_info.video_codec, "h264")
            self.assertEqual(out_info.pix_fmt, "yuv420p")
            self.assertEqual(out_info.width, 1920)
            self.assertEqual(out_info.height, 800)
            self.assertFalse(out_info.is_hdr)
            self.assertEqual(out_info.color_primaries, "bt709")

            # Verify existing output is skipped on re-run
            status2, _ = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_hdr), settings, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(status2, "Skipped (Exists)")

            # 2) Non-HEVC skipped
            src_h264 = p / "Already.H264.2020.mkv"
            run_ff(["-f", "lavfi", "-i", "testsrc2=size=640x360:duration=0.3", "-c:v", "libx264", str(src_h264)])
            status3, _ = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_h264), settings, threading.Event(), logs.append, lambda *_: None
            )
            self.assertTrue(status3.startswith("Skipped"))

            # 3) Always 1080p upscales 720p@60fps -> 1920x1080 High@L4.2 while Max 1080p keeps 1280x720
            w_max, h_max, r_max = iv300.compute_target_dimensions(1280, 720, "Max 1080p")
            self.assertEqual((w_max, h_max, r_max), (1280, 720, False))
            w_alw, h_alw, r_alw = iv300.compute_target_dimensions(1280, 720, "Always 1080p")
            self.assertEqual((w_alw, h_alw, r_alw), (1920, 1080, True))
            self.assertEqual(iv300.compute_h264_level(23.976), "4.1")
            self.assertEqual(iv300.compute_h264_level(59.94), "4.2")

            src_720_60 = p / "Fast.Action.2024.720p.60fps.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=60:duration=0.3",
                "-c:v", "libx265", "-preset", "ultrafast",
                str(src_720_60),
            ])
            s_alw = iv300.ConversionSettings(
                encoder="CPU x264", preset="Fast", quality=24, scale_mode="Always 1080p",
                save_to_dir=str(p / "always_out"), plex_layout=True,
            )
            st_alw, out_alw = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_720_60), s_alw, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(st_alw, "Done")
            import json
            raw_probe = subprocess.check_output([
                FFPROBE, "-v", "quiet", "-print_format", "json", "-show_streams", str(out_alw)
            ], text=True)
            v_st = [s for s in json.loads(raw_probe)["streams"] if s["codec_type"] == "video"][0]
            self.assertEqual(v_st["width"], 1920)
            self.assertEqual(v_st["height"], 1080)
            self.assertEqual(v_st["profile"], "High")
            self.assertEqual(v_st["level"], 42)

    def test_audio_matrix_and_dtshd_plan(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            # Create HEVC 6ch E-AC3 + 2ch AAC movie
            src = p / "Audio.Test.2022.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=320x180:duration=0.4",
                "-f", "lavfi", "-i", "sine=frequency=330:duration=0.4",
                "-f", "lavfi", "-i", "sine=frequency=550:duration=0.4",
                "-map", "0:v:0", "-map", "1:a:0", "-map", "2:a:0",
                "-c:v", "libx265", "-preset", "ultrafast",
                "-c:a:0", "eac3", "-ac:a:0", "6", "-b:a:0", "384k", "-metadata:s:a:0", "language=eng",
                "-c:a:1", "aac", "-ac:a:1", "2", "-b:a:1", "128k", "-metadata:s:a:1", "language=hin",
                "-disposition:a:0", "default", "-disposition:a:1", "0",
                str(src),
            ])

            # Mode: Convert and keep the original -> AC3 converted first + default, E-AC3 second + non-default; AAC copied untouched
            out_dir_both = p / "out_both"
            s_both = iv300.ConversionSettings(
                encoder="CPU x264", preset="Fast", quality=24,
                audio_mode="Convert and keep the original",
                audio_format="Dolby Digital",
                audio_bitrate="Maximum",
                save_to_dir=str(out_dir_both),
                plex_layout=False,
            )
            logs = []
            st, out_p = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src), s_both, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(st, "Done", "\n".join(logs))
            info_out = iv300.probe_media(FFPROBE, out_p)
            self.assertEqual(len(info_out.audio_streams), 3)
            self.assertEqual(info_out.audio_streams[0].codec_name, "ac3")
            self.assertTrue(info_out.audio_streams[0].is_default)
            self.assertEqual(info_out.audio_streams[1].codec_name, "eac3")
            self.assertFalse(info_out.audio_streams[1].is_default)
            self.assertEqual(info_out.audio_streams[2].codec_name, "aac")

            # Mode: Upmix stereo -> 5.1 DTS (-strict -2)
            src_st = p / "Stereo.Test.2022.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=320x180:duration=0.4",
                "-f", "lavfi", "-i", "aevalsrc=sin(440*2*PI*t)|sin(440*2*PI*t):d=0.4",
                "-c:v", "libx265", "-preset", "ultrafast",
                "-c:a", "aac", "-ac", "2",
                str(src_st),
            ])
            out_dir_dts = p / "out_dts"
            s_dts = iv300.ConversionSettings(
                encoder="CPU x264", preset="Fast", quality=24,
                audio_mode="Convert",
                audio_format="DTS",
                audio_bitrate="Standard",
                upmix_stereo=True,
                save_to_dir=str(out_dir_dts),
                plex_layout=False,
            )
            st2, out_dts = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_st), s_dts, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(st2, "Done", "\n".join(logs))
            info_dts = iv300.probe_media(FFPROBE, out_dts)
            self.assertEqual(info_dts.audio_streams[0].codec_name, "dts")
            self.assertEqual(info_dts.audio_streams[0].channels, 6)

            # Mode: Keep original -> uses strict `-map 0 -c copy`
            fake_info = iv300.MediaInfo(
                path=src, duration=1.0, video_codec="hevc", width=1920, height=1080, fps=24.0,
                pix_fmt="yuv420p", color_transfer="", color_primaries="", color_space="", bit_depth=8, is_hdr=False,
                audio_streams=[
                    iv300.AudioStreamInfo(1, 0, "dts", "DTS-HD MA", 6, "5.1(side)", "eng", "HD", True),
                ],
            )
            plan_keep = iv300.build_audio_and_sub_plan(
                FFMPEG, fake_info, iv300.ConversionSettings(audio_mode="Keep original"), [], p
            )
            self.assertTrue(plan_keep.pure_copy_other_streams)
            self.assertEqual(plan_keep.stream_args, ["-map", "0", "-c", "copy"])

            # DTS-HD MA in Convert mode -> emits dca_core bitstream filter
            plan_dtshd = iv300.build_audio_and_sub_plan(
                FFMPEG, fake_info, iv300.ConversionSettings(audio_mode="Convert"), [], p
            )
            self.assertIn("dca_core", plan_dtshd.stream_args)

    def test_subtitle_matrix_and_burn_in(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            # Create source MP4 with HEVC + mov_text subtitle
            sub_src = p / "emb.srt"
            sub_src.write_text("1\n00:00:00,000 --> 00:00:00,400\nEmbedded MovText\n", encoding="utf-8")
            src_mp4 = p / "Sub.Movie.2021.x265.mp4"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=320x180:duration=0.5",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=0.5",
                "-i", str(sub_src),
                "-map", "0:v:0", "-map", "1:a:0", "-map", "2:0",
                "-c:v", "libx265", "-preset", "ultrafast",
                "-c:a", "aac", "-c:s", "mov_text",
                str(src_mp4),
            ])

            # External UTF-16 LE .en.srt and CP1252 [hi].vtt
            ext_en = p / "Sub.Movie.2021.x265.en.srt"
            ext_en.write_bytes("1\n00:00:00,000 --> 00:00:00,400\nHello Café\n".encode("utf-16"))
            ext_hi = p / "Sub.Movie.2021.x265[hi].vtt"
            ext_hi.write_bytes("WEBVTT\n\n00:00:00.000 --> 00:00:00.400\nNamasté\n".encode("cp1252"))

            # 1) Keep + Add external (mov_text -> srt, UTF-16/CP1252 -> UTF-8, .en -> eng, .hi -> hin)
            out1_dir = p / "sub_keep"
            s_keep = iv300.ConversionSettings(
                encoder="CPU x264", preset="Fast", quality=24,
                audio_mode="Keep original",
                subtitle_mode="Keep + Add external",
                save_to_dir=str(out1_dir),
                plex_layout=False,
            )
            logs = []
            st, out1 = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_mp4), s_keep, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(st, "Done", "\n".join(logs))
            info1 = iv300.probe_media(FFPROBE, out1)
            self.assertEqual(len(info1.subtitle_streams), 3)
            self.assertEqual(info1.subtitle_streams[0].codec_name, "subrip")
            langs = [s.language for s in info1.subtitle_streams]
            self.assertIn("eng", langs)
            self.assertIn("hin", langs)

            # 2) Burn in mode (burn.ass + cwd=temp_dir)
            out2_dir = p / "sub_burn"
            s_burn = iv300.ConversionSettings(
                encoder="CPU x264", preset="Fast", quality=24,
                audio_mode="Keep original",
                subtitle_mode="Burn in",
                save_to_dir=str(out2_dir),
                plex_layout=False,
            )
            st2, out2 = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src_mp4), s_burn, threading.Event(), logs.append, lambda *_: None
            )
            self.assertEqual(st2, "Done", "\n".join(logs))
            self.assertTrue(out2.is_file())

    def test_stop_and_failure_cleanup(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            # Create a 3s HEVC file and stop mid-conversion
            src = p / "Stop.Test.2023.x265.mkv"
            run_ff([
                "-f", "lavfi", "-i", "testsrc2=size=640x360:duration=4",
                "-c:v", "libx265", "-preset", "ultrafast",
                str(src),
            ])
            settings = iv300.ConversionSettings(encoder="CPU x264", preset="Best", quality=20, plex_layout=True)
            stop_ev = threading.Event()
            holder = {}
            logs = []

            def _cancel_soon():
                import time
                time.sleep(0.25)
                stop_ev.set()
                proc = holder.get("proc")
                if proc:
                    proc.terminate()

            t = threading.Thread(target=_cancel_soon, daemon=True)
            t.start()
            st, out_p = iv300.convert_single_file(
                FFMPEG, FFPROBE, iv300.QueueItem(path=src), settings, stop_ev, logs.append, lambda *_: None, holder
            )
            t.join(timeout=3)
            self.assertEqual(st, "Stopped")
            self.assertIsNone(out_p)
            # Verify .part and created "IV300 Library/Stop Test (2023)" directories were cleaned up!
            lib_dir = p / "IV300 Library"
            self.assertFalse(lib_dir.exists(), f"Expected created folders to be cleaned up, found {list(p.rglob('*'))}")

    def test_v231_queue_helpers_and_size_estimator(self):
        self.assertEqual(iv300.APP_VERSION, "2.3.1")
        self.assertEqual(iv300.format_byte_size(512), "512 B")
        self.assertEqual(iv300.format_byte_size(2048), "2 KB")
        self.assertEqual(iv300.format_byte_size(1.5 * 1024 * 1024), "1.5 MB")
        self.assertEqual(iv300.format_byte_size(2 * 1024 * 1024 * 1024), "2.00 GB")

        info = iv300.MediaInfo(
            path=Path("movie.mkv"), duration=600.0, video_codec="hevc",
            width=3840, height=1600, fps=24.0, pix_fmt="yuv420p",
            color_transfer="", color_primaries="", color_space="", bit_depth=8, is_hdr=False,
        )
        s_low = iv300.ConversionSettings(quality=16, audio_format="Dolby Digital")
        s_high = iv300.ConversionSettings(quality=26, audio_format="Dolby Digital")
        s_dts = iv300.ConversionSettings(quality=20, audio_format="DTS", audio_bitrate="Maximum")
        self.assertGreater(iv300.estimate_output_size_bytes(info, s_low), iv300.estimate_output_size_bytes(info, s_high))
        self.assertGreater(iv300.estimate_output_size_bytes(info, s_dts), iv300.estimate_output_size_bytes(info, s_high))
        self.assertEqual(iv300.estimate_output_size_bytes(None, s_low), 0)

        with tempfile.TemporaryDirectory() as d:
            f1 = Path(d) / "a.mkv"
            f2 = Path(d) / "b.mkv"
            f3 = Path(d) / "c.mkv"
            for f in (f1, f2, f3):
                f.write_bytes(b"test")

            eng = iv300.IV300DesktopEngine()
            eng.items = [
                iv300.QueueItem(path=f1, status="Done", progress=100.0),
                iv300.QueueItem(path=f2, status="Error", error="codec fail"),
                iv300.QueueItem(path=f3, status="Stopped"),
            ]
            eng.selected_index = 0

            self.assertEqual(eng.retry_failed(), 2)
            self.assertEqual(eng.items[0].status, "Done")
            self.assertEqual(eng.items[1].status, "Queued")
            self.assertEqual(eng.items[2].status, "Queued")

            self.assertEqual(eng.clear_completed(), 1)
            self.assertEqual(len(eng.items), 2)

            exported = eng.export_queue_payload()
            self.assertEqual(exported["appVersion"], "2.3.1")
            self.assertEqual(len(exported["items"]), 2)

            eng.clear_queue()
            self.assertEqual(len(eng.items), 0)
            res = eng.import_queue_payload(exported)
            self.assertTrue(res["ok"])
            self.assertEqual(res["added"], 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
