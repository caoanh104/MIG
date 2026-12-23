/**
 * Liên kết ký gửi khách của báo giá (src/lib/quoteSigningLink.ts) chạy với rules thật trên Firestore Emulator.
 * Chạy trong npm run test:rules. Mọi dữ liệu là giả định.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { claimQuoteLink, quoteLinkContentChanged, refreshQuoteLink, syncQuoteLinkAfterSave } from './src/lib/quoteSigningLink';

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') }
  });
  try {
    await env.clearFirestore();
    const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@mig.invalid`, email_verified: true }).firestore() as unknown as Firestore;
    const profile = (uid: string, role = 'STAFF') => ({
      id: uid, email: `${uid}@mig.invalid`, fullName: uid, role, roleCode: role, status: 'ACTIVE', accountKind: 'STAFF',
      departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', customSubsystems: []
    });
    const quote = (id: string, status: string) => ({
      id, code: `BG-2026-${id}/MIG`, customerName: 'Công ty Thử', status, entity: 'MIG', subject: 'Thiết bị',
      subtotal: 1000, taxAmount: 100, vatAmount: 100, totalAmount: 1100, paymentTerms: 'Chuyển khoản',
      items: [{ id: 'i1', itemCode: 'A', description: 'Hàng A', quantity: 1, unitPrice: 1000, amount: 1000 }],
      costLines: [{ id: 'i1', description: 'Hàng A', quantity: 1, costUnit: 700, sellUnit: 1000 }], costTotal: 700, marginPercent: 30
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const uid of ['ql-lap', 'ql-dong-nghiep']) await setDoc(doc(db, 'erp_users', uid), profile(uid));
      await setDoc(doc(db, 'erp_users', 'ql-truong-phong'), profile('ql-truong-phong', 'DEPT_HEAD'));
      await setDoc(doc(db, 'erp_quotes', 'ql-1'), quote('ql-1', 'SENT'));
      await setDoc(doc(db, 'erp_quotes', 'ql-nhap'), quote('ql-nhap', 'PENDING_APPROVAL'));
    });
    const author = as('ql-lap');
    const colleague = as('ql-dong-nghiep');
    const head = as('ql-truong-phong');
    const guest = env.unauthenticatedContext().firestore() as unknown as Firestore;
    let counter = 0;
    const newToken = () => `ql_token_${String(++counter).padStart(4, '0')}_0123456789abcdef`;
    const secretOf = async (id: string) => {
      let data: Record<string, unknown> | undefined;
      await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), 'erp_signing_secrets', id))).data();
      });
      return data;
    };
    const linkOf = async (token: string) => {
      let data: Record<string, unknown> | undefined;
      await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), 'erp_signing_tokens', token))).data();
      });
      return data as { payload: Record<string, unknown> } | undefined;
    };
    const proof = (token: string) =>
      setDoc(doc(guest, 'erp_party_a_proofs', 'ql-1'), {
        token, docId: 'ql-1', status: 'ACCEPTED', updatedAt: new Date().toISOString(),
        partyASignature: { signed: true, signerName: 'Khách', signedAt: '23/12/2026' }
      });

    // Người lập sao chép lần đầu: lập liên kết. Bản khách xem không có giá vốn.
    const first = await claimQuoteLink(author, 'ql-lap', 'ql-1', newToken);
    assert.ok(typeof first !== 'string' && first.created, JSON.stringify(first));
    const token = typeof first === 'string' ? '' : first.token;
    assert.equal((await secretOf('ql-1'))?.token, token);
    const sent = await linkOf(token);
    assert.equal(sent?.payload.totalAmount, 1100);
    assert.equal('costLines' in (sent?.payload || {}), false);
    assert.equal('costTotal' in (sent?.payload || {}), false);
    assert.ok((await getDoc(doc(guest, 'erp_signing_tokens', token))).exists(), 'khách mở được liên kết');

    // Sao chép lại: vẫn mã cũ.
    assert.deepEqual(await claimQuoteLink(author, 'ql-lap', 'ql-1', newToken), { token, created: false });

    // Đồng nghiệp không đọc được mã đang lưu. Rules vẫn cho ghi đè mã (cách cũ làm đúng việc này khi lưu, mở trang ký);
    // nay phần mềm dừng lại hỏi, không tự đổi.
    assert.equal(await claimQuoteLink(colleague, 'ql-dong-nghiep', 'ql-1', newToken), 'locked');
    assert.equal(await refreshQuoteLink(colleague, 'ql-1'), 'locked');
    assert.equal((await secretOf('ql-1'))?.token, token, 'mã liên kết đã gửi khách còn nguyên');
    await proof(token);

    // Trưởng phòng đọc được mã: sao chép ra đúng liên kết đã gửi.
    assert.deepEqual(await claimQuoteLink(head, 'ql-truong-phong', 'ql-1', newToken), { token, created: false });

    // Sửa giá rồi lưu: liên kết đang có nhận nội dung mới, mã không đổi.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'erp_quotes', 'ql-1'), { subtotal: 2000, taxAmount: 200, vatAmount: 200, totalAmount: 2200 });
    });
    assert.equal(await refreshQuoteLink(author, 'ql-1'), 'fresh');
    assert.equal((await linkOf(token))?.payload.totalAmount, 2200);
    assert.equal((await secretOf('ql-1'))?.token, token);
    assert.ok((await getDoc(doc(guest, 'erp_signing_tokens', token))).exists(), 'khách vẫn mở được sau khi sửa giá');

    // Báo giá chưa có liên kết: lưu không tự lập.
    assert.equal(await refreshQuoteLink(author, 'ql-nhap'), 'none');
    assert.equal(await secretOf('ql-nhap'), undefined);
    // Báo giá chưa phát hành: rules không cho lập liên kết.
    assert.equal(await claimQuoteLink(author, 'ql-lap', 'ql-nhap', newToken), 'failed');
    assert.equal(await secretOf('ql-nhap'), undefined);
    assert.equal(await claimQuoteLink(author, 'ql-lap', 'ql-khong-co', newToken), 'failed');

    // Đồng nghiệp lưu báo giá mà nội dung khách xem không đổi (ví dụ chỉ đổi trạng thái): liên kết đã gửi còn nguyên.
    assert.equal(await syncQuoteLinkAfterSave(colleague, 'ql-dong-nghiep', 'ql-1', newToken, false), 'kept');
    assert.equal((await secretOf('ql-1'))?.token, token);
    // Người đọc được mã thì luôn chép nội dung mới vào liên kết đang có, không lập mới.
    assert.equal(await syncQuoteLinkAfterSave(head, 'ql-truong-phong', 'ql-1', newToken, true), 'fresh');
    assert.equal((await secretOf('ql-1'))?.token, token);
    assert.equal(await syncQuoteLinkAfterSave(author, 'ql-lap', 'ql-nhap', newToken, true), 'none');

    // Đồng nghiệp sửa điều khoản bảo hành (rules không so trường này nên liên kết cũ vẫn mở được với nội dung cũ):
    // không cập nhật được liên kết của người khác thì thay liên kết, khách không ký được trên nội dung cũ.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'erp_quotes', 'ql-1'), { warrantyTerms: 'Bảo hành 12 tháng' });
    });
    assert.ok((await getDoc(doc(guest, 'erp_signing_tokens', token))).exists(), 'rules vẫn cho khách mở bản cũ');
    assert.equal(await syncQuoteLinkAfterSave(colleague, 'ql-dong-nghiep', 'ql-1', newToken, true), 'replaced');
    const current = String((await secretOf('ql-1'))?.token || '');
    assert.notEqual(current, token);
    assert.equal((await linkOf(current))?.payload.warrantyTerms, 'Bảo hành 12 tháng');
    await assert.rejects(proof(token), 'liên kết cũ không ký được sau khi bị thay');
    await proof(current);

    // Lỗi không phải do không được xem mã (ở đây: máy chủ từ chối ghi vì báo giá đã rút về chờ duyệt):
    // không thay liên kết đã gửi, chỉ báo để sao chép lại.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'erp_quotes', 'ql-1'), { status: 'PENDING_APPROVAL' });
    });
    assert.equal(await refreshQuoteLink(head, 'ql-1'), 'failed');
    assert.equal(await syncQuoteLinkAfterSave(head, 'ql-truong-phong', 'ql-1', newToken, true), 'stale');
    assert.equal(await syncQuoteLinkAfterSave(head, 'ql-truong-phong', 'ql-1', newToken, false), 'kept');
    assert.equal((await secretOf('ql-1'))?.token, current, 'lỗi ghi không làm đổi mã liên kết');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'erp_quotes', 'ql-1'), { status: 'SENT' });
    });

    // Sao chép mà đồng ý lập liên kết mới: mã đổi.
    const replaced = await claimQuoteLink(author, 'ql-lap', 'ql-1', newToken, true);
    assert.ok(typeof replaced !== 'string' && replaced.created && replaced.token !== current, JSON.stringify(replaced));
    assert.equal((await secretOf('ql-1'))?.token, typeof replaced === 'string' ? '' : replaced.token);

    // Nội dung khách xem có đổi hay không: trạng thái, chữ ký, phần nội bộ (giá vốn) không tính.
    const base = quote('ql-1', 'SENT');
    assert.equal(quoteLinkContentChanged(base, { ...base, status: 'ACCEPTED', updatedAt: 'x', partyBSignature: { signed: true } }), false);
    assert.equal(quoteLinkContentChanged(base, { ...base, costTotal: 1, marginPercent: 2 }), false);
    assert.equal(quoteLinkContentChanged(base, { ...base, totalAmount: 1200 }), true);
    assert.equal(quoteLinkContentChanged(base, { ...base, items: [{ ...base.items[0], quantity: 2 }] }), true);
    assert.equal(quoteLinkContentChanged(base, { ...base, paymentTerms: 'Trả sau' }), true);
    assert.equal(quoteLinkContentChanged(base, { ...base, warrantyTerms: 'Bảo hành 12 tháng' }), true);
    assert.equal(quoteLinkContentChanged(base, { ...base, customerAddress: 'Địa chỉ mới' }), true);
    assert.equal(quoteLinkContentChanged(undefined, base), false);

    console.log('quoteSigningLink.rules.test.ts: passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
