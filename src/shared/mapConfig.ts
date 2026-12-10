import type { Severity } from './schema';

export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  bright: 'https://tiles.openfreemap.org/styles/bright',
  positron: 'https://tiles.openfreemap.org/styles/positron',
} as const;

export type OpenFreeMapStylePreset = keyof typeof OPENFREEMAP_STYLES;

export const DEFAULT_OPENFREEMAP_STYLE = OPENFREEMAP_STYLES.liberty;

export const INDIA_MAP_CENTER = { lat: 21.1458, lng: 79.0882 } as const;
export const INDIA_DEFAULT_ZOOM = 4.4;

export function resolveMapProvider(envValue?: string | null): 'openfreemap' | 'vector' {
  const normalized = (envValue || '').trim().toLowerCase();
  if (normalized === 'vector' || normalized === 'offline') {
    return 'vector';
  }
  return 'openfreemap';
}

export function resolveOpenFreeMapStyleUrl(override?: string | null): string {
  const trimmed = (override || '').trim();
  if (!trimmed) {
    return DEFAULT_OPENFREEMAP_STYLE;
  }
  if (trimmed in OPENFREEMAP_STYLES) {
    return OPENFREEMAP_STYLES[trimmed as OpenFreeMapStylePreset];
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return DEFAULT_OPENFREEMAP_STYLE;
}

export function roundCoord5(value: number): number {
  return Number(value.toFixed(5));
}

export function toLngLat(coords: { lat: number; lng: number }): [number, number] {
  return [coords.lng, coords.lat];
}

export function computeTargetCamera(params: {
  focusCoords?: { lat: number; lng: number } | null;
  selectedCoords?: { lat: number; lng: number } | null;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  currentZoom?: number;
}): { center: [number, number]; zoom: number } | null {
  const {
    focusCoords = null,
    selectedCoords = null,
    pickerMode = false,
    pickedCoords = null,
    currentZoom = INDIA_DEFAULT_ZOOM,
  } = params;

  const target =
    focusCoords ??
    selectedCoords ??
    (pickerMode ? pickedCoords : null);

  if (!target || !Number.isFinite(target.lat) || !Number.isFinite(target.lng)) {
    return null;
  }

  const minZoom = selectedCoords || pickerMode ? 14 : 11;
  return {
    center: toLngLat(target),
    zoom: currentZoom < 12 ? minZoom : currentZoom,
  };
}

export function getMarkerBadgeStyle(
  severity: Severity,
  isResolved: boolean
): {
  bg: string;
  symbol: string;
  shapeClass: string;
  rotateInner: boolean;
} {
  if (isResolved) {
    return {
      bg: '#0F766E',
      symbol: '✓',
      shapeClass: 'rounded-full',
      rotateInner: false,
    };
  }
  switch (severity) {
    case 'critical':
      return {
        bg: '#B91C1C',
        symbol: '!',
        shapeClass: 'rounded-md rotate-45',
        rotateInner: true,
      };
    case 'high':
      return {
        bg: '#C2410C',
        symbol: '▲',
        shapeClass: 'rounded-md',
        rotateInner: false,
      };
    case 'moderate':
      return {
        bg: '#B45309',
        symbol: '■',
        shapeClass: 'rounded-sm',
        rotateInner: false,
      };
    default:
      return {
        bg: '#334155',
        symbol: '•',
        shapeClass: 'rounded-full',
        rotateInner: false,
      };
  }
}
