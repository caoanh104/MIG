/**
 * Regression: an ACTIVE MIG profile edit must never implicitly re-enable an
 * Auth account disabled out-of-band in the shared Firebase project.
 * All identities are synthetic; this file requires demo-mig-rules emulators.
 */
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROJECT = 'demo-mig-rules';
const DB_ID = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156';
if (process.env.GCLOUD_PROJECT !== PROJECT || !process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    !process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_EMULATOR_HUB) {
  throw new Error('Only run with complete Firebase Emulator on demo-mig-rules');
}
const app = initializeApp({ projectId: PROJECT });
const auth = getAuth(app);
const db = getFirestore(app, DB_ID);
const uid = 'qa-auth-manual-disable';
const profileRef = db.collection('erp_users').doc(uid);
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function until(label: string, test: () => Promise<boolean>) {
  for (let i = 0; i < 60; i++) {
    if (await test()) return;
    await pause(400);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function run() {
  await auth.createUser({ uid, email: 'qa-auth-manual-disable@mig.example', emailVerified: true, disabled: false });
  await profileRef.set({
    email: 'qa-auth-manual-disable@mig.example', status: 'ACTIVE', role: 'DEPT_HEAD',
    departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG'
  });
  // Allow the initial create trigger to settle before simulating manual Auth disable.
  await pause(2500);
  await auth.updateUser(uid, { disabled: true });
  assert.equal((await auth.getUser(uid)).disabled, true, 'precondition manual disabled');

  // NEGATIVE: changing an innocuous note must NOT override Auth disable.
  await profileRef.update({ notes: 'synthetic QA note change' });
  await pause(5000);
  assert.equal((await auth.getUser(uid)).disabled, true,
    'ACTIVE metadata update must not re-enable manually disabled Auth user');

  // NEGATIVE: a demotion must strip privilege claims, not silently unlock Auth.
  await profileRef.update({ role: 'STAFF' });
  await pause(5000);
  assert.equal((await auth.getUser(uid)).disabled, true,
    'ACTIVE demotion must not re-enable manually disabled Auth user');

  // POSITIVE: explicit MIG LOCKED -> ACTIVE transition may enable Auth.
  await profileRef.update({ status: 'LOCKED' });
  await until('locked Auth state', async () => (await auth.getUser(uid)).disabled === true &&
    (await auth.getUser(uid)).customClaims?.locked === true);
  await profileRef.update({ status: 'ACTIVE' });
  await until('explicit unlock', async () => (await auth.getUser(uid)).disabled === false &&
    (await auth.getUser(uid)).customClaims?.locked == null);
  console.log('auth-sync-no-implicit-enable.emulator.test.ts: PASS 3 negative/positive gates');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
