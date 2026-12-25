package com.iv300.converter.auth

import android.app.Activity
import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.iv300.converter.R
import com.iv300.converter.data.AppPreferencesRepository
import com.iv300.converter.model.ConversionConfig
import com.iv300.converter.model.GoogleAccountProfile
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

sealed class GoogleSyncResult {
    data class Success(val profile: GoogleAccountProfile, val message: String) : GoogleSyncResult()
    data class Cancelled(val message: String) : GoogleSyncResult()
    data class Error(val message: String) : GoogleSyncResult()
}

/**
 * Integrates AndroidX Credential Manager + Google Identity (GoogleIdOption) for
 * signing in with a Google Account and backing up / syncing user profile and conversion
 * preferences across sessions (backed by Jetpack DataStore + Android Auto Backup).
 */
class GoogleAccountSyncManager(
    private val context: Context,
    private val repo: AppPreferencesRepository
) {
    private val credentialManager: CredentialManager? by lazy {
        runCatching { CredentialManager.create(context.applicationContext) }.getOrNull()
    }

    fun isWebClientIdConfigured(): Boolean {
        return context.getString(R.string.google_web_client_id).isNotBlank()
    }

    suspend fun saveLocalBackupSnapshot(currentConfig: ConversionConfig): GoogleAccountProfile {
        return repo.saveLocalBackupSnapshot(currentConfig)
    }

    suspend fun restoreLatestBackup(): ConversionConfig? {
        return repo.restoreLatestBackup()
    }

    suspend fun signInWithGoogle(
        activity: Activity,
        currentConfig: ConversionConfig
    ): GoogleSyncResult {
        val webClientId = context.getString(R.string.google_web_client_id).trim()

        if (webClientId.isBlank()) {
            return GoogleSyncResult.Error(
                "Google OAuth Web Client ID (IV300_GOOGLE_WEB_CLIENT_ID) is not configured in local.properties. " +
                    "Settings are still backed up locally via Android Auto Backup."
            )
        }

        return try {
            val googleIdOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .setAutoSelectEnabled(true)
                .build()

            val request = GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()

            val mgr = credentialManager
                ?: return GoogleSyncResult.Error("Google Play Services Credential Manager is unavailable on this device.")
            val response = mgr.getCredential(
                request = request,
                context = activity
            )
            val credential = response.credential
            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
                val now = System.currentTimeMillis()
                val profile = GoogleAccountProfile(
                    isSignedIn = true,
                    displayName = googleCred.displayName ?: googleCred.id,
                    email = googleCred.id,
                    accountId = googleCred.idToken.take(24),
                    lastSyncedEpochMs = now,
                    syncModeLabel = "Google Account Connected"
                )
                repo.saveGoogleProfile(profile, currentConfig)
                GoogleSyncResult.Success(
                    profile = profile,
                    message = "Signed in as ${profile.displayName} · Full preferences backed up"
                )
            } else {
                GoogleSyncResult.Error("Unexpected credential type returned by Google Play Services")
            }
        } catch (_: GetCredentialCancellationException) {
            GoogleSyncResult.Cancelled("Google Sign-In cancelled")
        } catch (_: NoCredentialException) {
            GoogleSyncResult.Error("No Google account found on this device. Add one in Android Settings and try again.")
        } catch (e: GetCredentialException) {
            GoogleSyncResult.Error(e.errorMessage?.toString() ?: e.message ?: "Google Sign-In failed")
        } catch (t: Throwable) {
            GoogleSyncResult.Error(t.message ?: "Unable to complete Google Sign-In")
        }
    }

    suspend fun syncPreferencesNow(
        profile: GoogleAccountProfile,
        config: ConversionConfig
    ): GoogleAccountProfile {
        val updated = profile.copy(
            lastSyncedEpochMs = System.currentTimeMillis(),
            syncModeLabel = if (profile.isSignedIn) {
                "Google Account Connected"
            } else {
                "Android Auto Backup Snapshot Saved"
            }
        )
        repo.saveGoogleProfile(updated, config)
        return updated
    }

    suspend fun signOut() {
        runCatching {
            credentialManager?.clearCredentialState(ClearCredentialStateRequest())
        }
        repo.clearGoogleProfile()
    }

    companion object {
        fun formatSyncTime(epochMs: Long): String {
            if (epochMs <= 0L) return "Never synced"
            val fmt = SimpleDateFormat("MMM d, HH:mm", Locale.US)
            return "Synced ${fmt.format(Date(epochMs))}"
        }
    }
}
