# SadakSetu — Civic Road & Waterlogging Reporting Platform (India)

A connected two-part road safety and civic reporting platform built for Indian municipalities and residents:

1. **Public Resident App (Mobile-First)**: Report potholes, waterlogging, broken manholes, uneven roads, or road obstructions with photo upload, GPS/manual India map pin placement, severity selection, and live status tracking in **My Reports**.
2. **Road Safety Department Dashboard (Desktop & Tablet)**: Searchable, filterable operations queue coordinated with an interactive India map, duplicate-report proximity detection, location-quality warnings, team assignment, status triage, and private internal staff notes.

## Architecture Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`src/App.tsx`, `src/components/public/*`, `src/components/dashboard/*`, `src/components/IndiaInteractiveMap.tsx`).
- **Shared Domain & Validation**: `src/shared/schema.ts` (Zod schemas & TypeScript types), `src/shared/reportLogic.ts` (Haversine duplicate detection, location quality checks, filter/summary logic, internal note redaction), `src/shared/indiaGeography.ts` (Indian city presets & vector boundaries).
- **Backend API**: Express (`server.ts`, `server/store.ts`) serving Vite in development and static assets in production, with separate `/api/public/*` and `/api/staff/*` routes and safe image upload handling (`POST /api/uploads`).
- **Storage**: File-backed JSON store (`data/reports.json` & `data/uploads/`) seeded automatically on first boot with realistic demo reports across Bengaluru, Mumbai, New Delhi, Pune, Chennai, Hyderabad, Kolkata, and Jaipur.

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack server (Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```
3. Run unit tests for shared logic:
   ```bash
   npx --yes tsx --test src/shared/reportLogic.test.ts
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Environment Configuration

Copy `.env.example` to `.env` if you want to customize settings:

- **PORT**: Server port (defaults to `3000`).
- **VITE_GOOGLE_MAPS_API_KEY**: Browser API key for Google Maps Platform (`@vis.gl/react-google-maps` with `AdvancedMarker`, road/satellite map types, and India region bias). When unset or if quota is exceeded, the app falls back to the offline India vector map.
- **STAFF_DEMO_PASSCODE**: Optional server-side passcode required before loading `/api/staff/reports` or updating reports. Leave empty in local development to use the demo role switcher directly.

## Demo Flow

1. **Public App (`?mode=public` or default on mobile screens)**:
   - Tap **Report a road issue** on the Home screen.
   - Capture or upload a photo (or select one of the clearly labeled sample Indian road photos).
   - Grant GPS location or decline/skip to place a pin directly on the India map and add street/landmark details.
   - Choose an issue type and severity, add optional comments, review, and submit to receive a unique reference ID (e.g., `SR-2026-1059`).
   - Open **My Reports** or **Reports Nearby** to track status updates.
2. **Department Dashboard (`?mode=staff` or default on desktop screens)**:
   - Use **Switch to Staff View** in the top bar (labeled as a development-only role switch).
   - Filter by status, severity, issue type, state, city, date range, duplicate alerts, or location quality checks.
   - Click any report in the list or marker on the India map to open the **Report Inspector**.
   - Change the status, assign a maintenance unit, or add a private internal note—public status and team updates appear immediately in the resident's **My Reports** timeline while internal notes stay hidden from public endpoints.
