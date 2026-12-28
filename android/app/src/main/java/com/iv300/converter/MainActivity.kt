package com.iv300.converter

import android.Manifest
import android.animation.ValueAnimator
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.view.Display
import android.view.LayoutInflater
import android.view.View
import android.view.animation.DecelerateInterpolator
import android.widget.Button
import android.widget.EditText
import android.widget.ImageButton
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.documentfile.provider.DocumentFile
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.button.MaterialButton
import com.google.android.material.card.MaterialCardView
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.progressindicator.LinearProgressIndicator
import com.iv300.converter.audio.Ps5SfxEvent
import com.iv300.converter.audio.Ps5SfxManager
import com.iv300.converter.auth.GoogleAccountSyncManager
import com.iv300.converter.auth.GoogleSyncResult
import com.iv300.converter.core.PlexMediaParser
import com.iv300.converter.data.AppPreferencesRepository
import com.iv300.converter.engine.MediaCodecTranscoder
import com.iv300.converter.hardware.HardwareOptimizer
import com.iv300.converter.model.AppThemeMode
import com.iv300.converter.model.AudioBitrateTier
import com.iv300.converter.model.AudioChannelMode
import com.iv300.converter.model.AudioMode
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.DialogueBoostMode
import com.iv300.converter.model.DeviceHardwareReport
import com.iv300.converter.model.EncoderMode
import com.iv300.converter.model.GoogleAccountProfile
import com.iv300.converter.model.PerformancePreset
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.QueueItem
import com.iv300.converter.model.QueueItemStatus
import com.iv300.converter.model.ScaleMode
import com.iv300.converter.model.SubtitleMode
import com.iv300.converter.model.TargetFpsMode
import com.iv300.converter.model.UiAnimationTier
import com.iv300.converter.model.XmbTab
import com.iv300.converter.service.ConversionSessionStore
import com.iv300.converter.service.ConversionWorkScheduler
import com.iv300.converter.ui.CrystalBackdropView
import com.iv300.converter.ui.FluidSegmentRow
import com.iv300.converter.ui.FluidTouchPhysics
import com.iv300.converter.ui.QueueAdapter
import com.iv300.converter.ui.VfdPanelView
import com.iv300.converter.ui.XmbBarView
import com.iv300.converter.update.AppUpdateChecker
import com.iv300.converter.update.AppUpdateResult
import com.iv300.converter.update.ReleaseUpdateInfo
import kotlinx.coroutines.launch
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var sfx: Ps5SfxManager
    private lateinit var prefsRepo: AppPreferencesRepository
    private lateinit var googleSync: GoogleAccountSyncManager
    private lateinit var crystalBackdrop: CrystalBackdropView
    private lateinit var vfdPanel: VfdPanelView
    private lateinit var xmbBar: XmbBarView
    private lateinit var queueAdapter: QueueAdapter

    private var activeTab: XmbTab = XmbTab.VIDEO
    private var activeDisplayHz: Float = 60f
    private var cachedHardwareReport: DeviceHardwareReport? = null
    private var currentGoogleProfile: GoogleAccountProfile = GoogleAccountProfile()
    private var isHydratingConfig = false
    private var isLightTheme = false
    private var activeSettingsDialog: AlertDialog? = null
    private var activeLogDialog: AlertDialog? = null
    private val xmbInterpolator = DecelerateInterpolator(2.2f)

    private val notifPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        startConversionWorkNow()
    }

    private val startupPermsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val denied = results.filterValues { !it }.keys
        if (denied.isNotEmpty()) {
            ConversionSessionStore.appendLog("[PERMS] Some permissions declined: ${denied.joinToString()}")
        } else {
            ConversionSessionStore.appendLog("[PERMS] Media & notification permissions granted.")
        }
    }

    private val pickVideosLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            ingestPickedUris(uris)
        }
    }

    private val pickFolderLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { uri ->
        if (uri != null) {
            runCatching {
                contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                )
            }
            val label = DocumentFile.fromTreeUri(this, uri)?.name ?: uri.lastPathSegment ?: "USB / Custom Folder"
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig {
                it.copy(outputTreeUri = uri.toString(), outputTreeLabel = label)
            }
            ConversionSessionStore.appendLog("[OUTPUT] Saved tree -> $label")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        window.setFormat(PixelFormat.RGBA_8888)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        enable120HzRefreshRate(true)
        prefsRepo = AppPreferencesRepository(this)
        googleSync = GoogleAccountSyncManager(this, prefsRepo)
        sfx = Ps5SfxManager(this, playStartupOnLoad = true)

        crystalBackdrop = findViewById(R.id.crystalBackdrop)
        vfdPanel = findViewById(R.id.vfdPanel)
        xmbBar = findViewById(R.id.xmbBar)

        applySafeAreaInsets()
        crystalBackdrop.onFrameDropStepDown = { nextPreset ->
            updateAndPersistConfig { it.copy(performancePreset = nextPreset) }
            Toast.makeText(
                this,
                "Performance preset adjusted to ${nextPreset.label} to keep UI smooth",
                Toast.LENGTH_SHORT
            ).show()
            ConversionSessionStore.appendLog("[WATCHDOG] Sustained <20 FPS detected -> stepped down to ${nextPreset.label}")
        }

        savedInstanceState?.getString(KEY_ACTIVE_TAB)?.let { saved ->
            XmbTab.entries.firstOrNull { it.name == saved }?.let { activeTab = it }
        }

        setupQueueRecycler()
        bindControls()
        if (activeTab != XmbTab.VIDEO) {
            xmbBar.setActiveTab(activeTab, animate = false)
            switchTab(activeTab)
        }
        observeSessionState()
        hydrateAsyncStartup()
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(KEY_ACTIVE_TAB, activeTab.name)
        super.onSaveInstanceState(outState)
    }

    private fun handleIncomingIntent(inIntent: Intent?) {
        val i = inIntent ?: return
        when (i.action) {
            "com.iv300.converter.ACTION_OPEN_SETTINGS" -> {
                showSettingsModal()
            }
            Intent.ACTION_SEND -> {
                val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    i.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                if (uri != null) ingestPickedUris(listOf(uri))
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val list: List<Uri> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
                } else {
                    @Suppress("DEPRECATION")
                    i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
                }
                if (list.isNotEmpty()) ingestPickedUris(list)
            }
        }
    }

    private fun currentAppVersionName(): String {
        return runCatching {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0)
            }
            info.versionName?.removeSuffix("-debug") ?: "2.6.0"
        }.getOrDefault("2.6.0")
    }

    private fun showUpdateAvailableDialog(info: ReleaseUpdateInfo) {
        if (isFinishing || isDestroyed) return
        val body = buildString {
            append("Version ${info.versionTag} is available (current v${currentAppVersionName()}).")
            if (info.notesSummary.isNotBlank()) {
                append("\n\n")
                append(info.notesSummary)
            }
        }
        AlertDialog.Builder(this)
            .setTitle("Update Available")
            .setMessage(body)
            .setPositiveButton("Download APK") { _, _ ->
                openSafeExternalUrl(info.downloadUrl)
            }
            .setNeutralButton("Release Notes") { _, _ ->
                openSafeExternalUrl(info.releaseUrl)
            }
            .setNegativeButton("Later", null)
            .show()
    }

    private fun openSafeExternalUrl(url: String) {
        if (!AppUpdateChecker.isSafeGitHubUrl(url)) {
            Toast.makeText(this, "Blocked untrusted update link.", Toast.LENGTH_SHORT).show()
            return
        }
        runCatching {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }.onFailure {
            Toast.makeText(this, "Could not open browser for update link.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showWhatsNewDialog() {
        val notes = """
            • Full-GPL FFmpeg 16KB (v2.6.0): Universal 4-ABI native FFmpegKit with 16KB page-size alignment and Noto Sans CJK subtitle burn-in fonts.
            • Subtitle Validator & Auto-Fix: SRT/VTT checks plus non-destructive ±5s time-shift, BOM stripping, overlap repair, and 2-line wrapping.
            • Queue & USB Preflight: Total batch USB size summary (FAT32 vs exFAT/NTFS), >4GB warnings, and batch FFmpeg / Plex .sh script builders.
            • Audio DSP & Updater: Surround 5.1 upmix, Dialogue Boost, Night Mode DRC, GitHub Releases update checker, and Copy Local Diagnostics.
        """.trimIndent()
        AlertDialog.Builder(this)
            .setTitle("What's New in v${currentAppVersionName()}")
            .setMessage(notes)
            .setPositiveButton("Close", null)
            .show()
    }

    override fun onResume() {
        super.onResume()
        lifecycleScope.launch {
            runCatching { prefsRepo.readSnapshot() }
                .onSuccess { currentGoogleProfile = it.googleProfile }
        }
    }

    /**
     * Applies top status-bar + display-cutout + 16dp safe-area clearance on topHeaderRail so the
     * 48x48dp Settings gear sits comfortably below Android's notification shade pull-down zone.
     */
    private fun applySafeAreaInsets() {
        val density = resources.displayMetrics.density
        val extraTopPx = (16f * density).toInt()
        val baseHorizPx = resources.getDimensionPixelSize(R.dimen.header_padding_h)
        val baseBottomHeaderPx = (10f * density).toInt()
        val baseBottomRailPx = (7f * density).toInt()
        val baseHorizRailPx = resources.getDimensionPixelSize(R.dimen.content_padding_h)
        val baseTopScrollPx = (12f * density).toInt()
        val baseBottomScrollPx = (18f * density).toInt()
        val maxContentWidthPx = (920f * density).toInt()

        val headerRail = findViewById<View>(R.id.topHeaderRail)
        val mainScroll = findViewById<View>(R.id.mainScrollView)
        val bottomRail = findViewById<View>(R.id.bottomTransportRail)

        fun applyCenteredHorizPadding(v: View, basePx: Int, insetLeft: Int, insetRight: Int, top: Int, bottom: Int) {
            val extraSide = ((v.width - maxContentWidthPx) / 2).coerceAtLeast(0)
            v.setPadding(
                basePx + insetLeft + extraSide,
                top,
                basePx + insetRight + extraSide,
                bottom
            )
        }

        val insetTypes = WindowInsetsCompat.Type.statusBars() or
            WindowInsetsCompat.Type.displayCutout() or
            WindowInsetsCompat.Type.navigationBars()

        ViewCompat.setOnApplyWindowInsetsListener(headerRail) { v, insets ->
            val bars = insets.getInsets(insetTypes)
            applyCenteredHorizPadding(v, baseHorizPx, bars.left, bars.right, bars.top + extraTopPx, baseBottomHeaderPx)
            insets
        }
        ViewCompat.setOnApplyWindowInsetsListener(mainScroll) { v, insets ->
            val bars = insets.getInsets(insetTypes)
            applyCenteredHorizPadding(v, baseHorizRailPx, bars.left, bars.right, baseTopScrollPx, baseBottomScrollPx)
            insets
        }
        ViewCompat.setOnApplyWindowInsetsListener(bottomRail) { v, insets ->
            val bars = insets.getInsets(insetTypes)
            applyCenteredHorizPadding(v, baseHorizRailPx, bars.left, bars.right, baseBottomRailPx, baseBottomRailPx + bars.bottom)
            insets
        }
        listOf(headerRail, mainScroll, bottomRail).forEach { target ->
            target.addOnLayoutChangeListener { v, left, _, right, _, oldLeft, _, oldRight, _ ->
                if ((right - left) != (oldRight - oldLeft)) {
                    ViewCompat.requestApplyInsets(v)
                }
            }
            ViewCompat.requestApplyInsets(target)
        }
    }

    /**
     * Off-main-thread startup hydration: loads persisted DataStore settings, requests
     * required media/notification permissions once on first launch (keeping Google account
     * sign-in strictly optional inside Settings), and probes device hardware specs
     * asynchronously so onCreate() never drops a single frame on 120Hz OLED displays.
     */
    private fun hydrateAsyncStartup() {
        lifecycleScope.launch {
            val persisted = runCatching { prefsRepo.readSnapshot() }.getOrNull()
            if (persisted != null) {
                currentGoogleProfile = persisted.googleProfile
                isHydratingConfig = true
                sfx.setEnabled(persisted.config.ps5SfxEnabled, playChime = false)
                ConversionSessionStore.updateConfig { persisted.config }
                isHydratingConfig = false
            }

            // Launch straight into the main converter; ask for runtime permissions once
            requestStartupPermissionsIfNeeded()

            // Detect device RAM, CPU, Storage, GPU/SoC on Dispatchers.Default (zero UI lag)
            runCatching {
                val report = HardwareOptimizer.detectHardware(applicationContext, activeDisplayHz)
                cachedHardwareReport = report
                val recommendedPreset = HardwareOptimizer.recommendPerformancePreset(report)
                val curCfg = ConversionSessionStore.config.value
                if (!curCfg.performancePresetManual && curCfg.performancePreset != recommendedPreset) {
                    updateAndPersistConfig { it.copy(performancePreset = recommendedPreset) }
                }
                ConversionSessionStore.appendLog(
                    "[DEVICE] ${report.deviceName} · ${report.socName} · ${report.cpuCores}c · " +
                        "${report.totalRamMb / 1024}GB RAM · ${report.availableStorageGb}GB free · " +
                        "${activeDisplayHz.toInt()}Hz · Recommended: ${recommendedPreset.label}"
                )
            }

            if (ConversionSessionStore.config.value.autoCheckUpdates) {
                when (val res = AppUpdateChecker.checkLatestRelease(currentAppVersionName())) {
                    is AppUpdateResult.Available -> {
                        ConversionSessionStore.appendLog("[UPDATE] New release available: ${res.info.versionTag}")
                        if (!isFinishing && !isDestroyed) showUpdateAvailableDialog(res.info)
                    }
                    else -> Unit
                }
            }
        }
    }

    private fun updateAndPersistConfig(transform: (ConversionConfig) -> ConversionConfig) {
        ConversionSessionStore.updateConfig(transform)
        val latest = ConversionSessionStore.config.value
        if (!isHydratingConfig) {
            lifecycleScope.launch {
                prefsRepo.saveConfig(latest)
            }
        }
    }

    private fun enable120HzRefreshRate(lockMax: Boolean) {
        runCatching {
            val displayObj: Display? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                display ?: @Suppress("DEPRECATION") windowManager.defaultDisplay
            } else {
                @Suppress("DEPRECATION")
                windowManager.defaultDisplay
            }
            val modes = displayObj?.supportedModes ?: return
            val curMode = displayObj.mode ?: return
            val curW = curMode.physicalWidth
            val curH = curMode.physicalHeight

            val bestMode = if (lockMax) {
                modes.filter { it.physicalWidth == curW && it.physicalHeight == curH }
                    .maxByOrNull { it.refreshRate }
                    ?: modes.maxByOrNull { it.refreshRate }
            } else {
                modes.firstOrNull { it.physicalWidth == curW && it.physicalHeight == curH && it.refreshRate <= 65f }
            }

            val attrs = window.attributes
            if (bestMode != null) {
                attrs.preferredDisplayModeId = bestMode.modeId
                attrs.preferredRefreshRate = bestMode.refreshRate
                activeDisplayHz = bestMode.refreshRate
            }
            window.attributes = attrs
        }
    }

    private fun setupQueueRecycler() {
        queueAdapter = QueueAdapter { item ->
            if (!ConversionSessionStore.vfd.value.isRunning) {
                sfx.play(Ps5SfxEvent.BACK)
                val remaining = ConversionSessionStore.queue.value.filterNot { it.id == item.id }
                ConversionSessionStore.setQueue(remaining)
            }
        }
        val rv = findViewById<RecyclerView>(R.id.rvQueue)
        rv.layoutManager = LinearLayoutManager(this)
        rv.adapter = queueAdapter
        rv.itemAnimator = null // Avoid flicker on rapid 160ms progress payload ticks
    }

    private fun bindControls() {
        // Top-right Settings gear button
        val btnSettings = findViewById<ImageButton>(R.id.btnOpenSettings)
        FluidTouchPhysics.attach(btnSettings, liftDp = 2.5f, pressScale = 0.90f)
        btnSettings.setOnClickListener { v ->
            FluidTouchPhysics.spinGear(v)
            sfx.play(Ps5SfxEvent.SELECT)
            showSettingsModal()
        }

        // Prominent primary UPLOAD VIDEOS CTA
        val btnPrimaryUpload = findViewById<MaterialButton>(R.id.btnPrimaryUpload)
        FluidTouchPhysics.attach(btnPrimaryUpload, liftDp = 2.6f, pressScale = 0.965f)
        btnPrimaryUpload.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            launchVideoPicker()
        }

        val btnFolder = findViewById<MaterialButton>(R.id.btnQuickFolder)
        FluidTouchPhysics.attach(btnFolder)
        btnFolder.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            pickFolderLauncher.launch(null)
        }

        xmbBar.onHoverIndexChanged = {
            sfx.play(Ps5SfxEvent.NAV)
        }
        xmbBar.onTabSelected = { tab ->
            sfx.play(Ps5SfxEvent.NAV)
            switchTab(tab)
        }

        // Video tab controls
        findViewById<Button>(R.id.btnPresetFast).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(preset = QualityPreset.FAST) }
        }
        findViewById<Button>(R.id.btnPresetBalanced).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(preset = QualityPreset.BALANCED) }
        }
        findViewById<Button>(R.id.btnPresetBest).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(preset = QualityPreset.BEST) }
        }

        findViewById<SeekBar>(R.id.seekCq).setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                val cq = 14 + progress
                if (fromUser && cq != ConversionSessionStore.config.value.cq) {
                    sfx.play(Ps5SfxEvent.NAV)
                    updateAndPersistConfig { it.copy(cq = cq) }
                }
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })

        findViewById<Button>(R.id.btnScaleMax).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(scaleMode = ScaleMode.MAX_1080P) }
        }
        findViewById<Button>(R.id.btnScaleAlways).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(scaleMode = ScaleMode.ALWAYS_1080P) }
        }

        findViewById<Button>(R.id.btnFpsSource).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(targetFpsMode = TargetFpsMode.SOURCE) }
        }
        findViewById<Button>(R.id.btnFps60).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(targetFpsMode = TargetFpsMode.FPS_60) }
        }
        findViewById<Button>(R.id.btnFps120).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(targetFpsMode = TargetFpsMode.FPS_120) }
        }

        // Audio tab controls
        findViewById<Button>(R.id.btnAudAuto).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioMode = AudioMode.AUTO_COMPATIBLE) }
        }
        findViewById<Button>(R.id.btnAudAac).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioMode = AudioMode.CONVERT_AAC) }
        }
        findViewById<Button>(R.id.btnAudKeep).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioMode = AudioMode.KEEP_ORIGINAL) }
        }
        findViewById<Button>(R.id.btnAudBrStd).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioBitrate = AudioBitrateTier.STANDARD) }
        }
        findViewById<Button>(R.id.btnAudBrMax).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioBitrate = AudioBitrateTier.MAXIMUM) }
        }
        findViewById<Button>(R.id.btnChAuto).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioChannelMode = AudioChannelMode.AUTO, downmixStereo = false) }
        }
        findViewById<Button>(R.id.btnChUpmix).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioChannelMode = AudioChannelMode.UPMIX_5_1, downmixStereo = false) }
        }
        findViewById<Button>(R.id.btnChStereo).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(audioChannelMode = AudioChannelMode.DOWNMIX_2_0, downmixStereo = true) }
        }
        findViewById<Button>(R.id.btnDlgOff).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(dialogueBoost = DialogueBoostMode.OFF) }
        }
        findViewById<Button>(R.id.btnDlgMed).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(dialogueBoost = DialogueBoostMode.MEDIUM) }
        }
        findViewById<Button>(R.id.btnDlgHigh).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(dialogueBoost = DialogueBoostMode.HIGH) }
        }
        findViewById<MaterialSwitch>(R.id.cbNightModeDrc).setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.nightModeDrc) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(nightModeDrc = checked) }
            }
        }
        findViewById<MaterialSwitch>(R.id.cbBassBoost).setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.bassBoost) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(bassBoost = checked) }
            }
        }

        // Subtitles tab controls
        findViewById<Button>(R.id.btnSubKeep).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(subtitleMode = SubtitleMode.KEEP_EXTERNAL) }
        }
        findViewById<Button>(R.id.btnSubStrip).setOnClickListener { btn ->
            pulseTap(btn)
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(subtitleMode = SubtitleMode.STRIP_NONE) }
        }

        // Output Plex preview controls
        val etPlex = findViewById<EditText>(R.id.etPlexSample)
        val tvPlexResolved = findViewById<TextView>(R.id.tvPlexResolved)
        etPlex.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, st: Int, c: Int, a: Int) {}
            override fun onTextChanged(s: CharSequence?, st: Int, b: Int, c: Int) {}
            override fun afterTextChanged(s: Editable?) {
                val input = s?.toString()?.trim().orEmpty().ifEmpty { "Movie.2024.mkv" }
                tvPlexResolved.text = PlexMediaParser.parsePlexMediaName(input, "mp4").relativePath
            }
        })

        // Queue card controls
        val btnQueueAdd = findViewById<MaterialButton>(R.id.btnQueueAdd)
        val btnQueueClear = findViewById<MaterialButton>(R.id.btnQueueClear)
        FluidTouchPhysics.attach(btnQueueAdd)
        FluidTouchPhysics.attach(btnQueueClear)
        btnQueueAdd.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            launchVideoPicker()
        }
        btnQueueClear.setOnClickListener {
            if (!ConversionSessionStore.vfd.value.isRunning) {
                sfx.play(Ps5SfxEvent.BACK)
                ConversionSessionStore.clearQueue()
            }
        }
        btnQueueClear.setOnLongClickListener {
            if (!ConversionSessionStore.vfd.value.isRunning) {
                val removed = ConversionSessionStore.clearCompleted()
                sfx.play(Ps5SfxEvent.BACK)
                val msg = if (removed > 0) "Cleared $removed completed item(s)" else "No completed items to clear"
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
                true
            } else {
                false
            }
        }

        // Bottom hardware transport rail
        val btnViewLog = findViewById<MaterialButton>(R.id.btnViewLog)
        val btnStartStop = findViewById<MaterialButton>(R.id.btnStartStop)
        FluidTouchPhysics.attach(btnViewLog)
        FluidTouchPhysics.attach(btnStartStop, liftDp = 2.2f, pressScale = 0.965f)
        btnViewLog.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            showLogDialog()
        }
        btnStartStop.setOnClickListener {
            val running = ConversionSessionStore.vfd.value.isRunning
            if (running) {
                sfx.play(Ps5SfxEvent.BACK)
                ConversionWorkScheduler.cancelBatch(applicationContext)
            } else {
                val q = ConversionSessionStore.queue.value
                if (q.none { it.status != QueueItemStatus.DONE }) {
                    sfx.play(Ps5SfxEvent.ERROR)
                    Toast.makeText(this, "Tap UPLOAD VIDEOS first to select files", Toast.LENGTH_SHORT).show()
                    return@setOnClickListener
                }
                val retried = ConversionSessionStore.retryFailed()
                if (retried > 0) {
                    Toast.makeText(this, "Retrying $retried failed/stopped item(s)", Toast.LENGTH_SHORT).show()
                }
                sfx.play(Ps5SfxEvent.START)
                requestNotifAndStart()
            }
        }
    }

    private fun showSettingsModal() {
        if (activeSettingsDialog?.isShowing == true) return
        val view = LayoutInflater.from(this).inflate(R.layout.dialog_settings, null)
        val dialog = AlertDialog.Builder(this)
            .setView(view)
            .create()
        activeSettingsDialog = dialog
        dialog.setOnDismissListener {
            if (activeSettingsDialog === dialog) activeSettingsDialog = null
        }

        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)

        val cfg = ConversionSessionStore.config.value

        // --- Google Account Sync bindings ---
        val tvGoogleName = view.findViewById<TextView>(R.id.tvGoogleAccountName)
        val tvGoogleMeta = view.findViewById<TextView>(R.id.tvGoogleAccountMeta)
        val btnGoogleAction = view.findViewById<MaterialButton>(R.id.btnGoogleSyncAction)
        val btnGoogleSignOut = view.findViewById<MaterialButton>(R.id.btnGoogleSignOut)

        fun renderGoogleSection(profile: GoogleAccountProfile) {
            currentGoogleProfile = profile
            val oauthReady = googleSync.isWebClientIdConfigured()
            if (profile.isSignedIn && profile.accountId != "android-auto-backup") {
                tvGoogleName.text = profile.displayName.ifBlank { "Google Account" }
                tvGoogleMeta.text = "${profile.email} · ${GoogleAccountSyncManager.formatSyncTime(profile.lastSyncedEpochMs)}"
                btnGoogleAction.text = "Sync Backup Now"
                btnGoogleSignOut.visibility = View.VISIBLE
            } else if (!oauthReady) {
                tvGoogleName.text = "Android Auto Backup Ready"
                val syncLabel = if (profile.lastSyncedEpochMs > 0L) {
                    GoogleAccountSyncManager.formatSyncTime(profile.lastSyncedEpochMs)
                } else {
                    "Local snapshot ready"
                }
                tvGoogleMeta.text = "Google Sign-In requires IV300_GOOGLE_WEB_CLIENT_ID in local.properties · $syncLabel"
                btnGoogleAction.text = "Save Backup Snapshot"
                btnGoogleSignOut.visibility = View.GONE
            } else {
                tvGoogleName.text = "Not signed in"
                tvGoogleMeta.text = "Sign in to back up preferences & presets across sessions"
                btnGoogleAction.text = "Sign in with Google"
                btnGoogleSignOut.visibility = View.GONE
            }
        }
        renderGoogleSection(currentGoogleProfile)

        btnGoogleAction.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            btnGoogleAction.isEnabled = false
            lifecycleScope.launch {
                val latestCfg = ConversionSessionStore.config.value
                val oauthReady = googleSync.isWebClientIdConfigured()
                if (currentGoogleProfile.isSignedIn && currentGoogleProfile.accountId != "android-auto-backup") {
                    val synced = googleSync.syncPreferencesNow(currentGoogleProfile, latestCfg)
                    if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                    renderGoogleSection(synced)
                    sfx.play(Ps5SfxEvent.COMPLETE)
                    Toast.makeText(this@MainActivity, "Full preferences snapshot backed up", Toast.LENGTH_SHORT).show()
                } else if (!oauthReady) {
                    val synced = googleSync.saveLocalBackupSnapshot(latestCfg)
                    if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                    renderGoogleSection(synced)
                    sfx.play(Ps5SfxEvent.COMPLETE)
                    Toast.makeText(
                        this@MainActivity,
                        "All preferences saved for Android Auto Backup",
                        Toast.LENGTH_SHORT
                    ).show()
                } else {
                    when (val res = googleSync.signInWithGoogle(this@MainActivity, latestCfg)) {
                        is GoogleSyncResult.Success -> {
                            if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                            renderGoogleSection(res.profile)
                            sfx.play(Ps5SfxEvent.COMPLETE)
                            Toast.makeText(this@MainActivity, res.message, Toast.LENGTH_LONG).show()
                        }
                        is GoogleSyncResult.Cancelled -> {
                            if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                            sfx.play(Ps5SfxEvent.BACK)
                        }
                        is GoogleSyncResult.Error -> {
                            if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                            sfx.play(Ps5SfxEvent.ERROR)
                            Toast.makeText(this@MainActivity, res.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
                if (dialog.isShowing && !isFinishing && !isDestroyed) {
                    btnGoogleAction.isEnabled = true
                }
            }
        }

        btnGoogleSignOut.setOnClickListener {
            sfx.play(Ps5SfxEvent.BACK)
            lifecycleScope.launch {
                googleSync.signOut()
                if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                renderGoogleSection(GoogleAccountProfile())
                Toast.makeText(this@MainActivity, "Signed out of Google Account Sync", Toast.LENGTH_SHORT).show()
            }
        }

        // --- SECTION 1B: Themes & Per-Theme Customization ---
        val btnThemeSony = view.findViewById<Button>(R.id.btnThemeSony)
        val btnThemeApple = view.findViewById<Button>(R.id.btnThemeApple)
        val btnThemeDark = view.findViewById<Button>(R.id.btnThemeDark)
        val btnThemeLight = view.findViewById<Button>(R.id.btnThemeLight)
        val tvCustomizeTitle = view.findViewById<TextView>(R.id.tvCustomizeThemeTitle)
        val btnResetTheme = view.findViewById<MaterialButton>(R.id.btnResetThemeDefaults)

        val custSony = view.findViewById<View>(R.id.customizerSony)
        val custApple = view.findViewById<View>(R.id.customizerApple)
        val custDark = view.findViewById<View>(R.id.customizerDark)
        val custLight = view.findViewById<View>(R.id.customizerLight)

        val tvSonyWaveLabel = view.findViewById<TextView>(R.id.tvSonyWaveLabel)
        val seekSonyWave = view.findViewById<SeekBar>(R.id.seekSonyWave)
        val btnSonyBlue = view.findViewById<Button>(R.id.btnSonyAccentBlue)
        val btnSonyPulse = view.findViewById<Button>(R.id.btnSonyAccentPulse)
        val btnSonyAmber = view.findViewById<Button>(R.id.btnSonyAccentAmber)
        val swSonyElevated = view.findViewById<MaterialSwitch>(R.id.swSonyElevated)

        val tvAppleOpacity = view.findViewById<TextView>(R.id.tvAppleGlassOpacity)
        val seekAppleOpacity = view.findViewById<SeekBar>(R.id.seekAppleOpacity)
        val tvAppleSpecular = view.findViewById<TextView>(R.id.tvAppleSpecular)
        val seekAppleSpecular = view.findViewById<SeekBar>(R.id.seekAppleSpecular)
        val swAppleFrosted = view.findViewById<MaterialSwitch>(R.id.swAppleFrosted)

        val swDarkOled = view.findViewById<MaterialSwitch>(R.id.swDarkOled)
        val tvDarkContrast = view.findViewById<TextView>(R.id.tvDarkContrast)
        val seekDarkContrast = view.findViewById<SeekBar>(R.id.seekDarkContrast)
        val darkAccBtns = listOf(
            view.findViewById<Button>(R.id.btnDarkAcc0),
            view.findViewById<Button>(R.id.btnDarkAcc1),
            view.findViewById<Button>(R.id.btnDarkAcc2),
            view.findViewById<Button>(R.id.btnDarkAcc3)
        )

        val tvLightWarmth = view.findViewById<TextView>(R.id.tvLightWarmth)
        val seekLightWarmth = view.findViewById<SeekBar>(R.id.seekLightWarmth)
        val swLightHighBorder = view.findViewById<MaterialSwitch>(R.id.swLightHighBorder)
        val lightAccBtns = listOf(
            view.findViewById<Button>(R.id.btnLightAcc0),
            view.findViewById<Button>(R.id.btnLightAcc1),
            view.findViewById<Button>(R.id.btnLightAcc2),
            view.findViewById<Button>(R.id.btnLightAcc3)
        )

        fun renderThemeControls(c: ConversionConfig) {
            setSeg(btnThemeSony, c.themeMode == AppThemeMode.SONY)
            setSeg(btnThemeApple, c.themeMode == AppThemeMode.APPLE)
            setSeg(btnThemeDark, c.themeMode == AppThemeMode.DARK)
            setSeg(btnThemeLight, c.themeMode == AppThemeMode.LIGHT)

            tvCustomizeTitle.text = "CUSTOMIZE ${c.themeMode.title.uppercase()}"
            custSony.visibility = if (c.themeMode == AppThemeMode.SONY) View.VISIBLE else View.GONE
            custApple.visibility = if (c.themeMode == AppThemeMode.APPLE) View.VISIBLE else View.GONE
            custDark.visibility = if (c.themeMode == AppThemeMode.DARK) View.VISIBLE else View.GONE
            custLight.visibility = if (c.themeMode == AppThemeMode.LIGHT) View.VISIBLE else View.GONE

            // Sony
            tvSonyWaveLabel.text = "Ambient Wave Intensity: ${c.sonyWaveIntensity}%"
            seekSonyWave.progress = (c.sonyWaveIntensity - 10).coerceIn(0, 90)
            setSeg(btnSonyBlue, c.sonyAccentIndex == 0)
            setSeg(btnSonyPulse, c.sonyAccentIndex == 1)
            setSeg(btnSonyAmber, c.sonyAccentIndex == 2)
            if (swSonyElevated.isChecked != c.sonyElevated) swSonyElevated.isChecked = c.sonyElevated

            // Apple Liquid Glass (exclusive)
            tvAppleOpacity.text = "Glass Opacity (10%-95%): ${c.appleGlassOpacity}%"
            seekAppleOpacity.progress = (c.appleGlassOpacity - 10).coerceIn(0, 85)
            tvAppleSpecular.text = "Specular Edge & Refraction: ${c.appleSpecularIntensity}%"
            seekAppleSpecular.progress = c.appleSpecularIntensity.coerceIn(0, 100)
            if (swAppleFrosted.isChecked != c.appleFrostedTint) swAppleFrosted.isChecked = c.appleFrostedTint

            // Dark
            if (swDarkOled.isChecked != c.darkOledBlack) swDarkOled.isChecked = c.darkOledBlack
            tvDarkContrast.text = "Surface Contrast: ${c.darkSurfaceContrast}%"
            seekDarkContrast.progress = c.darkSurfaceContrast.coerceIn(0, 100)
            darkAccBtns.forEachIndexed { i, b -> setSeg(b, c.darkAccentIndex == i) }

            // Light
            tvLightWarmth.text = "Daylight Warmth: ${c.lightWarmth}%"
            seekLightWarmth.progress = c.lightWarmth.coerceIn(0, 100)
            if (swLightHighBorder.isChecked != c.lightHighBorder) swLightHighBorder.isChecked = c.lightHighBorder
            lightAccBtns.forEachIndexed { i, b -> setSeg(b, c.lightAccentIndex == i) }

            applyThemeToSettingsDialog(view, c)
        }
        renderThemeControls(cfg)

        btnThemeSony.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(themeMode = AppThemeMode.SONY) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        btnThemeApple.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(themeMode = AppThemeMode.APPLE) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        btnThemeDark.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(themeMode = AppThemeMode.DARK) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        btnThemeLight.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(themeMode = AppThemeMode.LIGHT) }
            renderThemeControls(ConversionSessionStore.config.value)
        }

        btnResetTheme.setOnClickListener {
            sfx.play(Ps5SfxEvent.BACK)
            val mode = ConversionSessionStore.config.value.themeMode
            val d = ConversionConfig()
            updateAndPersistConfig { cur ->
                when (mode) {
                    AppThemeMode.SONY -> cur.copy(
                        sonyWaveIntensity = d.sonyWaveIntensity,
                        sonyAccentIndex = d.sonyAccentIndex,
                        sonyElevated = d.sonyElevated
                    )
                    AppThemeMode.APPLE -> cur.copy(
                        appleGlassOpacity = d.appleGlassOpacity,
                        appleSpecularIntensity = d.appleSpecularIntensity,
                        appleFrostedTint = d.appleFrostedTint
                    )
                    AppThemeMode.DARK -> cur.copy(
                        darkOledBlack = d.darkOledBlack,
                        darkSurfaceContrast = d.darkSurfaceContrast,
                        darkAccentIndex = d.darkAccentIndex
                    )
                    AppThemeMode.LIGHT -> cur.copy(
                        lightWarmth = d.lightWarmth,
                        lightHighBorder = d.lightHighBorder,
                        lightAccentIndex = d.lightAccentIndex
                    )
                }
            }
            renderThemeControls(ConversionSessionStore.config.value)
        }

        seekSonyWave.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                val pct = 10 + p
                tvSonyWaveLabel.text = "Ambient Wave Intensity: $pct%"
                updateAndPersistConfig { it.copy(sonyWaveIntensity = pct) }
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        btnSonyBlue.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(sonyAccentIndex = 0) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        btnSonyPulse.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(sonyAccentIndex = 1) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        btnSonyAmber.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(sonyAccentIndex = 2) }
            renderThemeControls(ConversionSessionStore.config.value)
        }
        swSonyElevated.setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.sonyElevated) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(sonyElevated = checked) }
            }
        }

        seekAppleOpacity.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                val pct = (10 + p).coerceIn(10, 95)
                tvAppleOpacity.text = "Glass Opacity (10%-95%): $pct%"
                updateAndPersistConfig { it.copy(appleGlassOpacity = pct) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        seekAppleSpecular.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                tvAppleSpecular.text = "Specular Edge & Refraction: $p%"
                updateAndPersistConfig { it.copy(appleSpecularIntensity = p) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        swAppleFrosted.setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.appleFrostedTint) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(appleFrostedTint = checked) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
        }

        swDarkOled.setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.darkOledBlack) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(darkOledBlack = checked) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
        }
        seekDarkContrast.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                tvDarkContrast.text = "Surface Contrast: $p%"
                updateAndPersistConfig { it.copy(darkSurfaceContrast = p) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        darkAccBtns.forEachIndexed { idx, btn ->
            btn.setOnClickListener {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(darkAccentIndex = idx) }
                renderThemeControls(ConversionSessionStore.config.value)
            }
        }

        seekLightWarmth.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                tvLightWarmth.text = "Daylight Warmth: $p%"
                updateAndPersistConfig { it.copy(lightWarmth = p) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
        swLightHighBorder.setOnCheckedChangeListener { _, checked ->
            if (checked != ConversionSessionStore.config.value.lightHighBorder) {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(lightHighBorder = checked) }
                applyThemeToSettingsDialog(view, ConversionSessionStore.config.value)
            }
        }
        lightAccBtns.forEachIndexed { idx, btn ->
            btn.setOnClickListener {
                sfx.play(Ps5SfxEvent.SELECT)
                updateAndPersistConfig { it.copy(lightAccentIndex = idx) }
                renderThemeControls(ConversionSessionStore.config.value)
            }
        }

        // --- SECTION 1C: CPU & GPU Performance Presets ---
        val tvRecPreset = view.findViewById<TextView>(R.id.tvRecommendedPresetBadge)
        val tvPerfDesc = view.findViewById<TextView>(R.id.tvPerfPresetDesc)
        val btnPerfLow = view.findViewById<Button>(R.id.btnPerfLow)
        val btnPerfMed = view.findViewById<Button>(R.id.btnPerfMedium)
        val btnPerfHigh = view.findViewById<Button>(R.id.btnPerfHigh)
        val btnPerfExt = view.findViewById<Button>(R.id.btnPerfExtreme)

        fun renderPerfPresetButtons(c: ConversionConfig) {
            setSeg(btnPerfLow, c.performancePreset == PerformancePreset.LOW)
            setSeg(btnPerfMed, c.performancePreset == PerformancePreset.MEDIUM)
            setSeg(btnPerfHigh, c.performancePreset == PerformancePreset.HIGH)
            setSeg(btnPerfExt, c.performancePreset == PerformancePreset.EXTREME)
            tvPerfDesc.text = "${c.performancePreset.shortDesc} · Watchdog active"
            val recLabel = cachedHardwareReport?.let { HardwareOptimizer.recommendPerformancePreset(it).label } ?: "Medium"
            tvRecPreset.text = "Recommended for your device: $recLabel"
        }
        renderPerfPresetButtons(cfg)

        fun selectPerfPreset(preset: PerformancePreset) {
            sfx.play(Ps5SfxEvent.SELECT)
            val lock120 = preset == PerformancePreset.EXTREME
            val animTier = when (preset) {
                PerformancePreset.LOW -> UiAnimationTier.REDUCED
                PerformancePreset.MEDIUM -> UiAnimationTier.REDUCED
                PerformancePreset.HIGH -> UiAnimationTier.BALANCED_60HZ
                PerformancePreset.EXTREME -> UiAnimationTier.FULL_120HZ
            }
            enable120HzRefreshRate(lock120)
            updateAndPersistConfig {
                it.copy(
                    performancePreset = preset,
                    performancePresetManual = true,
                    lock120HzUi = lock120,
                    uiAnimationTier = animTier
                )
            }
            renderPerfPresetButtons(ConversionSessionStore.config.value)
        }
        btnPerfLow.setOnClickListener { selectPerfPreset(PerformancePreset.LOW) }
        btnPerfMed.setOnClickListener { selectPerfPreset(PerformancePreset.MEDIUM) }
        btnPerfHigh.setOnClickListener { selectPerfPreset(PerformancePreset.HIGH) }
        btnPerfExt.setOnClickListener { selectPerfPreset(PerformancePreset.EXTREME) }

        // --- Device Hardware & Auto-Optimization bindings (Zero main-thread blocking) ---
        val tvTelemetry = view.findViewById<TextView>(R.id.tvSocTelemetry)
        val tvSpecRam = view.findViewById<TextView>(R.id.tvSpecRam)
        val tvSpecCpu = view.findViewById<TextView>(R.id.tvSpecCpu)
        val tvSpecStorage = view.findViewById<TextView>(R.id.tvSpecStorage)
        val tvSpecGpu = view.findViewById<TextView>(R.id.tvSpecGpu)
        val tvActiveTuning = view.findViewById<TextView>(R.id.tvActiveTuningMeta)
        val btnOptimize = view.findViewById<MaterialButton>(R.id.btnOptimizeApp)
        val tvOptConfirm = view.findViewById<TextView>(R.id.tvOptimizeConfirmation)

        fun renderTuningMeta(c: ConversionConfig) {
            tvActiveTuning.text =
                "ACTIVE TUNING: ${c.conversionThreads} threads · ${c.ioCacheSizeMb} MB cache · ${c.uiAnimationTier.label}"
            if (c.hardwareOptimized && c.lastOptimizedSummary.isNotBlank()) {
                tvOptConfirm.visibility = View.VISIBLE
                tvOptConfirm.text = "✓ ${c.lastOptimizedSummary}"
            }
        }
        renderTuningMeta(cfg)

        fun bindHardwareReport(report: DeviceHardwareReport) {
            val encTag = report.avcEncoderName ?: "Android AVC"
            tvTelemetry.text = "${report.deviceName} · SoC ${report.socName} · ${report.maxDisplayHz.toInt()}Hz · $encTag"
            val totalGb = String.format("%.1f GB", report.totalRamMb / 1024.0)
            val freeGb = String.format("%.1f GB free", report.availableRamMb / 1024.0)
            tvSpecRam.text = "$totalGb ($freeGb)"
            tvSpecCpu.text = "${report.cpuCores} Cores"
            tvSpecStorage.text = "${report.availableStorageGb} GB"
            tvSpecGpu.text = report.gpuAndArch
        }

        cachedHardwareReport?.let { bindHardwareReport(it) }
        lifecycleScope.launch {
            val fresh = HardwareOptimizer.detectHardware(applicationContext, activeDisplayHz, forceRefresh = true)
            cachedHardwareReport = fresh
            if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
            bindHardwareReport(fresh)
            renderPerfPresetButtons(ConversionSessionStore.config.value)
        }

        // --- App Preference Switches ---
        val swPs5 = view.findViewById<MaterialSwitch>(R.id.swPs5Sfx).apply { isChecked = sfx.enabled }
        val sw120 = view.findViewById<MaterialSwitch>(R.id.swLock120Hz).apply { isChecked = cfg.lock120HzUi }
        val swHdr = view.findViewById<MaterialSwitch>(R.id.swHdrTonemap).apply { isChecked = cfg.force8BitSdr }
        val swPlex = view.findViewById<MaterialSwitch>(R.id.swPlexFolders).apply { isChecked = cfg.plexLayout }

        val btnQti = view.findViewById<Button>(R.id.btnSetEncQti)
        val btnCompat = view.findViewById<Button>(R.id.btnSetEncCompat)
        fun refreshEncButtons(mode: EncoderMode) {
            setSeg(btnQti, mode == EncoderMode.SNAPDRAGON_QTI)
            setSeg(btnCompat, mode == EncoderMode.COMPAT_AVC)
        }
        refreshEncButtons(cfg.encoderMode)

        btnOptimize.setOnClickListener { btn ->
            pulseTap(btn)
            btnOptimize.isEnabled = false
            btnOptimize.text = "OPTIMIZING..."
            lifecycleScope.launch {
                val report = cachedHardwareReport
                    ?: HardwareOptimizer.detectHardware(applicationContext, activeDisplayHz, forceRefresh = true)
                cachedHardwareReport = report

                val rec = HardwareOptimizer.computeOptimization(report)
                val recommendedPreset = HardwareOptimizer.recommendPerformancePreset(report)
                updateAndPersistConfig { current ->
                    HardwareOptimizer.applyRecommendation(current, rec).copy(
                        performancePreset = recommendedPreset,
                        performancePresetManual = false
                    )
                }

                val updated = ConversionSessionStore.config.value
                enable120HzRefreshRate(updated.lock120HzUi)
                crystalBackdrop.setAnimationTier(updated.uiAnimationTier)
                vfdPanel.setAnimationTier(updated.uiAnimationTier)
                if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                bindHardwareReport(report)
                if (sw120.isChecked != updated.lock120HzUi) sw120.isChecked = updated.lock120HzUi
                refreshEncButtons(updated.encoderMode)
                renderPerfPresetButtons(updated)
                renderTuningMeta(updated)

                sfx.play(Ps5SfxEvent.COMPLETE)
                ConversionSessionStore.appendLog("[OPTIMIZE] ${rec.tierLabel}: ${rec.summaryMessage}")
                btnOptimize.text = "OPTIMIZE APP"
                btnOptimize.isEnabled = true
                Toast.makeText(this@MainActivity, "App optimized for ${report.deviceName}", Toast.LENGTH_SHORT).show()
            }
        }

        swPs5.setOnCheckedChangeListener { _, checked ->
            if (checked == ConversionSessionStore.config.value.ps5SfxEnabled) return@setOnCheckedChangeListener
            val next = sfx.setEnabled(checked)
            updateAndPersistConfig { it.copy(ps5SfxEnabled = next) }
        }
        view.findViewById<MaterialButton>(R.id.btnTestSfx).setOnClickListener { btn ->
            pulseTap(btn)
            if (!sfx.enabled) {
                Toast.makeText(this, "Enable UI Sound Effects first", Toast.LENGTH_SHORT).show()
            } else {
                sfx.play(Ps5SfxEvent.STARTUP)
            }
        }
        sw120.setOnCheckedChangeListener { _, checked ->
            if (checked == ConversionSessionStore.config.value.lock120HzUi) return@setOnCheckedChangeListener
            sfx.play(Ps5SfxEvent.SELECT)
            val nextTier = if (checked) UiAnimationTier.FULL_120HZ else UiAnimationTier.BALANCED_60HZ
            enable120HzRefreshRate(checked)
            crystalBackdrop.setAnimationTier(nextTier)
            vfdPanel.setAnimationTier(nextTier)
            updateAndPersistConfig { it.copy(lock120HzUi = checked, uiAnimationTier = nextTier) }
            renderTuningMeta(ConversionSessionStore.config.value)
        }
        swHdr.setOnCheckedChangeListener { _, checked ->
            if (checked == ConversionSessionStore.config.value.force8BitSdr) return@setOnCheckedChangeListener
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(force8BitSdr = checked) }
        }
        swPlex.setOnCheckedChangeListener { _, checked ->
            if (checked == ConversionSessionStore.config.value.plexLayout) return@setOnCheckedChangeListener
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(plexLayout = checked) }
        }

        btnQti.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            refreshEncButtons(EncoderMode.SNAPDRAGON_QTI)
            updateAndPersistConfig { it.copy(encoderMode = EncoderMode.SNAPDRAGON_QTI) }
        }
        btnCompat.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            refreshEncButtons(EncoderMode.COMPAT_AVC)
            updateAndPersistConfig { it.copy(encoderMode = EncoderMode.COMPAT_AVC) }
        }

        view.findViewById<Button>(R.id.btnSetPickFolder).setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            dialog.dismiss()
            pickFolderLauncher.launch(null)
        }
        view.findViewById<Button>(R.id.btnSetResetFolder).setOnClickListener {
            sfx.play(Ps5SfxEvent.BACK)
            updateAndPersistConfig {
                it.copy(outputTreeUri = null, outputTreeLabel = "Movies/IV300 Library")
            }
        }
        view.findViewById<MaterialButton>(R.id.btnReplayWelcome).setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            dialog.dismiss()
            startActivity(
                Intent(this, OnboardingActivity::class.java).apply {
                    putExtra(OnboardingActivity.EXTRA_REPLAY, true)
                }
            )
        }
        view.findViewById<MaterialButton>(R.id.btnViewLegal).setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            showLegalDialog()
        }
        view.findViewById<MaterialButton>(R.id.btnCopyDiagnostics).setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            val c = ConversionSessionStore.config.value
            val qCount = ConversionSessionStore.queue.value.size
            val reduced = isSystemReducedMotion()
            val summary = buildString {
                append("IV300 Converter v${currentAppVersionName()} (Android) | ")
                append("SDK: ${Build.VERSION.SDK_INT} | ")
                append("Device: ${Build.MANUFACTURER} ${Build.MODEL} | ")
                append("ABI: ${Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown"} | ")
                append("Theme: ${c.themeMode.title} | ")
                append("Perf: ${c.performancePreset.name} | ")
                append("Encoder: ${c.encoderMode.name} | ")
                append("Queue: $qCount | ")
                append("ReducedMotion: $reduced | ")
                append("AutoUpdate: ${c.autoCheckUpdates}")
            }
            val cm = getSystemService(CLIPBOARD_SERVICE) as? ClipboardManager
            cm?.setPrimaryClip(ClipData.newPlainText("IV300 Diagnostics", summary))
            Toast.makeText(this, "Copied local diagnostics summary", Toast.LENGTH_SHORT).show()
        }
        val swAutoUpdate = view.findViewById<MaterialSwitch>(R.id.swAutoCheckUpdates)
        val tvUpdateStatus = view.findViewById<TextView>(R.id.tvUpdateStatus)
        val btnCheckUpdates = view.findViewById<MaterialButton>(R.id.btnCheckUpdates)
        val btnWhatsNew = view.findViewById<MaterialButton>(R.id.btnWhatsNew)
        val curVer = currentAppVersionName()
        swAutoUpdate.isChecked = cfg.autoCheckUpdates
        tvUpdateStatus.text = "Current version: v$curVer"
        swAutoUpdate.setOnCheckedChangeListener { _, isChecked ->
            sfx.play(Ps5SfxEvent.SELECT)
            updateAndPersistConfig { it.copy(autoCheckUpdates = isChecked) }
        }
        btnCheckUpdates.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            btnCheckUpdates.isEnabled = false
            tvUpdateStatus.text = "Checking GitHub Releases..."
            lifecycleScope.launch {
                when (val res = AppUpdateChecker.checkLatestRelease(curVer)) {
                    is AppUpdateResult.Available -> {
                        if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                        tvUpdateStatus.text = "Update available: ${res.info.versionTag}"
                        showUpdateAvailableDialog(res.info)
                    }
                    is AppUpdateResult.UpToDate -> {
                        if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                        tvUpdateStatus.text = "Up to date (${res.latestTag})"
                    }
                    is AppUpdateResult.Error -> {
                        if (!dialog.isShowing || isFinishing || isDestroyed) return@launch
                        tvUpdateStatus.text = res.message
                    }
                }
                if (dialog.isShowing && !isFinishing && !isDestroyed) {
                    btnCheckUpdates.isEnabled = true
                }
            }
        }
        btnWhatsNew.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            showWhatsNewDialog()
        }
        view.findViewById<MaterialButton>(R.id.btnSetResetAll).setOnClickListener {
            sfx.play(Ps5SfxEvent.BACK)
            val def = ConversionConfig(ps5SfxEnabled = sfx.enabled)
            updateAndPersistConfig { def }
            sw120.isChecked = def.lock120HzUi
            swHdr.isChecked = def.force8BitSdr
            swPlex.isChecked = def.plexLayout
            swAutoUpdate.isChecked = def.autoCheckUpdates
            refreshEncButtons(def.encoderMode)
            renderThemeControls(def)
            renderPerfPresetButtons(def)
            enable120HzRefreshRate(def.lock120HzUi)
            tvOptConfirm.visibility = View.GONE
            renderTuningMeta(def)
        }
        view.findViewById<MaterialButton>(R.id.btnSetDone).setOnClickListener {
            sfx.play(Ps5SfxEvent.BACK)
            dialog.dismiss()
        }

        dialog.show()
        val widthPx = (resources.displayMetrics.widthPixels * 0.94f).toInt()
        dialog.window?.setLayout(widthPx, android.view.ViewGroup.LayoutParams.WRAP_CONTENT)
        FluidTouchPhysics.animateModalIn(dialog.window?.decorView)
    }

    private fun switchTab(tab: XmbTab) {
        val prevIdx = XmbTab.entries.indexOf(activeTab)
        val nextIdx = XmbTab.entries.indexOf(tab)
        val slideDir = if (nextIdx >= prevIdx) 1f else -1f
        activeTab = tab

        val titleView = findViewById<TextView>(R.id.tvPanelTitle)
        val subtitleView = findViewById<TextView>(R.id.tvPanelSubtitle)
        titleView.text = "${tab.title.uppercase()} SETTINGS"
        subtitleView.text = tab.subtitle

        val panels = mapOf(
            XmbTab.VIDEO to findViewById<View>(R.id.panelVideo),
            XmbTab.AUDIO to findViewById<View>(R.id.panelAudio),
            XmbTab.SUBTITLES to findViewById<View>(R.id.panelSubtitles),
            XmbTab.OUTPUT to findViewById<View>(R.id.panelOutput)
        )
        val shiftPx = 22f * resources.displayMetrics.density * slideDir
        val reducedMotion = isSystemReducedMotion()
        for ((t, panel) in panels) {
            panel.animate().cancel()
            if (t == tab) {
                if (reducedMotion) {
                    panel.alpha = 1f
                    panel.translationX = 0f
                    panel.visibility = View.VISIBLE
                } else {
                    panel.alpha = 0f
                    panel.translationX = shiftPx
                    panel.visibility = View.VISIBLE
                    panel.animate()
                        .alpha(1f)
                        .translationX(0f)
                        .setDuration(260L)
                        .setInterpolator(FluidTouchPhysics.iosDecelInterpolator)
                        .withLayer()
                        .start()
                }
            } else {
                panel.visibility = View.GONE
                panel.alpha = 1f
                panel.translationX = 0f
            }
        }
    }

    private fun isSystemReducedMotion(): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                !ValueAnimator.areAnimatorsEnabled()
            } else {
                Settings.Global.getFloat(
                    contentResolver,
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f
                ) == 0f
            }
        } catch (_: Throwable) {
            false
        }
    }

    private fun pulseTap(view: View) {
        if (isSystemReducedMotion()) return
        view.animate().cancel()
        view.scaleX = 0.965f
        view.scaleY = 0.965f
        view.animate()
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(200L)
            .setInterpolator(FluidTouchPhysics.iosDecelInterpolator)
            .withLayer()
            .start()
    }

    private fun observeSessionState() {
        lifecycleScope.launch {
            ConversionSessionStore.config.collect { cfg ->
                applyThemeAndPerformance(cfg)
                renderConfig(cfg)
            }
        }
        lifecycleScope.launch {
            ConversionSessionStore.vfd.collect { vfd ->
                vfdPanel.setVfdState(vfd)
                val pbFile = findViewById<LinearProgressIndicator>(R.id.pbCurrentFile)
                val pbBatch = findViewById<LinearProgressIndicator>(R.id.pbOverallBatch)
                val tvFile = findViewById<TextView>(R.id.tvCurrentFileStatus)
                val tvBatch = findViewById<TextView>(R.id.tvBatchMeta)

                val filePermille = (vfd.progressPct.coerceIn(0f, 100f) * 10f).toInt()
                pbFile.setProgressCompat(filePermille, vfd.isRunning)
                val total = vfd.totalFiles.coerceAtLeast(0)
                val overallPermille = if (total == 0) {
                    0
                } else {
                    val completedBefore = (vfd.activeFileIndex - 1).coerceAtLeast(0)
                    val fraction = if (vfd.statusLabel == "COMPLETE") {
                        1f
                    } else {
                        ((completedBefore + (vfd.progressPct / 100f)) / total.toFloat()).coerceIn(0f, 1f)
                    }
                    (fraction * 1000f).toInt()
                }
                pbBatch.setProgressCompat(overallPermille, vfd.isRunning)

                tvFile.text = if (vfd.isRunning) {
                    "CURRENT FILE // ${vfd.subLabel}"
                } else if (vfd.statusLabel == "COMPLETE") {
                    "CURRENT FILE // COMPLETE · READY FOR USB"
                } else {
                    "CURRENT FILE // IDLE"
                }
                tvBatch.text = "BATCH ${vfd.activeFileIndex} / $total"

                findViewById<MaterialButton>(R.id.btnStartStop).text = if (vfd.isRunning) {
                    "■ STOP CONVERSION"
                } else {
                    "▶ START CONVERSION"
                }
            }
        }
        lifecycleScope.launch {
            ConversionSessionStore.queue.collect { items ->
                val emptyView = findViewById<TextView>(R.id.tvQueueEmpty)
                val headerView = findViewById<TextView>(R.id.tvQueueHeader)
                emptyView.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
                headerView.text = if (items.isEmpty()) "CONVERSION QUEUE" else "CONVERSION QUEUE (${items.size})"
                queueAdapter.submitList(items)
            }
        }
    }

    private fun applyThemeAndPerformance(cfg: ConversionConfig) {
        crystalBackdrop.applyThemeAndPerformance(cfg)
        vfdPanel.setAnimationTier(cfg.uiAnimationTier)
        vfdPanel.setPerformancePreset(cfg.performancePreset)

        val isLight = cfg.themeMode == AppThemeMode.LIGHT
        isLightTheme = isLight
        val insetsController = WindowCompat.getInsetsController(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = isLight
        insetsController.isAppearanceLightNavigationBars = isLight

        val headerRail = findViewById<View>(R.id.topHeaderRail)
        val topFilament = findViewById<View>(R.id.topFilament)
        val tvTitle = findViewById<TextView>(R.id.tvAppTitle)
        val btnSettings = findViewById<ImageButton>(R.id.btnOpenSettings)
        val cardHero = findViewById<MaterialCardView>(R.id.cardHeroUpload)
        val cardXmb = findViewById<MaterialCardView>(R.id.cardXmbSettings)
        val cardQueue = findViewById<MaterialCardView>(R.id.cardQueue)
        val progressStrip = findViewById<View>(R.id.progressStrip)
        val bottomRail = findViewById<View>(R.id.bottomTransportRail)
        val density = resources.displayMetrics.density

        val cardBg: Int
        val railBg: Int
        val strokeColor: Int
        val elevationPx: Float
        val titleColor: Int

        when (cfg.themeMode) {
            AppThemeMode.SONY -> {
                cardBg = Color.argb(232, 9, 12, 19)
                railBg = Color.argb(238, 6, 8, 13)
                val accentBorder = when (cfg.sonyAccentIndex) {
                    1 -> Color.argb(72, 129, 140, 248)
                    2 -> Color.argb(72, 245, 158, 11)
                    else -> Color.argb(56, 255, 255, 255)
                }
                strokeColor = accentBorder
                elevationPx = if (cfg.sonyElevated && cfg.performancePreset != PerformancePreset.LOW) 6f * density else 0f
                titleColor = Color.rgb(228, 234, 244)
            }
            AppThemeMode.APPLE -> {
                // Exclusive Liquid Glass translucent tint (10%-95%) + specular rim lighting
                val alpha = ((cfg.appleGlassOpacity.coerceIn(10, 95) / 100f) * 255f).toInt().coerceIn(26, 242)
                cardBg = if (cfg.appleFrostedTint) {
                    Color.argb(alpha, 34, 52, 86)
                } else {
                    Color.argb(alpha, 16, 24, 44)
                }
                railBg = Color.argb((alpha + 24).coerceAtMost(246), 14, 22, 42)
                val specAlpha = (38 + (cfg.appleSpecularIntensity * 1.35f)).toInt().coerceIn(38, 195)
                strokeColor = Color.argb(specAlpha, 255, 255, 255)
                elevationPx = if (cfg.performancePreset == PerformancePreset.LOW) 0f else 8f * density
                titleColor = Color.WHITE
            }
            AppThemeMode.DARK -> {
                val contrast = (cfg.darkSurfaceContrast / 100f).coerceIn(0f, 1f)
                val base = if (cfg.darkOledBlack) 4 else (12 + (14 * contrast).toInt())
                cardBg = Color.argb(245, base, base + 2, base + 5)
                railBg = Color.argb(250, if (cfg.darkOledBlack) 0 else 8, if (cfg.darkOledBlack) 0 else 10, if (cfg.darkOledBlack) 0 else 14)
                strokeColor = Color.argb((34 + 38 * contrast).toInt(), 255, 255, 255)
                elevationPx = 0f
                titleColor = Color.rgb(236, 240, 246)
            }
            AppThemeMode.LIGHT -> {
                val wFrac = (cfg.lightWarmth / 100f).coerceIn(0f, 1f)
                val r = (252 + 3 * wFrac).toInt().coerceIn(0, 255)
                val g = (253 - 2 * wFrac).toInt().coerceIn(0, 255)
                val b = (255 - 12 * wFrac).toInt().coerceIn(0, 255)
                cardBg = Color.argb(248, r, g, b)
                railBg = Color.argb(250, r, g, b)
                strokeColor = if (cfg.lightHighBorder) Color.rgb(71, 85, 105) else Color.argb(52, 15, 23, 42)
                elevationPx = if (cfg.performancePreset == PerformancePreset.LOW) 0f else 2f * density
                titleColor = Color.rgb(15, 23, 42)
            }
        }

        // Keep system bars aligned with active theme
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = if (isLight) Color.argb(235, 245, 247, 250) else Color.TRANSPARENT

        val rootContainer = (window.decorView.findViewById<View>(android.R.id.content) as? android.view.ViewGroup)?.getChildAt(0)
        rootContainer?.setBackgroundColor(if (isLight) Color.rgb(241, 245, 249) else Color.BLACK)

        headerRail.setBackgroundColor(railBg)
        progressStrip.setBackgroundColor(railBg)
        bottomRail.setBackgroundColor(railBg)
        tvTitle.setTextColor(titleColor)
        topFilament.setBackgroundColor(if (isLight) Color.argb(96, 15, 23, 42) else Color.argb(176, 232, 238, 245))

        btnSettings.setBackgroundResource(
            if (isLight) R.drawable.bg_sony_secondary_btn_light else R.drawable.bg_sony_secondary_btn
        )
        btnSettings.imageTintList = ColorStateList.valueOf(
            if (isLight) Color.rgb(15, 23, 42) else Color.rgb(242, 245, 248)
        )

        listOf(cardHero, cardXmb, cardQueue).forEach { card ->
            card.setCardBackgroundColor(cardBg)
            card.strokeColor = strokeColor
            card.cardElevation = elevationPx
        }

        val textPrimary = if (isLight) Color.rgb(15, 23, 42) else Color.rgb(241, 245, 249)
        val textSecondary = if (isLight) Color.rgb(71, 85, 105) else Color.rgb(148, 163, 184)
        val dividerColor = if (isLight) Color.argb(40, 15, 23, 42) else Color.argb(38, 255, 255, 255)

        findViewById<TextView>(R.id.tvPanelTitle).setTextColor(textPrimary)
        findViewById<TextView>(R.id.tvPanelSubtitle).setTextColor(textSecondary)
        findViewById<TextView>(R.id.tvQueueHeader).setTextColor(textPrimary)
        findViewById<TextView>(R.id.tvQueueEmpty).setTextColor(textSecondary)
        findViewById<TextView>(R.id.tvSaveToSummary).setTextColor(textSecondary)
        findViewById<TextView>(R.id.tvCurrentFileStatus).setTextColor(textSecondary)
        findViewById<TextView>(R.id.tvBatchMeta).setTextColor(textPrimary)
        findViewById<TextView>(R.id.tvCqValue).setTextColor(textPrimary)
        findViewById<MaterialSwitch>(R.id.cbNightModeDrc).setTextColor(textPrimary)
        findViewById<MaterialSwitch>(R.id.cbBassBoost).setTextColor(textPrimary)
        findViewById<View>(R.id.topHeaderDivider).setBackgroundColor(dividerColor)

        // Theme all 1dp dividers inside the main layout cards and bottom rails
        fun themeDividers(v: View) {
            if (v !is android.view.ViewGroup) {
                val h = v.layoutParams?.height ?: 0
                if (h in 1..4 && v.id != R.id.topFilament && v.id != R.id.topHeaderDivider && v !is TextView && v !is SeekBar) {
                    v.setBackgroundColor(dividerColor)
                }
                return
            }
            for (i in 0 until v.childCount) {
                themeDividers(v.getChildAt(i))
            }
        }
        rootContainer?.let { themeDividers(it) }

        // Theme all FluidSegmentRow controls and labels inside the 4 XMB panels
        listOf(
            R.id.segPresetRow,
            R.id.segScaleRow,
            R.id.segFpsRow,
            R.id.segAudioModeRow,
            R.id.segAudioBrRow,
            R.id.segAudioChRow,
            R.id.segDialogueRow,
            R.id.segSubRow
        ).forEach { id ->
            findViewById<FluidSegmentRow>(id).setLightMode(isLight)
        }

        fun themePanelTexts(v: View) {
            if (v is TextView && v !is Button && v !is EditText && v !is MaterialSwitch) {
                if (v.id == R.id.tvCqValue) {
                    v.setTextColor(textPrimary)
                } else if (v.id == R.id.tvPlexResolved) {
                    v.setBackgroundResource(if (isLight) R.drawable.bg_seg_idle_light else R.drawable.bg_seg_idle)
                    v.setTextColor(textPrimary)
                } else {
                    v.setTextColor(textSecondary)
                }
            }
            if (v is android.view.ViewGroup) {
                for (i in 0 until v.childCount) themePanelTexts(v.getChildAt(i))
            }
        }
        listOf(R.id.panelVideo, R.id.panelAudio, R.id.panelSubtitles, R.id.panelOutput).forEach { id ->
            themePanelTexts(findViewById(id))
        }

        val seekAccent = ColorStateList.valueOf(if (isLight) Color.rgb(15, 23, 42) else Color.rgb(244, 247, 252))
        val seekTrack = ColorStateList.valueOf(if (isLight) Color.argb(56, 15, 23, 42) else Color.argb(56, 255, 255, 255))
        findViewById<SeekBar>(R.id.seekCq).apply {
            progressTintList = seekAccent
            thumbTintList = seekAccent
            progressBackgroundTintList = seekTrack
        }

        findViewById<EditText>(R.id.etPlexSample).apply {
            setBackgroundResource(if (isLight) R.drawable.bg_seg_idle_light else R.drawable.bg_seg_idle)
            setTextColor(textPrimary)
            setHintTextColor(if (isLight) Color.rgb(100, 116, 139) else Color.rgb(100, 116, 139))
        }

        xmbBar.setLightMode(isLight)
        queueAdapter.setLightMode(isLight)

        val primaryBtnBg = ColorStateList.valueOf(if (isLight) Color.rgb(15, 23, 42) else Color.rgb(244, 247, 252))
        val primaryBtnFg = if (isLight) Color.WHITE else Color.rgb(4, 5, 7)
        findViewById<MaterialButton>(R.id.btnPrimaryUpload).apply {
            backgroundTintList = primaryBtnBg
            setTextColor(primaryBtnFg)
            iconTint = ColorStateList.valueOf(primaryBtnFg)
        }
        findViewById<MaterialButton>(R.id.btnStartStop).apply {
            backgroundTintList = primaryBtnBg
            setTextColor(primaryBtnFg)
        }

        val outlineStroke = ColorStateList.valueOf(if (isLight) Color.argb(72, 15, 23, 42) else Color.argb(56, 255, 255, 255))
        findViewById<MaterialButton>(R.id.btnQuickFolder).setTextColor(textPrimary)
        findViewById<MaterialButton>(R.id.btnQueueClear).setTextColor(textSecondary)
        findViewById<MaterialButton>(R.id.btnQueueAdd).apply {
            setTextColor(textPrimary)
            setStrokeColor(outlineStroke)
        }
        findViewById<MaterialButton>(R.id.btnViewLog).apply {
            setTextColor(textPrimary)
            setStrokeColor(outlineStroke)
        }

        findViewById<LinearProgressIndicator>(R.id.pbCurrentFile).apply {
            setIndicatorColor(if (isLight) Color.rgb(15, 23, 42) else Color.rgb(244, 247, 252))
            trackColor = if (isLight) Color.argb(38, 15, 23, 42) else Color.argb(38, 255, 255, 255)
        }
        findViewById<LinearProgressIndicator>(R.id.pbOverallBatch).apply {
            setIndicatorColor(if (isLight) Color.rgb(71, 85, 105) else Color.rgb(203, 213, 225))
            trackColor = if (isLight) Color.argb(26, 15, 23, 42) else Color.argb(26, 255, 255, 255)
        }
    }

    private fun applyThemeToSettingsDialog(root: View, cfg: ConversionConfig) {
        val isLight = cfg.themeMode == AppThemeMode.LIGHT
        val density = resources.displayMetrics.density
        val sheetBg: Int
        val cardBg: Int
        val strokeColor: Int
        val elevationPx: Float

        when (cfg.themeMode) {
            AppThemeMode.SONY -> {
                sheetBg = Color.rgb(5, 7, 12)
                cardBg = Color.rgb(10, 14, 22)
                strokeColor = when (cfg.sonyAccentIndex) {
                    1 -> Color.argb(80, 129, 140, 248)
                    2 -> Color.argb(80, 245, 158, 11)
                    else -> Color.argb(50, 255, 255, 255)
                }
                elevationPx = if (cfg.sonyElevated) 4f * density else 0f
            }
            AppThemeMode.APPLE -> {
                val alpha = ((cfg.appleGlassOpacity.coerceIn(10, 95) / 100f) * 255f).toInt().coerceIn(52, 242)
                sheetBg = Color.argb((alpha + 32).coerceAtMost(246), 12, 18, 36)
                cardBg = if (cfg.appleFrostedTint) Color.argb(alpha, 34, 52, 86) else Color.argb(alpha, 16, 24, 44)
                val specAlpha = (48 + (cfg.appleSpecularIntensity * 1.35f)).toInt().coerceIn(48, 200)
                strokeColor = Color.argb(specAlpha, 255, 255, 255)
                elevationPx = 6f * density
            }
            AppThemeMode.DARK -> {
                val contrast = (cfg.darkSurfaceContrast / 100f).coerceIn(0f, 1f)
                val base = if (cfg.darkOledBlack) 4 else (12 + (14 * contrast).toInt())
                sheetBg = if (cfg.darkOledBlack) Color.BLACK else Color.rgb(7, 9, 14)
                cardBg = Color.rgb(base, base + 2, base + 5)
                strokeColor = Color.argb((38 + 40 * contrast).toInt(), 255, 255, 255)
                elevationPx = 0f
            }
            AppThemeMode.LIGHT -> {
                val wFrac = (cfg.lightWarmth / 100f).coerceIn(0f, 1f)
                val r = (246 + 8 * wFrac).toInt().coerceIn(0, 255)
                val g = (248 - 2 * wFrac).toInt().coerceIn(0, 255)
                val b = (252 - 14 * wFrac).toInt().coerceIn(0, 255)
                sheetBg = Color.rgb((r - 6).coerceAtLeast(0), (g - 5).coerceAtLeast(0), (b - 4).coerceAtLeast(0))
                cardBg = Color.rgb(r, g, b)
                strokeColor = if (cfg.lightHighBorder) Color.rgb(71, 85, 105) else Color.argb(52, 15, 23, 42)
                elevationPx = 2f * density
            }
        }

        val textPrimary = if (isLight) Color.rgb(15, 23, 42) else Color.rgb(241, 245, 249)
        val textSecondary = if (isLight) Color.rgb(71, 85, 105) else Color.rgb(148, 163, 184)
        val outlineStroke = ColorStateList.valueOf(if (isLight) Color.argb(72, 15, 23, 42) else Color.argb(60, 255, 255, 255))
        val primaryBtnBg = ColorStateList.valueOf(if (isLight) Color.rgb(15, 23, 42) else Color.rgb(244, 247, 252))
        val primaryBtnFg = if (isLight) Color.WHITE else Color.rgb(4, 5, 7)
        val seekAccent = ColorStateList.valueOf(if (isLight) Color.rgb(15, 23, 42) else Color.rgb(244, 247, 252))
        val seekTrack = ColorStateList.valueOf(if (isLight) Color.argb(56, 15, 23, 42) else Color.argb(56, 255, 255, 255))

        // Preserve rounded dialog corners instead of flat setBackgroundColor
        root.background = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = 18f * density
            setColor(sheetBg)
            setStroke((1f * density).toInt().coerceAtLeast(1), strokeColor)
        }

        val primaryTextIds = setOf(
            R.id.tvGoogleAccountName,
            R.id.tvCustomizeThemeTitle,
            R.id.tvRecommendedPresetBadge,
            R.id.tvSocTelemetry,
            R.id.tvSpecRam,
            R.id.tvSpecCpu,
            R.id.tvSpecStorage,
            R.id.tvSpecGpu,
            R.id.tvOptimizeConfirmation
        )
        val idleBoxRes = if (isLight) R.drawable.bg_seg_idle_light else R.drawable.bg_seg_idle
        val activeBoxRes = if (isLight) R.drawable.bg_seg_active_light else R.drawable.bg_seg_active
        val secBtnRes = if (isLight) R.drawable.bg_sony_secondary_btn_light else R.drawable.bg_sony_secondary_btn

        val panelCustomize = root.findViewById<View>(R.id.panelThemeCustomize)
        panelCustomize?.setBackgroundResource(idleBoxRes)
        val optConfirm = root.findViewById<TextView>(R.id.tvOptimizeConfirmation)
        optConfirm?.apply {
            setBackgroundResource(activeBoxRes)
            setTextColor(Color.WHITE)
        }

        // Restyle the 4 telemetry tile LinearLayouts
        listOf(R.id.tvSpecRam, R.id.tvSpecCpu, R.id.tvSpecStorage, R.id.tvSpecGpu).forEach { id ->
            (root.findViewById<View>(id)?.parent as? View)?.setBackgroundResource(idleBoxRes)
        }

        fun walk(v: View) {
            when (v) {
                is MaterialCardView -> {
                    v.setCardBackgroundColor(cardBg)
                    v.strokeColor = strokeColor
                    v.cardElevation = elevationPx
                }
                is MaterialSwitch -> {
                    v.setTextColor(textPrimary)
                }
                is SeekBar -> {
                    v.progressTintList = seekAccent
                    v.thumbTintList = seekAccent
                    v.progressBackgroundTintList = seekTrack
                }
                is MaterialButton -> {
                    when (v.id) {
                        R.id.btnOptimizeApp, R.id.btnSetDone -> {
                            v.backgroundTintList = primaryBtnBg
                            v.setTextColor(primaryBtnFg)
                            v.iconTint = ColorStateList.valueOf(primaryBtnFg)
                        }
                        R.id.btnGoogleSyncAction -> {
                            v.setTextColor(textPrimary)
                            v.iconTint = ColorStateList.valueOf(textPrimary)
                            v.setStrokeColor(outlineStroke)
                        }
                        R.id.btnTestSfx, R.id.btnSetResetAll -> {
                            v.setTextColor(if (v.id == R.id.btnTestSfx) textPrimary else textSecondary)
                            v.setStrokeColor(outlineStroke)
                        }
                        else -> {
                            v.setTextColor(textSecondary)
                        }
                    }
                }
                is Button -> {
                    if (v.id == R.id.btnSetPickFolder || v.id == R.id.btnSetResetFolder) {
                        v.backgroundTintList = null
                        v.setBackgroundResource(secBtnRes)
                        v.setTextColor(if (v.id == R.id.btnSetPickFolder) textPrimary else textSecondary)
                    } else {
                        val isActive = v.tag as? Boolean ?: false
                        setSeg(v, isActive, isLight)
                    }
                }
                is TextView -> {
                    if (v.id != R.id.tvOptimizeConfirmation) {
                        val isPrimary = v.id in primaryTextIds ||
                            v.typeface?.isBold == true ||
                            v.textSize >= 12f * resources.displayMetrics.scaledDensity
                        v.setTextColor(if (isPrimary) textPrimary else textSecondary)
                    }
                }
            }
            if (v is android.view.ViewGroup) {
                for (i in 0 until v.childCount) {
                    walk(v.getChildAt(i))
                }
            }
        }
        walk(root)
    }

    private fun renderConfig(cfg: ConversionConfig) {
        findViewById<TextView>(R.id.tvSaveToSummary).text = "SAVE TO · ${cfg.outputTreeLabel}"

        findViewById<FluidSegmentRow>(R.id.segPresetRow).setActiveIndex(
            when (cfg.preset) {
                QualityPreset.FAST -> 0
                QualityPreset.BALANCED -> 1
                QualityPreset.BEST -> 2
            }
        )
        setSegText(findViewById(R.id.btnPresetFast), cfg.preset == QualityPreset.FAST)
        setSegText(findViewById(R.id.btnPresetBalanced), cfg.preset == QualityPreset.BALANCED)
        setSegText(findViewById(R.id.btnPresetBest), cfg.preset == QualityPreset.BEST)

        val seek = findViewById<SeekBar>(R.id.seekCq)
        if (seek.progress != cfg.cq - 14) seek.progress = (cfg.cq - 14).coerceIn(0, 16)
        val previewFps = if (cfg.targetFpsMode.fpsCap > 0f) cfg.targetFpsMode.fpsCap else 24f
        val estMbps = PlexMediaParser.computeTargetVideoBitrateBps(1920, 1080, previewFps, cfg.cq, cfg.preset) / 1_000_000.0
        findViewById<TextView>(R.id.tvCqValue).text = String.format("%d (~%.1f Mbps)", cfg.cq, estMbps)

        findViewById<FluidSegmentRow>(R.id.segScaleRow).setActiveIndex(
            if (cfg.scaleMode == ScaleMode.MAX_1080P) 0 else 1
        )
        setSegText(findViewById(R.id.btnScaleMax), cfg.scaleMode == ScaleMode.MAX_1080P)
        setSegText(findViewById(R.id.btnScaleAlways), cfg.scaleMode == ScaleMode.ALWAYS_1080P)

        findViewById<FluidSegmentRow>(R.id.segFpsRow).setActiveIndex(
            when (cfg.targetFpsMode) {
                TargetFpsMode.SOURCE -> 0
                TargetFpsMode.FPS_60 -> 1
                TargetFpsMode.FPS_120 -> 2
            }
        )
        setSegText(findViewById(R.id.btnFpsSource), cfg.targetFpsMode == TargetFpsMode.SOURCE)
        setSegText(findViewById(R.id.btnFps60), cfg.targetFpsMode == TargetFpsMode.FPS_60)
        setSegText(findViewById(R.id.btnFps120), cfg.targetFpsMode == TargetFpsMode.FPS_120)

        findViewById<FluidSegmentRow>(R.id.segAudioModeRow).setActiveIndex(
            when (cfg.audioMode) {
                AudioMode.AUTO_COMPATIBLE -> 0
                AudioMode.CONVERT_AAC -> 1
                AudioMode.KEEP_ORIGINAL -> 2
            }
        )
        setSegText(findViewById(R.id.btnAudAuto), cfg.audioMode == AudioMode.AUTO_COMPATIBLE)
        setSegText(findViewById(R.id.btnAudAac), cfg.audioMode == AudioMode.CONVERT_AAC)
        setSegText(findViewById(R.id.btnAudKeep), cfg.audioMode == AudioMode.KEEP_ORIGINAL)

        findViewById<FluidSegmentRow>(R.id.segAudioBrRow).setActiveIndex(
            if (cfg.audioBitrate == AudioBitrateTier.STANDARD) 0 else 1
        )
        setSegText(findViewById(R.id.btnAudBrStd), cfg.audioBitrate == AudioBitrateTier.STANDARD)
        setSegText(findViewById(R.id.btnAudBrMax), cfg.audioBitrate == AudioBitrateTier.MAXIMUM)

        val effectiveCh = if (cfg.audioChannelMode != AudioChannelMode.AUTO) {
            cfg.audioChannelMode
        } else if (cfg.downmixStereo) {
            AudioChannelMode.DOWNMIX_2_0
        } else {
            AudioChannelMode.AUTO
        }
        findViewById<FluidSegmentRow>(R.id.segAudioChRow).setActiveIndex(
            when (effectiveCh) {
                AudioChannelMode.AUTO -> 0
                AudioChannelMode.UPMIX_5_1 -> 1
                AudioChannelMode.DOWNMIX_2_0 -> 2
            }
        )
        setSegText(findViewById(R.id.btnChAuto), effectiveCh == AudioChannelMode.AUTO)
        setSegText(findViewById(R.id.btnChUpmix), effectiveCh == AudioChannelMode.UPMIX_5_1)
        setSegText(findViewById(R.id.btnChStereo), effectiveCh == AudioChannelMode.DOWNMIX_2_0)

        findViewById<FluidSegmentRow>(R.id.segDialogueRow).setActiveIndex(
            when (cfg.dialogueBoost) {
                DialogueBoostMode.OFF -> 0
                DialogueBoostMode.MEDIUM -> 1
                DialogueBoostMode.HIGH -> 2
            }
        )
        setSegText(findViewById(R.id.btnDlgOff), cfg.dialogueBoost == DialogueBoostMode.OFF)
        setSegText(findViewById(R.id.btnDlgMed), cfg.dialogueBoost == DialogueBoostMode.MEDIUM)
        setSegText(findViewById(R.id.btnDlgHigh), cfg.dialogueBoost == DialogueBoostMode.HIGH)

        val cbNight = findViewById<MaterialSwitch>(R.id.cbNightModeDrc)
        if (cbNight.isChecked != cfg.nightModeDrc) cbNight.isChecked = cfg.nightModeDrc

        val cbBass = findViewById<MaterialSwitch>(R.id.cbBassBoost)
        if (cbBass.isChecked != cfg.bassBoost) cbBass.isChecked = cfg.bassBoost

        findViewById<FluidSegmentRow>(R.id.segSubRow).setActiveIndex(
            if (cfg.subtitleMode == SubtitleMode.KEEP_EXTERNAL) 0 else 1
        )
        setSegText(findViewById(R.id.btnSubKeep), cfg.subtitleMode == SubtitleMode.KEEP_EXTERNAL)
        setSegText(findViewById(R.id.btnSubStrip), cfg.subtitleMode == SubtitleMode.STRIP_NONE)
    }

    private fun setSegText(btn: Button, active: Boolean) {
        btn.backgroundTintList = null
        val fg = if (isLightTheme) {
            if (active) Color.WHITE else Color.rgb(51, 65, 85)
        } else {
            if (active) Color.WHITE else Color.rgb(168, 178, 192)
        }
        btn.setTextColor(fg)
        btn.typeface = if (active) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }

    private fun setSeg(btn: Button, active: Boolean, light: Boolean = isLightTheme) {
        btn.tag = active
        btn.backgroundTintList = null
        val bgRes = if (light) {
            if (active) R.drawable.bg_seg_active_light else R.drawable.bg_seg_idle_light
        } else {
            if (active) R.drawable.bg_seg_active else R.drawable.bg_seg_idle
        }
        btn.setBackgroundResource(bgRes)
        val fg = if (light) {
            if (active) Color.WHITE else Color.rgb(30, 41, 59)
        } else {
            if (active) Color.WHITE else Color.rgb(168, 178, 192)
        }
        btn.setTextColor(fg)
        btn.typeface = if (active) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }

    private fun launchVideoPicker() {
        pickVideosLauncher.launch(arrayOf("video/*", "application/x-matroska"))
    }

    private fun ingestPickedUris(uris: List<Uri>) {
        lifecycleScope.launch {
            val threads = ConversionSessionStore.config.value.conversionThreads
            val probedPairs = MediaCodecTranscoder.probeUrisParallel(
                context = applicationContext,
                uris = uris,
                maxConcurrency = threads,
                onError = { uri, err ->
                    ConversionSessionStore.appendLog("[PROBE WARN] ${uri.lastPathSegment}: ${err.message}")
                }
            )
            val probed = probedPairs.map { (uri, meta) ->
                val plex = PlexMediaParser.parsePlexMediaName(meta.displayName, ext = "mp4")
                QueueItem(
                    id = UUID.randomUUID().toString(),
                    uriString = uri.toString(),
                    displayName = meta.displayName,
                    sizeBytes = meta.sizeBytes,
                    srcWidth = meta.width,
                    srcHeight = meta.height,
                    srcFps = meta.fps,
                    durationMs = meta.durationMs,
                    videoMime = meta.videoMime,
                    audioMime = meta.audioMime,
                    audioChannels = meta.audioChannels,
                    plexRelativePath = plex.relativePath
                )
            }
            if (probed.isNotEmpty()) {
                sfx.play(Ps5SfxEvent.SELECT)
                ConversionSessionStore.addItems(probed)
                ConversionSessionStore.appendLog("[QUEUE] Parallel-probed ${probed.size} file(s) using $threads threads")
            }
        }
    }

    private fun requestStartupPermissionsIfNeeded() {
        val sp = getSharedPreferences("iv300_startup_prefs", MODE_PRIVATE)
        if (sp.getBoolean("perms_prompted_once", false)) return

        val missing = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VIDEO) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(Manifest.permission.READ_MEDIA_VIDEO)
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }

        if (missing.isEmpty()) {
            sp.edit().putBoolean("perms_prompted_once", true).apply()
            return
        }
        if (!isFinishing && !isDestroyed && lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) {
            sp.edit().putBoolean("perms_prompted_once", true).apply()
            runCatching { startupPermsLauncher.launch(missing.toTypedArray()) }
        }
    }

    private fun requestNotifAndStart() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            startConversionWorkNow()
        }
    }

    private fun showLegalDialog() {
        val text = buildString {
            appendLine("MIT LICENSE")
            appendLine("Copyright (c) 2026 IV300 Converter Contributors")
            appendLine()
            appendLine("Permission is hereby granted, free of charge, to any person obtaining a copy of this software to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies, subject to including this copyright notice.")
            appendLine("THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND.")
            appendLine()
            appendLine("TERMS OF USE")
            appendLine("• You are responsible for having legal rights to convert your media files.")
            appendLine("• Keep backups of original videos before converting or deleting them.")
            appendLine("• Independent open-source project; not affiliated with or endorsed by any hardware or media-server vendor.")
            appendLine()
            appendLine("PRIVACY POLICY")
            appendLine("• 100% local video processing — files never leave your device.")
            appendLine("• Zero ads, zero analytics, zero tracking.")
            appendLine("• No INTERNET permission and no broad storage permissions — only files you select via Android's picker / MediaStore.")
            appendLine("• Android Auto Backup is limited to your preferences file (iv300_datastore.preferences_pb).")
        }
        AlertDialog.Builder(this)
            .setTitle("License, Terms & Privacy")
            .setMessage(text)
            .setPositiveButton("Close", null)
            .show()
    }

    private fun startConversionWorkNow() {
        ConversionWorkScheduler.enqueueBatch(applicationContext)
    }

    private fun showLogDialog() {
        if (activeLogDialog?.isShowing == true) return
        val logText = ConversionSessionStore.logs.value.joinToString("\n")
        val tv = TextView(this).apply {
            text = logText
            typeface = Typeface.MONOSPACE
            textSize = 10.5f
            setTextColor(Color.rgb(212, 220, 230))
            setBackgroundColor(Color.rgb(4, 6, 10))
            val pad = (14 * resources.displayMetrics.density).toInt()
            setPadding(pad, pad, pad, pad)
        }
        val scroll = ScrollView(this).apply { addView(tv) }
        val dialog = AlertDialog.Builder(this)
            .setTitle("IV300 Conversion Log")
            .setView(scroll)
            .setNeutralButton("Copy") { _, _ ->
                val cm = getSystemService(ClipboardManager::class.java)
                cm?.setPrimaryClip(ClipData.newPlainText("IV300 Log", logText))
            }
            .setPositiveButton("Close", null)
            .create()
        activeLogDialog = dialog
        dialog.setOnDismissListener {
            if (activeLogDialog === dialog) activeLogDialog = null
        }
        dialog.show()
    }

    override fun onDestroy() {
        runCatching { activeSettingsDialog?.dismiss() }
        runCatching { activeLogDialog?.dismiss() }
        activeSettingsDialog = null
        activeLogDialog = null
        sfx.release()
        super.onDestroy()
    }

    companion object {
        private const val KEY_ACTIVE_TAB = "active_xmb_tab"
    }
}
