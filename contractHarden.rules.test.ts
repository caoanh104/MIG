/**
 * Hợp đồng (match /erp_contracts, contractEditOk):
 * 1. Đã nhận hàng đối tác (partnerReceipts) chỉ máy chủ ghi (confirmPartnerGoods), trình duyệt không tạo/sửa được.
 * 2. Hợp đồng Ban TGĐ đã duyệt: sửa nội dung phải về chờ duyệt; đã ký thì không sửa nội dung (làm phụ lục);
 *    trường vận hành vẫn sửa được.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

const rules = readFileSync('firestore.rules', 'utf8');

function staff(uid: string, departmentCode: string, entity = 'MIG') {
  return {
    id: uid, fullName: uid, email: `${uid}@mig.com.vn`, departmentCode, role: 'STAFF', roleCode: 'STAFF',
    accountKind: 'STAFF', entity, status: 'ACTIVE', customSubsystems: []
  };
}

function contract(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, code: `HD-${id}`, customerName: 'Khach A', partnerName: 'Khach A', entity: 'MIG', status: 'pending',
    approvalStatus: 'APPROVED', subtotal: 100, taxAmount: 0, totalValue: 100, value: 100, paidAmount: 0, remainingAmount: 100,
    paymentTerms: '30 ngày', items: [{ id: 'i1', qty: 1 }], signDate: '1/12/2026', period: '1/12/2026 - 31/12/2026',
    contractModel: 'HOP_TAC_SAN_PHAM',
    collaboration: { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [{ id: 'p1', owner: 'DOI_TAC', scope: 'Vỏ', status: 'CHO_GIAO' }] },
    notes: '', ...extra
  };
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'demo-mig-rules',
    firestore: { rules, host: '127.0.0.1', port: 8080 }
  });
  const expectDeny = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
      throw new Error(`EXPECTED DENY: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith('EXPECTED DENY')) throw error;
    }
  };
  const expectAllow = async (name: string, promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`EXPECTED ALLOW: ${name}\n${message}`);
    }
  };

  try {
    await env.clearFirestore();
    const db = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@mig.com.vn`, email_verified: true }).firestore();
    const kd = db('ch-kd');
    const kho = db('ch-kho');
    const tgd = db('ch-tgd');
    const receipt = { itemId: 'p1', qty: 10, unit: 'cái', note: '', by: 'Kho', byUid: 'ch-kho', at: '2026-12-17T01:00:00.000Z', stockVoucherId: '', stockVoucherCode: '' };

    await env.withSecurityRulesDisabled(async (setup) => {
      const root = setup.firestore();
      await setDoc(doc(root, 'erp_users', 'ch-kd'), staff('ch-kd', 'PHONG_KINH_DOANH'));
      await setDoc(doc(root, 'erp_users', 'ch-kho'), staff('ch-kho', 'PHONG_MUA_HANG_KHO'));
      await setDoc(doc(root, 'erp_users', 'ch-tgd'), staff('ch-tgd', 'BAN_TONG_GIAM_DOC'));
      await setDoc(doc(root, 'erp_contracts', 'ap'), contract('ap'));
      await setDoc(doc(root, 'erp_contracts', 'pe'), contract('pe', { approvalStatus: 'PENDING' }));
      await setDoc(doc(root, 'erp_contracts', 'pe2'), contract('pe2', { approvalStatus: 'PENDING' }));
      await setDoc(doc(root, 'erp_contracts', 'sg'), contract('sg', { status: 'ACTIVE' }));
      await setDoc(doc(root, 'erp_contracts', 'sgb'), contract('sgb', { status: 'active', approvalStatus: 'PENDING', partyBSignature: { signed: true } }));
      await setDoc(doc(root, 'erp_contracts', 'rc'), contract('rc', { approvalStatus: 'PENDING', partnerReceipts: { p1: receipt } }));
      // Hợp đồng cũ đã duyệt, thiếu nhiều trường mới.
      await setDoc(doc(root, 'erp_contracts', 'old'), {
        id: 'old', code: 'HD-OLD', customerName: 'Cu', entity: 'MIG', status: 'active', approvalStatus: 'APPROVED',
        subtotal: 5, taxAmount: 0, totalValue: 5, paidAmount: 0, remainingAmount: 5
      });
    });
    const ref = (fs: ReturnType<typeof db>, id: string) => doc(fs, 'erp_contracts', id);

    // ---- 1. Nhận hàng đối tác: chỉ máy chủ ghi partnerReceipts ----
    await expectDeny('Kho không tự ghi biên nhận nhận hàng đối tác', updateDoc(ref(kho, 'pe'), { partnerReceipts: { p1: receipt } }));
    await expectDeny('Kinh doanh không tự ghi biên nhận', updateDoc(ref(kd, 'pe'), { 'partnerReceipts.p1': receipt }));
    await expectDeny('Ban TGĐ cũng không ghi trực tiếp (phải qua hàm máy chủ)', updateDoc(ref(tgd, 'pe'), { partnerReceipts: { p1: receipt } }));
    await expectDeny('không xóa biên nhận máy chủ đã ghi', updateDoc(ref(kd, 'rc'), { partnerReceipts: {} }));
    await expectDeny('không sửa số lượng trên biên nhận', updateDoc(ref(kho, 'rc'), { 'partnerReceipts.p1.qty': 99 }));
    await expectDeny('không tạo hợp đồng kèm sẵn biên nhận', setDoc(ref(kd, 'new-rc'), {
      ...contract('new-rc', { approvalStatus: 'PENDING' }), partnerReceipts: { p1: receipt }
    }));
    await expectAllow('tạo hợp đồng chờ duyệt không có biên nhận', setDoc(ref(kd, 'new-ok'), contract('new-ok', { approvalStatus: 'PENDING' })));
    await expectAllow('ghi gộp cả hợp đồng với biên nhận y nguyên vẫn được (không đổi)',
      setDoc(ref(kd, 'rc'), { partnerReceipts: { p1: receipt }, notes: 'ghi chu' }, { merge: true }));
    await expectAllow('Kinh doanh vẫn sửa phần hợp tác khi hợp đồng chờ duyệt',
      updateDoc(ref(kd, 'pe'), { collaboration: { sharingMethod: 'MOI_BEN_BAN_PHAN_MINH', companySharePercent: 0, items: [] } }));

    // ---- 2. Đã duyệt: sửa nội dung phải về chờ duyệt ----
    await expectDeny('đã duyệt: sửa giá trị mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { value: 200, totalValue: 200, subtotal: 200, remainingAmount: 200 }));
    await expectDeny('đã duyệt: sửa điều khoản thanh toán mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { paymentTerms: '90 ngày' }));
    await expectDeny('đã duyệt: sửa dòng hàng mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { items: [{ id: 'i1', qty: 5 }] }));
    await expectDeny('đã duyệt: đổi bên ký mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { partnerName: 'Khach B', customerName: 'Khach B' }));
    await expectDeny('đã duyệt: đổi loại hình mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { contractModel: 'PROTO_HANG_MAU' }));
    await expectDeny('đã duyệt: sửa phần hợp tác mà giữ đã duyệt', updateDoc(ref(kd, 'ap'), { collaboration: { items: [] } }));
    await expectDeny('đã duyệt: Ban TGĐ sửa nội dung cũng phải trình lại', updateDoc(ref(tgd, 'ap'), { paymentTerms: '45 ngày' }));
    await expectAllow('đã duyệt: sửa ghi chú, giữ đã duyệt', updateDoc(ref(kd, 'ap'), { notes: 'Đã gọi khách' }));
    await expectAllow('đã duyệt: đổi trạng thái thực hiện, đợt đặt hàng, giai đoạn thiết kế, tệp đính kèm',
      updateDoc(ref(kd, 'ap'), { status: 'active', callOffs: [{ id: 'c1' }], designPhase: 'SAN_XUAT', contractFiles: [{ kind: 'PO' }] }));
    await expectAllow('đã duyệt, chưa ký: sửa ngày ký không phải trình lại', updateDoc(ref(kd, 'ap'), { signDate: '3/12/2026', period: '3/12/2026 - 31/12/2026' }));
    await expectAllow('đã duyệt: sửa nội dung kèm chuyển về chờ duyệt', updateDoc(ref(kd, 'ap'), { paymentTerms: '90 ngày', approvalStatus: 'PENDING' }));
    await expectDeny('Kinh doanh không tự duyệt lại', updateDoc(ref(kd, 'ap'), { approvalStatus: 'APPROVED' }));
    await expectAllow('Ban TGĐ duyệt lại', updateDoc(ref(tgd, 'ap'), { approvalStatus: 'APPROVED' }));
    await expectDeny('Ban TGĐ duyệt thì chỉ đổi trạng thái duyệt, không kèm sửa nội dung',
      updateDoc(ref(tgd, 'pe'), { approvalStatus: 'APPROVED', paymentTerms: '15 ngày' }));
    await expectDeny('Ban TGĐ duyệt không kèm sửa ghi chú', updateDoc(ref(tgd, 'pe'), { approvalStatus: 'APPROVED', notes: 'duyet' }));
    await expectAllow('Ban TGĐ duyệt bằng ghi gộp chỉ trạng thái duyệt',
      setDoc(ref(tgd, 'pe'), { id: 'pe', approvalStatus: 'APPROVED', updatedAt: 'now' }, { merge: true }));
    await expectDeny('vừa được duyệt: Kinh doanh sửa nội dung mà giữ đã duyệt', updateDoc(ref(kd, 'pe'), { paymentTerms: '7 ngày' }));
    await expectAllow('chờ duyệt: Kinh doanh sửa nội dung thoải mái', updateDoc(ref(kd, 'pe2'), { value: 300, totalValue: 300, subtotal: 300, remainingAmount: 300, contractModel: 'SAN_XUAT_ON_DINH' }));
    await expectAllow('dữ liệu cũ đã duyệt: thao tác vận hành không bị kẹt', updateDoc(ref(kd, 'old'), { status: 'completed', notes: 'xong' }));
    await expectAllow('dữ liệu cũ đã duyệt: ghi gộp y nguyên không bị kẹt', setDoc(ref(kd, 'old'), { approvalStatus: 'APPROVED', code: 'HD-OLD' }, { merge: true }));

    // ---- Đã ký: không sửa nội dung, kể cả khi về chờ duyệt (làm phụ lục) ----
    await expectDeny('đã ký: sửa điều khoản thanh toán dù chuyển về chờ duyệt',
      updateDoc(ref(kd, 'sg'), { paymentTerms: '90 ngày', approvalStatus: 'PENDING' }));
    await expectDeny('đã ký: sửa dòng hàng', updateDoc(ref(kd, 'sg'), { items: [], approvalStatus: 'PENDING' }));
    await expectDeny('đã ký: sửa ngày ký', updateDoc(ref(kd, 'sg'), { signDate: '9/12/2026' }));
    await expectDeny('Bên B đã ký: sửa mô tả', updateDoc(ref(kd, 'sgb'), { description: 'khác' }));
    await expectAllow('đã ký: ghi chú, tệp đính kèm vẫn sửa được', updateDoc(ref(kd, 'sg'), { notes: 'Đã giao đợt 1', contractFiles: [{ kind: 'SIGNED' }] }));
    await expectAllow('đã ký: khai loại hình cho hợp đồng cũ (về chờ duyệt) không bị kẹt',
      updateDoc(ref(kd, 'sg'), { contractModel: 'SAN_XUAT_ON_DINH', approvalStatus: 'PENDING' }));

    console.log('contractHarden.rules.test.ts: passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
