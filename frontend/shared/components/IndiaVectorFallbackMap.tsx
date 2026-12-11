import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import {
  INDIA_BOUNDS,
  INDIA_MAINLAND_POLYGON,
  INDIA_REGIONAL_DIVIDERS,
  INDIAN_CITIES,
} from '../../../shared/indiaGeography';
import {
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  SEVERITY_META,
  type PublicRoadReport,
  type RoadReport,
  type Severity,
} from '../../../shared/schema';
import { SeverityBadge, StatusBadge } from './CivicBadges';
import { ReportPhoto } from './ReportPhoto';

export type MapReportItem = PublicRoadReport | RoadReport;

export interface IndiaMapProps {
  reports: MapReportItem[];
  selectedReportId?: string | null;
  onSelectReport?: (reportId: string) => void;
  onInspectReport?: (reportId: string) => void;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  focusCoords?: { lat: number; lng: number } | null;
  heightClass?: string;
  emptyMessage?: string;
  onResetFilters?: () => void;
  hideOverlayCards?: boolean;
}

const SVG_W = 800;
const SVG_H = 880;

function projectLngLat(lng: number, lat: number): { x: number; y: number } {
  const padX = 48;
  const padY = 36;
  const usableW = SVG_W - padX * 2;
  const usableH = SVG_H - padY * 2;

  const x =
    padX +
    ((lng - INDIA_BOUNDS.minLng) / (INDIA_BOUNDS.maxLng - INDIA_BOUNDS.minLng)) * usableW;
  const y =
    padY +
    ((INDIA_BOUNDS.maxLat - lat) / (INDIA_BOUNDS.maxLat - INDIA_BOUNDS.minLat)) * usableH;
  return { x, y };
}

function unprojectXY(x: number, y: number): { lng: number; lat: number } {
  const padX = 48;
  const padY = 36;
  const usableW = SVG_W - padX * 2;
  const usableH = SVG_H - padY * 2;

  const lng =
    INDIA_BOUNDS.minLng +
    ((x - padX) / usableW) * (INDIA_BOUNDS.maxLng - INDIA_BOUNDS.minLng);
  const lat =
    INDIA_BOUNDS.maxLat -
    ((y - padY) / usableH) * (INDIA_BOUNDS.maxLat - INDIA_BOUNDS.minLat);
  return {
    lng: Number(Math.max(66, Math.min(99, lng)).toFixed(5)),
    lat: Number(Math.max(5, Math.min(38.5, lat)).toFixed(5)),
  };
}

function getMarkerPalette(severity: Severity, isResolved: boolean): {
  fill: string;
  stroke: string;
  text: string;
} {
  if (isResolved) {
    return { fill: '#0F766E', stroke: '#FFFFFF', text: '#FFFFFF' };
  }
  switch (severity) {
    case 'critical':
      return { fill: '#B91C1C', stroke: '#FFFFFF', text: '#FFFFFF' };
    case 'high':
      return { fill: '#C2410C', stroke: '#FFFFFF', text: '#FFFFFF' };
    case 'moderate':
      return { fill: '#B45309', stroke: '#FFFFFF', text: '#FFFFFF' };
    default:
      return { fill: '#334155', stroke: '#FFFFFF', text: '#FFFFFF' };
  }
}

export function IndiaVectorFallbackMap({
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
}: IndiaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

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

  useEffect(() => {
    const targetLat = focusCoords?.lat ?? selectedReport?.location.latitude ?? null;
    const targetLng = focusCoords?.lng ?? selectedReport?.location.longitude ?? null;
    if (targetLat === null || targetLng === null) return;

    const pt = projectLngLat(targetLng, targetLat);
    const targetZoom = Math.max(zoom, 2.4);
    const nextPanX = (SVG_W / 2 - pt.x) * targetZoom;
    const nextPanY = (SVG_H / 2 - pt.y) * targetZoom;
    setZoom(targetZoom);
    setPan({ x: nextPanX, y: nextPanY });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedReportId, focusCoords?.lat, focusCoords?.lng]);

  const indiaPolygonPoints = useMemo(
    () =>
      INDIA_MAINLAND_POLYGON.map(([lng, lat]) => {
        const { x, y } = projectLngLat(lng, lat);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' '),
    []
  );

  const regionalPaths = useMemo(
    () =>
      INDIA_REGIONAL_DIVIDERS.map((line) =>
        line
          .map(([lng, lat], idx) => {
            const { x, y } = projectLngLat(lng, lat);
            return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      ),
    []
  );

  const handleZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(8, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-marker="true"]')) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragStartRef.current.moved = true;
    }
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const wasMoved = dragStartRef.current?.moved ?? false;
    setIsDragging(false);
    dragStartRef.current = null;

    if (!wasMoved && pickerMode && onPickCoords && containerRef.current) {
      const svg = e.currentTarget;
      const rect = svg.getBoundingClientRect();
      const viewX = ((e.clientX - rect.left) / rect.width) * SVG_W;
      const viewY = ((e.clientY - rect.top) / rect.height) * SVG_H;
      const cx = SVG_W / 2;
      const cy = SVG_H / 2;
      const unpannedX = (viewX - cx - pan.x) / zoom + cx;
      const unpannedY = (viewY - cy - pan.y) / zoom + cy;
      const { lat, lng } = unprojectXY(unpannedX, unpannedY);
      onPickCoords(lat, lng);
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="india-interactive-map"
      className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 select-none ${heightClass}`}
    >
      {!hideOverlayCards && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
          <div className="pointer-events-auto rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs text-slate-700 shadow-xs">
            <span className="font-semibold text-slate-900">India Operations Map</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-600">Offline Vector Fallback</span>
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
              <span>Tap anywhere on the map to place or move the location pin</span>
            </div>
          )}
        </div>
      )}

      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-xs">
        <button
          type="button"
          onClick={() => handleZoom(0.6)}
          aria-label="Zoom in map"
          className="flex h-8 w-8 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(-0.6)}
          aria-label="Zoom out map"
          className="flex h-8 w-8 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset map view to all India"
          className="flex h-8 w-8 items-center justify-center rounded text-slate-700 hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={`h-full w-full ${pickerMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setIsDragging(false);
          dragStartRef.current = null;
        }}
        role="region"
        aria-label="Interactive fallback map of India showing road damage reports"
      >
        <defs>
          <pattern id="india-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E8F0" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width={SVG_W} height={SVG_H} fill="#EEF3F8" />
        <rect width={SVG_W} height={SVG_H} fill="url(#india-grid)" />

        <g
          transform={`translate(${SVG_W / 2 + pan.x}, ${SVG_H / 2 + pan.y}) scale(${zoom}) translate(${-SVG_W / 2}, ${-SVG_H / 2})`}
        >
          <polygon
            points={indiaPolygonPoints}
            fill="#FFFFFF"
            stroke="#94A3B8"
            strokeWidth={1.6 / Math.sqrt(zoom)}
            strokeLinejoin="round"
          />
          {regionalPaths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={1.2 / Math.sqrt(zoom)}
              strokeDasharray="4 4"
            />
          ))}

          {INDIAN_CITIES.map((city) => {
            const { x, y } = projectLngLat(city.lng, city.lat);
            const showExtended =
              zoom >= 1.5 ||
              ['New Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Jaipur'].includes(
                city.city
              );
            if (!showExtended) return null;
            return (
              <g key={city.city} className="pointer-events-none">
                <circle cx={x} cy={y} r={2.5 / Math.sqrt(zoom)} fill="#94A3B8" />
                <text
                  x={x + 12 / Math.sqrt(zoom)}
                  y={y + 3.5 / Math.sqrt(zoom)}
                  fontSize={10.5 / Math.sqrt(zoom)}
                  fill="#475569"
                  stroke="#FFFFFF"
                  strokeWidth={3 / Math.sqrt(zoom)}
                  paintOrder="stroke"
                  fontFamily="Public Sans, sans-serif"
                  fontWeight={600}
                >
                  {city.city}
                </text>
              </g>
            );
          })}

          {mappableReports.map((report) => {
            const { x, y } = projectLngLat(report.location.longitude!, report.location.latitude!);
            const isSelected = report.id === selectedReportId;
            const isResolved = report.status === 'resolved' || report.status === 'closed';
            const palette = getMarkerPalette(report.severity, isResolved);
            const scale = (isSelected ? 1.3 : 1) / Math.sqrt(zoom);

            return (
              <g
                key={report.id}
                data-map-marker="true"
                transform={`translate(${x}, ${y}) scale(${scale})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectReport?.(report.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectReport?.(report.id);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`${report.id}: ${ISSUE_TYPE_LABELS[report.issueType]}, ${SEVERITY_META[report.severity].label} severity, ${REPORT_STATUS_LABELS[report.status]}`}
                className="cursor-pointer focus:outline-none"
              >
                {isSelected && (
                  <circle cx={0} cy={0} r={18} fill="none" stroke="#1D4ED8" strokeWidth={2.5} />
                )}
                {report.severity === 'critical' && !isResolved && (
                  <polygon
                    points="0,-13 11,-5 11,5 0,13 -11,5 -11,-5"
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={2}
                  />
                )}
                {report.severity === 'high' && !isResolved && (
                  <polygon
                    points="0,-13 12,9 -12,9"
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={2}
                  />
                )}
                {report.severity === 'moderate' && !isResolved && (
                  <rect
                    x={-9}
                    y={-9}
                    width={18}
                    height={18}
                    rx={3}
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={2}
                  />
                )}
                {(report.severity === 'low' || isResolved) && (
                  <circle
                    cx={0}
                    cy={0}
                    r={9.5}
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={2}
                  />
                )}
                <text
                  x={0}
                  y={report.severity === 'high' && !isResolved ? 5 : 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill={palette.text}
                >
                  {isResolved
                    ? '✓'
                    : report.severity === 'critical'
                      ? '!'
                      : report.severity === 'high'
                        ? '▲'
                        : report.severity === 'moderate'
                          ? '■'
                          : '•'}
                </text>
              </g>
            );
          })}

          {pickerMode && pickedCoords && (() => {
            const { x, y } = projectLngLat(pickedCoords.lng, pickedCoords.lat);
            const invScale = 1 / Math.sqrt(zoom);
            return (
              <g transform={`translate(${x}, ${y}) scale(${invScale})`} className="pointer-events-none">
                <circle cx={0} cy={0} r={16} fill="#1D4ED8" fillOpacity={0.18} />
                <circle cx={0} cy={0} r={8} fill="#1D4ED8" stroke="#FFFFFF" strokeWidth={2.5} />
              </g>
            );
          })()}
        </g>
      </svg>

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
