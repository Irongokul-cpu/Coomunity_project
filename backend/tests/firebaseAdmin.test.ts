import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractBearerTokenFromHeader,
  resolveFirebaseProjectId,
  verifyFirebaseIdTokenAdmin,
} from '../services/firebaseAdmin';

test('extractBearerTokenFromHeader strictly parses Bearer tokens', () => {
  assert.equal(extractBearerTokenFromHeader(undefined), null);
  assert.equal(extractBearerTokenFromHeader(''), null);
  assert.equal(extractBearerTokenFromHeader('Basic abc123'), null);
  assert.equal(extractBearerTokenFromHeader('Bearer '), null);
  assert.equal(extractBearerTokenFromHeader('Bearer header.payload.sig'), 'header.payload.sig');
});

test('resolveFirebaseProjectId reads firebase-applet-config.json when env unset', () => {
  const projectId = resolveFirebaseProjectId();
  assert.equal(typeof projectId, 'string');
  assert.ok(projectId && projectId.length > 0);
});

test('verifyFirebaseIdTokenAdmin rejects empty, malformed, or forged tokens safely', async () => {
  assert.equal(await verifyFirebaseIdTokenAdmin(''), null);
  assert.equal(await verifyFirebaseIdTokenAdmin('not-a-jwt'), null);
  assert.equal(
    await verifyFirebaseIdTokenAdmin('eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.invalidsig'),
    null
  );
});
