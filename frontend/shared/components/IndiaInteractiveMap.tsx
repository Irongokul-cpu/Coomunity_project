import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type MapMouseEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  AlertTriangle,
  ExternalLink,
  LocateFixed,
  MapPin,
} from 'lucide-react';
import {
  computeTargetCamera,
  getMarkerBadgeStyle,
  INDIA_DEFAULT_ZOOM,
  INDIA_MAP_CENTER,
  resolveMapProvider,
  resolveOpenFreeMapStyleUrl,
  roundCoord5,
  toLngLat,
} from '../../../shared/mapConfig';
import {
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
} from '../../../shared/schema';
import { SeverityBadge, StatusBadge } from './CivicBadges';
import { ReportPhoto } from './ReportPhoto';
import {
  IndiaVectorFallbackMap,
  type IndiaMapProps,
  type MapReportItem,
} from './IndiaVectorFallbackMap';

if (typeof window !== 'undefined') {
  setWorkerUrl(maplibreWorkerUrl);
}

export type { MapReportItem };

function isWebGLAvailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function createReportMarkerElement(
  report: MapReportItem,
  isSelected: boolean,
  onSelect: (reportId: string) => void
): HTMLDivElement {
  const isResolved = report.status === 'resolved' || report.status === 'closed';
  const badge = getMarkerBadgeStyle(report.severity, isResolved);

  // Outer wrapper must stay free of CSS transform/rotate/scale classes because MapLibre
  // positions markers via inline style.transform on this element.
  const wrapper = document.createElement('div');
  wrapper.className = 'relative flex h-8 w-8 items-center justify-center';

  const button = document.createElement('button');
  button.type = 'button';
  button.title = `${report.id}: ${ISSUE_TYPE_LABELS[report.issueType]} (${SEVERITY_META[report.severity].label})`;
  button.setAttribute(
    'aria-label',
    `${report.id}: ${ISSUE_TYPE_LABELS[report.issueType]}, ${SEVERITY_META[report.severity].label} severity, ${REPORT_STATUS_LABELS[report.status]}`
  );
  button.className = [
    'flex h-7 w-7 items-center justify-center border-2 border-white text-xs font-bold text-white shadow-md transition-transform cursor-pointer focus:outline-none',
    isSelected
      ? 'scale-125 ring-2 ring-blue-700 ring-offset-1'
      : 'hover:scale-110',
    badge.shapeClass,
  ].join(' ');
  button.style.backgroundColor = badge.bg;

  const span = document.createElement('span');
  span.textContent = badge.symbol;
  if (badge.rotateInner) {
    span.className = '-rotate-45';
  }
  button.appendChild(span);

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect(report.id);
  });

  wrapper.appendChild(button);
  return wrapper;
}

function createPickerPinElement(): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'relative flex h-8 w-8 items-center justify-center';

  const pin = document.createElement('div');
  pin.className =
    'flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-700 text-white shadow-lg cursor-grab active:cursor-grabbing';
  pin.title = 'Selected road hazard location (drag to adjust)';
  pin.setAttribute('aria-label', 'Selected road hazard location pin');
  pin.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>';
  wrapper.appendChild(pin);
  return wrapper;
}

export function IndiaInteractiveMap(props: IndiaMapProps) {
  const {
    reports,
    selectedReportId,
    onSelectReport,
    onInspectReport,
    pickerMode = false,
    pickedCoords = null,
    onPickCoords,
    focusCoords = null,
    heightClass = 'h-[520px]',
    emptyMessage = 'No road reports match the current filters.',
    onResetFilters,
    hideOverlayCards = false,
  } = props;

  const provider = resolveMapProvider(
    import.meta.env.VITE_MAP_PROVIDER as string | undefined
  );
  const styleUrl = resolveOpenFreeMapStyleUrl(
    import.meta.env.VITE_OPENFREEMAP_STYLE_URL as string | undefined
  );

  const [mapLoadFailed, setMapLoadFailed] = useState(false);
  const [webGLSupported] = useState(() => isWebGLAvailable());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const reportMarkersRef = useRef<Map<string, Marker>>(new Map());
  const pickerMarkerRef = useRef<Marker | null>(null);
  const styleLoadedRef = useRef(false);

  const onSelectReportRef = useRef(onSelectReport);
  onSelectReportRef.current = onSelectReport;

  const onPickCoordsRef = useRef(onPickCoords);
  onPickCoordsRef.current = onPickCoords;

  const pickerModeRef = useRef(pickerMode);
  pickerModeRef.current = pickerMode;

  const mappableReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          r.location.latitude !== null &&
          r.location.longitude !== null &&
          Number.isFinite(r.location.latitude) &&
          Number.isFinite(r.location.longitude)
      ),
    [reports]
  );

  const missingCoordsCount = reports.length - mappableReports.length;

  const selectedReport = useMemo(
    () => mappableReports.find((r) => r.id === selectedReportId) ?? null,
    [mappableReports, selectedReportId]
  );

  const useFallback =
    provider === 'vector' || !webGLSupported || mapLoadFailed;

  // Initialize MapLibre + OpenFreeMap instance once
  useEffect(() => {
    if (useFallback || !mapContainerRef.current) return;

    const initialTarget =
      focusCoords ??
      (selectedReport?.location.latitude != null &&
      selectedReport?.location.longitude != null
        ? {
            lat: selectedReport.location.latitude,
            lng: selectedReport.location.longitude,
          }
        : pickedCoords ?? INDIA_MAP_CENTER);

    const initialZoom =
      focusCoords || selectedReport || pickedCoords ? 13 : INDIA_DEFAULT_ZOOM;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: mapContainerRef.current,
        style: styleUrl,
        center: toLngLat(initialTarget),
        zoom: initialZoom,
        attributionControl: false,
      });
    } catch {
      setMapLoadFailed(true);
      return;
    }

    styleLoadedRef.current = false;
    mapInstanceRef.current = map;

    map.addControl(
      new AttributionControl({ compact: true }),
      'bottom-left'
    );

    if (!hideOverlayCards) {
      map.addControl(
        new NavigationControl({ showCompass: true }),
        'top-right'
      );
    }

    map.on('load', () => {
      styleLoadedRef.current = true;
    });

    map.on('styledata', () => {
      styleLoadedRef.current = true;
    });

    map.on('error', () => {
      if (!styleLoadedRef.current) {
        setMapLoadFailed(true);
      }
    });

    map.on('click', (e: MapMouseEvent) => {
      if (pickerModeRef.current && onPickCoordsRef.current) {
        onPickCoordsRef.current(
          roundCoord5(e.lngLat.lat),
          roundCoord5(e.lngLat.lng)
        );
      }
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    if (resizeObserver && mapContainerRef.current) {
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      reportMarkersRef.current.forEach((marker) => marker.remove());
      reportMarkersRef.current.clear();
      pickerMarkerRef.current?.remove();
      pickerMarkerRef.current = null;
      mapInstanceRef.current = null;
      map.remove();
    };
    // Intentionally initialize once per fallback/styleUrl/overlay mode; camera & markers sync separately
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useFallback, styleUrl, hideOverlayCards]);

  // Update canvas cursor for pin picker mode
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    try {
      map.getCanvas().style.cursor = pickerMode ? 'crosshair' : '';
    } catch {
      // Ignore if canvas is not yet mounted
    }
  }, [pickerMode, useFallback]);

  // Sync report markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || useFallback) return;

    reportMarkersRef.current.forEach((marker) => marker.remove());
    reportMarkersRef.current.clear();

    mappableReports.forEach((report) => {
      const isSelected = report.id === selectedReportId;
      const el = createReportMarkerElement(report, isSelected, (id) => {
        onSelectReportRef.current?.(id);
      });

      const marker = new Marker({
        element: el,
        anchor: 'center',
      })
        .setLngLat([report.location.longitude!, report.location.latitude!])
        .addTo(map);

      if (isSelected) {
        marker.getElement().style.zIndex = '50';
      } else {
        marker.getElement().style.zIndex = String(
          SEVERITY_META[report.severity].priorityRank
        );
      }

      reportMarkersRef.current.set(report.id, marker);
    });
  }, [mappableReports, selectedReportId, useFallback]);

  // Sync draggable pin marker in pickerMode
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || useFallback) return;

    if (!pickerMode || !pickedCoords) {
      pickerMarkerRef.current?.remove();
      pickerMarkerRef.current = null;
      return;
    }

    if (!pickerMarkerRef.current) {
      const pinEl = createPickerPinElement();
      const marker = new Marker({
        element: pinEl,
        draggable: true,
        anchor: 'center',
      })
        .setLngLat(toLngLat(pickedCoords))
        .addTo(map);

      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        onPickCoordsRef.current?.(
          roundCoord5(lngLat.lat),
          roundCoord5(lngLat.lng)
        );
      });

      pickerMarkerRef.current = marker;
    } else {
      pickerMarkerRef.current.setLngLat(toLngLat(pickedCoords));
    }
  }, [pickerMode, pickedCoords?.lat, pickedCoords?.lng, useFallback]);

  // Pan/zoom camera when focusCoords, selectedReport, or pickedCoords changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || useFallback) return;

    const selectedCoords =
      selectedReport?.location.latitude != null &&
      selectedReport?.location.longitude != null
        ? {
            lat: selectedReport.location.latitude,
            lng: selectedReport.location.longitude,
          }
        : null;

    const targetCamera = computeTargetCamera({
      focusCoords,
      selectedCoords,
      pickerMode,
      pickedCoords,
      currentZoom: map.getZoom(),
    });

    if (targetCamera) {
      map.easeTo({
        center: targetCamera.center,
        zoom: targetCamera.zoom,
        duration: 400,
      });
    }
  }, [
    useFallback,
    focusCoords?.lat,
    focusCoords?.lng,
    selectedReport?.id,
    selectedReport?.location.latitude,
    selectedReport?.location.longitude,
    pickerMode,
    pickedCoords?.lat,
    pickedCoords?.lng,
  ]);

  if (useFallback) {
    return <IndiaVectorFallbackMap {...props} />;
  }

  return (
    <div
      data-testid="india-interactive-map"
      data-map-provider="openfreemap"
      className={`relative w-full min-h-[180px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      {/* Top-left context badges */}
      {!hideOverlayCards && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 pr-12">
          <div className="pointer-events-auto rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs text-slate-700 shadow-xs">
            <span className="font-semibold text-slate-900">India Operations Map</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-600">OpenFreeMap</span>
          </div>

          {missingCoordsCount > 0 && !pickerMode && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-xs font-medium text-amber-900 shadow-xs">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{missingCoordsCount} report(s) lack map coordinates</span>
            </div>
          )}

          {pickerMode && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/95 px-2.5 py-1.5 text-xs font-medium text-blue-900 shadow-xs">
              <MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Tap anywhere on OpenFreeMap to place or move the road issue pin</span>
            </div>
          )}
        </div>
      )}

      {/* Live OpenFreeMap (MapLibre GL JS) canvas */}
      <div
        ref={mapContainerRef}
        className="h-full w-full"
        role="region"
        aria-label="Interactive OpenFreeMap of India showing road damage reports"
      />

      {/* Accessible Legend (above compact attribution at bottom-left) */}
      {!pickerMode && !hideOverlayCards && (
        <div className="absolute bottom-9 left-2.5 z-10 hidden sm:flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] text-slate-700 shadow-xs">
          <span className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-red-700" aria-hidden="true" />
            Critical (!)
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-orange-700" aria-hidden="true" />
            High (▲)
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-700" aria-hidden="true" />
            Moderate (■)
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-700" aria-hidden="true" />
            Low (•)
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-700" aria-hidden="true" />
            Resolved (✓)
          </span>
        </div>
      )}

      {/* Selected Report Concise Map Preview Card */}
      {selectedReport && !pickerMode && !hideOverlayCards && (
        <div className="absolute right-3 bottom-3 z-20 w-80 max-w-[calc(100%-1.5rem)] rounded-lg border border-slate-200 bg-white p-3 shadow-md">
          <div className="flex gap-3">
            <ReportPhoto
              src={selectedReport.photoUrl}
              alt={`${ISSUE_TYPE_LABELS[selectedReport.issueType]} in ${selectedReport.location.city}`}
              className="h-16 w-20 rounded border border-slate-200 object-cover shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {selectedReport.id}
                </span>
                <SeverityBadge severity={selectedReport.severity} compact />
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                {ISSUE_TYPE_LABELS[selectedReport.issueType]}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {selectedReport.location.address || selectedReport.location.landmark}
                {selectedReport.location.city ? ` · ${selectedReport.location.city}` : ''}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <StatusBadge status={selectedReport.status} />
            {onInspectReport && (
              <button
                type="button"
                onClick={() => onInspectReport(selectedReport.id)}
                className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <span>Open details</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Empty state overlay when filters match 0 reports */}
      {!pickerMode && reports.length === 0 && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-50/85 p-6 text-center">
          <LocateFixed className="h-8 w-8 text-slate-400 mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-900">No reports to display on map</p>
          <p className="mt-1 max-w-xs text-xs text-slate-600">{emptyMessage}</p>
          {onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-3 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
