import type { SVGProps } from 'react';

/**
 * Iconic Sony PS3 XMB (Cross-Media Bar) Monochrome Vector Icons.
 * Tall sprocketed filmstrip, beamed eighth-note, caption display, optical disc,
 * folder, and miniature XMB satellite settings gear.
 */

export function XmbVideoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <rect x="8" y="5" width="24" height="30" rx="2" stroke="currentColor" strokeWidth="1.9" />
      <line x1="14" y1="5" x2="14" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <line x1="26" y1="5" x2="26" y2="35" stroke="currentColor" strokeWidth="1.5" />
      <line x1="14" y1="20" x2="26" y2="20" stroke="currentColor" strokeWidth="1.6" />
      {/* Sprocket holes */}
      <rect x="10" y="8" width="2.2" height="3" fill="currentColor" />
      <rect x="10" y="14.5" width="2.2" height="3" fill="currentColor" />
      <rect x="10" y="22.5" width="2.2" height="3" fill="currentColor" />
      <rect x="10" y="29" width="2.2" height="3" fill="currentColor" />
      <rect x="27.8" y="8" width="2.2" height="3" fill="currentColor" />
      <rect x="27.8" y="14.5" width="2.2" height="3" fill="currentColor" />
      <rect x="27.8" y="22.5" width="2.2" height="3" fill="currentColor" />
      <rect x="27.8" y="29" width="2.2" height="3" fill="currentColor" />
    </svg>
  );
}

export function XmbAudioIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <ellipse cx="15" cy="29" rx="5.5" ry="4" transform="rotate(-14 15 29)" fill="currentColor" />
      <path
        d="M19.5 28V8.5L31 12.5V17.5L19.5 13.8"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="currentColor"
      />
    </svg>
  );
}

export function XmbSubtitlesIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <rect x="5" y="8" width="30" height="20" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
      <line x1="11" y1="19" x2="29" y2="19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="14" y1="23.5" x2="26" y2="23.5" stroke="currentColor" strokeWidth="2.0" strokeLinecap="round" />
      <line x1="14" y1="32" x2="26" y2="32" stroke="currentColor" strokeWidth="2.0" strokeLinecap="round" />
    </svg>
  );
}

export function XmbOutputIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <circle cx="20" cy="20" r="14" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="20" cy="20" r="4.5" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M11.5 14.5C13 11.5 16 9.6 19.5 9.2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M28.5 25.5C27 28.5 24 30.4 20.5 30.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function XmbFolderIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <path
        d="M6 12C6 10.6 7.1 9.5 8.5 9.5H16.2L19 12.8H31.5C32.9 12.8 34 13.9 34 15.3V28.5C34 29.9 32.9 31 31.5 31H8.5C7.1 31 6 29.9 6 28.5V12Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function XmbOptionSatelliteIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <circle cx="13" cy="13" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 13H15.5M13 10.5V15.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4.2 5.8L7.4 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
