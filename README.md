# SadakSetu — Road Safety Department Operations Dashboard (India)

An operations web dashboard built for Indian road safety and municipal departments to review, locate, prioritize, dispatch, and manage road hazard and waterlogging reports across India:

- **Department Operations Dashboard (`/` & `/dashboard`)**: Searchable, filterable operations queue coordinated with an interactive OpenFreeMap India map, duplicate-report proximity detection, location-quality warnings, department team assignment, status triage, private internal staff notes, and invite-only staff access management.
- **Backend API (`/api/*`)**: Secure Express API backed by MongoDB + GridFS and Firebase Authentication for server-side token verification and RBAC.

## Architecture Overview

- **Authentication (Preserved)**: Firebase Authentication (`firebase/auth` on the browser + `firebase-admin` ID token verification on the Express API). Email/Password, Google Sign-In, and session persistence remain unchanged.
- **Database & File Storage**: **MongoDB** + **GridFS** via the server-side Express API (`server.ts`, `backend/index.ts`, `backend/routes/*`, `backend/middleware/*`, `backend/services/mongoDb.ts`, `backend/services/mongoStore.ts`, `backend/services/imageValidation.ts`, `backend/services/firebaseAdmin.ts`). Browser code never connects to MongoDB.
  - Collections: `road_reports`, `report_activity`, `report_internal_notes`, `citizens`, `staff_directory`, `staff_members`.
  - GridFS bucket: `report_photos` (`report_photos.files` & `report_photos.chunks`) for JPEG, PNG, and WebP road damage photos up to 5 MB, validated by both MIME type and magic bytes.
  - Photos are private and served exclusively via `GET /api/photos/:id` with Firebase ID token verification and report-owner or authorized-staff access checks.
- **Authorization & RBAC**:
  - Every `/api/*` endpoint verifies `Authorization: Bearer <Firebase ID Token>` with Firebase Admin SDK.
  - Department staff access uses an invite-only model (`staff_directory` + bootstrapped owner `gokusngh.1234@gmail.com`). Private internal notes are protected on all public endpoints.
- **Frontend**: React 19, TypeScript, Tailwind CSS v4 under `frontend/apps/staff-dashboard/`, `frontend/shared/`, and `shared/`, using visibility-aware polling (`10s` + focus refresh) for live updates.

## Environment Setup

Copy `.env.example` to `.env` for local development or inject secrets in your hosting platform. **Never** put `MONGODB_URI`, `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_PRIVATE_KEY` in `VITE_*` client environment variables.

### 1. MongoDB Configuration (`MONGODB_URI` & `DB_NAME`)

- **MongoDB Atlas**:
  1. Create a cluster in MongoDB Atlas and add a database user with read/write privileges.
  2. Configure Atlas Network Access (allow your server IP / hosting egress IPs).
  3. Set `MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority"` and `DB_NAME="sadaksetu"`.
- **Local MongoDB**:
  1. Run MongoDB locally (e.g., `mongod --dbpath ./data/db` or Docker `mongo:7`).
  2. Set `MONGODB_URI="mongodb://127.0.0.1:27017"` and `DB_NAME="sadaksetu"`.

On first database operation, the server automatically creates `$jsonSchema` collection validators (`validationLevel: "moderate"`) and indexes for `road_reports`, `report_activity`, `report_internal_notes`, `citizens`, `staff_directory`, `staff_members`, and `report_photos.files`.

### 2. Firebase Admin SDK Configuration (Server Verification)

Configure one of the following server-side credential methods:

1. **Platform Secret JSON (Recommended for production)**: Set `FIREBASE_SERVICE_ACCOUNT_JSON` to your Firebase service account JSON string (or base64-encoded JSON).
2. **Split Platform Secrets**: Set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` (plus optional `FIREBASE_PROJECT_ID`).
3. **Local-Only Service Account File**: Download a service account JSON file locally (keep it out of git) and set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json`.
4. **Local Verification Fallback**: If no service-account key env var is supplied in local development, Firebase Admin initializes with `projectId` (`FIREBASE_PROJECT_ID` or `firebase-applet-config.json`) to verify Firebase ID token signatures via Google's public JWKS certificates.

### 3. OpenFreeMap (No API Key Required)

- Maps are powered by **OpenFreeMap** (`https://tiles.openfreemap.org/styles/liberty`) rendered with **MapLibre GL JS** (`maplibre-gl`) — no API key or billing account required.
- Optional overrides:
  - `VITE_MAP_PROVIDER`: `"openfreemap"` (default) or `"vector"` (offline India SVG fallback).
  - `VITE_OPENFREEMAP_STYLE_URL`: `"liberty"`, `"bright"`, `"positron"`, or a custom MapLibre style URL.

## Running & Testing Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack Express + Vite server on port `3000`:
   ```bash
   npm run dev
   ```
3. Run unit tests:
   ```bash
   npx --yes tsx --test shared/mapConfig.test.ts shared/reportLogic.test.ts shared/authSchema.test.ts backend/tests/mongoValidation.test.ts backend/tests/firebaseAdmin.test.ts backend/tests/staffAuthFlow.test.ts
   ```
4. Type-check & build for production:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

## Migrating Existing Firebase Data (Firestore & Storage -> MongoDB)

If you have existing production records in Firebase Firestore and Firebase Storage from before this migration:

1. **Export Firestore Collections**: Export `citizens`, `staff_directory`, `staff_members`, and `road_reports` (including `activity` and `internalNotes` subcollections) using a one-off Node Admin script.
2. **Download & Import Photos to GridFS**: For each `road_reports` document whose `imageUrl`/`photoUrl` points to Firebase Storage (`https://firebasestorage.googleapis.com/...` or `gs://`), download the binary object, validate MIME/size, stream it into the MongoDB `report_photos` GridFS bucket with `metadata: { ownerUid: doc.citizenId, status: "attached", reportId: doc.id, originalFilename }`, and rewrite `photoUrl` / `imageUrl` to `/api/photos/<gridfsObjectId>`.
3. **Preserve Legacy Fields**: Insert reports into `road_reports` preserving `id`, `citizenId` (`reporterId`), `status` (`Pending` / `In Progress` / `Resolved`), `workflowStatus`, `createdAt`, `updatedAt`, `location`, and move subcollection items into `report_activity` and `report_internal_notes` keyed by `reportId`.
4. **Mobile Clients**: External Android clients using Firebase Auth continue signing in with the same Firebase Auth project and send `Authorization: Bearer <idToken>` to `/api/photos`, `/api/public/reports`, and `/api/photos/:id`.
