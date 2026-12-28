export interface ProbedVideoMetadata {
  width?: number;
  height?: number;
  durationSec?: number;
  sourceLabel: string;
  metadataNote: string;
}

export function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function classifyResolutionLabel(width?: number, height?: number): string {
  if (!width || !height) return 'Local File';
  if (width >= 3800 || height >= 2000) return `4K (${width}×${height})`;
  if (width >= 1900 || height >= 1000) return `1080p (${width}×${height})`;
  if (width >= 1200 || height >= 700) return `720p (${width}×${height})`;
  return `${width}×${height}`;
}

/**
 * Inspects real container metadata (resolution + duration) client-side using an
 * offscreen HTML5 video element with safe object-URL revocation and timeout.
 * Zero files leave the device.
 */
export function probeLocalVideoFile(file: File): Promise<ProbedVideoMetadata> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return Promise.resolve({
      sourceLabel: 'Local File',
      metadataNote: 'Metadata probe unavailable in this environment',
    });
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;

    const finish = (result: ProbedVideoMetadata) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // Ignore browser load reset edge cases
      }
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({
        sourceLabel: 'Local File',
        metadataNote: 'Container not preview-decodable (will convert via FFmpeg)',
      });
    }, 4500);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    video.onloadedmetadata = () => {
      const width = video.videoWidth > 0 ? video.videoWidth : undefined;
      const height = video.videoHeight > 0 ? video.videoHeight : undefined;
      const durationSec =
        Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
      const resLabel = classifyResolutionLabel(width, height);
      const durText = durationSec ? formatMediaDuration(durationSec) : '';
      finish({
        width,
        height,
        durationSec,
        sourceLabel: resLabel,
        metadataNote: durText ? `Probed · ${durText}` : 'Probed locally',
      });
    };

    video.onerror = () => {
      finish({
        sourceLabel: 'Local File',
        metadataNote: 'Browser cannot decode preview metadata (FFmpeg supported)',
      });
    };

    video.src = objectUrl;
  });
}
