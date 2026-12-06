import React, { useEffect, useMemo } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ExternalLink,
  LocateFixed,
  MapPin,
} from 'lucide-react';
import {
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
  type Severity,
} from '../shared/schema';
import { SeverityBadge, StatusBadge } from './CivicBadges';
import { ReportPhoto } from './ReportPhoto';
import {
  IndiaVectorFallbackMap,
  type IndiaMapProps,
  type MapReportItem,
} from './IndiaVectorFallbackMap';

export type { MapReportItem };

const INDIA_CENTER = { lat: 21.1458, lng: 79.0882 };
const INDIA_DEFAULT_ZOOM = 5;

function getMarkerBadgeStyle(severity: Severity, isResolved: boolean): {
  bg: string;
  symbol: string;
  shapeClass: string;
} {
  if (isResolved) {
    return { bg: '#0F766E', symbol: '✓', shapeClass: 'rounded-full' };
  }
  switch (severity) {
    case 'critical':
      return { bg: '#B91C1C', symbol: '!', shapeClass: 'rounded-md rotate-45' };
    case 'high':
      return { bg: '#C2410C', symbol: '▲', shapeClass: 'rounded-md' };
    case 'moderate':
      return { bg: '#B45309', symbol: '■', shapeClass: 'rounded-sm' };
    default:
      return { bg: '#334155', symbol: '•', shapeClass: 'rounded-full' };
  }
}

function MapCameraController({
  focusCoords,
  selectedReport,
  pickerMode,
  pickedCoords,
}: {
  focusCoords: { lat: number; lng: number } | null;
  selectedReport: MapReportItem | null;
  pickerMode: boolean;
  pickedCoords: { lat: number; lng: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const lat =
      focusCoords?.lat ??
      selectedReport?.location.latitude ??
      (pickerMode ? pickedCoords?.lat : null) ??
      null;
    const lng =
      focusCoords?.lng ??
      selectedReport?.location.longitude ??
      (pickerMode ? pickedCoords?.lng : null) ??
      null;

    if (lat !== null && lng !== null) {
      map.panTo({ lat, lng });
      const currentZoom = map.getZoom() ?? INDIA_DEFAULT_ZOOM;
      if (currentZoom < 12) {
        map.setZoom(selectedReport || pickerMode ? 14 : 11);
      }
    }
  }, [
    map,
    focusCoords?.lat,
    focusCoords?.lng,
    selectedReport?.id,
    selectedReport?.location.latitude,
    selectedReport?.location.longitude,
    pickerMode,
    pickedCoords?.lat,
    pickedCoords?.lng,
  ]);

  return null;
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

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const apiStatus = useApiLoadingStatus();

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
    !apiKey ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  if (useFallback) {
    return <IndiaVectorFallbackMap {...props} />;
  }

  const initialCenter =
    focusCoords ??
    (selectedReport?.location.latitude != null && selectedReport?.location.longitude != null
      ? {
          lat: selectedReport.location.latitude,
          lng: selectedReport.location.longitude,
        }
      : pickedCoords ?? INDIA_CENTER);

  const initialZoom = focusCoords || selectedReport || pickedCoords ? 13 : INDIA_DEFAULT_ZOOM;

  return (
    <div
      data-testid="india-interactive-map"
      className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      {/* Top-left context pills */}
      {!hideOverlayCards && (
        <div className="pointer-events-none absolute top-14 left-3 z-10 flex flex-wrap items-center gap-2 sm:top-3 sm:left-48">
          {missingCoordsCount > 0 && !pickerMode && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-xs font-medium text-amber-900 shadow-xs">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{missingCoordsCount} report(s) lack map coordinates</span>
            </div>
          )}

          {pickerMode && (
            <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/95 px-2.5 py-1.5 text-xs font-medium text-blue-900 shadow-xs">
              <MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
              <span>Tap anywhere on Google Maps to place or move the road issue pin</span>
            </div>
          )}
        </div>
      )}

      {/* Live Google Map */}
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={initialCenter}
        defaultZoom={initialZoom}
        gestureHandling="greedy"
        mapTypeControl={!hideOverlayCards}
        streetViewControl={!hideOverlayCards}
        fullscreenControl={false}
        zoomControl={!hideOverlayCards}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(ev) => {
          if (pickerMode && onPickCoords && ev.detail.latLng) {
            onPickCoords(
              Number(ev.detail.latLng.lat.toFixed(5)),
              Number(ev.detail.latLng.lng.toFixed(5))
            );
          }
        }}
      >
        <MapCameraController
          focusCoords={focusCoords}
          selectedReport={selectedReport}
          pickerMode={pickerMode}
          pickedCoords={pickedCoords}
        />

        {mappableReports.map((report) => {
          const isSelected = report.id === selectedReportId;
          const isResolved = report.status === 'resolved' || report.status === 'closed';
          const badge = getMarkerBadgeStyle(report.severity, isResolved);

          return (
            <AdvancedMarker
              key={report.id}
              position={{
                lat: report.location.latitude!,
                lng: report.location.longitude!,
              }}
              title={`${report.id}: ${ISSUE_TYPE_LABELS[report.issueType]} (${SEVERITY_META[report.severity].label})`}
              zIndex={isSelected ? 50 : SEVERITY_META[report.severity].priorityRank}
              onClick={() => onSelectReport?.(report.id)}
            >
              <button
                type="button"
                aria-label={`${report.id}: ${ISSUE_TYPE_LABELS[report.issueType]}, ${SEVERITY_META[report.severity].label} severity, ${REPORT_STATUS_LABELS[report.status]}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectReport?.(report.id);
                }}
                className={`flex h-7 w-7 items-center justify-center border-2 border-white text-xs font-bold text-white shadow-md transition-transform ${
                  isSelected ? 'scale-125 ring-2 ring-blue-700 ring-offset-1' : 'hover:scale-110'
                } ${badge.shapeClass}`}
                style={{ backgroundColor: badge.bg }}
              >
                <span className={report.severity === 'critical' && !isResolved ? '-rotate-45' : ''}>
                  {badge.symbol}
                </span>
              </button>
            </AdvancedMarker>
          );
        })}

        {pickerMode && pickedCoords && (
          <AdvancedMarker
            position={pickedCoords}
            draggable
            title="Selected road hazard location"
            onDragEnd={(ev) => {
              if (onPickCoords && ev.latLng) {
                onPickCoords(
                  Number(ev.latLng.lat().toFixed(5)),
                  Number(ev.latLng.lng().toFixed(5))
                );
              }
            }}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-700 text-white shadow-lg">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </div>
          </AdvancedMarker>
        )}
      </GoogleMap>

      {/* Accessible Legend (above Google logo at bottom-left) */}
      {!pickerMode && !hideOverlayCards && (
        <div className="absolute bottom-8 left-2.5 z-10 hidden sm:flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] text-slate-700 shadow-xs">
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
