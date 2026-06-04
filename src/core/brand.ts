import type { ProjectInfo } from './types.js';

export interface Branding {
  name: string;
  tagline: string;
  /** Short label shown on the social preview, e.g. the main language. */
  label: string;
}

export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Deterministic string hash used to derive stable brand colors. */
export function hashString(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function brandHues(name: string): { primary: number; accent: number } {
  const primary = hashString(name) % 360;
  return { primary, accent: (primary + 45) % 360 };
}

function initials(name: string): string {
  const words = name
    .replace(/^@[^/]+\//, '') // drop npm scope
    .split(/[-_\s/.]+/)
    .filter((word) => word.length > 0);
  const letters = words.slice(0, 2).map((word) => word[0].toUpperCase());
  return letters.join('') || '?';
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export function inferBranding(info: ProjectInfo, overrides?: { name?: string; tagline?: string }): Branding {
  return {
    name: overrides?.name ?? info.name,
    tagline: overrides?.tagline ?? info.description ?? 'An open-source project',
    label: info.languages[0] ?? info.profile,
  };
}

/** Example command to convert the SVG social preview into a GitHub-uploadable PNG. */
export const SOCIAL_PREVIEW_CONVERT_COMMAND =
  'rsvg-convert -w 1280 -h 640 assets/social-preview.svg -o assets/social-preview.png';

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** A simple 256x256 logo: gradient tile with the project initials. */
export function generateLogoSvg(name: string): string {
  const { primary, accent } = brandHues(name);
  const text = escapeXml(initials(name));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="${escapeXml(name)} logo">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${primary}, 70%, 42%)"/>
      <stop offset="1" stop-color="hsl(${accent}, 70%, 52%)"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="56" fill="url(#bg)"/>
  <circle cx="208" cy="48" r="72" fill="hsl(${accent}, 80%, 70%)" opacity="0.25"/>
  <circle cx="40" cy="216" r="56" fill="hsl(${primary}, 80%, 20%)" opacity="0.25"/>
  <text x="128" y="138" text-anchor="middle" dominant-baseline="middle" font-family="${FONT}" font-size="104" font-weight="700" fill="#ffffff">${text}</text>
</svg>
`;
}

/**
 * A GitHub-friendly 1280x640 social preview: project name, tagline and a
 * language pill on a geometric background. No external fonts or assets.
 */
export function generateSocialPreviewSvg(branding: Branding): string {
  const { primary, accent } = brandHues(branding.name);
  const name = escapeXml(truncate(branding.name, 26));
  const tagline = escapeXml(truncate(branding.tagline, 80));
  const label = escapeXml(truncate(branding.label, 24));
  const pillWidth = label.length * 15 + 48;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" viewBox="0 0 1280 640" role="img" aria-label="${name} social preview">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${primary}, 60%, 18%)"/>
      <stop offset="1" stop-color="hsl(${accent}, 55%, 30%)"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="640" fill="url(#bg)"/>
  <circle cx="1120" cy="96" r="220" fill="hsl(${accent}, 70%, 55%)" opacity="0.18"/>
  <circle cx="1216" cy="520" r="160" fill="hsl(${primary}, 70%, 60%)" opacity="0.14"/>
  <circle cx="96" cy="576" r="120" fill="hsl(${accent}, 70%, 65%)" opacity="0.12"/>
  <rect x="100" y="168" width="${pillWidth}" height="48" rx="24" fill="hsl(${accent}, 65%, 50%)" opacity="0.9"/>
  <text x="${100 + pillWidth / 2}" y="193" text-anchor="middle" dominant-baseline="middle" font-family="${FONT}" font-size="24" font-weight="600" fill="#ffffff">${label}</text>
  <text x="100" y="332" font-family="${FONT}" font-size="80" font-weight="800" fill="#ffffff">${name}</text>
  <text x="100" y="404" font-family="${FONT}" font-size="32" fill="#ffffff" opacity="0.85">${tagline}</text>
  <rect x="100" y="452" width="96" height="6" rx="3" fill="hsl(${accent}, 80%, 60%)"/>
</svg>
`;
}
