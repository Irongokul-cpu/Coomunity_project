import assert from 'node:assert/strict';
import test from 'node:test';
import type { Db, GridFSBucket } from 'mongodb';
import { classifyApiError } from '../middleware/errorHandler';
import { sanitizeMongoErrorMessage } from '../services/mongoDb';
import {
  MongoAppStore,
  getBootstrappedAdminEmail,
} from '../services/mongoStore';

class InMemoryCollection<T extends Record<string, unknown>> {
  public docs: T[] = [];

  async findOne(filter: Partial<T>): Promise<T | null> {
    const entries = Object.entries(filter);
    return (
      this.docs.find((doc) =>
        entries.every(([k, v]) => doc[k] === v)
      ) ?? null
    );
  }

  async updateOne(
    filter: Partial<T>,
    update: { $set?: Partial<T>; $setOnInsert?: Partial<T> },
    options?: { upsert?: boolean }
  ): Promise<{ matchedCount: number; upsertedCount: number }> {
    const idx = this.docs.findIndex((doc) =>
      Object.entries(filter).every(([k, v]) => doc[k] === v)
    );
    if (idx >= 0) {
      this.docs[idx] = {
        ...this.docs[idx],
        ...(update.$set ?? {}),
      };
      return { matchedCount: 1, upsertedCount: 0 };
    }
    if (options?.upsert) {
      const inserted = {
        ...filter,
        ...(update.$setOnInsert ?? {}),
        ...(update.$set ?? {}),
      } as T;
      this.docs.push(inserted);
      return { matchedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, upsertedCount: 0 };
  }
}

function createMockDb(): {
  db: Db;
  collections: Record<string, InMemoryCollection<Record<string, unknown>>>;
} {
  const collections: Record<
    string,
    InMemoryCollection<Record<string, unknown>>
  > = {
    staff_directory: new InMemoryCollection(),
    staff_members: new InMemoryCollection(),
  };

  const db = {
    collection(name: string) {
      if (!collections[name]) {
        collections[name] = new InMemoryCollection();
      }
      return collections[name];
    },
  } as unknown as Db;

  return { db, collections };
}

test('sanitizeMongoErrorMessage redacts MongoDB connection strings and credentials', () => {
  const err = new Error(
    'Failed connecting to mongodb+srv://admin:supersecret@cluster0.mongodb.net/sadaksetu'
  );
  err.name = 'MongoServerSelectionError';
  const sanitized = sanitizeMongoErrorMessage(err);
  assert.equal(sanitized.name, 'MongoServerSelectionError');
  assert.equal(sanitized.message.includes('supersecret'), false);
  assert.equal(sanitized.message.includes('[redacted-uri]'), true);
});

test('classifyApiError maps MongoServerSelectionError and TLS alert 80 to HTTP 503', () => {
  const tlsErr = new Error(
    'C0BC01A5877F0000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error:../deps/openssl/openssl/ssl/record/rec_layer_s3.c:918:SSL alert number 80'
  );
  tlsErr.name = 'MongoServerSelectionError';

  const classified = classifyApiError(
    tlsErr,
    'Unable to verify staff authorization.',
    true
  );
  assert.equal(classified.status, 503);
  assert.equal(classified.isDatabaseError, true);
  assert.match(classified.message, /Network Access/i);

  const unconfigured = classifyApiError(
    tlsErr,
    'Unable to verify staff authorization.',
    false
  );
  assert.equal(unconfigured.status, 503);
  assert.match(unconfigured.message, /MONGODB_URI/);
});

test('getBootstrappedAdminEmail defaults safely and strips accidental quotes', () => {
  const prev = process.env.BOOTSTRAPPED_ADMIN_EMAIL;
  try {
    delete process.env.BOOTSTRAPPED_ADMIN_EMAIL;
    assert.equal(getBootstrappedAdminEmail(), 'gokusngh.1234@gmail.com');

    process.env.BOOTSTRAPPED_ADMIN_EMAIL = ' "GokuSngh.1234@gmail.com" ';
    assert.equal(getBootstrappedAdminEmail(), 'gokusngh.1234@gmail.com');
  } finally {
    if (prev === undefined) {
      delete process.env.BOOTSTRAPPED_ADMIN_EMAIL;
    } else {
      process.env.BOOTSTRAPPED_ADMIN_EMAIL = prev;
    }
  }
});

test('authorizeStaffCaller bootstraps admin account and enforces invite-only RBAC', async () => {
  const { db, collections } = createMockDb();
  const store = new MongoAppStore(async () => ({
    db,
    photoBucket: {} as GridFSBucket,
  }));

  // 1. Bootstrap admin succeeds and receives isAdmin: true
  const adminSession = await store.authorizeStaffCaller({
    uid: 'firebase-uid-owner',
    email: 'gokusngh.1234@gmail.com',
    emailVerified: true,
    displayName: 'Goku Singh',
  });

  assert.ok(adminSession);
  assert.equal(adminSession.role, 'staff');
  assert.equal(adminSession.isAdmin, true);
  assert.equal(adminSession.identifier, 'gokusngh.1234@gmail.com');
  assert.equal(collections.staff_members.docs.length, 1);
  assert.equal(collections.staff_directory.docs.length, 1);

  // 2. Uninvited verified citizen is denied (returns null -> HTTP 403)
  const citizenCheck = await store.authorizeStaffCaller({
    uid: 'firebase-uid-citizen',
    email: 'resident@example.in',
    emailVerified: true,
    displayName: 'Resident User',
  });
  assert.equal(citizenCheck, null);

  // 3. Invited active staff member is authorized without admin privilege
  collections.staff_directory.docs.push({
    email: 'engineer@pwd.gov.in',
    displayName: 'PWD Engineer',
    departmentUnit: 'Bengaluru South Road Maintenance Squad',
    isAdmin: false,
    active: true,
    addedByUid: 'firebase-uid-owner',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const invitedStaff = await store.authorizeStaffCaller({
    uid: 'firebase-uid-eng',
    email: 'engineer@pwd.gov.in',
    emailVerified: true,
    displayName: 'Engineer',
  });
  assert.ok(invitedStaff);
  assert.equal(invitedStaff.role, 'staff');
  assert.equal(invitedStaff.isAdmin, false);

  // 4. Suspended staff directory entry is denied immediately
  collections.staff_directory.docs[1].active = false;
  const suspendedCheck = await store.authorizeStaffCaller({
    uid: 'firebase-uid-eng',
    email: 'engineer@pwd.gov.in',
    emailVerified: true,
    displayName: 'Engineer',
  });
  assert.equal(suspendedCheck, null);
});
