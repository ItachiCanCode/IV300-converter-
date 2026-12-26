package com.iv300.converter.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.iv300.converter.model.AppThemeMode
import com.iv300.converter.model.AudioBitrateTier
import com.iv300.converter.model.AudioChannelMode
import com.iv300.converter.model.AudioMode
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.DialogueBoostMode
import com.iv300.converter.model.EncoderMode
import com.iv300.converter.model.GoogleAccountProfile
import com.iv300.converter.model.PerformancePreset
import com.iv300.converter.model.QualityPreset
import com.iv300.converter.model.ScaleMode
import com.iv300.converter.model.SubtitleMode
import com.iv300.converter.model.TargetFpsMode
import com.iv300.converter.model.UiAnimationTier
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import org.json.JSONObject
import kotlinx.coroutines.CancellationException

private val Context.iv300DataStore: DataStore<Preferences> by preferencesDataStore(name = "iv300_datastore")

data class AppPersistedState(
    val onboardingCompleted: Boolean = false,
    val config: ConversionConfig = ConversionConfig(),
    val googleProfile: GoogleAccountProfile = GoogleAccountProfile()
)

class AppPreferencesRepository(context: Context) {

    private val store = context.applicationContext.iv300DataStore

    val stateFlow: Flow<AppPersistedState> = store.data
        .catch { ex ->
            if (ex is CancellationException) throw ex
            if (ex is Exception) emit(emptyPreferences()) else throw ex
        }
        .map { prefs ->
        val config = ConversionConfig(
            encoderMode = enumOrDefault(prefs[KEY_ENCODER], EncoderMode.SNAPDRAGON_QTI),
            preset = enumOrDefault(prefs[KEY_PRESET], QualityPreset.BALANCED),
            cq = (prefs[KEY_CQ] ?: 20).coerceIn(14, 30),
            scaleMode = enumOrDefault(prefs[KEY_SCALE_MODE], ScaleMode.MAX_1080P),
            targetFpsMode = enumOrDefault(prefs[KEY_FPS_MODE], TargetFpsMode.SOURCE),
            force8BitSdr = prefs[KEY_FORCE_SDR] ?: true,
            audioMode = enumOrDefault(prefs[KEY_AUDIO_MODE], AudioMode.AUTO_COMPATIBLE),
            audioBitrate = enumOrDefault(prefs[KEY_AUDIO_BITRATE], AudioBitrateTier.STANDARD),
            downmixStereo = prefs[KEY_DOWNMIX_STEREO] ?: false,
            audioChannelMode = enumOrDefault(
                prefs[KEY_AUDIO_CH_MODE],
                if (prefs[KEY_DOWNMIX_STEREO] == true) AudioChannelMode.DOWNMIX_2_0 else AudioChannelMode.AUTO
            ),
            dialogueBoost = enumOrDefault(prefs[KEY_DIALOGUE_BOOST], DialogueBoostMode.OFF),
            nightModeDrc = prefs[KEY_NIGHT_MODE_DRC] ?: false,
            bassBoost = prefs[KEY_BASS_BOOST] ?: false,
            subtitleMode = enumOrDefault(prefs[KEY_SUBTITLE_MODE], SubtitleMode.KEEP_EXTERNAL),
            plexLayout = prefs[KEY_PLEX_LAYOUT] ?: true,
            outputTreeUri = prefs[KEY_OUTPUT_URI]?.ifBlank { null },
            outputTreeLabel = prefs[KEY_OUTPUT_LABEL] ?: "Movies/IV300 Library",
            ps5SfxEnabled = prefs[KEY_PS5_SFX] ?: true,
            lock120HzUi = prefs[KEY_LOCK_120HZ] ?: true,
            conversionThreads = (prefs[KEY_THREADS] ?: 4).coerceIn(2, 8),
            ioCacheSizeMb = (prefs[KEY_CACHE_MB] ?: 64).coerceIn(16, 256),
            uiAnimationTier = enumOrDefault(prefs[KEY_ANIM_TIER], UiAnimationTier.FULL_120HZ),
            hardwareOptimized = prefs[KEY_HW_OPTIMIZED] ?: false,
            lastOptimizedSummary = prefs[KEY_HW_SUMMARY] ?: "",
            themeMode = enumOrDefault(prefs[KEY_THEME_MODE], AppThemeMode.APPLE),
            performancePreset = enumOrDefault(prefs[KEY_PERF_PRESET], PerformancePreset.HIGH),
            performancePresetManual = prefs[KEY_PERF_MANUAL] ?: false,
            sonyWaveIntensity = (prefs[KEY_SONY_WAVE] ?: 68).coerceIn(10, 100),
            sonyAccentIndex = (prefs[KEY_SONY_ACCENT] ?: 0).coerceIn(0, 2),
            sonyElevated = prefs[KEY_SONY_ELEVATED] ?: true,
            appleGlassOpacity = (prefs[KEY_APPLE_OPACITY] ?: 42).coerceIn(10, 95),
            appleSpecularIntensity = (prefs[KEY_APPLE_SPECULAR] ?: 82).coerceIn(0, 100),
            appleFrostedTint = prefs[KEY_APPLE_FROSTED] ?: false,
            darkOledBlack = prefs[KEY_DARK_OLED] ?: false,
            darkSurfaceContrast = (prefs[KEY_DARK_CONTRAST] ?: 55).coerceIn(0, 100),
            darkAccentIndex = (prefs[KEY_DARK_ACCENT] ?: 0).coerceIn(0, 3),
            lightWarmth = (prefs[KEY_LIGHT_WARMTH] ?: 30).coerceIn(0, 100),
            lightHighBorder = prefs[KEY_LIGHT_HIGH_BORDER] ?: false,
            lightAccentIndex = (prefs[KEY_LIGHT_ACCENT] ?: 0).coerceIn(0, 3),
            autoCheckUpdates = prefs[KEY_AUTO_CHECK_UPDATES] ?: false
        )

        val profile = GoogleAccountProfile(
            isSignedIn = prefs[KEY_G_SIGNED_IN] ?: false,
            displayName = prefs[KEY_G_NAME] ?: "",
            email = prefs[KEY_G_EMAIL] ?: "",
            accountId = prefs[KEY_G_ID] ?: "",
            lastSyncedEpochMs = prefs[KEY_G_SYNCED_MS] ?: 0L,
            syncModeLabel = prefs[KEY_G_SYNC_MODE] ?: "Not synced"
        )

        AppPersistedState(
            onboardingCompleted = prefs[KEY_ONBOARDING_DONE] ?: false,
            config = config,
            googleProfile = profile
        )
    }

    suspend fun readSnapshot(): AppPersistedState = stateFlow.first()

    suspend fun setOnboardingCompleted(completed: Boolean) {
        store.edit { prefs ->
            prefs[KEY_ONBOARDING_DONE] = completed
        }
    }

    suspend fun saveConfig(config: ConversionConfig) {
        store.edit { prefs ->
            prefs[KEY_ENCODER] = config.encoderMode.name
            prefs[KEY_PRESET] = config.preset.name
            prefs[KEY_CQ] = config.cq
            prefs[KEY_SCALE_MODE] = config.scaleMode.name
            prefs[KEY_FPS_MODE] = config.targetFpsMode.name
            prefs[KEY_FORCE_SDR] = config.force8BitSdr
            prefs[KEY_AUDIO_MODE] = config.audioMode.name
            prefs[KEY_AUDIO_BITRATE] = config.audioBitrate.name
            prefs[KEY_DOWNMIX_STEREO] = config.downmixStereo || config.audioChannelMode == AudioChannelMode.DOWNMIX_2_0
            prefs[KEY_AUDIO_CH_MODE] = config.audioChannelMode.name
            prefs[KEY_DIALOGUE_BOOST] = config.dialogueBoost.name
            prefs[KEY_NIGHT_MODE_DRC] = config.nightModeDrc
            prefs[KEY_BASS_BOOST] = config.bassBoost
            prefs[KEY_SUBTITLE_MODE] = config.subtitleMode.name
            prefs[KEY_PLEX_LAYOUT] = config.plexLayout
            prefs[KEY_OUTPUT_URI] = config.outputTreeUri.orEmpty()
            prefs[KEY_OUTPUT_LABEL] = config.outputTreeLabel
            prefs[KEY_PS5_SFX] = config.ps5SfxEnabled
            prefs[KEY_LOCK_120HZ] = config.lock120HzUi
            prefs[KEY_THREADS] = config.conversionThreads
            prefs[KEY_CACHE_MB] = config.ioCacheSizeMb
            prefs[KEY_ANIM_TIER] = config.uiAnimationTier.name
            prefs[KEY_HW_OPTIMIZED] = config.hardwareOptimized
            prefs[KEY_HW_SUMMARY] = config.lastOptimizedSummary
            prefs[KEY_THEME_MODE] = config.themeMode.name
            prefs[KEY_PERF_PRESET] = config.performancePreset.name
            prefs[KEY_PERF_MANUAL] = config.performancePresetManual
            prefs[KEY_SONY_WAVE] = config.sonyWaveIntensity
            prefs[KEY_SONY_ACCENT] = config.sonyAccentIndex
            prefs[KEY_SONY_ELEVATED] = config.sonyElevated
            prefs[KEY_APPLE_OPACITY] = config.appleGlassOpacity
            prefs[KEY_APPLE_SPECULAR] = config.appleSpecularIntensity
            prefs[KEY_APPLE_FROSTED] = config.appleFrostedTint
            prefs[KEY_DARK_OLED] = config.darkOledBlack
            prefs[KEY_DARK_CONTRAST] = config.darkSurfaceContrast
            prefs[KEY_DARK_ACCENT] = config.darkAccentIndex
            prefs[KEY_LIGHT_WARMTH] = config.lightWarmth
            prefs[KEY_LIGHT_HIGH_BORDER] = config.lightHighBorder
            prefs[KEY_LIGHT_ACCENT] = config.lightAccentIndex
            prefs[KEY_AUTO_CHECK_UPDATES] = config.autoCheckUpdates
        }
    }

    suspend fun saveGoogleProfile(profile: GoogleAccountProfile, config: ConversionConfig) {
        val backupJson = serializeBackupPayload(config, profile)
        store.edit { prefs ->
            prefs[KEY_G_SIGNED_IN] = profile.isSignedIn
            prefs[KEY_G_NAME] = profile.displayName
            prefs[KEY_G_EMAIL] = profile.email
            prefs[KEY_G_ID] = profile.accountId
            prefs[KEY_G_SYNCED_MS] = profile.lastSyncedEpochMs
            prefs[KEY_G_SYNC_MODE] = profile.syncModeLabel
            prefs[KEY_SYNC_BACKUP_JSON] = backupJson
        }
    }

    suspend fun clearGoogleProfile() {
        store.edit { prefs ->
            prefs[KEY_G_SIGNED_IN] = false
            prefs[KEY_G_NAME] = ""
            prefs[KEY_G_EMAIL] = ""
            prefs[KEY_G_ID] = ""
            prefs[KEY_G_SYNCED_MS] = 0L
            prefs[KEY_G_SYNC_MODE] = "Not synced"
        }
    }

    suspend fun saveLocalBackupSnapshot(config: ConversionConfig, syncedAtEpochMs: Long = System.currentTimeMillis()): GoogleAccountProfile {
        val snapshotProfile = GoogleAccountProfile(
            isSignedIn = false,
            displayName = "",
            email = "",
            accountId = "",
            lastSyncedEpochMs = syncedAtEpochMs,
            syncModeLabel = "Android Auto Backup Snapshot Saved"
        )
        val backupJson = serializeBackupPayload(config, snapshotProfile)
        store.edit { prefs ->
            prefs[KEY_G_SYNCED_MS] = syncedAtEpochMs
            prefs[KEY_G_SYNC_MODE] = snapshotProfile.syncModeLabel
            prefs[KEY_SYNC_BACKUP_JSON] = backupJson
        }
        return snapshotProfile
    }

    fun exportBackupJson(
        config: ConversionConfig,
        profile: GoogleAccountProfile = GoogleAccountProfile()
    ): String = serializeBackupPayload(config, profile)

    suspend fun importBackupJson(rawJson: String): ConversionConfig? {
        val current = readSnapshot().config
        val restored = deserializeBackupPayload(rawJson, current) ?: return null
        saveConfig(restored)
        return restored
    }

    suspend fun restoreLatestBackup(): ConversionConfig? {
        val raw = store.data.catch { ex ->
            if (ex is CancellationException) throw ex
            if (ex is Exception) emit(emptyPreferences()) else throw ex
        }.first()[KEY_SYNC_BACKUP_JSON] ?: return null
        return importBackupJson(raw)
    }

    private fun serializeBackupPayload(config: ConversionConfig, profile: GoogleAccountProfile): String {
        return JSONObject().apply {
            put("schemaVersion", 2)
            put("accountId", profile.accountId)
            put("email", profile.email)
            put("syncedAt", profile.lastSyncedEpochMs)
            put("encoderMode", config.encoderMode.name)
            put("preset", config.preset.name)
            put("cq", config.cq)
            put("scaleMode", config.scaleMode.name)
            put("targetFpsMode", config.targetFpsMode.name)
            put("force8BitSdr", config.force8BitSdr)
            put("audioMode", config.audioMode.name)
            put("audioBitrate", config.audioBitrate.name)
            put("downmixStereo", config.downmixStereo || config.audioChannelMode == AudioChannelMode.DOWNMIX_2_0)
            put("audioChannelMode", config.audioChannelMode.name)
            put("dialogueBoost", config.dialogueBoost.name)
            put("nightModeDrc", config.nightModeDrc)
            put("bassBoost", config.bassBoost)
            put("subtitleMode", config.subtitleMode.name)
            put("plexLayout", config.plexLayout)
            put("outputTreeLabel", config.outputTreeLabel)
            put("ps5SfxEnabled", config.ps5SfxEnabled)
            put("lock120HzUi", config.lock120HzUi)
            put("conversionThreads", config.conversionThreads)
            put("ioCacheSizeMb", config.ioCacheSizeMb)
            put("uiAnimationTier", config.uiAnimationTier.name)
            put("themeMode", config.themeMode.name)
            put("performancePreset", config.performancePreset.name)
            put("performancePresetManual", config.performancePresetManual)
            put("sonyWaveIntensity", config.sonyWaveIntensity)
            put("sonyAccentIndex", config.sonyAccentIndex)
            put("sonyElevated", config.sonyElevated)
            put("appleGlassOpacity", config.appleGlassOpacity)
            put("appleSpecularIntensity", config.appleSpecularIntensity)
            put("appleFrostedTint", config.appleFrostedTint)
            put("darkOledBlack", config.darkOledBlack)
            put("darkSurfaceContrast", config.darkSurfaceContrast)
            put("darkAccentIndex", config.darkAccentIndex)
            put("lightWarmth", config.lightWarmth)
            put("lightHighBorder", config.lightHighBorder)
            put("lightAccentIndex", config.lightAccentIndex)
            put("autoCheckUpdates", config.autoCheckUpdates)
        }.toString()
    }

    private fun deserializeBackupPayload(rawJson: String, fallback: ConversionConfig): ConversionConfig? {
        return runCatching {
            val obj = JSONObject(rawJson)
            fallback.copy(
                encoderMode = enumOrDefault(obj.optString("encoderMode"), fallback.encoderMode),
                preset = enumOrDefault(obj.optString("preset"), fallback.preset),
                cq = obj.optInt("cq", fallback.cq).coerceIn(14, 30),
                scaleMode = enumOrDefault(obj.optString("scaleMode"), fallback.scaleMode),
                targetFpsMode = enumOrDefault(obj.optString("targetFpsMode"), fallback.targetFpsMode),
                force8BitSdr = obj.optBoolean("force8BitSdr", fallback.force8BitSdr),
                audioMode = enumOrDefault(obj.optString("audioMode"), fallback.audioMode),
                audioBitrate = enumOrDefault(obj.optString("audioBitrate"), fallback.audioBitrate),
                downmixStereo = obj.optBoolean("downmixStereo", fallback.downmixStereo),
                audioChannelMode = enumOrDefault(obj.optString("audioChannelMode"), fallback.audioChannelMode),
                dialogueBoost = enumOrDefault(obj.optString("dialogueBoost"), fallback.dialogueBoost),
                nightModeDrc = obj.optBoolean("nightModeDrc", fallback.nightModeDrc),
                bassBoost = obj.optBoolean("bassBoost", fallback.bassBoost),
                subtitleMode = enumOrDefault(obj.optString("subtitleMode"), fallback.subtitleMode),
                plexLayout = obj.optBoolean("plexLayout", fallback.plexLayout),
                outputTreeLabel = obj.optString("outputTreeLabel", fallback.outputTreeLabel).ifBlank { fallback.outputTreeLabel },
                ps5SfxEnabled = obj.optBoolean("ps5SfxEnabled", fallback.ps5SfxEnabled),
                lock120HzUi = obj.optBoolean("lock120HzUi", fallback.lock120HzUi),
                conversionThreads = obj.optInt("conversionThreads", fallback.conversionThreads).coerceIn(2, 8),
                ioCacheSizeMb = obj.optInt("ioCacheSizeMb", fallback.ioCacheSizeMb).coerceIn(16, 256),
                uiAnimationTier = enumOrDefault(obj.optString("uiAnimationTier"), fallback.uiAnimationTier),
                themeMode = enumOrDefault(obj.optString("themeMode"), fallback.themeMode),
                performancePreset = enumOrDefault(obj.optString("performancePreset"), fallback.performancePreset),
                performancePresetManual = obj.optBoolean("performancePresetManual", fallback.performancePresetManual),
                sonyWaveIntensity = obj.optInt("sonyWaveIntensity", fallback.sonyWaveIntensity).coerceIn(10, 100),
                sonyAccentIndex = obj.optInt("sonyAccentIndex", fallback.sonyAccentIndex).coerceIn(0, 2),
                sonyElevated = obj.optBoolean("sonyElevated", fallback.sonyElevated),
                appleGlassOpacity = obj.optInt("appleGlassOpacity", fallback.appleGlassOpacity).coerceIn(10, 95),
                appleSpecularIntensity = obj.optInt("appleSpecularIntensity", fallback.appleSpecularIntensity).coerceIn(0, 100),
                appleFrostedTint = obj.optBoolean("appleFrostedTint", fallback.appleFrostedTint),
                darkOledBlack = obj.optBoolean("darkOledBlack", fallback.darkOledBlack),
                darkSurfaceContrast = obj.optInt("darkSurfaceContrast", fallback.darkSurfaceContrast).coerceIn(0, 100),
                darkAccentIndex = obj.optInt("darkAccentIndex", fallback.darkAccentIndex).coerceIn(0, 3),
                lightWarmth = obj.optInt("lightWarmth", fallback.lightWarmth).coerceIn(0, 100),
                lightHighBorder = obj.optBoolean("lightHighBorder", fallback.lightHighBorder),
                lightAccentIndex = obj.optInt("lightAccentIndex", fallback.lightAccentIndex).coerceIn(0, 3),
                autoCheckUpdates = obj.optBoolean("autoCheckUpdates", fallback.autoCheckUpdates)
            )
        }.getOrNull()
    }

    private inline fun <reified T : Enum<T>> enumOrDefault(raw: String?, default: T): T {
        if (raw.isNullOrBlank()) return default
        return runCatching { enumValueOf<T>(raw) }.getOrDefault(default)
    }

    companion object {
        private val KEY_ONBOARDING_DONE = booleanPreferencesKey("onboarding_completed")
        private val KEY_ENCODER = stringPreferencesKey("encoder_mode")
        private val KEY_PRESET = stringPreferencesKey("quality_preset")
        private val KEY_CQ = intPreferencesKey("cq")
        private val KEY_SCALE_MODE = stringPreferencesKey("scale_mode")
        private val KEY_FPS_MODE = stringPreferencesKey("fps_mode")
        private val KEY_FORCE_SDR = booleanPreferencesKey("force_sdr")
        private val KEY_AUDIO_MODE = stringPreferencesKey("audio_mode")
        private val KEY_AUDIO_BITRATE = stringPreferencesKey("audio_bitrate")
        private val KEY_DOWNMIX_STEREO = booleanPreferencesKey("downmix_stereo")
        private val KEY_AUDIO_CH_MODE = stringPreferencesKey("audio_channel_mode")
        private val KEY_DIALOGUE_BOOST = stringPreferencesKey("dialogue_boost")
        private val KEY_NIGHT_MODE_DRC = booleanPreferencesKey("night_mode_drc")
        private val KEY_BASS_BOOST = booleanPreferencesKey("bass_boost")
        private val KEY_SUBTITLE_MODE = stringPreferencesKey("subtitle_mode")
        private val KEY_PLEX_LAYOUT = booleanPreferencesKey("plex_layout")
        private val KEY_OUTPUT_URI = stringPreferencesKey("output_uri")
        private val KEY_OUTPUT_LABEL = stringPreferencesKey("output_label")
        private val KEY_PS5_SFX = booleanPreferencesKey("ps5_sfx_enabled")
        private val KEY_LOCK_120HZ = booleanPreferencesKey("lock_120hz_ui")
        private val KEY_THREADS = intPreferencesKey("conversion_threads")
        private val KEY_CACHE_MB = intPreferencesKey("io_cache_mb")
        private val KEY_ANIM_TIER = stringPreferencesKey("ui_animation_tier")
        private val KEY_HW_OPTIMIZED = booleanPreferencesKey("hardware_optimized")
        private val KEY_HW_SUMMARY = stringPreferencesKey("hardware_summary")

        private val KEY_THEME_MODE = stringPreferencesKey("theme_mode")
        private val KEY_PERF_PRESET = stringPreferencesKey("performance_preset")
        private val KEY_PERF_MANUAL = booleanPreferencesKey("performance_preset_manual")
        private val KEY_SONY_WAVE = intPreferencesKey("sony_wave_intensity")
        private val KEY_SONY_ACCENT = intPreferencesKey("sony_accent_index")
        private val KEY_SONY_ELEVATED = booleanPreferencesKey("sony_elevated")
        private val KEY_APPLE_OPACITY = intPreferencesKey("apple_glass_opacity")
        private val KEY_APPLE_SPECULAR = intPreferencesKey("apple_specular_intensity")
        private val KEY_APPLE_FROSTED = booleanPreferencesKey("apple_frosted_tint")
        private val KEY_DARK_OLED = booleanPreferencesKey("dark_oled_black")
        private val KEY_DARK_CONTRAST = intPreferencesKey("dark_surface_contrast")
        private val KEY_DARK_ACCENT = intPreferencesKey("dark_accent_index")
        private val KEY_LIGHT_WARMTH = intPreferencesKey("light_warmth")
        private val KEY_LIGHT_HIGH_BORDER = booleanPreferencesKey("light_high_border")
        private val KEY_LIGHT_ACCENT = intPreferencesKey("light_accent_index")
        private val KEY_AUTO_CHECK_UPDATES = booleanPreferencesKey("auto_check_updates")

        private val KEY_G_SIGNED_IN = booleanPreferencesKey("google_signed_in")
        private val KEY_G_NAME = stringPreferencesKey("google_display_name")
        private val KEY_G_EMAIL = stringPreferencesKey("google_email")
        private val KEY_G_ID = stringPreferencesKey("google_account_id")
        private val KEY_G_SYNCED_MS = longPreferencesKey("google_last_synced_ms")
        private val KEY_G_SYNC_MODE = stringPreferencesKey("google_sync_mode")
        private val KEY_SYNC_BACKUP_JSON = stringPreferencesKey("sync_backup_json")
    }
}
