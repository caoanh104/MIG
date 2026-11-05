/** MIG synthetic Firestore Emulator only — never Production or shared Firebase. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

type Collection = 'erp_quotes' | 'erp_contracts';
type Action = 'sealCreate' | 'sealUpdate' | 'paidCreate' | 'paidUpdate' | 'partyAGood' | 'partyABad' | 'sealTransfer' | 'remainingExecuted' | 'paidAndSeal';
type Outcome = 'ALLOW' | 'DENY' | 'ERROR';
type Row = { id: string; collection: Collection; action: Action; actor: string; expected: 'ALLOW' | 'DENY'; actual?: Outcome; error?: string };
const rows: Row[] = [];
const cols: Collection[] = ['erp_quotes', 'erp_contracts'];
const profile = (id: string, email: string, opts: Record<string, unknown> = {}) => ({
  id, fullName: 'SYNTHETIC MIG QA', email, accountKind: 'STAFF', status: 'ACTIVE',
  role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', ...opts
});
const base = (col: Collection, id: string) => ({
  id, entity: 'MIG', code: 'SYNTHETIC-QA', customerName: 'Non-production fixture',
  status: 'DRAFT', subtotal: 1000, taxAmount: 100,
  ...(col === 'erp_quotes'
    ? { totalAmount: 1100 }
    : { totalValue: 1100, paidAmount: 0, remainingAmount: 1100 })
});
const seal = { signed: true, signedBy: 'synthetic-only', signature: 'test-probe' };
const partyA = { signed: true, signature: 'synthetic-party-a' };
const TOKEN = 'SYNTHETIC-PLACEHOLDER-ONLY-NO-PROD-TOKEN';

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const signed = (uid: string, email: string, claims = {}) =>
      env.authenticatedContext(uid, { email, email_verified: true, ...claims }).firestore();
    const actors = {
      salesStale: signed('cpw-sales-stale', 'stale@mig.invalid',
        { canSignSeal: true, canConfirmAccountingCash: true, departmentCode: 'BAN_TONG_GIAM_DOC' }),
      salesNormal: signed('cpw-sales-normal', 'normal@mig.invalid'),
      signer: signed('cpw-signer', 'signer@mig.invalid'),
      finance: signed('cpw-finance', 'finance@mig.invalid'),
      delegate: signed('cpw-delegate', 'delegate@mig.invalid'),
      admin: signed('cpw-admin', 'admin@mig.invalid', { admin: true, role: 'SUPREME_ADMIN' }),
      legacyStale: signed('cpw-legacy-stale', 'legacy-stale@mig.invalid',
        { canSignSeal: true, canConfirmAccountingCash: true, departmentCode: 'BAN_TONG_GIAM_DOC' }),
      legacySigner: signed('cpw-legacy-signer', 'legacy-signer@mig.invalid'),
      legacyFinance: signed('cpw-legacy-finance', 'legacy-finance@mig.invalid'),
      foreign: signed('cpw-foreign', 'external@other.invalid',
        { admin: true, role: 'SUPREME_ADMIN', canSignSeal: true, canConfirmAccountingCash: true }),
      lockedSigner: signed('cpw-locked', 'locked@mig.invalid', { canSignSeal: true }),
      public: env.unauthenticatedContext().firestore()
    };
    const add = (collection: Collection, action: Action, actor: string, expected: 'ALLOW' | 'DENY') => {
      rows.push({ collection, action, actor, expected, id: 'cpw-' + String(rows.length + 1).padStart(3, '0') });
    };
    for (const c of cols) {
      for (const a of ['sealCreate', 'sealUpdate'] as Action[])
        for (const [actor, expected] of [
          ['salesStale', 'DENY'], ['salesNormal', 'DENY'], ['signer', 'ALLOW'],
          ['admin', 'ALLOW'], ['legacyStale', 'DENY'], ['legacySigner', 'ALLOW'],
          ['foreign', 'DENY'], ['lockedSigner', 'DENY']
        ] as Array<[string, 'ALLOW' | 'DENY']>) add(c, a, actor, expected);
      for (const [actor, expected] of [
        ['admin', 'ALLOW'], ['salesStale', 'DENY'], ['legacySigner', 'DENY']
      ] as Array<[string, 'ALLOW' | 'DENY']>) add(c, 'sealTransfer', actor, expected);
      add(c, 'partyAGood', 'public', 'ALLOW');
      add(c, 'partyABad', 'public', 'DENY');
    }
    for (const a of ['paidCreate', 'paidUpdate'] as Action[])
      for (const [actor, expected] of [
        ['salesStale', 'DENY'], ['salesNormal', 'DENY'],
        ['finance', 'ALLOW'], ['delegate', 'ALLOW'], ['admin', 'ALLOW'],
        ['legacyStale', 'DENY'], ['legacyFinance', 'ALLOW'],
        ['foreign', 'DENY'], ['lockedSigner', 'DENY']
      ] as Array<[string, 'ALLOW' | 'DENY']>) add('erp_contracts', a, actor, expected);

    for (const [actor, expected] of [
      ['salesStale', 'DENY'], ['finance', 'ALLOW'],
      ['delegate', 'ALLOW'], ['legacyStale', 'DENY'],
      ['legacyFinance', 'ALLOW'], ['admin', 'ALLOW']
    ] as Array<[string, 'ALLOW' | 'DENY']>) add('erp_contracts', 'remainingExecuted', actor, expected);
    for (const [actor, expected] of [
      ['salesStale', 'DENY'], ['signer', 'DENY'],
      ['finance', 'DENY'], ['admin', 'ALLOW']
    ] as Array<[string, 'ALLOW' | 'DENY']>) add('erp_contracts', 'paidAndSeal', actor, expected);

    // Isolated diagnostic: run exactly one existing synthetic case in a fresh
    // demo emulator (case IDs remain deterministic; default executes all 70).
    const isolate = process.env.MIG_CPW_ONLY_CASE;
    if (isolate && !/^cpw-[0-9]{3}$/.test(isolate)) throw new Error('Invalid synthetic case ID');
    const selectedRows = isolate ? rows.filter(r => r.id === isolate) : rows;
    if (isolate && selectedRows.length !== 1) throw new Error('Unknown synthetic case ID');
    if (isolate) console.log('MIG_CPW_ISOLATED|case=' + isolate);

    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const fixtures: Array<[string, string, Record<string, unknown>]> = [
        ['cpw-sales-stale', 'stale@mig.invalid', {}],
        ['cpw-sales-normal', 'normal@mig.invalid', {}],
        ['cpw-signer', 'signer@mig.invalid', { canSignSeal: true }],
        ['cpw-finance', 'finance@mig.invalid', { departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', financeDuty: 'KE_TOAN_TRUONG' }],
        ['cpw-delegate', 'delegate@mig.invalid', { canConfirmAccountingCash: true }],
        ['cpw-admin', 'admin@mig.invalid', { role: 'SUPREME_ADMIN' }],
        ['cpw-locked', 'locked@mig.invalid', { canSignSeal: true, status: 'LOCKED' }],
        ['usr-cpw-legacy-stale', 'legacy-stale@mig.invalid', {}],
        ['usr-cpw-legacy-signer', 'legacy-signer@mig.invalid', { canSignSeal: true }],
        ['usr-cpw-legacy-finance', 'legacy-finance@mig.invalid', { departmentCode: 'PHONG_TAI_CHINH_KE_TOAN', financeDuty: 'KE_TOAN_TRUONG' }]
      ];
      for (const [uid, email, opts] of fixtures)
        await setDoc(doc(db, 'erp_users', uid), profile(uid, email, opts));
      for (const [email, profileId] of [
        ['legacy-stale@mig.invalid', 'usr-cpw-legacy-stale'],
        ['legacy-signer@mig.invalid', 'usr-cpw-legacy-signer'],
        ['legacy-finance@mig.invalid', 'usr-cpw-legacy-finance']
      ])
        await setDoc(doc(db, 'erp_user_by_email', email), { email, profileId });
      for (const row of selectedRows) {
        if (!['sealCreate', 'paidCreate'].includes(row.action))
          await setDoc(doc(db, row.collection, row.id),
            row.action === 'remainingExecuted'
              ? { ...base(row.collection, row.id), status: 'SIGNED', partyBSignature: seal }
              : base(row.collection, row.id));
        if (row.action === 'partyAGood' || row.action === 'partyABad') {
          const valid = row.action === 'partyAGood';
          await setDoc(doc(db, 'erp_signing_secrets', row.id),
            { docId: row.id, token: TOKEN, status: 'ACTIVE' });
          await setDoc(doc(db, 'erp_party_a_proofs', row.id),
            { docId: row.id, token: valid ? TOKEN : 'SYNTHETIC-WRONG-TOKEN', partyASignature: partyA });
        }
      }
    });
    for (const row of selectedRows) {
      const db = actors[row.actor as keyof typeof actors];
      const reference = doc(db, row.collection, row.id);
      let actual: Outcome = 'ALLOW', error = '';
      try {
        if (row.action === 'sealCreate')
          await setDoc(reference, { ...base(row.collection, row.id), partyBSignature: seal });
        else if (row.action === 'sealUpdate')
          await updateDoc(reference, { partyBSignature: seal });
        else if (row.action === 'sealTransfer')
          await updateDoc(reference, { entity: 'MVN', partyBSignature: seal });
        else if (row.action === 'paidCreate')
          await setDoc(reference, { ...base('erp_contracts', row.id), paidAmount: 150 });
        else if (row.action === 'paidUpdate')
          await updateDoc(reference, { paidAmount: 150 });
        else if (row.action === 'remainingExecuted')
          await updateDoc(reference, { remainingAmount: 950 });
        else if (row.action === 'paidAndSeal')
          await updateDoc(reference, { paidAmount: 150, partyBSignature: seal });
        else
          await updateDoc(reference, { partyASignature: partyA, status: 'SIGNED', updatedAt: 'synthetic' });
      } catch (e) {
        const err = e as { code?: string; message?: string };
        const msg = String(err.message ?? e);
        actual = err.code === 'permission-denied' ||
          /PERMISSION_DENIED|missing or insufficient permissions/i.test(msg) ? 'DENY' : 'ERROR';
        if (actual === 'ERROR') error = msg.slice(0, 240);
      }
      row.actual = actual; row.error = error;
      console.log('MIG_CPW|' + (actual === row.expected ? 'PASS' : actual === 'ERROR' ? 'ERROR' : 'FAIL') +
        '|case=' + row.id + '|collection=' + row.collection + '|action=' + row.action +
        '|actor=' + row.actor + '|expected=' + row.expected + '|actual=' + actual +
        (error ? '|detail=' + error : ''));
    }
    const failed = selectedRows.filter(r => r.actual !== r.expected && r.actual !== 'ERROR').length;
    const errors = selectedRows.filter(r => r.actual === 'ERROR').length;
    const summary = { scope: 'quote/contract privileged finance + seal + external Party A synthetic Emulator',
      total: selectedRows.length, passed: selectedRows.length - failed - errors, failed, errors,
      wrongAllow: selectedRows.filter(r => r.expected === 'DENY' && r.actual === 'ALLOW').length,
      wrongDeny: selectedRows.filter(r => r.expected === 'ALLOW' && r.actual === 'DENY').length, rows: selectedRows };
    mkdirSync('qa-test-results', { recursive: true });
    writeFileSync('qa-test-results/mig-commercial-privileged-write.json', JSON.stringify(summary, null, 2) + '\n');
    console.log('MIG_CPW_SUMMARY|total=' + summary.total + '|passed=' + summary.passed +
      '|failed=' + failed + '|errors=' + errors + '|wrongAllow=' + summary.wrongAllow +
      '|wrongDeny=' + summary.wrongDeny);
    if (failed || errors) process.exitCode = 1;
  } finally { await env.cleanup(); }
}
main().catch(e => { console.error('MIG_CPW_FATAL', e); process.exitCode = 1; });
