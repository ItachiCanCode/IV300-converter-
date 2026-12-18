package com.iv300.converter

import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Bundle
import android.view.View
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.android.material.button.MaterialButton
import com.iv300.converter.audio.Ps5SfxEvent
import com.iv300.converter.audio.Ps5SfxManager
import com.iv300.converter.auth.GoogleAccountSyncManager
import com.iv300.converter.auth.GoogleSyncResult
import com.iv300.converter.data.AppPreferencesRepository
import com.iv300.converter.service.ConversionSessionStore
import com.iv300.converter.ui.FluidTouchPhysics
import kotlinx.coroutines.launch

/**
 * First-launch Welcome & Onboarding experience tracked asynchronously via Jetpack DataStore.
 * Introduces IV300 Converter's core capabilities and offers optional Google Account Sign-In.
 */
class OnboardingActivity : AppCompatActivity() {

    private lateinit var prefsRepo: AppPreferencesRepository
    private lateinit var googleSync: GoogleAccountSyncManager
    private lateinit var sfx: Ps5SfxManager

    override fun onCreate(savedInstanceState: Bundle?) {
        window.setFormat(PixelFormat.RGBA_8888)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_onboarding)

        val density = resources.displayMetrics.density
        val horizPx = (20f * density).toInt()
        val baseTopPx = (24f * density).toInt()
        val baseBottomPx = (24f * density).toInt()
        val scrollView = findViewById<View>(R.id.onboardingScroll)
        ViewCompat.setOnApplyWindowInsetsListener(scrollView) { v, insets ->
            val topInset = insets.getInsets(
                WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout()
            ).top
            val bottomInset = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom
            v.setPadding(horizPx, topInset + baseTopPx, horizPx, bottomInset + baseBottomPx)
            insets
        }
        ViewCompat.requestApplyInsets(scrollView)

        prefsRepo = AppPreferencesRepository(this)
        googleSync = GoogleAccountSyncManager(this, prefsRepo)
        sfx = Ps5SfxManager(this, playStartupOnLoad = false)

        val btnGoogle = findViewById<MaterialButton>(R.id.btnOnboardGoogleSignIn)
        val btnStart = findViewById<MaterialButton>(R.id.btnOnboardGetStarted)
        val tvStatus = findViewById<TextView>(R.id.tvOnboardGoogleStatus)

        FluidTouchPhysics.attach(btnGoogle)
        FluidTouchPhysics.attach(btnStart, liftDp = 2.5f, pressScale = 0.96f)

        lifecycleScope.launch {
            val state = prefsRepo.readSnapshot()
            sfx.setEnabled(state.config.ps5SfxEnabled, playChime = false)
            if (isFinishing || isDestroyed) return@launch
            if (state.googleProfile.isSignedIn && state.googleProfile.accountId != "android-auto-backup") {
                tvStatus.text = "Signed in as ${state.googleProfile.displayName} (${state.googleProfile.email})"
                btnGoogle.text = "Synced · ${state.googleProfile.displayName}"
            } else if (!googleSync.isWebClientIdConfigured()) {
                tvStatus.text = "Android Auto Backup is active. Set IV300_GOOGLE_WEB_CLIENT_ID in local.properties to enable Google Sign-In."
                btnGoogle.text = "Save Local Backup"
            }
        }

        btnGoogle.setOnClickListener {
            sfx.play(Ps5SfxEvent.SELECT)
            btnGoogle.isEnabled = false
            val oauthReady = googleSync.isWebClientIdConfigured()
            btnGoogle.text = if (oauthReady) "Connecting Google Account..." else "Saving Backup..."
            lifecycleScope.launch {
                val cfg = ConversionSessionStore.config.value
                if (!oauthReady) {
                    googleSync.saveLocalBackupSnapshot(cfg)
                    if (isFinishing || isDestroyed) return@launch
                    sfx.play(Ps5SfxEvent.COMPLETE)
                    tvStatus.text = "Local backup snapshot saved for Android Auto Backup"
                    btnGoogle.text = "Backup Snapshot Saved"
                } else {
                    when (val result = googleSync.signInWithGoogle(this@OnboardingActivity, cfg)) {
                        is GoogleSyncResult.Success -> {
                            if (isFinishing || isDestroyed) return@launch
                            sfx.play(Ps5SfxEvent.COMPLETE)
                            tvStatus.text = "Signed in: ${result.profile.displayName} (${result.profile.email})"
                            btnGoogle.text = "Google Account Synced"
                            Toast.makeText(this@OnboardingActivity, result.message, Toast.LENGTH_LONG).show()
                        }
                        is GoogleSyncResult.Cancelled -> {
                            if (isFinishing || isDestroyed) return@launch
                            sfx.play(Ps5SfxEvent.BACK)
                            btnGoogle.text = "Sign in with Google"
                        }
                        is GoogleSyncResult.Error -> {
                            if (isFinishing || isDestroyed) return@launch
                            sfx.play(Ps5SfxEvent.ERROR)
                            btnGoogle.text = "Retry Google Sign-In"
                            Toast.makeText(this@OnboardingActivity, result.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
                if (!isFinishing && !isDestroyed) {
                    btnGoogle.isEnabled = true
                }
            }
        }

        btnStart.setOnClickListener {
            sfx.play(Ps5SfxEvent.START)
            btnStart.isEnabled = false
            lifecycleScope.launch {
                prefsRepo.setOnboardingCompleted(true)
                val isReplay = intent.getBooleanExtra(EXTRA_REPLAY, false)
                if (!isReplay) {
                    startActivity(
                        Intent(this@OnboardingActivity, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        }
                    )
                }
                finish()
            }
        }
    }

    override fun onDestroy() {
        sfx.release()
        super.onDestroy()
    }

    companion object {
        const val EXTRA_REPLAY = "extra_replay_onboarding"
    }
}
