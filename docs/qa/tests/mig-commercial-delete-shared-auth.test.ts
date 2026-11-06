/**
 * MIG P0: shared Firebase Auth cross-app administrator cannot DELETE four
 * commercial decision artifacts. This isolates DELETE-only authorization,
 * not create/update/read semantics or business immutability.
 *
 * Every actor/collection uses its own synthetic document so a previous DELETE
 * cannot make a later negative probe accidentally succeed.
 * Run only with firebase emulators:exec --only firestore --project demo-mig-rules.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Expected = 'ALLOW' | 'DENY';
type Probe = {
  id: string;
  collection: string;
  actor: string;
  expected: Expected;
  actual: Outcome;
  passed: boolean;
  detail?: string;
};
const probes: Probe[] = [];
const collections = [
  'erp_quotes', 'erp_contracts', 'erp_payment_requests', 'erp_approvals'
] as const;

async function probe(collection: string, actor: string, expected: Expected, op: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let detail = '';
  try {
    await op();
  } catch (e) {
    const error = e as { code?: string; message?: string };
    const message = String(error?.message ?? e);
    actual = error?.code === 'permission-denied' ||
      /PERMISSION_DENIED|missing or insufficient permissions/i.test(message)
      ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') detail = message.slice(0, 350);
  }
  const id = 'CD-' + String(probes.length + 1).padStart(3, '0');
  const passed = actual === expected;
  probes.push({ id, collection, actor, expected, actual, passed, ...(detail ? { detail } : {}) });
  console.log('MIG_COMMERCIAL_DELETE|' +
    (passed ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
    '|' + id + '|expected=' + expected + '|actual=' + actual +
    '|collection=' + collection + '|actor=' + actor);
}

async function run() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const auth = (uid: string, email: string, claims: Record<string, unknown> = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
    const foreign = auth('commercial-foreign-admin', 'foreign@other.invalid',
      { admin: true, role: 'SUPREME_ADMIN', app: 'unrelated' });
    const foreignRole = auth('commercial-foreign-role', 'role@other.invalid',
      { role: 'SUPREME_ADMIN', app: 'unrelated' });
    const legacyRegistry = auth('commercial-foreign-legacy', 'legacy@other.invalid',
      { app: 'unrelated' });
    const foreignLinked = auth('commercial-foreign-linked', 'linked@other.invalid',
      { admin: true, app: 'unrelated' });
    const canonical = auth('commercial-mig-admin', 'admin@mig.invalid',
      { admin: true, role: 'SUPREME_ADMIN' });
    const mismatch = auth('commercial-mig-mismatch', 'auth-email@mig.invalid',
      { admin: true, role: 'SUPREME_ADMIN' });
    const customer = auth('commercial-mig-customer', 'customer@mig.invalid',
      { admin: true, role: 'SUPREME_ADMIN' });
    const unverified = auth('commercial-mig-unverified', 'unverified@mig.invalid',
      { email_verified: false, admin: true, role: 'SUPREME_ADMIN' });
    const locked = auth('commercial-mig-locked', 'locked@mig.invalid',
      { admin: true, role: 'SUPREME_ADMIN' });
    const demoted = auth('commercial-mig-demoted', 'demoted@mig.invalid',
      { admin: true, role: 'SUPREME_ADMIN' });
    const staff = auth('commercial-mig-staff', 'staff@mig.invalid', { role: 'STAFF' });

    const staffProfile = (uid: string, email: string, role: string,
      extras: Record<string, unknown> = {}) => ({
      id: uid, fullName: 'Synthetic employee', email, role, roleCode: role,
      entity: 'MIG', accountKind: 'STAFF', status: 'ACTIVE',
      departmentCode: 'PHONG_KINH_DOANH', customSubsystems: [], ...extras
    });
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'erp_users', 'commercial-mig-admin'),
        staffProfile('commercial-mig-admin', 'admin@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-mismatch'),
        staffProfile('commercial-mig-mismatch', 'profile-email@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-customer'),
        staffProfile('commercial-mig-customer', 'customer@mig.invalid', 'SUPREME_ADMIN',
          { accountKind: 'CUSTOMER' }));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-unverified'),
        staffProfile('commercial-mig-unverified', 'unverified@mig.invalid', 'SUPREME_ADMIN'));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-locked'),
        staffProfile('commercial-mig-locked', 'locked@mig.invalid', 'SUPREME_ADMIN',
          { status: 'LOCKED' }));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-demoted'),
        staffProfile('commercial-mig-demoted', 'demoted@mig.invalid', 'STAFF'));
      await setDoc(doc(db, 'erp_users', 'commercial-mig-staff'),
        staffProfile('commercial-mig-staff', 'staff@mig.invalid', 'STAFF'));
      await setDoc(doc(db, 'erp_users', 'usr-commercial-foreign-linked'),
        staffProfile('usr-commercial-foreign-linked', 'linked@other.invalid', 'STAFF'));
      await setDoc(doc(db, 'erp_user_by_email', 'linked@other.invalid'),
        { email: 'linked@other.invalid', profileId: 'usr-commercial-foreign-linked' });
      await setDoc(doc(db, 'admins', 'commercial-foreign-legacy'),
        { email: 'legacy@other.invalid' });
    });

    type Db = ReturnType<typeof auth>;
    const actors: Array<{ key: string; db: Db; expected: Expected }> = [
      { key: 'foreign admin claim no MIG UID', db: foreign, expected: 'DENY' },
      { key: 'foreign SUPREME_ADMIN role no MIG UID', db: foreignRole, expected: 'DENY' },
      { key: 'foreign shared admins legacy registry', db: legacyRegistry, expected: 'DENY' },
      { key: 'foreign Auth admin with linked noncanonical MIG staff', db: foreignLinked, expected: 'DENY' },
      { key: 'canonical MIG UID admin verified', db: canonical, expected: 'ALLOW' },
      { key: 'canonical UID but profile email mismatches Auth', db: mismatch, expected: 'DENY' },
      { key: 'CUSTOMER with stale SUPREME_ADMIN metadata', db: customer, expected: 'DENY' },
      { key: 'MIG claimed admin email unverified', db: unverified, expected: 'DENY' },
      { key: 'LOCKED MIG admin', db: locked, expected: 'DENY' },
      { key: 'demoted MIG admin with stale token', db: demoted, expected: 'DENY' },
      { key: 'ordinary MIG staff', db: staff, expected: 'DENY' }
    ];
    for (const [actorIndex, actor] of actors.entries()) {
      for (const collection of collections) {
        const id = 'cd-' + String(actorIndex + 1).padStart(2, '0') + '-' + collection.slice(4);
        await env.withSecurityRulesDisabled(async ctx => {
          await setDoc(doc(ctx.firestore(), collection, id), {
            id, entity: 'MIG', status: 'Chờ phê duyệt',
            code: 'SYNTHETIC-CD-' + String(actorIndex + 1),
            title: 'Synthetic commercial record, never Production',
            requesterUid: 'synthetic-requester'
          });
        });
        await probe(collection, actor.key, actor.expected,
          () => deleteDoc(doc(actor.db, collection, id)));
      }
    }

    const failed = probes.filter(x => !x.passed && x.actual !== 'ERROR').length;
    const errors = probes.filter(x => x.actual === 'ERROR').length;
    const summary = {
      scope: 'four commercial collections DELETE only; synthetic Firestore Emulator',
      total: probes.length, passed: probes.length - failed - errors, failed, errors, probes
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-commercial-delete-shared-auth.json',
      JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_COMMERCIAL_DELETE_SUMMARY|total=' + summary.total +
      '|passed=' + summary.passed + '|failed=' + failed + '|errors=' + errors);
    if (failed || errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
run().catch(err => { console.error('MIG_COMMERCIAL_DELETE_FATAL', err); process.exitCode = 1; });
