import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  type CreateReportInput,
  type RoadReport,
  type UpdateStaffReportInput,
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
} from '../src/shared/schema';
import { findDuplicateCandidates } from '../src/shared/reportLogic';
import { SEED_DEMO_REPORTS } from '../src/shared/seedReports';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REPORTS_FILE = path.join(DATA_DIR, 'reports.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export class ReportStore {
  private reports: RoadReport[] = [];

  constructor() {
    this.ensureDirectories();
    this.loadOrSeed();
  }

  private ensureDirectories(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
  }

  private loadOrSeed(): void {
    try {
      if (fs.existsSync(REPORTS_FILE)) {
        const raw = fs.readFileSync(REPORTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.reports = parsed;
          return;
        }
      }
    } catch {
      // Fall back to deterministic seed if local file is unreadable or corrupted
    }
    this.reports = structuredClone(SEED_DEMO_REPORTS);
    this.persist();
  }

  private persist(): void {
    const tmpFile = `${REPORTS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.reports, null, 2), 'utf-8');
    fs.renameSync(tmpFile, REPORTS_FILE);
  }

  public getAllReports(): RoadReport[] {
    return this.reports;
  }

  public getReportById(id: string): RoadReport | undefined {
    return this.reports.find((r) => r.id === id);
  }

  public saveUploadedImage(dataUrl: string): { photoUrl: string } {
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      throw new Error('Invalid image format. Please upload a JPEG, PNG, or WebP photo.');
    }

    const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');

    const maxBytes = 5 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxBytes) {
      throw new Error('Photo must be under 5 MB.');
    }

    const filename = `report-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      throw new Error('Invalid upload path.');
    }

    fs.writeFileSync(targetPath, buffer);
    return { photoUrl: `/api/uploads/${filename}` };
  }

  public resolveUploadFile(filename: string): { filePath: string; contentType: string } | null {
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return null;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolved)) {
      return null;
    }
    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    return { filePath: resolved, contentType };
  }

  public createReport(input: CreateReportInput): {
    report: RoadReport;
    duplicateMatches: ReturnType<typeof findDuplicateCandidates>;
  } {
    const now = new Date().toISOString();
    const nextNum = 1050 + this.reports.length;
    const id = `SR-2026-${nextNum}`;

    const duplicateMatches = findDuplicateCandidates(
      { id, issueType: input.issueType, location: input.location },
      this.reports,
      250
    );
    const duplicateIds = duplicateMatches.map((m) => m.reportId);

    const newReport: RoadReport = {
      id,
      reporterId: input.reporterId,
      reporterLabel: input.reporterLabel,
      photoUrl: input.photoUrl,
      photoCaptureLocation: input.photoCaptureLocation ?? null,
      issueType: input.issueType,
      severity: input.severity,
      publicComments: input.publicComments,
      location: input.location,
      createdAt: now,
      updatedAt: now,
      status: 'submitted',
      assignedTeam: null,
      internalNotes: [],
      activityHistory: [
        {
          id: `act-${Date.now()}-1`,
          timestamp: now,
          actor: input.reporterLabel,
          actorRole: 'reporter',
          action: 'Report submitted',
          detail: `${ISSUE_TYPE_LABELS[input.issueType]} reported via Public Mobile App.`,
          isPublic: true,
        },
        ...(duplicateIds.length > 0
          ? [
              {
                id: `act-${Date.now()}-2`,
                timestamp: now,
                actor: 'System',
                actorRole: 'system' as const,
                action: 'Potential nearby duplicate flagged',
                detail: `Matches location proximity with ${duplicateIds.join(', ')}. Kept separate for staff review.`,
                isPublic: false,
              },
            ]
          : []),
      ],
      duplicateCandidateIds: duplicateIds,
      isDemoSeed: false,
    };

    // Link reciprocal duplicate reference on matching existing reports without auto-merging
    for (const match of duplicateMatches) {
      const existing = this.reports.find((r) => r.id === match.reportId);
      if (existing && !existing.duplicateCandidateIds.includes(id)) {
        existing.duplicateCandidateIds = [...existing.duplicateCandidateIds, id];
      }
    }

    this.reports.unshift(newReport);
    this.persist();
    return { report: newReport, duplicateMatches };
  }

  public updateStaffReport(id: string, input: UpdateStaffReportInput): RoadReport | null {
    const report = this.reports.find((r) => r.id === id);
    if (!report) return null;

    const now = new Date().toISOString();
    const actor = input.staffName || 'Duty Engineer';

    if (input.status && input.status !== report.status) {
      const previous = REPORT_STATUS_LABELS[report.status];
      const next = REPORT_STATUS_LABELS[input.status];
      report.status = input.status;
      report.activityHistory.push({
        id: `act-${Date.now()}-status`,
        timestamp: now,
        actor,
        actorRole: 'staff',
        action: `Status updated to ${next}`,
        detail: `Changed from ${previous} to ${next}.`,
        isPublic: true,
      });
    }

    if (input.assignedTeam !== undefined && input.assignedTeam !== report.assignedTeam) {
      report.assignedTeam = input.assignedTeam || null;
      report.activityHistory.push({
        id: `act-${Date.now()}-team`,
        timestamp: now,
        actor,
        actorRole: 'staff',
        action: report.assignedTeam
          ? `Assigned to ${report.assignedTeam}`
          : 'Team assignment cleared',
        detail: report.assignedTeam
          ? `Dispatched to ${report.assignedTeam}.`
          : 'Returned to unassigned queue.',
        isPublic: true,
      });
    }

    if (input.correctedLocation) {
      report.location = input.correctedLocation;
      report.duplicateCandidateIds = findDuplicateCandidates(
        { id: report.id, issueType: report.issueType, location: report.location },
        this.reports,
        250
      ).map((m) => m.reportId);
      report.activityHistory.push({
        id: `act-${Date.now()}-loc`,
        timestamp: now,
        actor,
        actorRole: 'staff',
        action: 'Location verified by staff',
        detail: `Updated road coordinates/address (${report.location.city || 'India'}).`,
        isPublic: true,
      });
    }

    if (input.newInternalNote && input.newInternalNote.trim().length > 0) {
      report.internalNotes.push({
        id: `note-${Date.now()}`,
        author: actor,
        role: 'Department Staff',
        content: input.newInternalNote.trim(),
        createdAt: now,
      });
      report.activityHistory.push({
        id: `act-${Date.now()}-note`,
        timestamp: now,
        actor,
        actorRole: 'staff',
        action: 'Internal staff note added',
        detail: 'Added internal inspection or coordination note (hidden from public).',
        isPublic: false,
      });
    }

    report.updatedAt = now;
    this.persist();
    return report;
  }
}
