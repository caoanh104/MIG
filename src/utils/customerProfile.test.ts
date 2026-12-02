import assert from 'node:assert/strict';
import type { ERPCustomer } from '../types/erp';
import {
  UNASSIGNED_ASSIGNEE_LABEL,
  applyCustomerProfileEdit,
  assignmentHistoryParty,
  customerAssigneeLabel,
  customerPlainField,
  customerPointOfContactSummary,
  isCompanyEmail,
  otherCustomerWithTaxId,
  type CustomerProfileEditInput
} from './customerProfile';

function customer(overrides: Partial<ERPCustomer> = {}): ERPCustomer {
  return {
    id: 'cust-299',
    code: 'KH-299',
    name: 'Công ty A',
    taxId: '0100000299',
    address: 'Hà Nội',
    representative: 'Nguyễn A',
    position: 'Giám đốc',
    phone: '0900000000',
    email: 'a@congty.vn',
    bankAccount: '001',
    category: 'Doanh nghiệp B2B Nội địa',
    entity: 'MIG',
    industry: '',
    leadSource: '',
    assignedTo: '',
    contacts: [
      {
        id: 'cnt-1',
        fullName: 'Nguyễn A',
        position: 'Giám đốc',
        phone: '0900000000',
        email: 'a@congty.vn',
        decisionRole: 'DECISION_MAKER',
        isPrimary: true
      }
    ],
    assignmentHistory: [
      {
        id: 'asg-1',
        date: '01/12/2026',
        fromAssignee: 'Trần B',
        toAssignee: 'Lê C',
        reason: 'Bàn giao'
      }
    ],
    viewerEmails: ['a@congty.vn'],
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  };
}

function input(overrides: Partial<CustomerProfileEditInput> = {}): CustomerProfileEditInput {
  return {
    name: 'Công ty A sửa',
    taxId: '0100000486',
    address: 'Hải Phòng',
    representative: 'Phạm D',
    position: 'Tổng giám đốc',
    phone: '0911111111',
    email: 'lienhe@congty.vn',
    bankAccount: '123-VCB',
    category: 'Tập đoàn Viễn thông / Điện lực',
    industry: 'Điện lực',
    leadSource: 'Giới thiệu',
    assignedTo: 'Trần Quốc Bảo',
    pointOfContact: 'ASSIGNEE',
    pmFullName: '',
    pmEmail: '',
    ...overrides
  };
}

const meta = { updatedAt: '2026-12-02T03:00:00.000Z', updatedBy: 'Nguyễn Lan' };

function saved(result: ReturnType<typeof applyCustomerProfileEdit>): ERPCustomer {
  if (!result.ok) throw new Error(result.message);
  return result.customer;
}

assert.equal(isCompanyEmail('pm@congty.vn'), true);
assert.equal(isCompanyEmail('  pm@congty.vn  '), true);
assert.equal(isCompanyEmail('pm.name@cong-ty.com.vn'), true);
assert.equal(isCompanyEmail(''), false);
assert.equal(isCompanyEmail('khong-phai-email'), false);
assert.equal(isCompanyEmail('a@b'), false);
assert.equal(isCompanyEmail('a@@congty.vn'), false);
assert.equal(isCompanyEmail('pm @congty.vn'), false);
assert.equal(isCompanyEmail('@congty.vn'), false);
assert.equal(isCompanyEmail(`${'a'.repeat(191)}@congty.vn`), false);

assert.equal(customerAssigneeLabel(''), UNASSIGNED_ASSIGNEE_LABEL);
assert.equal(customerAssigneeLabel('   '), UNASSIGNED_ASSIGNEE_LABEL);
assert.equal(customerAssigneeLabel(undefined), UNASSIGNED_ASSIGNEE_LABEL);
assert.equal(customerAssigneeLabel('Trần Quốc Bảo'), 'Trần Quốc Bảo');
assert.equal(customerPlainField(undefined), '');
assert.equal(customerPlainField('  Điện lực  '), 'Điện lực');

const written = { fromAssignee: 'Trần B', toAssignee: 'Lê C' };
assert.equal(assignmentHistoryParty(written, 'from'), 'Trần B');
assert.equal(assignmentHistoryParty(written, 'to'), 'Lê C');
assert.equal(assignmentHistoryParty({ fromPerson: 'An', fromAssignee: 'Bỏ qua', toPerson: 'Bình' }, 'from'), 'An');
assert.equal(assignmentHistoryParty({ toPerson: 'Bình', toAssignee: 'Bỏ qua' }, 'to'), 'Bình');
assert.equal(assignmentHistoryParty({}, 'from'), UNASSIGNED_ASSIGNEE_LABEL);
assert.equal(assignmentHistoryParty({ fromAssignee: '   ' }, 'from'), UNASSIGNED_ASSIGNEE_LABEL);

const kept = saved(applyCustomerProfileEdit(customer(), input(), meta));
assert.equal(kept.id, 'cust-299');
assert.equal(kept.code, 'KH-299');
assert.equal(kept.entity, 'MIG');
assert.equal(kept.name, 'Công ty A sửa');
assert.equal(kept.taxId, '0100000486');
assert.equal(kept.address, 'Hải Phòng');
assert.equal(kept.bankAccount, '123-VCB');
assert.equal(kept.industry, 'Điện lực');
assert.equal(kept.leadSource, 'Giới thiệu');
assert.equal(kept.assignedTo, 'Trần Quốc Bảo');
assert.equal(kept.category, 'Tập đoàn Viễn thông / Điện lực');
assert.equal(kept.pointOfContact, 'ASSIGNEE');
assert.equal(kept.pmContact, null);
assert.equal(kept.updatedAt, meta.updatedAt);
assert.equal(kept.updatedBy, 'Nguyễn Lan');
assert.equal(kept.contacts?.[0].id, 'cnt-1');
assert.equal(kept.assignmentHistory?.[0].toAssignee, 'Lê C');
assert.deepEqual(kept.viewerEmails, ['a@congty.vn']);

const cleared = saved(
  applyCustomerProfileEdit(
    customer({ industry: 'Cũ', leadSource: 'Cũ', assignedTo: 'Cũ', bankAccount: 'Cũ' }),
    input({ industry: '  ', leadSource: '', assignedTo: '', bankAccount: '', email: '' }),
    meta
  )
);
assert.equal(cleared.industry, '');
assert.equal(cleared.leadSource, '');
assert.equal(cleared.assignedTo, '');
assert.equal(cleared.bankAccount, '');
assert.equal(cleared.email, '');
assert.equal(customerPlainField(cleared.industry), '');
assert.equal(customerAssigneeLabel(cleared.assignedTo), UNASSIGNED_ASSIGNEE_LABEL);

const pm = saved(
  applyCustomerProfileEdit(
    customer(),
    input({
      pointOfContact: 'PM',
      pmFullName: '  Lê Minh PM  ',
      pmEmail: ' pm@congty.vn '
    }),
    meta
  )
);
assert.equal(pm.pointOfContact, 'PM');
assert.deepEqual(pm.pmContact, { fullName: 'Lê Minh PM', email: 'pm@congty.vn' });
assert.equal(customerPointOfContactSummary(pm), 'PM: Lê Minh PM (pm@congty.vn)');

const dropped = saved(
  applyCustomerProfileEdit(
    customer({ pointOfContact: 'PM', pmContact: { fullName: 'Cũ', email: 'cu@congty.vn' } }),
    input({ pointOfContact: 'ASSIGNEE' }),
    meta
  )
);
assert.equal(dropped.pointOfContact, 'ASSIGNEE');
assert.equal(dropped.pmContact, null);
assert.equal(customerPointOfContactSummary(dropped), 'Người phụ trách: Trần Quốc Bảo');
assert.equal(customerPointOfContactSummary(customer()), `Người phụ trách: ${UNASSIGNED_ASSIGNEE_LABEL}`);

for (const bad of [
  input({ pointOfContact: 'PM', pmFullName: '', pmEmail: 'pm@congty.vn' }),
  input({ pointOfContact: 'PM', pmFullName: 'Lê PM', pmEmail: '' }),
  input({ pointOfContact: 'PM', pmFullName: 'Lê PM', pmEmail: 'khong-dung' }),
  input({ name: '  ' }),
  input({ taxId: '' }),
  input({ address: '' }),
  input({ representative: '' }),
  input({ position: '' }),
  input({ email: 'sai' })
]) {
  const result = applyCustomerProfileEdit(customer(), bad, meta);
  assert.equal(result.ok, false);
}

const immutable = saved(
  applyCustomerProfileEdit(
    customer({ code: 'KH-486', entity: 'MVN', id: 'cust-486' }),
    input({ name: 'Tên mới' }),
    { updatedAt: meta.updatedAt, updatedBy: '  ' }
  )
);
assert.equal(immutable.code, 'KH-486');
assert.equal(immutable.entity, 'MVN');
assert.equal(immutable.id, 'cust-486');
assert.equal(immutable.updatedBy, undefined);

const opened = customer();
const newerSnapshot = customer({
  name: 'Tên trên máy chủ',
  contacts: [
    {
      id: 'cnt-new',
      fullName: 'Người mới',
      position: 'PM',
      phone: '0912000000',
      email: 'moi@congty.vn',
      decisionRole: 'INFLUENCER',
      isPrimary: false
    }
  ],
  assignmentHistory: [
    {
      id: 'asg-new',
      date: '02/12/2026',
      fromAssignee: 'Lê C',
      toAssignee: 'Phạm E',
      reason: 'Snapshot mới'
    }
  ]
});
const overlay = saved(applyCustomerProfileEdit(newerSnapshot, input({ name: 'Tên đang gõ' }), meta));
assert.equal(overlay.name, 'Tên đang gõ');
assert.equal(overlay.code, opened.code);
assert.equal(overlay.entity, opened.entity);
assert.equal(overlay.contacts?.[0].id, 'cnt-new');
assert.equal(overlay.assignmentHistory?.[0].id, 'asg-new');
assert.equal(overlay.assignmentHistory?.[0].toAssignee, 'Phạm E');
assert.notEqual(overlay.contacts?.[0].id, opened.contacts?.[0].id);

const self = { id: 'cust-299', code: 'KH-299', taxId: '0100000299' };
const other = { id: 'cust-486', code: 'KH-486', taxId: ' 0100000486 ' };
assert.equal(otherCustomerWithTaxId([self, other], '0100000299', 'cust-299'), undefined);
assert.equal(otherCustomerWithTaxId([self, other], '0100000486', 'cust-299'), other);
assert.equal(otherCustomerWithTaxId([self, other], '  0100000486', 'cust-299')?.code, 'KH-486');
assert.equal(otherCustomerWithTaxId([self, other], '', 'cust-299'), undefined);
