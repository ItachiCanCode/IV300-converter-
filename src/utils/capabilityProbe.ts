import { detectDeviceClass, type DeviceClass } from './hardwarePerf';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface NvidiaGpuAnalysis {
  isNvidia: boolean;
  likelySupportsNvenc: boolean;
  gpuFamily: string;
  nvencNote: string;
}

export interface WebCodecsProbeResult {
  supported: boolean;
  hardwareAccelerated: boolean;
  profileLabel: string;
  detail: string;
}

export interface PlatformArchInfo {
  osLabel: string;
  archLabel: string;
  bitness: string;
  deviceClass: DeviceClass;
  isAndroid: boolean;
  isArm64: boolean;
  pageSizeRiskNote: string;
}

export interface ParsedVerificationItem {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export const FFMPEG_16KB_BUILD_SPEC = {
  artifact: 'io.github.jamaismagic.ffmpeg:ffmpeg-kit-main-full-gpl-16kb:6.1.4',
  toolchain: 'Android NDK r27d',
  minSdk: 24,
  targetSdk: 36,
  packaging: 'useLegacyPackaging = false (uncompressed direct mmap)',
  abis: ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'] as const,
  codecs: ['x264', 'x265', 'libass', 'freetype', 'harfbuzz', 'fontconfig', 'zimg', 'dav1d', 'opus', 'vorbis'] as const,
} as const;

export const CLI_COMMANDS = {
  nvencUnix: 'ffmpeg -hide_banner -encoders | grep -E "h264_nvenc|hevc_nvenc"',
  nvencWin: 'ffmpeg -hide_banner -encoders | findstr "h264_nvenc hevc_nvenc"',
  nvidiaSmi: 'nvidia-smi --query-gpu=name,driver_version --format=csv,noheader',
  androidPageSize: 'adb shell getconf PAGE_SIZE',
  elfAlign: 'readelf -lW libffmpegkit.so | grep LOAD',
} as const;

/**
 * Inspects a real WebGL renderer string to determine whether an NVIDIA GPU
 * is present and whether its architecture family generally includes NVENC.
 */
export function parseNvidiaRenderer(rendererRaw: string): NvidiaGpuAnalysis {
  const raw = (rendererRaw || '').trim();
  const r = raw.toLowerCase();

  if (!r || r === 'unknown' || r === 'restricted gpu' || r === 'unavailable') {
    return {
      isNvidia: false,
      likelySupportsNvenc: false,
      gpuFamily: 'Unidentified GPU',
      nvencNote:
        'Browser restricted GPU details. Run the FFmpeg command below on desktop to verify h264_nvenc directly.',
    };
  }

  const isNvidia = /\b(nvidia|geforce|quadro|tesla|rtx\s*[a\d]|gtx\s*\d)\b/.test(r);
  if (!isNvidia) {
    if (r.includes('apple')) {
      return {
        isNvidia: false,
        likelySupportsNvenc: false,
        gpuFamily: 'Apple Silicon / Metal',
        nvencNote: 'NVIDIA NVENC unavailable; macOS builds use VideoToolbox hardware encoding.',
      };
    }
    if (r.includes('intel')) {
      return {
        isNvidia: false,
        likelySupportsNvenc: false,
        gpuFamily: 'Intel Graphics',
        nvencNote: 'NVIDIA NVENC unavailable; desktop falls back to Intel QuickSync (QSV) or CPU x264.',
      };
    }
    if (r.includes('amd') || r.includes('radeon')) {
      return {
        isNvidia: false,
        likelySupportsNvenc: false,
        gpuFamily: 'AMD Radeon',
        nvencNote: 'NVIDIA NVENC unavailable; desktop falls back to AMD AMF / VAAPI or CPU x264.',
      };
    }
    if (r.includes('adreno') || r.includes('mali') || r.includes('immortalis') || r.includes('powervr')) {
      return {
        isNvidia: false,
        likelySupportsNvenc: false,
        gpuFamily: 'Mobile SoC GPU',
        nvencNote: 'NVIDIA NVENC is desktop-only; Android uses MediaCodec or bundled FFmpegKit x264.',
      };
    }
    if (r.includes('swiftshader') || r.includes('llvmpipe') || r.includes('software') || r.includes('basic render')) {
      return {
        isNvidia: false,
        likelySupportsNvenc: false,
        gpuFamily: 'Software Renderer',
        nvencNote: 'No hardware GPU exposed to the browser; CPU x264 encoding is active by default.',
      };
    }
    return {
      isNvidia: false,
      likelySupportsNvenc: false,
      gpuFamily: 'Non-NVIDIA GPU',
      nvencNote: 'No NVIDIA GPU reported by WebGL. Use CPU x264 or verify locally with nvidia-smi.',
    };
  }

  // Known GeForce MX series typically omits the hardware NVENC silicon block
  if (/\bmx\s*[1-5]\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: false,
      gpuFamily: 'NVIDIA GeForce MX',
      nvencNote: 'GeForce MX GPUs generally omit the NVENC hardware block; expect CPU x264 fallback.',
    };
  }

  if (/\brtx\s*50\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: true,
      gpuFamily: 'NVIDIA RTX 50-Series (Blackwell)',
      nvencNote: 'Modern NVENC silicon expected (H.264 High@L4.1 / HEVC / AV1). Confirm driver via CLI.',
    };
  }
  if (/\brtx\s*40\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: true,
      gpuFamily: 'NVIDIA RTX 40-Series (Ada)',
      nvencNote: '8th-gen NVENC expected with fast 1080p H.264 High@L4.1 encoding. Confirm driver via CLI.',
    };
  }
  if (/\brtx\s*30\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: true,
      gpuFamily: 'NVIDIA RTX 30-Series (Ampere)',
      nvencNote: '7th-gen NVENC expected. Verify h264_nvenc is enabled in your local FFmpeg build.',
    };
  }
  if (/\brtx\s*20\d0\b|\bgtx\s*16\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: true,
      gpuFamily: 'NVIDIA Turing (RTX 20 / GTX 16)',
      nvencNote: 'Turing NVENC expected with high-quality H.264 High@L4.1 encoding.',
    };
  }
  if (/\bgtx\s*10\d0\b/.test(r)) {
    return {
      isNvidia: true,
      likelySupportsNvenc: true,
      gpuFamily: 'NVIDIA Pascal (GTX 10)',
      nvencNote: 'Pascal NVENC expected. Requires a recent NVIDIA driver for FFmpeg h264_nvenc.',
    };
  }

  return {
    isNvidia: true,
    likelySupportsNvenc: true,
    gpuFamily: 'NVIDIA GPU',
    nvencNote: 'NVIDIA hardware detected. Confirm active h264_nvenc driver support using the CLI check.',
  };
}

/**
 * Probes the browser WebCodecs VideoEncoder API for H.264 High@L4.1 (avc1.640029)
 * 1080p hardware-accelerated encoding support without modifying any system state.
 */
export async function probeWebCodecsH264Hardware(): Promise<WebCodecsProbeResult> {
  if (typeof window === 'undefined' || typeof window.VideoEncoder?.isConfigSupported !== 'function') {
    return {
      supported: false,
      hardwareAccelerated: false,
      profileLabel: 'avc1.640029 (1080p)',
      detail: 'WebCodecs VideoEncoder API is unavailable in this browser.',
    };
  }

  const baseConfig: VideoEncoderConfig = {
    codec: 'avc1.640029',
    width: 1920,
    height: 1080,
    bitrate: 8_000_000,
    framerate: 30,
  };

  try {
    const hwRes = await window.VideoEncoder.isConfigSupported({
      ...baseConfig,
      hardwareAcceleration: 'prefer-hardware',
    });

    if (hwRes.supported) {
      return {
        supported: true,
        hardwareAccelerated: true,
        profileLabel: 'H.264 High@L4.1 (avc1.640029)',
        detail: 'Browser reports hardware-preferred 1080p H.264 High@L4.1 encoding is supported.',
      };
    }

    const swRes = await window.VideoEncoder.isConfigSupported({
      ...baseConfig,
      hardwareAcceleration: 'prefer-software',
    });

    if (swRes.supported) {
      return {
        supported: true,
        hardwareAccelerated: false,
        profileLabel: 'H.264 High@L4.1 (Software)',
        detail: '1080p H.264 High@L4.1 is supported via software path only; hardware acceleration not reported.',
      };
    }

    return {
      supported: false,
      hardwareAccelerated: false,
      profileLabel: 'avc1.640029 (1080p)',
      detail: 'Browser did not report H.264 High@L4.1 encoder support via WebCodecs.',
    };
  } catch {
    return {
      supported: false,
      hardwareAccelerated: false,
      profileLabel: 'avc1.640029 (1080p)',
      detail: 'WebCodecs probe blocked or unsupported in this environment.',
    };
  }
}

/**
 * Detects host OS and CPU architecture cleanly using Navigator + optional UA Client Hints.
 */
export async function detectRuntimePlatform(): Promise<PlatformArchInfo> {
  const deviceClass = detectDeviceClass();
  if (typeof navigator === 'undefined') {
    return {
      osLabel: 'Unknown OS',
      archLabel: 'Unknown',
      bitness: '',
      deviceClass,
      isAndroid: false,
      isArm64: false,
      pageSizeRiskNote: 'Unable to read runtime platform details.',
    };
  }

  const ua = navigator.userAgent || '';
  const uaLower = ua.toLowerCase();
  const isAndroid = uaLower.includes('android');
  const isWindows = uaLower.includes('windows');
  const isMac = uaLower.includes('mac os x') || uaLower.includes('macintosh');
  const isLinux = !isAndroid && uaLower.includes('linux');

  let osLabel = isAndroid
    ? 'Android'
    : isWindows
    ? 'Windows'
    : isMac
    ? 'macOS'
    : isLinux
    ? 'Linux'
    : 'Unknown OS';

  let archRaw = '';
  let bitness = '';

  const nav = navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{
        architecture?: string;
        bitness?: string;
        platformVersion?: string;
      }>;
    };
  };

  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const entropy = await nav.userAgentData.getHighEntropyValues([
        'architecture',
        'bitness',
        'platformVersion',
      ]);
      archRaw = (entropy.architecture || '').toLowerCase();
      bitness = entropy.bitness || '';
      if (isAndroid && entropy.platformVersion) {
        const major = entropy.platformVersion.split('.')[0];
        if (major) osLabel = `Android ${major}`;
      }
    } catch {
      // High-entropy hints restricted; fall back to UA string below
    }
  }

  if (!archRaw) {
    if (/aarch64|arm64|armv8/.test(uaLower)) {
      archRaw = 'arm';
      bitness = bitness || '64';
    } else if (/armv7|armeabi/.test(uaLower)) {
      archRaw = 'arm';
      bitness = bitness || '32';
    } else if (/x86_64|win64|wow64|amd64/.test(uaLower)) {
      archRaw = 'x86';
      bitness = bitness || '64';
    } else if (/i686|i386|x86/.test(uaLower)) {
      archRaw = 'x86';
      bitness = bitness || '32';
    }
  }

  const isArm64 = archRaw === 'arm' && bitness === '64';
  const archLabel =
    archRaw === 'arm'
      ? bitness === '64'
        ? 'ARM64 (arm64-v8a)'
        : bitness === '32'
        ? 'ARMv7 (armeabi-v7a)'
        : 'ARM'
      : archRaw === 'x86'
      ? bitness === '64'
        ? 'x86_64 (64-bit)'
        : bitness === '32'
        ? 'x86 (32-bit)'
        : 'x86'
      : 'Browser-masked';

  const pageSizeRiskNote = isAndroid
    ? 'Android 15/16+ devices can use 16 KB memory pages. IV300 v2.6.0 ships 16 KB ELF-aligned FFmpegKit libraries uncompressed for direct mmap loading.'
    : isMac && isArm64
    ? 'Apple Silicon uses 16 KB native pages; macOS builds run Python/Qt 6 + Homebrew FFmpeg natively.'
    : 'Desktop x86_64 uses 4 KB host pages. Android v2.6.0 APK remains 16 KB-aligned for Android 15/16+ devices.';

  return {
    osLabel,
    archLabel,
    bitness,
    deviceClass,
    isAndroid,
    isArm64,
    pageSizeRiskNote,
  };
}

/**
 * Deterministically parses pasted terminal output from:
 * - `ffmpeg -hide_banner -encoders`
 * - `nvidia-smi`
 * - `readelf -lW libffmpegkit.so | grep LOAD`
 * - `adb shell getconf PAGE_SIZE`
 */
export function verifyPastedOutput(rawText: string): ParsedVerificationItem[] {
  const text = rawText.trim();
  if (!text) return [];
  const lower = text.toLowerCase();
  const items: ParsedVerificationItem[] = [];

  // 1. FFmpeg NVENC / x264 encoder checks
  const hasH264Nvenc = /\bh264_nvenc\b/i.test(text);
  const hasHevcNvenc = /\bhevc_nvenc\b/i.test(text);
  const hasLibx264 = /\blibx264\b/i.test(text);
  const hasNvidiaSmiGpu = /(nvidia|geforce|rtx|gtx|quadro|tesla)/i.test(text) && /\d{3}\.\d{2}/.test(text);

  if (hasH264Nvenc) {
    items.push({
      id: 'h264_nvenc',
      label: 'h264_nvenc encoder',
      status: 'pass',
      detail: 'Found in pasted output — GPU H.264 High@L4.1 encoding is available.',
    });
  }
  if (hasHevcNvenc) {
    items.push({
      id: 'hevc_nvenc',
      label: 'hevc_nvenc encoder',
      status: 'pass',
      detail: 'Found in pasted output — NVIDIA HEVC hardware encoding is available.',
    });
  }
  if (hasLibx264) {
    items.push({
      id: 'libx264',
      label: 'libx264 software encoder',
      status: 'info',
      detail: 'Software fallback encoder confirmed.',
    });
  }
  if (hasNvidiaSmiGpu) {
    items.push({
      id: 'nvidia_smi',
      label: 'nvidia-smi driver response',
      status: 'pass',
      detail: 'NVIDIA driver and GPU detected in output.',
    });
  }

  // 2. ELF LOAD segment alignment check (`readelf -lW`)
  const alignMatches = [...text.matchAll(/\b0x([0-9a-f]{3,6})\b/gi)];
  const powerMatches = [...lower.matchAll(/2\*\*(\d{1,2})/g)];

  const is16KbAligned =
    alignMatches.some((m) => parseInt(m[1], 16) >= 0x4000 && parseInt(m[1], 16) <= 0x10000) ||
    powerMatches.some((m) => Number(m[1]) >= 14);
  const has4KbOnly =
    !is16KbAligned &&
    (alignMatches.some((m) => parseInt(m[1], 16) === 0x1000) ||
      powerMatches.some((m) => Number(m[1]) === 12));

  if (lower.includes('load') && (is16KbAligned || has4KbOnly)) {
    items.push({
      id: 'elf_align',
      label: 'ELF LOAD segment alignment',
      status: is16KbAligned ? 'pass' : 'fail',
      detail: is16KbAligned
        ? '16 KB+ alignment detected (0x4000 / 2**14 or higher) — Android 15/16 compatible.'
        : 'Only 4 KB alignment detected (0x1000 / 2**12) — incompatible with 16 KB Android devices.',
    });
  }

  // 3. `getconf PAGE_SIZE` check
  const pageSizeMatch = text.match(/\b(4096|16384|65536)\b/);
  if (pageSizeMatch) {
    const val = Number(pageSizeMatch[1]);
    items.push({
      id: 'page_size',
      label: 'Host / Device PAGE_SIZE',
      status: val >= 16384 ? 'pass' : 'info',
      detail:
        val >= 16384
          ? `${val} bytes (${Math.round(val / 1024)} KB) pages — requires 16 KB-aligned native libs (included in v2.6.0).`
          : `${val} bytes (4 KB) pages detected — compatible with both 4 KB and 16 KB-aligned builds.`,
    });
  }

  // Fallback message if nothing recognized
  if (items.length === 0) {
    items.push({
      id: 'unrecognized',
      label: 'No matching tokens found',
      status: 'warn',
      detail: 'Paste output from ffmpeg -encoders, nvidia-smi, getconf PAGE_SIZE, or readelf -lW.',
    });
  }

  return items;
}
