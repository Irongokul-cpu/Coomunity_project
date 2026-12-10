import { GridFSBucket, MongoClient, type Db } from 'mongodb';

export interface MongoConnection {
  client: MongoClient;
  db: Db;
  photoBucket: GridFSBucket;
}

const DEFAULT_DB_NAME = 'sadaksetu';

let cachedConnection: Promise<MongoConnection> | null = null;
let initializedDbName: string | null = null;

function stripSurroundingQuotes(value: string | undefined): string | null {
  if (!value) return null;
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed || null;
}

export function getMongoConfig(): { uri: string | null; dbName: string } {
  const uri = stripSurroundingQuotes(process.env.MONGODB_URI);
  const dbName = stripSurroundingQuotes(process.env.DB_NAME) || DEFAULT_DB_NAME;
  return { uri, dbName };
}

export function isMongoConfigured(): boolean {
  return Boolean(getMongoConfig().uri);
}

async function ensureCollectionWithValidator(
  db: Db,
  name: string,
  validator: Record<string, unknown>
): Promise<void> {
  const existing = await db.listCollections({ name }, { nameOnly: true }).toArray();
  if (existing.length === 0) {
    try {
      await db.createCollection(name, {
        validator,
        validationLevel: 'moderate',
        validationAction: 'error',
      });
      return;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? Number((err as { code?: unknown }).code)
          : NaN;
      const codeName =
        typeof err === 'object' && err !== null && 'codeName' in err
          ? String((err as { codeName?: unknown }).codeName)
          : '';
      if (codeName === 'NamespaceExists') {
        // Collection created concurrently
      } else if (code === 13 || codeName === 'Unauthorized') {
        console.warn(
          `Skipping $jsonSchema validator creation on "${name}" due to limited DB privileges; collection will be created on write.`
        );
        return;
      } else {
        throw err;
      }
    }
  }

  // Apply/update validator idempotently on existing collections when permitted
  await db
    .command({
      collMod: name,
      validator,
      validationLevel: 'moderate',
      validationAction: 'error',
    })
    .catch(() => undefined);
}

async function ensureIndexSafe(
  db: Db,
  collectionName: string,
  keys: Record<string, 1 | -1>,
  options?: { unique?: boolean; sparse?: boolean }
): Promise<void> {
  try {
    await db.collection(collectionName).createIndex(keys, options);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? Number((err as { code?: unknown }).code)
        : NaN;
    const codeName =
      typeof err === 'object' && err !== null && 'codeName' in err
        ? String((err as { codeName?: unknown }).codeName)
        : '';
    // Ignore non-fatal index option differences or restricted index privileges
    if (
      code === 85 ||
      code === 86 ||
      code === 13 ||
      codeName === 'IndexOptionsConflict' ||
      codeName === 'IndexKeySpecsConflict' ||
      codeName === 'Unauthorized'
    ) {
      console.warn(
        `Non-fatal index notice on "${collectionName}": ${codeName || code}`
      );
      return;
    }
    throw err;
  }
}

export async function ensureMongoSchemaAndIndexes(db: Db): Promise<void> {
  if (initializedDbName === db.databaseName) {
    return;
  }

  await ensureCollectionWithValidator(db, 'road_reports', {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'reportId',
        'citizenId',
        'photoUrl',
        'issueType',
        'severity',
        'status',
        'createdAt',
        'updatedAt',
      ],
      properties: {
        reportId: { bsonType: 'string', minLength: 3, maxLength: 64 },
        citizenId: { bsonType: 'string', minLength: 1, maxLength: 128 },
        citizenName: { bsonType: 'string', maxLength: 80 },
        photoUrl: { bsonType: 'string', minLength: 1, maxLength: 1024 },
        photoFileId: { bsonType: ['string', 'null'], maxLength: 64 },
        issueType: {
          enum: [
            'pothole',
            'damaged_road',
            'waterlogging',
            'broken_manhole',
            'road_obstruction',
            'other',
          ],
        },
        severity: { enum: ['low', 'moderate', 'high', 'critical'] },
        status: {
          enum: [
            'submitted',
            'under_review',
            'assigned',
            'in_progress',
            'resolved',
            'closed',
          ],
        },
        assignedTeam: { bsonType: ['string', 'null'], maxLength: 120 },
        publicComments: { bsonType: 'string', maxLength: 500 },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  });

  await ensureCollectionWithValidator(db, 'report_activity', {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'activityId',
        'reportId',
        'actor',
        'actorUid',
        'actorRole',
        'action',
        'detail',
        'isPublic',
        'timestamp',
      ],
      properties: {
        activityId: { bsonType: 'string', minLength: 1, maxLength: 64 },
        reportId: { bsonType: 'string', minLength: 3, maxLength: 64 },
        actor: { bsonType: 'string', minLength: 1, maxLength: 80 },
        actorUid: { bsonType: 'string', minLength: 1, maxLength: 128 },
        actorRole: { enum: ['reporter', 'staff', 'system'] },
        action: { bsonType: 'string', minLength: 1, maxLength: 120 },
        detail: { bsonType: 'string', maxLength: 500 },
        isPublic: { bsonType: 'bool' },
        timestamp: { bsonType: 'date' },
      },
    },
  });

  await ensureCollectionWithValidator(db, 'report_internal_notes', {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'noteId',
        'reportId',
        'author',
        'authorUid',
        'role',
        'content',
        'createdAt',
      ],
      properties: {
        noteId: { bsonType: 'string', minLength: 1, maxLength: 64 },
        reportId: { bsonType: 'string', minLength: 3, maxLength: 64 },
        author: { bsonType: 'string', minLength: 1, maxLength: 80 },
        authorUid: { bsonType: 'string', minLength: 1, maxLength: 128 },
        role: { bsonType: 'string', minLength: 1, maxLength: 80 },
        content: { bsonType: 'string', minLength: 1, maxLength: 500 },
        createdAt: { bsonType: 'date' },
      },
    },
  });

  await ensureCollectionWithValidator(db, 'citizens', {
    $jsonSchema: {
      bsonType: 'object',
      required: ['uid', 'displayName', 'createdAt', 'updatedAt'],
      properties: {
        uid: { bsonType: 'string', minLength: 1, maxLength: 128 },
        email: { bsonType: 'string', maxLength: 120 },
        displayName: { bsonType: 'string', minLength: 1, maxLength: 80 },
        city: { bsonType: 'string', maxLength: 80 },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  });

  await ensureCollectionWithValidator(db, 'staff_directory', {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'email',
        'displayName',
        'departmentUnit',
        'isAdmin',
        'active',
        'addedByUid',
        'createdAt',
        'updatedAt',
      ],
      properties: {
        email: { bsonType: 'string', minLength: 3, maxLength: 120 },
        displayName: { bsonType: 'string', minLength: 1, maxLength: 80 },
        departmentUnit: { bsonType: 'string', minLength: 1, maxLength: 120 },
        isAdmin: { bsonType: 'bool' },
        active: { bsonType: 'bool' },
        addedByUid: { bsonType: 'string', minLength: 1, maxLength: 128 },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  });

  await ensureCollectionWithValidator(db, 'staff_members', {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'uid',
        'email',
        'displayName',
        'departmentUnit',
        'isAdmin',
        'active',
        'createdAt',
        'updatedAt',
      ],
      properties: {
        uid: { bsonType: 'string', minLength: 1, maxLength: 128 },
        email: { bsonType: 'string', minLength: 3, maxLength: 120 },
        displayName: { bsonType: 'string', minLength: 1, maxLength: 80 },
        departmentUnit: { bsonType: 'string', minLength: 1, maxLength: 120 },
        isAdmin: { bsonType: 'bool' },
        active: { bsonType: 'bool' },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  });

  await Promise.all([
    ensureIndexSafe(db, 'road_reports', { reportId: 1 }, { unique: true }),
    ensureIndexSafe(db, 'road_reports', { citizenId: 1, createdAt: -1 }),
    ensureIndexSafe(db, 'road_reports', { status: 1, severity: 1, createdAt: -1 }),
    ensureIndexSafe(db, 'road_reports', { createdAt: -1 }),
    ensureIndexSafe(db, 'road_reports', { photoFileId: 1 }, { sparse: true }),

    ensureIndexSafe(db, 'report_activity', { activityId: 1 }, { unique: true }),
    ensureIndexSafe(db, 'report_activity', { reportId: 1, isPublic: 1, timestamp: 1 }),

    ensureIndexSafe(db, 'report_internal_notes', { noteId: 1 }, { unique: true }),
    ensureIndexSafe(db, 'report_internal_notes', { reportId: 1, createdAt: -1 }),

    ensureIndexSafe(db, 'citizens', { uid: 1 }, { unique: true }),
    ensureIndexSafe(db, 'citizens', { email: 1 }),

    ensureIndexSafe(db, 'staff_directory', { email: 1 }, { unique: true }),
    ensureIndexSafe(db, 'staff_directory', { active: 1 }),

    ensureIndexSafe(db, 'staff_members', { uid: 1 }, { unique: true }),
    ensureIndexSafe(db, 'staff_members', { email: 1 }),

    ensureIndexSafe(db, 'report_photos.files', { 'metadata.ownerUid': 1, uploadDate: -1 }),
    ensureIndexSafe(db, 'report_photos.files', { 'metadata.reportId': 1 }),
    ensureIndexSafe(db, 'report_photos.files', { 'metadata.status': 1, uploadDate: 1 }),
  ]);

  initializedDbName = db.databaseName;
}

export async function getMongoConnection(): Promise<MongoConnection> {
  const { uri, dbName } = getMongoConfig();
  if (!uri) {
    throw new Error(
      'MongoDB is not configured on the server. Set MONGODB_URI and DB_NAME in server environment variables.'
    );
  }

  if (!cachedConnection) {
    cachedConnection = (async () => {
      const client = new MongoClient(uri, {
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
      });
      await client.connect();
      const db = client.db(dbName);
      await ensureMongoSchemaAndIndexes(db);
      const photoBucket = new GridFSBucket(db, {
        bucketName: 'report_photos',
      });
      return { client, db, photoBucket };
    })().catch((err) => {
      cachedConnection = null;
      initializedDbName = null;
      throw err;
    });
  }

  return cachedConnection;
}

export function sanitizeMongoErrorMessage(err: unknown): {
  name: string;
  code?: string | number;
  codeName?: string;
  message: string;
} {
  const name = err instanceof Error ? err.name : 'MongoError';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? (err as { code?: string | number }).code
      : undefined;
  const codeName =
    typeof err === 'object' && err !== null && 'codeName' in err
      ? String((err as { codeName?: unknown }).codeName)
      : undefined;
  const raw = err instanceof Error ? err.message : String(err);
  const sanitized = raw
    .replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted-uri]')
    .replace(/[a-zA-Z0-9._%+-]+@[^\s,;]+/g, '[redacted-host]');

  return {
    name,
    ...(code !== undefined ? { code } : {}),
    ...(codeName ? { codeName } : {}),
    message: sanitized,
  };
}

export async function checkMongoHealth(): Promise<{
  ok: boolean;
  configured: boolean;
  error?: ReturnType<typeof sanitizeMongoErrorMessage>;
}> {
  if (!isMongoConfigured()) {
    return { ok: false, configured: false };
  }
  try {
    const { db } = await getMongoConnection();
    await db.command({ ping: 1 });
    return { ok: true, configured: true };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: sanitizeMongoErrorMessage(err),
    };
  }
}

