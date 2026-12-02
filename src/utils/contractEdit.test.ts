import assert from 'node:assert/strict';
import type { ERPContract } from '../types/erp';
import {
  CONTRACT_SIGNED_LOCK_NOTE,
  DUPLICATE_CONTRACT_CODE_MESSAGE,
  applyContractForm,
  contractCodeTaken,
  contractEditLocked,
  contractPeriodForSignDate,
  contractSignDateValue,
  isContractSignDate,
  type ContractFormValues
} from './contractEdit';

const signed = {
  signed: true,
  signerName: 'A',
  signerTitle: 'GĐ',
  signedAt: '01/12/2026',
  signatureDataUrl: 'data:image/svg+xml,signed',
  method: 'auto' as const,
  hasRedSeal: true
};

function contract(overrides: Partial<ERPContract> = {}): ERPContract {
  return {
    id: 'ct-1',
    code: '01/2026/HĐKT/MIG',
    signDate: '01/12/2026',
    partnerName: 'Công ty A',
    partnerTaxId: '0100000001',
    partnerAddress: 'Hà Nội',
    partnerRep: 'Nguyễn A',
    partnerPosition: 'Giám đốc',
    partnerPhone: '0900000001',
    partnerBank: 'VCB 001',
    customerId: 'cust-a',
    customerEmail: 'a@congty.vn',
    entity: 'MIG',
    description: 'Cung cấp thiết bị',
    value: 1000,
    paidAmount: 200,
    period: '01/12/2026 - 31/12/2026',
    status: 'pending',
    itemsSummary: '1 bộ',
    paymentTerms: 'Tạm ứng 30%',
    deliveryLocation: 'Hà Nội',
    warrantyMonths: 24,
    items: [],
    annexes: [],
    acceptances: [],
    paymentRequests: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  };
}

const form = (overrides: Partial<ContractFormValues> = {}): ContractFormValues => ({
  code: ' 09/2026/HĐKT/MIG-B2B ',
  signDate: ' 2/12/2026 ',
  description: 'Hạng mục mới',
  value: 3500000,
  paymentTerms: 'Thanh toán 2 đợt',
  customer: {
    id: 'cust-b',
    name: 'Công ty B',
    taxId: '0100000002',
    address: 'Đà Nẵng',
    representative: 'Trần B',
    position: 'Tổng giám đốc',
    phone: '0900000002',
    email: 'b@congty.vn',
    bankAccount: ''
  },
  ...overrides
});

assert.equal(CONTRACT_SIGNED_LOCK_NOTE, 'Hợp đồng đã ký số, không thể chỉnh sửa');

assert.equal(contractEditLocked(contract()), false);
assert.equal(contractEditLocked(contract({ partyASignature: { ...signed, hasRedSeal: false } })), true);
assert.equal(
  contractEditLocked(contract({ quoteId: 'qt-1', partyASignature: { ...signed, hasRedSeal: false } })),
  false
);
assert.equal(
  contractEditLocked(
    contract({ convertedFromQuoteId: 'qt-2', partyASignature: { ...signed, hasRedSeal: false, signatureDataUrl: 'data:image/svg+xml,a' } })
  ),
  false
);
assert.equal(contractEditLocked(contract({ partyBSignature: { ...signed, hasRedSeal: false } })), true);
assert.equal(contractEditLocked(contract({ partyBSignature: { ...signed, signed: false, hasRedSeal: true, signatureDataUrl: '' } })), true);
assert.equal(contractEditLocked(contract({ partyASignature: { ...signed, signed: false, hasRedSeal: true, signatureDataUrl: '' } })), true);
assert.equal(
  contractEditLocked(contract({ partyBSignature: { ...signed, signed: false, hasRedSeal: false } })),
  true
);
assert.equal(contractEditLocked({ status: 'completed' }), true);
assert.equal(contractEditLocked({ status: 'ACTIVE' }), true);
assert.equal(contractEditLocked({ status: 'SIGNED' }), true);
assert.equal(contractEditLocked({ status: 'signed' }), true);
assert.equal(contractEditLocked(contract({ status: 'active' })), false);
assert.equal(
  contractEditLocked(
    contract({
      quoteId: 'qt-1',
      partyASignature: signed,
      partyBSignature: signed
    })
  ),
  true
);

const now = new Date('2026-12-02T04:00:00.000Z');
assert.equal(contractSignDateValue('  20/10/2025  ', now), '20/10/2025');
assert.equal(contractSignDateValue('   ', now), now.toLocaleDateString('vi-VN'));
assert.equal(isContractSignDate('2/12/2026'), true);
assert.equal(isContractSignDate('02/12/2026'), true);
assert.equal(isContractSignDate('15/3/2026'), true);
assert.equal(isContractSignDate('29/02/2024'), true);
assert.equal(isContractSignDate('29/02/2025'), false);
assert.equal(isContractSignDate('31/04/2026'), false);
assert.equal(isContractSignDate('00/1/2026'), false);
assert.equal(isContractSignDate('2026-03-15'), false);
assert.equal(isContractSignDate(''), false);

const codes = [
  { id: 'ct-1', code: ' 01/2026/HĐKT/MIG ' },
  { id: 'ct-2', code: '09/2026/HĐKT/MIG-B2B' }
];
assert.equal(DUPLICATE_CONTRACT_CODE_MESSAGE, 'Số hợp đồng đã tồn tại, vui lòng chọn số khác');
assert.equal(contractCodeTaken(codes, '09/2026/HĐKT/MIG-B2B'), true);
assert.equal(contractCodeTaken(codes, ' 09/2026/HĐKT/MIG-B2B '), true);
assert.equal(contractCodeTaken(codes, '09/2026/HĐKT/MIG-B2B', 'ct-2'), false);
assert.equal(contractCodeTaken(codes, '01/2026/HĐKT/MIG', 'ct-9'), true);
assert.equal(contractCodeTaken(codes, 'KHAC/2026'), false);
assert.equal(contractCodeTaken(codes, '   '), false);
assert.equal(contractPeriodForSignDate('01/12/2026 - 31/12/2026', '01/12/2026', '2/12/2026'), '2/12/2026 - 31/12/2026');
assert.equal(contractPeriodForSignDate('Q1/2026 - 31/12/2026', '01/12/2026', '2/12/2026'), 'Q1/2026 - 31/12/2026');

const source = contract({ partyASignature: signed, viewerEmails: ['cu@congty.vn', 'a@congty.vn'] });
const edited = applyContractForm(source, form(), now);
assert.equal(edited.id, 'ct-1');
assert.equal(edited.code, '09/2026/HĐKT/MIG-B2B');
assert.equal(edited.signDate, '2/12/2026');
assert.equal(edited.partnerName, 'Công ty B');
assert.equal(edited.partnerBank, 'Tài khoản Ngân hàng Bên A');
assert.equal(edited.viewerEmails, undefined);
assert.equal(edited.customerEmail, 'b@congty.vn');
assert.equal(edited.value, 3500000);
assert.equal(edited.paidAmount, 200);
assert.equal(edited.status, 'pending');
assert.equal(edited.period, '2/12/2026 - 31/12/2026');
assert.equal(edited.itemsSummary, '1 bộ');
assert.equal(edited.deliveryLocation, 'Hà Nội');
assert.equal(edited.partyASignature, source.partyASignature);
assert.equal(edited.annexes, source.annexes);
assert.equal(edited.updatedAt, now.toISOString());

const sameCustomer = applyContractForm(
  contract({ viewerEmails: ['cu@congty.vn'] }),
  form({
    customer: {
      id: 'cust-a',
      name: 'Công ty A đổi tên',
      taxId: '0100000001',
      address: 'Hà Nội',
      representative: 'Nguyễn A',
      position: 'Giám đốc',
      phone: '0900000001',
      email: '',
      bankAccount: ''
    }
  }),
  now
);
assert.equal(sameCustomer.partnerBank, 'VCB 001');
assert.equal(sameCustomer.customerEmail, 'a@congty.vn');
assert.deepEqual(sameCustomer.viewerEmails, ['cu@congty.vn']);
assert.equal(sameCustomer.partnerName, 'Công ty A đổi tên');
assert.equal(sameCustomer.period, '2/12/2026 - 31/12/2026');

const untouchedPeriod = applyContractForm(
  contract({ signDate: '01/12/2026', period: 'Q1/2026 - 31/12/2026' }),
  form({ signDate: '15/3/2026' }),
  now
);
assert.equal(untouchedPeriod.signDate, '15/3/2026');
assert.equal(untouchedPeriod.period, 'Q1/2026 - 31/12/2026');
