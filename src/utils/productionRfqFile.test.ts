import assert from 'node:assert/strict';
import {
  RFQ_MAX_BYTES,
  changeRfqFiles,
  productionRfqContentType,
  productionRfqFileIssue,
  productionRfqFiles,
  productionRfqLeaf,
  productionRfqOpensInline,
} from './productionRfqFile';
import { canAttachProductionRfq, canViewProductionRfq } from './productionRfq';

assert.equal(productionRfqFileIssue({ name: 'ban-ve.dwg', type: '', size: 1200 }), '');
assert.equal(productionRfqFileIssue({ name: 'anh.PNG', type: 'image/png', size: 10 }), '');
assert.equal(productionRfqFileIssue({ name: 'mo-hinh.step', type: 'application/octet-stream', size: 10 }), '');
assert.equal(productionRfqFileIssue({ name: 'ban-ve.dwg', type: 'image/vnd.dwg', size: 10 }), '');
assert.equal(productionRfqFileIssue({ name: 'ban-ve.dxf', type: 'application/dxf', size: 10 }), '');
assert.equal(productionRfqFileIssue({ name: 'bang.xlsx', type: '', size: RFQ_MAX_BYTES }), '');
assert.match(productionRfqFileIssue({ name: 'note.docx', type: '', size: 10 }), /png/);
assert.match(productionRfqFileIssue({ name: 'anh.png', type: 'application/pdf', size: 10 }), /khớp/);
assert.match(productionRfqFileIssue({ name: 'anh.png', type: 'image/png', size: 0 }), /50 MB/);
assert.match(productionRfqFileIssue({ name: 'anh.png', type: 'image/png', size: RFQ_MAX_BYTES + 1 }), /50 MB/);
assert.match(productionRfqFileIssue({ name: '../anh.png', type: 'image/png', size: 10 }), /png/);

assert.equal(productionRfqContentType('Ban ve.DWG'), 'application/acad');
assert.equal(productionRfqLeaf('khach.step').endsWith('.step'), true);
assert.equal(productionRfqOpensInline('image/png'), true);
assert.equal(productionRfqOpensInline('application/acad'), false);

const path = 'mig-rfq/MIG/lead-081/kd-1/bangve001.png';
const file = { name: 'anh.png', storagePath: path, contentType: 'image/png', size: 1200, uploaderUid: 'kd-1' };
assert.equal(productionRfqFiles({ id: 'lead-081', productionRfqFiles: [file] }).length, 1);
assert.equal(productionRfqFiles({ id: 'lead-081' }).length, 0);
assert.equal(productionRfqFiles({ id: 'lead-other', productionRfqFiles: [file] }).length, 0);
assert.equal(productionRfqFiles({ id: 'lead-081', productionRfqFiles: [{ ...file, storagePath: 'mig-pcost/MIG/pcost-x/kd-1/a.xlsx' }] }).length, 0);

const user = (role: string, departmentCode: string, entity = 'MIG') =>
  ({ role, departmentCode, entity, status: 'ACTIVE' }) as never;
assert.equal(canAttachProductionRfq(user('STAFF', 'PHONG_KINH_DOANH'), 'MIG'), true);
assert.equal(canAttachProductionRfq(user('STAFF', 'KHOI_SAN_XUAT_MES'), 'MIG'), false);
assert.equal(canViewProductionRfq(user('STAFF', 'KHOI_SAN_XUAT_MES'), 'MIG'), true);
assert.equal(canViewProductionRfq(user('STAFF', 'PHONG_QA_QC'), 'MIG'), false);
assert.equal(canViewProductionRfq(user('STAFF', 'PHONG_QA_QC', 'ALL'), 'MIG'), false);
assert.equal(canViewProductionRfq(user('STAFF', 'KHOI_SAN_XUAT_MES', 'ALL'), 'MIG'), true);
assert.equal(canViewProductionRfq(user('STAFF', 'KHOI_SAN_XUAT_MES', 'MVN'), 'MIG'), false);
assert.equal(canAttachProductionRfq(user('SUPREME_ADMIN', 'BAN_TONG_GIAM_DOC', 'ALL'), 'MSG'), true);

// Lưu danh sách: đọc bản mới nhất, giữ tệp người khác vừa đính trong lúc mình đang tải lên.
const rfq = (n: number, uid = 'u1') => ({
  name: `t${n}.pdf`, storagePath: `mig-rfq/MIG/lead-1/${uid}/tepsothu${String(n).padStart(2, '0')}.pdf`, contentType: 'application/pdf', size: 10, uploaderUid: uid
});
const latest = { id: 'lead-1', productionRfqFiles: [rfq(1), rfq(2, 'u2')] };
assert.deepEqual(changeRfqFiles(latest, { add: [rfq(3)] }).map((f) => f.name), ['t1.pdf', 't2.pdf', 't3.pdf']);
assert.deepEqual(changeRfqFiles(latest, { add: [rfq(1)] }).length, 2, 'gửi lại không sinh dòng thứ hai');
assert.deepEqual(changeRfqFiles(latest, { removePath: rfq(1).storagePath }).map((f) => f.name), ['t2.pdf']);
assert.deepEqual(changeRfqFiles({ id: 'lead-1' }, { add: [rfq(1)] }).length, 1, 'cơ hội cũ chưa có danh sách');
assert.throws(() => changeRfqFiles({ id: 'lead-1', productionRfqFiles: Array.from({ length: 9 }, (_, i) => rfq(i + 1)) }, { add: [rfq(20), rfq(21)] }), /tối đa 10 tệp/);

console.log('productionRfqFile.test.ts: ok');
