/**
 * Khách ký bên A trên HỢP ĐỒNG qua cổng ký số (chưa đăng nhập, có proof hợp lệ).
 * Đường này đi qua nhánh thứ hai của `allow update` trên erp_contracts, sau khi
 * nhánh nhân viên đã đánh giá xong, nên là đường hợp lệ dài nhất cần đo.
 * Chỉ chạy trên emulator demo-mig-rules.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const TOKEN = 'st_contract_party_a_000000000000000000000001';
const results: Array<{ id: string; pass: boolean }> = [];

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  const probe = async (id: string, expected: 'ALLOW' | 'DENY', run: () => Promise<unknown>) => {
    let actual: 'ALLOW' | 'DENY' = 'ALLOW';
    try { await run(); } catch { actual = 'DENY'; }
    const pass = actual === expected;
    results.push({ id, pass });
    console.log(`CONTRACT_PARTY_A|${pass ? 'PASS' : 'FAIL'}|${id}|expected=${expected}|actual=${actual}`);
  };
  try {
    await env.clearFirestore();
    const partyASignature = { signed: true, signerName: 'Khach tong hop' };
    await env.withSecurityRulesDisabled(async (setup) => {
      const db = setup.firestore();
      const base = {
        code: 'HD-PA-01', customerName: 'Khach tong hop', entity: 'MIG',
        subtotal: 100, taxAmount: 10, totalValue: 110, paidAmount: 0, remainingAmount: 110,
        status: 'pending', viewerEmails: [],
        // Dữ liệu mới của loại hình hợp đồng, để đo khi tài liệu lớn hơn.
        contractModel: 'SAN_XUAT_ON_DINH', executingEntities: ['MIG', 'MVN'],
        callOffs: Array.from({ length: 40 }, (_, i) => ({ id: `co-${i}`, poCode: `PO-${i}`, quantity: i + 1, unitPriceVnd: 1000 })),
      };
      for (const id of ['ct-pa-ok', 'ct-pa-noproof', 'ct-pa-badproof']) {
        await setDoc(doc(db, 'erp_contracts', id), { id, ...base });
        await setDoc(doc(db, 'erp_signing_secrets', id), { id, docId: id, docType: 'contract', token: TOKEN, status: 'ACTIVE' });
      }
      await setDoc(doc(db, 'erp_party_a_proofs', 'ct-pa-ok'), { id: 'ct-pa-ok', docId: 'ct-pa-ok', token: TOKEN, partyASignature, status: 'SIGNED' });
      await setDoc(doc(db, 'erp_party_a_proofs', 'ct-pa-badproof'), { id: 'ct-pa-badproof', docId: 'ct-pa-badproof', token: 'st_wrong_token_0000000000000000', partyASignature, status: 'SIGNED' });
    });
    const guest = env.unauthenticatedContext().firestore();
    await probe('PA-001 guest signs contract with matching proof', 'ALLOW', () =>
      updateDoc(doc(guest, 'erp_contracts', 'ct-pa-ok'), { partyASignature, status: 'SIGNED', updatedAt: 'now' }));
    await probe('PA-002 guest without proof', 'DENY', () =>
      updateDoc(doc(guest, 'erp_contracts', 'ct-pa-noproof'), { partyASignature, status: 'SIGNED', updatedAt: 'now' }));
    await probe('PA-003 guest with wrong-token proof', 'DENY', () =>
      updateDoc(doc(guest, 'erp_contracts', 'ct-pa-badproof'), { partyASignature, status: 'SIGNED', updatedAt: 'now' }));
    await probe('PA-004 guest cannot change value while signing', 'DENY', () =>
      updateDoc(doc(guest, 'erp_contracts', 'ct-pa-ok'), { partyASignature, status: 'SIGNED', totalValue: 1 }));
    let signedStatus = '';
    await env.withSecurityRulesDisabled(async (setup) => {
      signedStatus = String((await getDoc(doc(setup.firestore(), 'erp_contracts', 'ct-pa-ok'))).data()?.status || '');
    });
    assert.equal(signedStatus, 'SIGNED');
    const failed = results.filter((r) => !r.pass).length;
    console.log(`CONTRACT_PARTY_A_SUMMARY|total=${results.length}|passed=${results.length - failed}|failed=${failed}`);
    if (failed) process.exitCode = 1;
  } finally {
    await env.cleanup();
  }
}
main().catch((e) => { console.error('CONTRACT_PARTY_A_FATAL', e); process.exitCode = 1; });
