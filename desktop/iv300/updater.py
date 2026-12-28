"""Zero-dependency HTTPS GitHub Releases update checker."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Optional, Tuple

from . import APP_VERSION

GITHUB_RELEASES_API = (
    "https://api.github.com/repos/ItachiCanCode/IV300-converter-/releases/latest"
)
GITHUB_RELEASES_PAGE = (
    "https://github.com/ItachiCanCode/IV300-converter-/releases/latest"
)

_ALLOWED_HOSTS = {
    "github.com",
    "api.github.com",
    "objects.githubusercontent.com",
}


@dataclass
class ReleaseInfo:
    version: str
    release_url: str
    download_url: str
    notes_summary: str


@dataclass
class UpdateResult:
    status: str  # "up_to_date" | "available" | "error"
    message: str = ""
    release: Optional[ReleaseInfo] = None


def is_safe_github_url(url: str) -> bool:
    trimmed = url.strip()
    if not trimmed.startswith("https://"):
        return False
    rest = trimmed[len("https://") :]
    host = rest.split("/", 1)[0].lower()
    return host in _ALLOWED_HOSTS


def parse_semver(raw: str) -> Optional[Tuple[int, int, int]]:
    cleaned = raw.strip().lstrip("vV").split("-", 1)[0].split("+", 1)[0]
    parts = cleaned.split(".")
    if not parts or not parts[0].isdigit():
        return None
    try:
        major = int(parts[0])
        minor = int(parts[1]) if len(parts) > 1 else 0
        patch = int(parts[2]) if len(parts) > 2 else 0
        return (major, minor, patch)
    except ValueError:
        return None


def is_newer_version(current: str, latest: str) -> bool:
    c = parse_semver(current)
    l = parse_semver(latest)
    return bool(c and l and l > c)


def _summarize_notes(body: str) -> str:
    lines = [
        line.strip()
        for line in body.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    return "\n".join(lines[:4])


def check_for_updates_blocking() -> UpdateResult:
    req = urllib.request.Request(
        GITHUB_RELEASES_API,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"IV300-Converter/{APP_VERSION}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return UpdateResult(
            status="error",
            message="Could not reach GitHub Releases (check your internet connection).",
        )

    tag = str(payload.get("tag_name", "")).strip()
    if not tag:
        return UpdateResult(
            status="error",
            message="Latest release tag missing in GitHub response.",
        )

    if not is_newer_version(APP_VERSION, tag):
        return UpdateResult(status="up_to_date", message=f"You are up to date ({tag}).")

    raw_release_url = str(payload.get("html_url", ""))
    release_url = raw_release_url if is_safe_github_url(raw_release_url) else GITHUB_RELEASES_PAGE
    download_url = release_url

    assets = payload.get("assets", [])
    if isinstance(assets, list):
        for needle in ("win-x64-Setup.exe", "win-x64.msi", "win-x64-Standalone.exe"):
            found = None
            for asset in assets:
                name = str(asset.get("name", ""))
                url = str(asset.get("browser_download_url", ""))
                if needle in name and is_safe_github_url(url):
                    found = url
                    break
            if found:
                download_url = found
                break

    notes = _summarize_notes(str(payload.get("body", "")))
    return UpdateResult(
        status="available",
        message=f"Update {tag} is available.",
        release=ReleaseInfo(
            version=tag,
            release_url=release_url,
            download_url=download_url,
            notes_summary=notes,
        ),
    )
