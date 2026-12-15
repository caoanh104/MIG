import assert from 'node:assert/strict';
import {
  addDays,
  approvalIdFor,
  buildIncoming,
  buildLegal,
  buildOutgoing,
  buildSeal,
  buildSealRequest,
  canHandlerAdvance,
  canIssueOutgoing,
  counterDocId,
  defaultPrefix,
  formatRegNo,
  handlerNextStatus,
  incomingDue,
  incomingExportRows,
  incomingIssue,
  isBroadOfficeReader,
  isOfficeManager,
  keeperConfirm,
  legalExportRows,
  legalIssue,
  legalReminder,
  legalReminders,
  nextCounterSeq,
  officePatchAfterDecision,
  officeQueries,
  outgoingExportRows,
  outgoingIssue,
  overdueIncoming,
  prefixIssue,
  sealExportRows,
  sealIssue,
  sealReqIssue,
  todayIso,
} from './officeRegister';

const actor = { uid: 'u-vanthu', name: 'Nguyễn An (thử)' };
const now = '2026-12-15T02:00:00.000Z';
const today = '2026-12-15';

assert.equal(defaultPrefix('MIG'), 'CV-MIG');
assert.equal(counterDocId('MVN', '2026', 'OUT'), 'MVN-2026-OUT');
assert.equal(formatRegNo(1, '2026'), '01/2026');
assert.equal(formatRegNo(1, '2026', 'CV-MIG'), '01/2026/CV-MIG');
assert.equal(formatRegNo(12, '2026', 'QD-MSG'), '12/2026/QD-MSG');
assert.equal(nextCounterSeq(undefined), 1);
assert.equal(nextCounterSeq(7), 8);
assert.equal(addDays('2026-12-15', 30), '2027-01-14');
assert.equal(addDays('2026-01-31', 1), '2026-02-01');
assert.equal(todayIso(new Date(2026, 11, 15)), '2026-12-15');

const hcns = { role: 'STAFF', departmentCode: 'PHONG_HANH_CHINH_NHAN_SU', entity: 'MIG', status: 'ACTIVE', accountKind: 'STAFF' };
const bgd = { role: 'DEPT_HEAD', departmentCode: 'BAN_TONG_GIAM_DOC', entity: 'MIG', status: 'ACTIVE' };
const sales = { role: 'STAFF', departmentCode: 'PHONG_KINH_DOANH', entity: 'MIG', status: 'ACTIVE' };
const mvn = { ...sales, entity: 'MVN' };
assert.equal(isOfficeManager(hcns), true);
assert.equal(isOfficeManager(bgd), true);
assert.equal(isOfficeManager(sales), false);
assert.equal(isOfficeManager({ ...hcns, status: 'LOCKED' }), false);
assert.equal(isOfficeManager({ ...hcns, accountKind: 'CUSTOMER' }), false);
assert.equal(isBroadOfficeReader(bgd), true);
assert.equal(isBroadOfficeReader(hcns), false);
assert.deepEqual(officeQueries(hcns, 'u1'), [{ equals: [{ field: 'entity', value: 'MIG' }] }]);
assert.deepEqual(officeQueries(bgd, 'u2'), [{ equals: [{ field: 'entity', value: 'MIG' }] }]);
assert.deepEqual(officeQueries(bgd, 'u2', 'MVN'), [{ equals: [{ field: 'entity', value: 'MVN' }] }]);
assert.deepEqual(officeQueries(mvn, 'u3'), [
  { equals: [{ field: 'entity', value: 'MVN' }], arrayContains: { field: 'uids', value: 'u3' } },
  { equals: [{ field: 'entity', value: 'MVN' }, { field: 'kind', value: 'SEAL' }] },
]);
assert.deepEqual(officeQueries(null, 'u3'), []);

const incoming = {
  id: 'cvin-abc123',
  entity: 'MIG' as const,
  year: '2026',
  seq: 1,
  receivedOn: '2026-12-15',
  docNo: '12/UBND',
  sender: 'UBND phường Thử',
  summary: 'Mời họp cuối năm',
  docType: 'CV' as const,
  urgency: 'KHAN' as const,
  secrecy: 'THUONG' as const,
  assigneeUid: 'u-xl',
  assigneeName: 'Trần Bình (thử)',
  dueOn: '2026-12-20',
  libraryFileId: 'lib-abc',
  libraryTitle: 'Scan công văn',
  note: '',
};
assert.equal(incomingIssue(incoming), '');
assert.match(incomingIssue({ ...incoming, sender: '  ' }), /cơ quan gửi/);
assert.match(incomingIssue({ ...incoming, receivedOn: '2025-12-15' }), /cùng năm/);
assert.match(incomingIssue({ ...incoming, dueOn: '2026-12-01' }), /không được trước/);
assert.match(incomingIssue({ ...incoming, assigneeUid: 'u-xl', dueOn: '' }), /hạn xử lý/);
const builtIn = buildIncoming(incoming, actor, now);
assert.equal(builtIn.regNo, '01/2026');
assert.equal(builtIn.status, 'W');
assert.deepEqual(builtIn.uids, ['u-vanthu', 'u-xl']);
assert.equal(incomingDue(builtIn, '2026-12-21'), 'OVERDUE');
assert.equal(incomingDue(builtIn, '2026-12-15'), 'SOON');
assert.equal(incomingDue({ ...builtIn, status: 'X' }, '2026-12-21'), 'DONE');
assert.equal(overdueIncoming([builtIn, { ...builtIn, id: 'cvin-b', dueOn: '2026-12-30' }], '2026-12-21').length, 1);
assert.equal(handlerNextStatus('W'), 'P');
assert.equal(handlerNextStatus('P'), 'X');
assert.equal(handlerNextStatus('X'), null);
assert.equal(canHandlerAdvance(builtIn, 'u-xl'), true);
assert.equal(canHandlerAdvance(builtIn, 'u-khac'), false);

const outgoing = {
  id: 'cvout-abc123',
  entity: 'MIG' as const,
  docDate: '2026-03-02',
  signerName: 'Lê Giám đốc (thử)',
  signerUid: 'u-ky',
  recipient: 'Sở Công Thương',
  summary: 'Báo cáo tình hình',
  libraryFileId: '',
  libraryTitle: '',
  note: '',
};
assert.equal(outgoingIssue(outgoing), '');
assert.match(outgoingIssue({ ...outgoing, docDate: '2026-02-31' }), /Ngày văn bản/);
assert.equal(prefixIssue('CV-MIG'), '');
const builtOut = buildOutgoing(outgoing, actor, now);
assert.equal(builtOut.year, '2026');
assert.equal(builtOut.seq, 0);
assert.equal(builtOut.symbol, '');
assert.equal(builtOut.status, 'N');
assert.equal(canIssueOutgoing(builtOut), false);
assert.equal(canIssueOutgoing({ status: 'A' }), true);
assert.deepEqual(officePatchAfterDecision(builtOut, true, now), null);
assert.deepEqual(officePatchAfterDecision({ ...builtOut, status: 'C' }, true, now), { status: 'A' });
assert.deepEqual(officePatchAfterDecision({ ...builtOut, status: 'C' }, false, now), { status: 'R' });

const seal = buildSeal({
  id: 'seal-abc',
  entity: 'MSG',
  name: 'Dấu công ty MSG',
  sealType: 'CONG_TY',
  keeperUid: 'u-giu',
  keeperName: 'Phạm Giữ (thử)',
  note: '',
}, actor, now);
assert.equal(sealIssue({ id: 'seal-abc', entity: 'MSG', name: '', sealType: 'CONG_TY', keeperUid: 'u', keeperName: 'A', note: '' }), 'Cần tên con dấu.');
assert.equal(seal.keeperUid, 'u-giu');
assert.ok(seal.uids.includes('u-giu'));

const reqInput = {
  id: 'sreq-abc',
  entity: 'MIG' as const,
  mode: 'DONG' as const,
  sealId: seal.id,
  sealName: seal.summary,
  keeperUid: 'u-giu',
  keeperName: 'Phạm Giữ (thử)',
  summary: 'Hợp đồng thử',
  pages: 3,
  copies: 2,
  reason: 'Ký với đối tác thử',
  libraryFileId: '',
  libraryTitle: '',
};
assert.equal(sealReqIssue(reqInput), '');
assert.match(sealReqIssue({ ...reqInput, pages: 0 }), /Số trang/);
const req = buildSealRequest(reqInput, actor, now);
assert.equal(req.status, 'C');
assert.equal(keeperConfirm(req, 'u-giu', now), null);
assert.deepEqual(keeperConfirm({ ...req, status: 'A' }, 'u-giu', now), { status: 'K', stampedAt: now });
assert.equal(keeperConfirm({ ...req, status: 'A' }, 'u-khac', now), null);
const borrow = buildSealRequest({ ...reqInput, mode: 'MUON' }, actor, now);
assert.deepEqual(officePatchAfterDecision(borrow, true, now, borrow.approvalId), { status: 'M', borrowedAt: now });
assert.deepEqual(officePatchAfterDecision({ ...borrow, status: 'C', approvalId: 'apr-new' }, true, now, 'apr-old'), null);
assert.deepEqual(keeperConfirm({ ...borrow, status: 'M' }, 'u-giu', now), { status: 'T', returnedAt: now });

const legal = buildLegal({
  id: 'legal-abc',
  entity: 'MIG',
  paperType: 'PCCC',
  name: 'Giấy PCCC nhà xưởng thử',
  docNo: 'PCCC-01',
  issuer: 'Cảnh sát PCCC',
  expiresOn: '2027-01-10',
  note: '',
  libraryFileId: '',
  libraryTitle: '',
}, actor, now);
assert.equal(legalIssue({ ...{
  id: 'legal-abc', entity: 'MIG' as const, paperType: 'PCCC' as const, name: 'Giấy', docNo: '', issuer: '', expiresOn: '2026-02-31', note: '', libraryFileId: '', libraryTitle: '',
} }), 'Cần ngày hết hiệu lực.');
assert.equal(legalReminder(legal.expiresOn, today), 'D30');
assert.equal(legalReminder('2027-02-10', today), 'D60');
assert.equal(legalReminder('2027-06-01', today), 'OK');
assert.equal(legalReminder('2026-12-01', today), 'EXPIRED');
assert.equal(legalReminder('2026-12-01', today, 'L'), 'OK');
assert.equal(legalReminders([legal, { ...legal, id: 'legal-b', expiresOn: '2027-06-01' }], today).length, 1);

assert.equal(incomingExportRows([builtIn])[0][0], 'Số đến');
assert.equal(incomingExportRows([builtIn])[1][0], '01/2026');
assert.equal(outgoingExportRows([builtOut])[1][1], '');
assert.equal(sealExportRows([seal], [req]).some((row) => row[0] === 'Đóng dấu'), true);
assert.equal(legalExportRows([legal], today)[1][5], 'Còn ≤ 30 ngày');
assert.ok(approvalIdFor('cvout-abc123', () => 0.1).startsWith('apr-cv-'));
assert.ok(!approvalIdFor('cvout-abc123').startsWith('apr-doc-'));

console.log('officeRegister.test.ts ok');
