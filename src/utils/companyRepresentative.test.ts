import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  COMPANY_PROFILES,
  generateAutoSignatureDataUrl,
  generateRedSealSvgString,
  getCompanyProfile,
} from '../config/company';
import type { DigitalSignatureInfo, ERPAsset, ERPContract, ERPQuote } from '../types/erp';
import {
  BLANK_LINE,
  FILL_BY_HAND_NOTE,
  hasWrongRepresentative,
  inheritedPartyBSignature,
  isWrongRepresentativeName,
  mayAutoSignFor,
  representativeLabel,
  representativeSignature,
  wrongRepresentativeWarning,
} from './companyRepresentative';
import {
  buildAcceptanceHtml,
  buildAnnexHtml,
  buildAssetHandoverHtml,
  buildContractHtml,
  buildLiquidationHtml,
  buildPaymentRequestHtml,
  buildQuoteHtml,
} from './wordExportUtils';
import { buildReceiptVoucher } from '../accounting/cashVoucher';

type Entity = 'MIG' | 'MVN' | 'MSG';
const OLD_NAME = 'Sử Từ Tân';
const oldSignature: DigitalSignatureInfo = {
  signed: true,
  signerName: 'Ông Sử Từ Tân',
  signerTitle: 'Tổng Giám đốc',
  signedAt: '01/12/2026',
  signatureDataUrl: 'data:image/svg+xml;utf8,%3Csvg%2F%3E',
  method: 'auto',
  hasRedSeal: true,
};

const contractOf = (entity: Entity, partyBSignature?: DigitalSignatureInfo) =>
  ({
    id: `c-${entity}`, code: `01/2026/HDKT/${entity}`, entity, signDate: '01/12/2026', partnerName: 'Khách hàng A',
    partnerRep: 'Người đại diện A', partnerPosition: 'Giám đốc', partnerAddress: 'Hà Nội', partnerTaxId: '0100000000',
    value: 1000000, paidAmount: 0, description: 'Thiết bị', items: [], annexes: [], acceptances: [], paymentRequests: [],
    warrantyMonths: 24, partyBSignature,
  }) as unknown as ERPContract;

/** Mọi mẫu giấy của một pháp nhân, chữ ký riêng của từng giấy do người gọi đưa vào. */
function papers(entity: Entity, signature?: DigitalSignatureInfo, contractSignature?: DigitalSignatureInfo): Record<string, string> {
  const contract = contractOf(entity, contractSignature);
  const base = { id: 'x', code: 'X-01', date: '02/12/2026', partyBSignature: signature };
  return {
    quote: buildQuoteHtml({ ...base, entity, items: [], customerName: 'A', totalAmount: 1, subject: 'S' } as unknown as ERPQuote),
    contract: buildContractHtml({ ...contract, partyBSignature: signature }),
    annex: buildAnnexHtml(contract, { ...base, signDate: '02/12/2026', title: 'T', contentSummary: 'N', adjustmentAmount: 0, items: [], status: 'DRAFT' }),
    acceptance: buildAcceptanceHtml(contract, { ...base, type: 'ACCEPTANCE', batchNumber: 1, title: 'T', location: 'HN', items: [], acceptedValue: 1, notes: '', status: 'PENDING' }),
    handover: buildAcceptanceHtml(contract, { ...base, type: 'HANDOVER', batchNumber: 1, title: 'T', location: 'HN', items: [], acceptedValue: 1, notes: '', status: 'PENDING' }),
    payment: buildPaymentRequestHtml(contract, { ...base, batchNumber: 1, dueDate: '03/12/2026', milestoneName: 'M', requestedAmount: 1, amountInWords: '', supportingDocs: 'D', bankAccountInfo: '', status: 'PENDING' }),
    liquidation: buildLiquidationHtml(contract, { ...base, totalContractValue: 1, totalAnnexAdjustment: 0, finalContractValue: 1, paidAmount: 0, remainingAmount: 1, paymentTerms: '', qualityEvaluation: '', warrantyCommitment: '', status: 'DRAFT' }),
    asset: buildAssetHandoverHtml({ entity, assetCode: 'TS-1', name: 'Máy', value: 1, assignmentHistory: [{ ...base, handoverCode: 'BB-1', fromPerson: 'P', toPerson: 'Q', toPosition: '', toDepartment: '', location: '', condition: '', purpose: '', giverSignature: signature }] } as unknown as ERPAsset),
  };
}

// 1. Cấu hình: chưa xác nhận thì phải để trống tên và chức danh.
assert.equal(COMPANY_PROFILES.MIG.representativeConfirmed, true);
assert.equal(COMPANY_PROFILES.MIG.representativeName, 'Ông Sử Từ Tân');
assert.equal(COMPANY_PROFILES.MIG.representativeTitle, 'Tổng Giám đốc');
// Anh Thắng xác nhận ngày 23/12/2026.
const CONFIRMED = { MVN: 'Ông Hà Trần Minh', MSG: 'Ông Nguyễn Quang Huy' } as const;
for (const profile of Object.values(COMPANY_PROFILES)) {
  assert.equal(Boolean(profile.representativeName && profile.representativeTitle), profile.representativeConfirmed, profile.id);
}

// 2. MIG giữ nguyên.
assert.equal(representativeSignature('MIG')?.signerName, 'Ông Sử Từ Tân');
assert.equal(representativeSignature('MIG')?.hasRedSeal, true);
assert.equal(representativeSignature(undefined)?.signerName, 'Ông Sử Từ Tân');
assert.equal(mayAutoSignFor('MIG', 'Người khác'), true);
assert.equal(inheritedPartyBSignature(contractOf('MIG', oldSignature)), oldSignature);
assert.equal(hasWrongRepresentative('MIG', oldSignature), false);
for (const [name, html] of Object.entries(papers('MIG', representativeSignature('MIG')))) {
  assert.ok(html.includes(OLD_NAME) && html.includes('Tổng Giám đốc'), name);
  assert.ok(html.includes(COMPANY_PROFILES.MIG.taxId) && html.includes('CÔNG TY MIG'), name);
  assert.ok(!html.includes('Cảnh báo') && !html.includes(FILL_BY_HAND_NOTE), name);
}

for (const entity of ['MVN', 'MSG'] as const) {
  const profile = getCompanyProfile(entity);
  const real = { ...profile };
  assert.equal(representativeLabel(profile), `${CONFIRMED[entity]} (Giám đốc)`);
  for (const [name, html] of Object.entries(papers(entity, representativeSignature(entity), oldSignature))) {
    assert.ok(html.includes(CONFIRMED[entity]) && html.includes('Giám đốc') && !html.includes('Tổng Giám đốc'), `${entity} ${name}`);
    assert.ok(!html.includes(OLD_NAME) && !html.includes(BLANK_LINE) && !html.includes('Cảnh báo'), `${entity} ${name}`);
  }
  assert.ok(papers(entity, oldSignature).payment.includes('Hãy lập lại giấy mới'));
  assert.equal(mayAutoSignFor(entity, CONFIRMED[entity]), true);
  assert.equal(mayAutoSignFor(entity, 'Sử Từ Tân'), false);

  // Các mục 3 đến 5 giữ cho trường hợp một pháp nhân chưa có người đại diện được xác nhận.
  Object.assign(profile, { representativeConfirmed: false, representativeName: '', representativeTitle: '' });
  // 3. Giấy mới: đúng pháp nhân, không có tên và chữ ký của người đại diện MIG, có chỗ điền tay.
  assert.equal(representativeSignature(entity), undefined);
  assert.equal(representativeLabel(profile), 'Chưa xác nhận');
  for (const [name, html] of Object.entries(papers(entity, undefined, oldSignature))) {
    const at = `${entity} ${name}`;
    assert.ok(!html.includes(OLD_NAME), at);
    assert.ok(html.includes(profile.upperName) && html.includes(profile.taxId), at);
    assert.ok(!html.includes(COMPANY_PROFILES.MIG.taxId) && !html.includes(COMPANY_PROFILES.MIG.bankAccount), at);
    assert.ok(!html.includes('CÔNG TY MIG'), at);
    assert.ok(html.includes(`Họ và tên: ${BLANK_LINE}`) && html.includes(`Chức danh: ${BLANK_LINE}`), at);
    assert.ok(html.includes(FILL_BY_HAND_NOTE) && !html.includes('alt="Chữ ký Bên B'), at);
    assert.ok(!html.includes('Cảnh báo'), at);
  }
  // 4. Giấy cũ: giữ nguyên chữ ký đã lưu, có cảnh báo lập lại.
  for (const [name, html] of Object.entries(papers(entity, oldSignature))) {
    assert.ok(html.includes('Cảnh báo') && html.includes('Hãy lập lại giấy mới'), `${entity} ${name}`);
    assert.ok(html.includes('alt="Chữ ký Bên B'), `${entity} ${name}`);
  }
  for (const name of ['Ông Sử Từ Tân', 'ThS. Sử Từ Tân', 'sử từ tân', 'Sử Từ Tân'.normalize('NFD')]) {
    assert.equal(isWrongRepresentativeName(entity, name), true, name);
  }
  assert.equal(isWrongRepresentativeName(entity, 'Nguyễn Văn A'), false);
  assert.equal(wrongRepresentativeWarning(entity, undefined), '');
  // Người khác ký tay trên cổng ký số thì in đúng tên người đó.
  const byHand = { ...oldSignature, signerName: 'Nguyễn Văn A', signerTitle: 'Giám đốc', method: 'draw' as const, hasRedSeal: false };
  const signed = papers(entity, byHand).payment;
  assert.ok(signed.includes('Nguyễn Văn A') && !signed.includes(BLANK_LINE) && !signed.includes('Cảnh báo'));
  // 5. Duyệt không tự ký, chữ ký cũ của hợp đồng không lan sang giấy mới.
  assert.equal(mayAutoSignFor(entity, 'Sử Từ Tân'), false);
  assert.equal(inheritedPartyBSignature(contractOf(entity, oldSignature)), undefined);
  assert.ok(!decodeURIComponent(generateAutoSignatureDataUrl('', '', true, entity)).includes(OLD_NAME));
  assert.ok(generateRedSealSvgString(entity).includes(profile.taxId));

  // 6. Khi có xác nhận: chỉ sửa trong company.ts, mọi giấy tự có tên mới.
  const before = { ...profile };
  try {
    Object.assign(profile, { representativeConfirmed: true, representativeName: 'Ông Người Mới', representativeTitle: 'Giám đốc' });
    const signature = representativeSignature(entity);
    assert.equal(signature?.signerName, 'Ông Người Mới');
    for (const [name, html] of Object.entries(papers(entity, signature, oldSignature))) {
      assert.ok(html.includes('Ông Người Mới') && !html.includes(BLANK_LINE) && !html.includes(OLD_NAME), `${entity} ${name}`);
    }
    assert.ok(papers(entity, oldSignature).payment.includes('Cảnh báo'));
    assert.equal(mayAutoSignFor(entity, 'Người Mới'), true);
    assert.equal(mayAutoSignFor(entity, 'Sử Từ Tân'), false);
    // Nếu chính ông Sử Từ Tân được xác nhận thì giấy cũ không còn bị cảnh báo.
    Object.assign(profile, { representativeName: 'Ông Sử Từ Tân' });
    assert.equal(hasWrongRepresentative(entity, oldSignature), false);
  } finally {
    Object.assign(profile, before);
  }
  Object.assign(profile, real);
}

// 7. Phiếu thu cũng theo pháp nhân.
const director = (entity: Entity) =>
  buildReceiptVoucher({ code: 'PT-1', date: '02/12/2026', amount: 1, entity } as never, undefined, [])
    .signatures.find((item) => item.title === 'Giám đốc')?.name;
assert.equal(director('MIG'), 'Ông Sử Từ Tân');
assert.equal(director('MVN'), 'Ông Hà Trần Minh');
assert.equal(director('MSG'), 'Ông Nguyễn Quang Huy');

// 8. Không màn hình nào dùng lại cấu hình cố định của MIG.
const offenders: string[] = [];
const walk = (dir: string) => {
  for (const item of readdirSync(dir)) {
    const path = join(dir, item);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(item) && !/\.test\.ts$/.test(item) && readFileSync(path, 'utf8').includes('COMPANY_CONFIG')) offenders.push(path);
  }
};
walk('src');
assert.deepEqual(offenders.sort(), ['src/config/company.ts', 'src/data/erpSeedData.ts']);

console.log('companyRepresentative.test.ts: all assertions passed');

// Kế toán trưởng không trùng người đại diện; chưa có tên thì phiếu thu để trống.
for (const entity of ['MIG', 'MVN', 'MSG'] as const) {
  const profile = getCompanyProfile(entity);
  assert.notEqual(profile.chiefAccountant, profile.representativeName, entity);
}
const msgReceipt = buildReceiptVoucher({ id: 'p', code: 'PT-01', date: '02/12/2026', amount: 1, entity: 'MSG' } as never, undefined, []);
assert.equal(msgReceipt.signatures.find((s) => s.title === 'Kế toán trưởng')?.name, '');
