/**
 * Kiểm lại quyền Storage của phiếu hỗ trợ.
 * Create trực tiếp chỉ được khi token có claim migUploadTicket do grantSupportUpload cấp
 * sau khi đọc CSDL Firestore có tên. Phiếu không tồn tại không nhận claim đó.
 * Emulator only. Không dùng dữ liệu production.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Result = { name: string; expected: 'ALLOW' | 'DENY'; actual: Outcome; status: 'PASS' | 'FAIL' | 'ERROR'; error?: string };
const results: Result[] = [];
const BUCKET = 'gs://mig-enterprise-support';
const GRANT_EXP = Date.now() + 15 * 60 * 1000;

async function check(name: string, expected: 'ALLOW' | 'DENY', action: () => Promise<unknown>) {
  let actual: Outcome = 'ALLOW';
  let error = '';
  try { await action(); }
  catch (e) {
    const value = e as { code?: string; message?: string };
    const message = String(value.message ?? e);
    actual = (value.code === 'storage/unauthorized' || value.code === 'storage/unauthenticated' || message.includes('storage/unauthorized') || message.includes('storage/unauthenticated'))
      ? 'DENY' : 'ERROR';
    if (actual === 'ERROR') error = message.slice(0, 300);
  }
  const status = actual === 'ERROR' ? 'ERROR' : actual === expected ? 'PASS' : 'FAIL';
  results.push({ name, expected, actual, status, ...(error ? { error } : {}) });
  console.log(`QA_STORAGE|${status}|${name}|expected=${expected}|actual=${actual}`);
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
  try {
    await env.clearStorage();
    const owner = env.authenticatedContext('ticket-owner', {
      email: 'owner@qa.invalid',
      email_verified: true,
      migUploadTicket: 'GY-0042',
      migUploadExp: GRANT_EXP,
    }).storage(BUCKET);
    const outsider = env.authenticatedContext('outsider', {
      email: 'other@qa.invalid',
      email_verified: true,
    }).storage(BUCKET);
    const unverified = env.authenticatedContext('unverified', {
      email: 'not-verified@qa.invalid',
      email_verified: false,
      migUploadTicket: 'GY-0042',
      migUploadExp: GRANT_EXP,
    }).storage(BUCKET);
    const locked = env.authenticatedContext('locked-user', {
      email: 'locked@qa.invalid',
      email_verified: true,
      locked: true,
      migUploadTicket: 'GY-0042',
      migUploadExp: GRANT_EXP,
    }).storage(BUCKET);
    const anonymous = env.unauthenticatedContext().storage(BUCKET);
    const uploaderMeta = (uid: string, ticket: string) => ({
      contentType: 'image/png',
      customMetadata: { uploaderUid: uid, ticketId: ticket },
    });

    await check('owner uploads own-ticket attachment', 'ALLOW', () =>
      owner.ref('mig-support/GY-0042/ticket-owner/ownerfile100').putString('fake image bytes', 'raw', uploaderMeta('ticket-owner', 'GY-0042')));
    await check('owner can read own-ticket attachment', 'ALLOW', () =>
      owner.ref('mig-support/GY-0042/ticket-owner/ownerfile100').getMetadata());
    await check('outsider cannot read owner attachment', 'DENY', () =>
      outsider.ref('mig-support/GY-0042/ticket-owner/ownerfile100').getMetadata());
    await check('anonymous cannot upload any attachment', 'DENY', () =>
      anonymous.ref('mig-support/GY-0042/anon/anonfile100').putString('fake bytes', 'raw', uploaderMeta('guest', 'GY-0042')));
    await check('unrelated authenticated account cannot upload into another uid folder', 'DENY', () =>
      outsider.ref('mig-support/GY-0042/ticket-owner/outsiderfile100').putString('fake bytes', 'raw', uploaderMeta('outsider', 'GY-0042')));
    await check('unrelated authenticated account cannot upload into the ticket without a grant', 'DENY', () =>
      outsider.ref('mig-support/GY-0042/outsider/outsiderfile100').putString('fake bytes', 'raw', uploaderMeta('outsider', 'GY-0042')));
    await check('unverified account cannot upload into another ticket', 'DENY', () =>
      unverified.ref('mig-support/GY-0042/unverified/unverifiedfile100').putString('fake bytes', 'raw', uploaderMeta('unverified', 'GY-0042')));
    await check('locked account cannot upload', 'DENY', () =>
      locked.ref('mig-support/GY-0042/locked-user/lockedfile100').putString('fake bytes', 'raw', uploaderMeta('locked-user', 'GY-0042')));
    await check('authenticated account cannot create file for nonexistent ticket', 'DENY', () =>
      owner.ref('mig-support/GY-98765432/ticket-owner/fakefile100').putString('fake bytes', 'raw', uploaderMeta('ticket-owner', 'GY-98765432')));

    const summary = {
      scope: 'Storage Emulator. Claim migUploadTicket stands in for grantSupportUpload, which reads the named Firestore database before issuing it.',
      fakeTicket: 'DENY at storage rules unless the claim ticket id matches. The function refuses to issue a claim when the ticket document does not exist.',
      total: results.length,
      passed: results.filter((item) => item.status === 'PASS').length,
      failed: results.filter((item) => item.status === 'FAIL').length,
      errors: results.filter((item) => item.status === 'ERROR').length,
      results,
    };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-storage-ownership-retest.json', JSON.stringify(summary, null, 2) + '\n');
    console.log(`QA_STORAGE_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}|errors=${summary.errors}`);
    if (summary.failed || summary.errors) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error('QA_STORAGE_FATAL:', error);
  process.exitCode = 1;
});
