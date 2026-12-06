import { z } from 'zod';

export const IssueTypeValues = [
  'pothole',
  'damaged_road',
  'waterlogging',
  'broken_manhole',
  'road_obstruction',
  'other',
] as const;

export type IssueType = (typeof IssueTypeValues)[number];

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  pothole: 'Pothole',
  damaged_road: 'Damaged or uneven road',
  waterlogging: 'Waterlogging',
  broken_manhole: 'Broken or missing manhole',
  road_obstruction: 'Unsafe road obstruction',
  other: 'Other',
};

export const SeverityValues = ['low', 'moderate', 'high', 'critical'] as const;
export type Severity = (typeof SeverityValues)[number];

export const SEVERITY_META: Record<
  Severity,
  { label: string; description: string; shortDesc: string; priorityRank: number }
> = {
  low: {
    label: 'Low',
    description: 'Minor wear or surface defect; traffic can pass safely at normal speed.',
    shortDesc: 'Minor surface wear',
    priorityRank: 1,
  },
  moderate: {
    label: 'Moderate',
    description: 'Noticeable damage or shallow pooling; drivers must slow down or swerve.',
    shortDesc: 'Slows traffic',
    priorityRank: 2,
  },
  high: {
    label: 'High',
    description: 'Deep hazard, heavy waterlogging, or lane blockage risking vehicle damage or falls.',
    shortDesc: 'Risk of damage or falls',
    priorityRank: 3,
  },
  critical: {
    label: 'Critical',
    description: 'Immediate danger to road users (open manhole, collapsed carriageway, severe flooding).',
    shortDesc: 'Immediate danger',
    priorityRank: 4,
  },
};

export const ReportStatusValues = [
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
] as const;

export type ReportStatus = (typeof ReportStatusValues)[number];

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const LocationSourceValues = [
  'device_gps',
  'manually_selected',
  'photo_metadata',
  'address_only',
  'missing',
] as const;

export type LocationSource = (typeof LocationSourceValues)[number];

export const LOCATION_SOURCE_LABELS: Record<LocationSource, string> = {
  device_gps: 'Device GPS',
  manually_selected: 'Map pin selected',
  photo_metadata: 'Photo metadata (unverified)',
  address_only: 'Address / landmark only',
  missing: 'Location missing',
};

export const LocationConfidenceValues = ['high', 'medium', 'low', 'uncertain'] as const;
export type LocationConfidence = (typeof LocationConfidenceValues)[number];

export const ReportLocationSchema = z.object({
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  accuracyMeters: z.number().min(0).nullable().optional().default(null),
  address: z.string().trim().max(240).default(''),
  landmark: z.string().trim().max(160).default(''),
  city: z.string().trim().max(100).default(''),
  district: z.string().trim().max(100).default(''),
  state: z.string().trim().max(100).default(''),
  source: z.enum(LocationSourceValues),
  confidence: z.enum(LocationConfidenceValues),
  locationNote: z.string().trim().max(240).optional(),
});

export type ReportLocation = z.infer<typeof ReportLocationSchema>;

export const InternalNoteSchema = z.object({
  id: z.string(),
  author: z.string().trim().min(1).max(80),
  role: z.string().trim().min(1).max(80),
  content: z.string().trim().min(1).max(500),
  createdAt: z.string(),
});

export type InternalNote = z.infer<typeof InternalNoteSchema>;

export const ActivityEntrySchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  actor: z.string(),
  actorRole: z.enum(['reporter', 'staff', 'system']),
  action: z.string(),
  detail: z.string(),
  isPublic: z.boolean(),
});

export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;

export const PhotoCaptureLocationSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    capturedOutsideApp: z.boolean(),
    confirmedByUser: z.boolean(),
    note: z.string().max(240).optional(),
  })
  .nullable()
  .optional();

export type PhotoCaptureLocation = z.infer<typeof PhotoCaptureLocationSchema>;

export const RoadReportSchema = z.object({
  id: z.string(),
  reporterId: z.string(),
  reporterLabel: z.string(),
  photoUrl: z.string().min(1),
  photoCaptureLocation: PhotoCaptureLocationSchema,
  issueType: z.enum(IssueTypeValues),
  severity: z.enum(SeverityValues),
  publicComments: z.string().max(300),
  location: ReportLocationSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  status: z.enum(ReportStatusValues),
  assignedTeam: z.string().nullable(),
  internalNotes: z.array(InternalNoteSchema),
  activityHistory: z.array(ActivityEntrySchema),
  duplicateCandidateIds: z.array(z.string()),
  isDemoSeed: z.boolean(),
});

export type RoadReport = z.infer<typeof RoadReportSchema>;

export type PublicRoadReport = Omit<RoadReport, 'internalNotes'>;

export const CreateReportInputSchema = z
  .object({
    reporterId: z.string().trim().min(1).max(80),
    reporterLabel: z.string().trim().min(1).max(80).default('Resident (Mobile App)'),
    photoUrl: z.string().trim().min(1, 'Please attach or capture a photo of the road issue.'),
    photoCaptureLocation: PhotoCaptureLocationSchema,
    issueType: z.enum(IssueTypeValues),
    severity: z.enum(SeverityValues),
    publicComments: z
      .string()
      .trim()
      .max(300, 'Comments must be 300 characters or fewer.')
      .default(''),
    location: ReportLocationSchema,
  })
  .superRefine((data, ctx) => {
    const hasCoords =
      data.location.latitude !== null &&
      data.location.longitude !== null &&
      Number.isFinite(data.location.latitude) &&
      Number.isFinite(data.location.longitude);

    const hasAddressOrLandmark =
      data.location.address.trim().length >= 4 || data.location.landmark.trim().length >= 3;

    if (!hasCoords && !hasAddressOrLandmark) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['location'],
        message: 'Confirm a map location or enter an address/landmark before submitting.',
      });
    }

    if (
      data.photoCaptureLocation?.capturedOutsideApp &&
      !data.photoCaptureLocation.confirmedByUser
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['photoCaptureLocation'],
        message:
          'Please confirm whether the issue is at your current location or the photo capture location.',
      });
    }
  });

export type CreateReportInput = z.infer<typeof CreateReportInputSchema>;

export const UpdateStaffReportSchema = z.object({
  status: z.enum(ReportStatusValues).optional(),
  assignedTeam: z.string().trim().max(120).nullable().optional(),
  staffName: z.string().trim().min(1).max(80).default('Duty Engineer'),
  newInternalNote: z.string().trim().min(1).max(500).optional(),
  correctedLocation: ReportLocationSchema.optional(),
});

export type UpdateStaffReportInput = z.infer<typeof UpdateStaffReportSchema>;

export const DEPARTMENT_TEAMS = [
  'BBMP Road Maintenance — East Zone',
  'BMC Storm Water Drains — Western Suburbs',
  'PWD Delhi — South Road Circle',
  'PMC Road Engineering — West Division',
  'GCC Highway & Tree Clearance — Central',
  'HMRL / GHMC Traffic Corridor Unit',
  'KMC Drainage & Sewerage Squad',
  'JDA Urban Road Repair Team',
] as const;
