use crate::models::APP_VERSION;
use serde_json::Value;
use std::process::Command;

pub const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/ItachiCanCode/IV300-converter-/releases/latest";
pub const GITHUB_RELEASES_PAGE: &str =
    "https://github.com/ItachiCanCode/IV300-converter-/releases/latest";

#[derive(Debug, Clone)]
pub struct ReleaseInfo {
    pub version: String,
    pub release_url: String,
    pub download_url: String,
    pub notes_summary: String,
}

#[derive(Debug, Clone)]
pub enum UpdateState {
    Idle,
    Checking,
    UpToDate(String),
    Available(ReleaseInfo),
    Error(String),
}

pub fn is_safe_github_url(url: &str) -> bool {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return false;
    }
    let rest = &trimmed["https://".len()..];
    let host = rest.split('/').next().unwrap_or("");
    host.eq_ignore_ascii_case("github.com")
        || host.eq_ignore_ascii_case("api.github.com")
        || host.eq_ignore_ascii_case("objects.githubusercontent.com")
}

pub fn parse_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let cleaned = raw
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("");
    let mut parts = cleaned.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

fn summarize_notes(body: &str) -> String {
    body.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .take(4)
        .collect::<Vec<_>>()
        .join("\n")
}

fn fetch_latest_release_json() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let script = format!(
            "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
             $hdr = @{{ 'User-Agent' = 'IV300-Converter/{}'; 'Accept' = 'application/vnd.github+json' }}; \
             Invoke-RestMethod -Uri '{}' -Headers $hdr -TimeoutSec 8 | ConvertTo-Json -Depth 6",
            APP_VERSION, GITHUB_RELEASES_API
        );
        let out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .output()
            .map_err(|e| format!("Could not run PowerShell update check: {}", e))?;
        if !out.status.success() {
            return Err("Could not reach GitHub Releases (check your internet connection).".to_string());
        }
        String::from_utf8(out.stdout).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = Command::new("curl")
            .args([
                "-fsSL",
                "--max-time",
                "8",
                "-H",
                "Accept: application/vnd.github+json",
                "-A",
                &format!("IV300-Converter/{}", APP_VERSION),
                GITHUB_RELEASES_API,
            ])
            .output()
            .map_err(|e| format!("Could not run curl update check: {}", e))?;
        if !out.status.success() {
            return Err("Could not reach GitHub Releases (check your internet connection).".to_string());
        }
        String::from_utf8(out.stdout).map_err(|e| e.to_string())
    }
}

pub fn check_for_updates_blocking() -> UpdateState {
    let raw = match fetch_latest_release_json() {
        Ok(s) => s,
        Err(err) => return UpdateState::Error(err),
    };
    let json: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return UpdateState::Error("Received invalid update response from GitHub.".to_string()),
    };
    let tag = json
        .get("tag_name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if tag.is_empty() {
        return UpdateState::Error("Latest release tag missing in GitHub response.".to_string());
    }
    if !is_newer_version(APP_VERSION, &tag) {
        return UpdateState::UpToDate(tag);
    }

    let release_url = json
        .get("html_url")
        .and_then(Value::as_str)
        .filter(|u| is_safe_github_url(u))
        .unwrap_or(GITHUB_RELEASES_PAGE)
        .to_string();

    let mut download_url = release_url.clone();
    if let Some(assets) = json.get("assets").and_then(Value::as_array) {
        for needle in ["win-x64-Setup.exe", "win-x64.msi", "win-x64-Standalone.exe"] {
            if let Some(found) = assets.iter().find_map(|a| {
                let name = a.get("name").and_then(Value::as_str)?;
                let url = a.get("browser_download_url").and_then(Value::as_str)?;
                if name.contains(needle) && is_safe_github_url(url) {
                    Some(url.to_string())
                } else {
                    None
                }
            }) {
                download_url = found;
                break;
            }
        }
    }

    let notes_summary = json
        .get("body")
        .and_then(Value::as_str)
        .map(summarize_notes)
        .unwrap_or_default();

    UpdateState::Available(ReleaseInfo {
        version: tag,
        release_url,
        download_url,
        notes_summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("2.4.0", "v2.5.0"));
        assert!(is_newer_version("2.5.0", "2.5.1"));
        assert!(is_newer_version("2.5.0", "v3.0.0"));
        assert!(!is_newer_version("2.5.0", "v2.5.0"));
        assert!(!is_newer_version("2.5.0", "v2.4.9"));
        assert!(!is_newer_version("2.5.0", "invalid"));
    }

    #[test]
    fn url_allowlist_blocks_untrusted_hosts() {
        assert!(is_safe_github_url("https://github.com/ItachiCanCode/IV300-converter-/releases"));
        assert!(!is_safe_github_url("http://github.com/ItachiCanCode/IV300-converter-"));
        assert!(!is_safe_github_url("https://evil.example/IV300.exe"));
    }
}
