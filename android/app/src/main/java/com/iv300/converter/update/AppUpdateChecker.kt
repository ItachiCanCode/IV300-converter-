package com.iv300.converter.update

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL

data class ReleaseUpdateInfo(
    val versionTag: String,
    val releaseUrl: String,
    val downloadUrl: String,
    val notesSummary: String
)

sealed class AppUpdateResult {
    data class Available(val info: ReleaseUpdateInfo) : AppUpdateResult()
    data class UpToDate(val latestTag: String) : AppUpdateResult()
    data class Error(val message: String) : AppUpdateResult()
}

object AppUpdateChecker {
    const val GITHUB_RELEASES_API =
        "https://api.github.com/repos/ItachiCanCode/IV300-converter-/releases/latest"
    const val GITHUB_RELEASES_PAGE =
        "https://github.com/ItachiCanCode/IV300-converter-/releases/latest"

    fun isSafeGitHubUrl(raw: String): Boolean {
        return try {
            val uri = URI(raw.trim())
            if (!uri.scheme.equals("https", ignoreCase = true)) return false
            val host = uri.host?.lowercase() ?: return false
            host == "github.com" ||
                host == "api.github.com" ||
                host == "objects.githubusercontent.com"
        } catch (_: Throwable) {
            false
        }
    }

    fun parseSemver(raw: String): Triple<Int, Int, Int>? {
        val cleaned = raw.trim()
            .removePrefix("v")
            .removePrefix("V")
            .substringBefore('-')
            .substringBefore('+')
        val parts = cleaned.split('.')
        val major = parts.getOrNull(0)?.toIntOrNull() ?: return null
        val minor = parts.getOrNull(1)?.toIntOrNull() ?: 0
        val patch = parts.getOrNull(2)?.toIntOrNull() ?: 0
        return Triple(major, minor, patch)
    }

    fun isNewerVersion(currentVersion: String, latestTag: String): Boolean {
        val c = parseSemver(currentVersion) ?: return false
        val l = parseSemver(latestTag) ?: return false
        if (l.first != c.first) return l.first > c.first
        if (l.second != c.second) return l.second > c.second
        return l.third > c.third
    }

    private fun summarizeNotes(body: String): String {
        return body.lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("#") }
            .take(5)
            .joinToString("\n")
    }

    suspend fun checkLatestRelease(currentVersion: String): AppUpdateResult =
        withContext(Dispatchers.IO) {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(GITHUB_RELEASES_API)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 6000
                    readTimeout = 6000
                    instanceFollowRedirects = false
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "IV300-Converter-Android/$currentVersion")
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    return@withContext AppUpdateResult.Error("GitHub Releases returned HTTP $code.")
                }
                val payload = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(payload)
                val tag = json.optString("tag_name").trim()
                if (tag.isEmpty()) {
                    return@withContext AppUpdateResult.Error("Release tag missing in GitHub response.")
                }
                if (!isNewerVersion(currentVersion, tag)) {
                    return@withContext AppUpdateResult.UpToDate(tag)
                }

                val htmlUrl = json.optString("html_url").trim()
                    .takeIf { isSafeGitHubUrl(it) } ?: GITHUB_RELEASES_PAGE
                var downloadUrl = htmlUrl
                val assets = json.optJSONArray("assets")
                if (assets != null) {
                    val preferred = listOf("-universal.apk", "-universal-debug.apk", ".apk")
                    outer@ for (needle in preferred) {
                        for (i in 0 until assets.length()) {
                            val asset = assets.optJSONObject(i) ?: continue
                            val name = asset.optString("name")
                            val dl = asset.optString("browser_download_url")
                            if (name.contains(needle, ignoreCase = true) && isSafeGitHubUrl(dl)) {
                                downloadUrl = dl
                                break@outer
                            }
                        }
                    }
                }
                val notes = summarizeNotes(json.optString("body"))
                AppUpdateResult.Available(
                    ReleaseUpdateInfo(
                        versionTag = tag,
                        releaseUrl = htmlUrl,
                        downloadUrl = downloadUrl,
                        notesSummary = notes
                    )
                )
            } catch (_: Throwable) {
                AppUpdateResult.Error("Could not reach GitHub Releases. Check your connection and try again.")
            } finally {
                runCatching { conn?.disconnect() }
            }
        }
}
