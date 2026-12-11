import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { ObjectId, type Db, type GridFSBucket } from 'mongodb';
import type {
  AuthenticatedUser,
  StaffMemberSummary,
} from '../../shared/authSchema';
import { findDuplicateCandidates } from '../../shared/reportLogic';
import {
  REPORT_FIELD_LIMITS,
  mapStoredDocToRoadReport,
  truncateBounded,
  workflowStatusToPrimaryStatus,
  type RawStoredReportDoc,
} from '../../shared/reportNormalize';
import {
  ISSUE_TYPE_LABELS,
  REPORT_STATUS_LABELS,
  type ActivityEntry,
  type CreateReportInput,
  type InternalNote,
  type PublicRoadReport,
  type ReportLocation,
  type RoadReport,
  type UpdateStaffReportInput,
} from '../../shared/schema';
import type { VerifiedFirebaseCaller } from './firebaseAdmin';
import {
  extractProtectedPhotoId,
  type ValidatedImageBuffer,
} from './imageValidation';
import { getMongoConnection } from './mongoDb';

export function getBootstrappedAdminEmail(): string {
  let raw = process.env.BOOTSTRAPPED_ADMIN_EMAIL?.trim() || '';
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1).trim();
  }
  return raw.toLowerCase() || 'gokusngh.1234@gmail.com';
}

interface CitizenDoc {
  uid: string;
  email?: string;
  displayName: string;
  city: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StaffDirectoryDoc {
  email: string;
  displayName: string;
  departmentUnit: string;
  isAdmin: boolean;
  active: boolean;
  addedByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StaffMemberDoc {
  uid: string;
  email: string;
  displayName: string;
  departmentUnit: string;
  isAdmin: boolean;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface ReportActivityDoc {
  activityId: string;
  reportId: string;
  actor: string;
  actorUid: string;
  actorRole: 'reporter' | 'staff' | 'system';
  action: string;
  detail: string;
  isPublic: boolean;
  timestamp: Date;
}

interface InternalNoteDoc {
  noteId: string;
  reportId: string;
  author: string;
  authorUid: string;
  role: string;
  content: string;
  createdAt: Date;
}

interface MongoRoadReportDoc extends RawStoredReportDoc {
  reportId: string;
  citizenId: string;
  citizenName: string;
  photoUrl: string;
  photoFileId: string | null;
  issueType: RoadReport['issueType'];
  severity: RoadReport['severity'];
  publicComments: string;
  status: RoadReport['status'];
  primaryStatus: string;
  assignedTeam: string | null;
  updatedBy?: string | null;
  updatedByUid?: string | null;
  createdAt: Date;
  updatedAt: Date;
  isDemoSeed: boolean;
}

function generateReportId(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomInt(1000, 9999);
  const tail = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SR-${year}-${suffix}${tail}`;
}

function generateSubDocId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function mapActivityDoc(doc: ReportActivityDoc): ActivityEntry {
  return {
    id: doc.activityId,
    timestamp: doc.timestamp.toISOString(),
    actor: doc.actor,
    actorRole: doc.actorRole,
    action: doc.action,
    detail: doc.detail,
    isPublic: doc.isPublic,
  };
}

function mapNoteDoc(doc: InternalNoteDoc): InternalNote {
  return {
    id: doc.noteId,
    author: doc.author,
    role: doc.role,
    content: doc.content,
    createdAt: doc.createdAt.toISOString(),
  };
}

function enrichDuplicates(reports: RoadReport[]): RoadReport[] {
  return reports.map((report) => {
    const matches = findDuplicateCandidates(
      {
        id: report.id,
        issueType: report.issueType,
        location: report.location,
      },
      reports
    );
    return {
      ...report,
      duplicateCandidateIds: matches.map((m) => m.reportId),
    };
  });
}

export class HttpStatusError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type MongoConnProvider = () => Promise<{
  db: Db;
  photoBucket: GridFSBucket;
}>;

export class MongoAppStore {
  private readonly getConn: MongoConnProvider;

  constructor(getConn: MongoConnProvider = getMongoConnection) {
    this.getConn = getConn;
  }

  private async conn(): Promise<{ db: Db; photoBucket: GridFSBucket }> {
    const { db, photoBucket } = await this.getConn();
    return { db, photoBucket };
  }

  public async upsertCitizenProfile(
    caller: VerifiedFirebaseCaller,
    overrides?: { displayName?: string; city?: string }
  ): Promise<AuthenticatedUser> {
    const { db } = await this.conn();
    const citizens = db.collection<CitizenDoc>('citizens');
    const now = new Date();
    const displayName = truncateBounded(
      overrides?.displayName || caller.displayName || 'Resident',
      80
    ) || 'Resident';
    const city = truncateBounded(overrides?.city || '', 80);

    const existing = await citizens.findOne({ uid: caller.uid });
    if (!existing) {
      await citizens.updateOne(
        { uid: caller.uid },
        {
          $setOnInsert: {
            uid: caller.uid,
            email: caller.email || '',
            displayName,
            city,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      return {
        id: caller.uid,
        role: 'resident',
        identifier: caller.email || caller.uid,
        displayName,
        city,
      };
    }

    return {
      id: caller.uid,
      role: 'resident',
      identifier: caller.email || existing.email || caller.uid,
      displayName: existing.displayName || displayName,
      city: existing.city || '',
    };
  }

  public async authorizeStaffCaller(
    caller: VerifiedFirebaseCaller
  ): Promise<AuthenticatedUser | null> {
    if (!caller.emailVerified || !caller.email) {
      return null;
    }

    const { db } = await this.conn();
    const staffDirectory = db.collection<StaffDirectoryDoc>('staff_directory');
    const staffMembers = db.collection<StaffMemberDoc>('staff_members');
    const now = new Date();
    const email = caller.email.trim().toLowerCase();
    const isOwner = email === getBootstrappedAdminEmail();

    const [dirEntry, existingMember] = await Promise.all([
      staffDirectory.findOne({ email }),
      staffMembers.findOne({ uid: caller.uid }),
    ]);

    if (!isOwner) {
      if (dirEntry) {
        if (dirEntry.active !== true) {
          return null;
        }
      } else if (!existingMember || existingMember.active !== true) {
        return null;
      }
    }

    const displayName =
      truncateBounded(
        dirEntry?.displayName ||
          existingMember?.displayName ||
          caller.displayName ||
          email.split('@')[0] ||
          'Department Official',
        80
      ) || 'Department Official';

    const departmentUnit =
      truncateBounded(
        dirEntry?.departmentUnit ||
          existingMember?.departmentUnit ||
          'Road Safety Department',
        120
      ) || 'Road Safety Department';

    const isAdmin =
      isOwner ||
      (dirEntry ? Boolean(dirEntry.isAdmin) : Boolean(existingMember?.isAdmin));

    await staffMembers.updateOne(
      { uid: caller.uid },
      {
        $set: {
          email,
          displayName,
          departmentUnit,
          isAdmin,
          active: true,
          updatedAt: now,
        },
        $setOnInsert: {
          uid: caller.uid,
          createdAt: now,
        },
      },
      { upsert: true }
    );

    if (isOwner) {
      await staffDirectory.updateOne(
        { email },
        {
          $setOnInsert: {
            email,
            displayName,
            departmentUnit,
            isAdmin: true,
            active: true,
            addedByUid: caller.uid,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true }
      );
    }

    return {
      id: caller.uid,
      role: 'staff',
      identifier: email,
      displayName,
      departmentUnit,
      isAdmin,
    };
  }

  public async listAuthorizedStaff(): Promise<StaffMemberSummary[]> {
    const { db } = await this.conn();
    const [dirDocs, memberDocs] = await Promise.all([
      db.collection<StaffDirectoryDoc>('staff_directory').find().limit(200).toArray(),
      db.collection<StaffMemberDoc>('staff_members').find().limit(200).toArray(),
    ]);

    const byEmail = new Map<string, StaffMemberSummary>();

    for (const m of memberDocs) {
      const email = m.email.trim().toLowerCase();
      if (!email) continue;
      byEmail.set(email, {
        id: email,
        identifier: email,
        displayName: m.displayName,
        departmentUnit: m.departmentUnit,
        isAdmin: Boolean(m.isAdmin),
        active: m.active !== false,
        createdAt: m.createdAt.toISOString(),
      });
    }

    for (const d of dirDocs) {
      const email = d.email.trim().toLowerCase();
      if (!email) continue;
      byEmail.set(email, {
        id: email,
        identifier: email,
        displayName: d.displayName,
        departmentUnit: d.departmentUnit,
        isAdmin: Boolean(d.isAdmin),
        active: d.active !== false,
        createdAt: d.createdAt.toISOString(),
      });
    }

    return Array.from(byEmail.values()).sort((a, b) =>
      a.identifier.localeCompare(b.identifier)
    );
  }

  public async addAuthorizedStaffEmail(
    adminCaller: AuthenticatedUser,
    input: {
      displayName: string;
      identifier: string;
      departmentUnit: string;
      isAdmin: boolean;
    }
  ): Promise<StaffMemberSummary> {
    const email = input.identifier.trim().toLowerCase();
    if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) {
      throw new HttpStatusError(
        400,
        'Enter a valid official email address (e.g. officer@pwd.gov.in).'
      );
    }

    const displayName = truncateBounded(input.displayName, 80);
    if (displayName.length < 2) {
      throw new HttpStatusError(400, 'Officer full name must be at least 2 characters.');
    }

    const departmentUnit =
      truncateBounded(input.departmentUnit, 120) || 'Road Safety Department';
    const isAdmin =
      email === getBootstrappedAdminEmail() ? true : Boolean(input.isAdmin);
    const now = new Date();

    const { db } = await this.conn();
    const staffDirectory = db.collection<StaffDirectoryDoc>('staff_directory');
    const staffMembers = db.collection<StaffMemberDoc>('staff_members');

    await staffDirectory.updateOne(
      { email },
      {
        $set: {
          displayName,
          departmentUnit,
          isAdmin,
          active: true,
          updatedAt: now,
        },
        $setOnInsert: {
          email,
          addedByUid: adminCaller.id,
          createdAt: now,
        },
      },
      { upsert: true }
    );

    await staffMembers.updateMany(
      { email },
      {
        $set: {
          displayName,
          departmentUnit,
          isAdmin,
          active: true,
          updatedAt: now,
        },
      }
    );

    const saved = await staffDirectory.findOne({ email });
    return {
      id: email,
      identifier: email,
      displayName,
      departmentUnit,
      isAdmin,
      active: true,
      createdAt: (saved?.createdAt ?? now).toISOString(),
    };
  }

  public async updateAuthorizedStaffStatus(
    adminCaller: AuthenticatedUser,
    targetEmailRaw: string,
    patch: { active?: boolean; isAdmin?: boolean }
  ): Promise<StaffMemberSummary> {
    const email = targetEmailRaw.trim().toLowerCase();
    if (!email) {
      throw new HttpStatusError(400, 'Invalid staff email address.');
    }
    if (email === adminCaller.identifier.toLowerCase()) {
      if (patch.active === false) {
        throw new HttpStatusError(
          400,
          'You cannot suspend your own active administrator account.'
        );
      }
      if (patch.isAdmin === false) {
        throw new HttpStatusError(
          400,
          'You cannot remove your own administrator permissions.'
        );
      }
    }
    if (email === getBootstrappedAdminEmail() && (patch.active === false || patch.isAdmin === false)) {
      throw new HttpStatusError(
        400,
        'The bootstrapped department owner account cannot be suspended or demoted.'
      );
    }

    const { db } = await this.conn();
    const staffDirectory = db.collection<StaffDirectoryDoc>('staff_directory');
    const staffMembers = db.collection<StaffMemberDoc>('staff_members');
    const now = new Date();

    const [dirDoc, memberDoc] = await Promise.all([
      staffDirectory.findOne({ email }),
      staffMembers.findOne({ email }),
    ]);

    if (!dirDoc && !memberDoc) {
      throw new HttpStatusError(404, 'Department staff member not found.');
    }

    const updateSet: Record<string, unknown> = { updatedAt: now };
    if (patch.active !== undefined) updateSet.active = patch.active;
    if (patch.isAdmin !== undefined) updateSet.isAdmin = patch.isAdmin;

    if (dirDoc) {
      await staffDirectory.updateOne({ email }, { $set: updateSet });
    }
    await staffMembers.updateMany({ email }, { $set: updateSet });

    const refreshed =
      (await staffDirectory.findOne({ email })) ||
      (await staffMembers.findOne({ email }));
    return {
      id: email,
      identifier: email,
      displayName: refreshed?.displayName || 'Officer',
      departmentUnit: refreshed?.departmentUnit || 'Road Safety Department',
      isAdmin: Boolean(refreshed?.isAdmin),
      active: refreshed?.active !== false,
      createdAt: (refreshed?.createdAt ?? now).toISOString(),
    };
  }

  public async removeAuthorizedStaffMember(
    adminCaller: AuthenticatedUser,
    targetEmailRaw: string
  ): Promise<void> {
    const email = targetEmailRaw.trim().toLowerCase();
    if (!email) {
      throw new HttpStatusError(400, 'Invalid staff email address.');
    }
    if (email === adminCaller.identifier.toLowerCase()) {
      throw new HttpStatusError(
        400,
        'You cannot remove your own active administrator account.'
      );
    }
    if (email === getBootstrappedAdminEmail()) {
      throw new HttpStatusError(
        400,
        'The bootstrapped department owner account cannot be removed.'
      );
    }

    const { db } = await this.conn();
    const [dirRes, memberRes] = await Promise.all([
      db.collection('staff_directory').deleteOne({ email }),
      db.collection('staff_members').deleteMany({ email }),
    ]);

    if (dirRes.deletedCount === 0 && memberRes.deletedCount === 0) {
      throw new HttpStatusError(404, 'Department staff member not found.');
    }
  }

  public async savePhotoToGridFS(
    ownerUid: string,
    image: ValidatedImageBuffer
  ): Promise<{ photoId: string; photoUrl: string }> {
    const { db, photoBucket } = await this.conn();
    const filename = `report-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${image.ext}`;
    const metadata = {
      ownerUid,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
      sha256: image.sha256,
      status: 'pending',
      reportId: null as string | null,
      createdAt: new Date(),
    };

    const fileId = await new Promise<ObjectId>((resolve, reject) => {
      const uploadStream = photoBucket.openUploadStream(filename, {
        metadata,
      });
      const readable = Readable.from(image.buffer);
      readable.on('error', reject);
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => {
        resolve(uploadStream.id as ObjectId);
      });
      readable.pipe(uploadStream);
    });

    // Best-effort cleanup of abandoned unattached pending uploads older than 24h
    void this.cleanupExpiredPendingPhotos(db, photoBucket).catch(() => undefined);

    const photoId = fileId.toHexString();
    return {
      photoId,
      photoUrl: `/api/photos/${photoId}`,
    };
  }

  private async cleanupExpiredPendingPhotos(
    db: Db,
    photoBucket: GridFSBucket
  ): Promise<void> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const expired = await db
      .collection('report_photos.files')
      .find(
        {
          'metadata.status': 'pending',
          uploadDate: { $lt: cutoff },
        },
        { projection: { _id: 1 } }
      )
      .limit(20)
      .toArray();

    for (const doc of expired) {
      await photoBucket.delete(doc._id).catch(() => undefined);
    }
  }

  public async getAuthorizedPhotoStream(
    photoId: string,
    callerUid: string,
    isStaff: boolean
  ): Promise<{
    contentType: string;
    length: number;
    stream: NodeJS.ReadableStream;
  }> {
    if (!ObjectId.isValid(photoId)) {
      throw new HttpStatusError(400, 'Invalid photo identifier.');
    }

    const { db, photoBucket } = await this.conn();
    const objectId = new ObjectId(photoId);
    const fileDoc = await db
      .collection('report_photos.files')
      .findOne({ _id: objectId });

    if (!fileDoc) {
      throw new HttpStatusError(404, 'Photograph not found.');
    }

    const meta = (fileDoc.metadata ?? {}) as {
      ownerUid?: string;
      mimeType?: string;
      reportId?: string | null;
    };

    let authorized = isStaff || meta.ownerUid === callerUid;
    if (!authorized && meta.reportId) {
      const report = await db
        .collection<MongoRoadReportDoc>('road_reports')
        .findOne(
          { reportId: meta.reportId },
          { projection: { citizenId: 1 } }
        );
      if (report?.citizenId === callerUid) {
        authorized = true;
      }
    }

    if (!authorized) {
      throw new HttpStatusError(
        403,
        'You are not authorized to view this road-damage photograph.'
      );
    }

    const contentType =
      meta.mimeType === 'image/png' ||
      meta.mimeType === 'image/webp' ||
      meta.mimeType === 'image/jpeg'
        ? meta.mimeType
        : 'image/jpeg';

    return {
      contentType,
      length: typeof fileDoc.length === 'number' ? fileDoc.length : 0,
      stream: photoBucket.openDownloadStream(objectId),
    };
  }

  public async deletePendingPhoto(
    photoId: string,
    callerUid: string
  ): Promise<void> {
    if (!ObjectId.isValid(photoId)) {
      throw new HttpStatusError(400, 'Invalid photo identifier.');
    }

    const { db, photoBucket } = await this.conn();
    const objectId = new ObjectId(photoId);
    const fileDoc = await db
      .collection('report_photos.files')
      .findOne({ _id: objectId });

    if (!fileDoc) {
      return;
    }

    const meta = (fileDoc.metadata ?? {}) as {
      ownerUid?: string;
      status?: string;
    };

    if (meta.ownerUid !== callerUid) {
      throw new HttpStatusError(
        403,
        'Only the uploader can remove an unsubmitted photograph.'
      );
    }
    if (meta.status === 'attached') {
      throw new HttpStatusError(
        409,
        'Cannot remove a photograph already attached to a submitted report.'
      );
    }

    await photoBucket.delete(objectId);
  }

  public async listCitizenReports(
    citizenUid: string
  ): Promise<PublicRoadReport[]> {
    const { db } = await this.conn();
    const docs = await db
      .collection<MongoRoadReportDoc>('road_reports')
      .find({ citizenId: citizenUid })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();

    const reportIds = docs.map((d) => d.reportId);
    const activityDocs =
      reportIds.length > 0
        ? await db
            .collection<ReportActivityDoc>('report_activity')
            .find({ reportId: { $in: reportIds }, isPublic: true })
            .sort({ timestamp: 1 })
            .toArray()
        : [];

    const activityByReport = new Map<string, ActivityEntry[]>();
    for (const act of activityDocs) {
      const list = activityByReport.get(act.reportId) ?? [];
      list.push(mapActivityDoc(act));
      activityByReport.set(act.reportId, list);
    }

    return docs.map((doc) => {
      const full = mapStoredDocToRoadReport(
        doc.reportId,
        doc,
        [],
        activityByReport.get(doc.reportId)
      );
      const { internalNotes: _omitted, ...publicReport } = full;
      return publicReport;
    });
  }

  public async getPublicReportActivity(
    reportId: string,
    callerUid: string,
    isStaff: boolean
  ): Promise<ActivityEntry[]> {
    if (!REPORT_FIELD_LIMITS.reportIdPattern.test(reportId)) {
      throw new HttpStatusError(400, 'Invalid report ID.');
    }

    const { db } = await this.conn();
    const report = await db
      .collection<MongoRoadReportDoc>('road_reports')
      .findOne({ reportId }, { projection: { citizenId: 1 } });

    if (!report) {
      throw new HttpStatusError(404, 'Report not found.');
    }
    if (!isStaff && report.citizenId !== callerUid) {
      throw new HttpStatusError(
        403,
        'You can only view activity for your own reports.'
      );
    }

    const entries = await db
      .collection<ReportActivityDoc>('report_activity')
      .find({ reportId, isPublic: true })
      .sort({ timestamp: 1 })
      .limit(100)
      .toArray();

    return entries.map(mapActivityDoc);
  }

  public async createCitizenReport(
    caller: VerifiedFirebaseCaller,
    input: CreateReportInput
  ): Promise<{ report: PublicRoadReport; duplicateCount: number }> {
    const photoFileId = extractProtectedPhotoId(input.photoUrl);
    if (!photoFileId || !ObjectId.isValid(photoFileId)) {
      throw new HttpStatusError(
        400,
        'Please upload a valid road-damage photograph before submitting.'
      );
    }

    const { db } = await this.conn();
    const photoObjectId = new ObjectId(photoFileId);
    const photoFile = await db
      .collection('report_photos.files')
      .findOne({ _id: photoObjectId });

    if (!photoFile) {
      throw new HttpStatusError(
        400,
        'Uploaded photograph was not found. Please re-upload your photo.'
      );
    }

    const photoMeta = (photoFile.metadata ?? {}) as {
      ownerUid?: string;
      status?: string;
      reportId?: string | null;
    };
    if (photoMeta.ownerUid !== caller.uid) {
      throw new HttpStatusError(
        403,
        'Photograph ownership check failed. Please upload your own road photo.'
      );
    }
    if (photoMeta.status === 'attached' && photoMeta.reportId) {
      throw new HttpStatusError(
        409,
        'This photograph is already attached to another report. Please upload a new photo.'
      );
    }

    const reportId = generateReportId();
    const now = new Date();
    const citizenName =
      truncateBounded(
        input.reporterLabel || caller.displayName || 'Resident',
        REPORT_FIELD_LIMITS.citizenNameMax
      ) || 'Resident';
    const canonicalPhotoUrl = `/api/photos/${photoFileId}`;

    const normalizedLocation: ReportLocation = {
      latitude: input.location.latitude,
      longitude: input.location.longitude,
      accuracyMeters: input.location.accuracyMeters ?? null,
      address: truncateBounded(
        input.location.address,
        REPORT_FIELD_LIMITS.addressMax
      ),
      landmark: truncateBounded(
        input.location.landmark,
        REPORT_FIELD_LIMITS.landmarkMax
      ),
      city: truncateBounded(input.location.city, REPORT_FIELD_LIMITS.cityMax),
      district: truncateBounded(
        input.location.district,
        REPORT_FIELD_LIMITS.districtMax
      ),
      state: truncateBounded(
        input.location.state,
        REPORT_FIELD_LIMITS.stateMax
      ),
      source: input.location.source,
      confidence: input.location.confidence,
      ...(input.location.locationNote
        ? {
            locationNote: truncateBounded(input.location.locationNote, 240),
          }
        : {}),
    };

    const reportDoc: MongoRoadReportDoc = {
      reportId,
      citizenId: caller.uid,
      citizenName,
      photoUrl: canonicalPhotoUrl,
      photoFileId,
      photoCaptureLocation: input.photoCaptureLocation ?? null,
      issueType: input.issueType,
      severity: input.severity,
      publicComments: truncateBounded(
        input.publicComments,
        REPORT_FIELD_LIMITS.descriptionMax
      ),
      location: normalizedLocation,
      status: 'submitted',
      primaryStatus: workflowStatusToPrimaryStatus('submitted'),
      assignedTeam: null,
      updatedBy: null,
      updatedByUid: null,
      createdAt: now,
      updatedAt: now,
      isDemoSeed: false,
    };

    const activityId = generateSubDocId('act');
    const locationSummary =
      normalizedLocation.address ||
      normalizedLocation.landmark ||
      normalizedLocation.city ||
      'Location recorded';

    const activityDoc: ReportActivityDoc = {
      activityId,
      reportId,
      actor: citizenName,
      actorUid: caller.uid,
      actorRole: 'reporter',
      action: 'Report submitted',
      detail: truncateBounded(
        `${ISSUE_TYPE_LABELS[input.issueType]} reported at ${locationSummary}.`,
        500
      ),
      isPublic: true,
      timestamp: now,
    };

    const reportsCol = db.collection<MongoRoadReportDoc>('road_reports');
    const activityCol = db.collection<ReportActivityDoc>('report_activity');
    const filesCol = db.collection('report_photos.files');

    // Insert report -> activity -> atomically claim photo; rollback cleanly on any failure
    await reportsCol.insertOne(reportDoc);
    try {
      await activityCol.insertOne(activityDoc);
      const claimResult = await filesCol.updateOne(
        {
          _id: photoObjectId,
          'metadata.ownerUid': caller.uid,
          'metadata.status': 'pending',
        },
        {
          $set: {
            'metadata.status': 'attached',
            'metadata.reportId': reportId,
          },
        }
      );
      if (claimResult.matchedCount === 0) {
        throw new HttpStatusError(
          409,
          'Photo could not be linked to report. Please upload the photo again.'
        );
      }
    } catch (err) {
      await reportsCol.deleteOne({ reportId }).catch(() => undefined);
      await activityCol.deleteMany({ reportId }).catch(() => undefined);
      throw err;
    }

    // Compute nearby duplicate count (count only; never leak other citizens' report data)
    let duplicateCount = 0;
    if (
      normalizedLocation.latitude !== null &&
      normalizedLocation.longitude !== null
    ) {
      const candidates = await reportsCol
        .find(
          {
            reportId: { $ne: reportId },
            'location.latitude': { $ne: null },
            'location.longitude': { $ne: null },
          },
          {
            projection: {
              reportId: 1,
              issueType: 1,
              location: 1,
              status: 1,
            },
          }
        )
        .limit(200)
        .toArray();

      const normalizedCandidates = candidates.map((c) =>
        mapStoredDocToRoadReport(c.reportId, c)
      );
      duplicateCount = findDuplicateCandidates(
        {
          id: reportId,
          issueType: input.issueType,
          location: normalizedLocation,
        },
        normalizedCandidates
      ).length;
    }

    const mapped = mapStoredDocToRoadReport(
      reportId,
      reportDoc,
      [],
      [mapActivityDoc(activityDoc)]
    );
    const { internalNotes: _omitted, ...publicReport } = mapped;
    return { report: publicReport, duplicateCount };
  }

  public async listAllStaffReports(): Promise<RoadReport[]> {
    const { db } = await this.conn();
    const docs = await db
      .collection<MongoRoadReportDoc>('road_reports')
      .find()
      .sort({ createdAt: -1 })
      .limit(300)
      .toArray();

    const mapped = docs.map((doc) => mapStoredDocToRoadReport(doc.reportId, doc));
    return enrichDuplicates(mapped);
  }

  public async getStaffReportDetails(reportId: string): Promise<{
    internalNotes: InternalNote[];
    activityHistory: ActivityEntry[];
  }> {
    if (!REPORT_FIELD_LIMITS.reportIdPattern.test(reportId)) {
      throw new HttpStatusError(400, 'Invalid report ID.');
    }

    const { db } = await this.conn();
    const exists = await db
      .collection('road_reports')
      .findOne({ reportId }, { projection: { reportId: 1 } });
    if (!exists) {
      throw new HttpStatusError(404, 'Report not found.');
    }

    const [notes, activities] = await Promise.all([
      db
        .collection<InternalNoteDoc>('report_internal_notes')
        .find({ reportId })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray(),
      db
        .collection<ReportActivityDoc>('report_activity')
        .find({ reportId })
        .sort({ timestamp: 1 })
        .limit(100)
        .toArray(),
    ]);

    return {
      internalNotes: notes.map(mapNoteDoc),
      activityHistory: activities.map(mapActivityDoc),
    };
  }

  public async updateReportAsStaff(
    reportId: string,
    staffUser: AuthenticatedUser,
    patch: UpdateStaffReportInput
  ): Promise<RoadReport> {
    if (!REPORT_FIELD_LIMITS.reportIdPattern.test(reportId)) {
      throw new HttpStatusError(400, 'Invalid report ID.');
    }

    const { db } = await this.conn();
    const reportsCol = db.collection<MongoRoadReportDoc>('road_reports');
    const existingDoc = await reportsCol.findOne({ reportId });
    if (!existingDoc) {
      throw new HttpStatusError(404, 'Report not found.');
    }

    const existingReport = mapStoredDocToRoadReport(reportId, existingDoc);
    const now = new Date();
    const nextStatus = patch.status ?? existingReport.status;
    const nextPrimaryStatus = workflowStatusToPrimaryStatus(nextStatus);
    const nextAssignedTeam =
      patch.assignedTeam !== undefined
        ? patch.assignedTeam
          ? truncateBounded(
              patch.assignedTeam,
              REPORT_FIELD_LIMITS.assignedTeamMax
            )
          : null
        : existingReport.assignedTeam;
    const staffActorName =
      truncateBounded(
        patch.staffName || staffUser.displayName || 'Duty Engineer',
        REPORT_FIELD_LIMITS.actorMax
      ) || 'Duty Engineer';

    const updateFields: Record<string, unknown> = {
      status: nextStatus,
      primaryStatus: nextPrimaryStatus,
      assignedTeam: nextAssignedTeam,
      updatedBy: staffActorName,
      updatedByUid: staffUser.id,
      updatedAt: now,
    };

    if (patch.correctedLocation) {
      updateFields.location = patch.correctedLocation;
    }

    await reportsCol.updateOne({ reportId }, { $set: updateFields });

    const newActivities: ReportActivityDoc[] = [];

    if (patch.status && patch.status !== existingReport.status) {
      newActivities.push({
        activityId: generateSubDocId('act'),
        reportId,
        actor: staffActorName,
        actorUid: staffUser.id,
        actorRole: 'staff',
        action: `Status changed to ${REPORT_STATUS_LABELS[patch.status]}`,
        detail: `Status updated from ${REPORT_STATUS_LABELS[existingReport.status]} to ${REPORT_STATUS_LABELS[patch.status]}.`,
        isPublic: true,
        timestamp: now,
      });
    }

    if (
      patch.assignedTeam !== undefined &&
      nextAssignedTeam !== existingReport.assignedTeam
    ) {
      newActivities.push({
        activityId: generateSubDocId('act'),
        reportId,
        actor: staffActorName,
        actorUid: staffUser.id,
        actorRole: 'staff',
        action: 'Team assignment updated',
        detail: nextAssignedTeam
          ? `Assigned to ${nextAssignedTeam}.`
          : 'Cleared assigned team.',
        isPublic: true,
        timestamp: now,
      });
    }

    if (patch.correctedLocation) {
      newActivities.push({
        activityId: generateSubDocId('act'),
        reportId,
        actor: staffActorName,
        actorUid: staffUser.id,
        actorRole: 'staff',
        action: 'Location verified by staff',
        detail: `Updated road coordinates/address (${patch.correctedLocation.city || 'India'}).`,
        isPublic: true,
        timestamp: now,
      });
    }

    if (patch.newInternalNote?.trim()) {
      const noteContent = truncateBounded(
        patch.newInternalNote,
        REPORT_FIELD_LIMITS.noteContentMax
      );
      await db.collection<InternalNoteDoc>('report_internal_notes').insertOne({
        noteId: generateSubDocId('note'),
        reportId,
        author: staffActorName,
        authorUid: staffUser.id,
        role: 'Road Safety Officer',
        content: noteContent,
        createdAt: now,
      });
      newActivities.push({
        activityId: generateSubDocId('act'),
        reportId,
        actor: staffActorName,
        actorUid: staffUser.id,
        actorRole: 'staff',
        action: 'Internal staff note added',
        detail: 'Added internal inspection note (hidden from public).',
        isPublic: false,
        timestamp: now,
      });
    }

    if (newActivities.length > 0) {
      await db
        .collection<ReportActivityDoc>('report_activity')
        .insertMany(newActivities);
    }

    const [updatedDoc, details] = await Promise.all([
      reportsCol.findOne({ reportId }),
      this.getStaffReportDetails(reportId),
    ]);

    const base = mapStoredDocToRoadReport(
      reportId,
      updatedDoc ?? existingDoc,
      details.internalNotes,
      details.activityHistory
    );
    return {
      ...base,
      duplicateCandidateIds: existingReport.duplicateCandidateIds,
    };
  }

  public async deleteReportAsStaff(
    reportId: string,
    _staffUser: AuthenticatedUser
  ): Promise<{ ok: true; deletedId: string }> {
    if (!REPORT_FIELD_LIMITS.reportIdPattern.test(reportId)) {
      throw new HttpStatusError(400, 'Invalid report ID.');
    }

    const { db, photoBucket } = await this.conn();
    const reportsCol = db.collection<MongoRoadReportDoc>('road_reports');
    const existingDoc = await reportsCol.findOne({ reportId });
    if (!existingDoc) {
      throw new HttpStatusError(404, 'Report not found or already deleted.');
    }

    await reportsCol.deleteOne({ reportId });

    await db
      .collection('report_activity')
      .deleteMany({ reportId })
      .catch(() => undefined);
    await db
      .collection('report_internal_notes')
      .deleteMany({ reportId })
      .catch(() => undefined);

    if (existingDoc.photoFileId && ObjectId.isValid(existingDoc.photoFileId)) {
      await photoBucket
        .delete(new ObjectId(existingDoc.photoFileId))
        .catch(() => undefined);
    } else {
      const attachedPhotos = await db
        .collection('report_photos.files')
        .find({ 'metadata.reportId': reportId })
        .toArray()
        .catch(() => []);
      for (const photo of attachedPhotos) {
        await photoBucket.delete(photo._id).catch(() => undefined);
      }
    }

    return { ok: true, deletedId: reportId };
  }
}

