/**
 * Firestore Security Rules Test Suite (Dirty Dozen Verification)
 */
export interface SecurityTestCase {
  name: string;
  collection: string;
  docId: string;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    name: '1. Oversized ID Poisoning',
    collection: 'erp_contracts',
    docId: 'a'.repeat(150),
    payload: { id: 'a'.repeat(150), code: 'HD-01', partnerName: 'Partner A' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '2. Missing Required Fields (Quote)',
    collection: 'erp_quotes',
    docId: 'qt-01',
    payload: { id: 'qt-01' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '3. Missing Required Fields (Contract)',
    collection: 'erp_contracts',
    docId: 'ct-01',
    payload: { id: 'ct-01', code: '01/HDKT' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '4. Type Confusion (Contract Value)',
    collection: 'erp_contracts',
    docId: 'ct-01',
    payload: { id: 'ct-01', code: '01/HDKT', partnerName: 'AVIC', value: 'NOT_A_NUMBER' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '5. String Bomb (Customer Name)',
    collection: 'erp_customers',
    docId: 'cust-01',
    payload: { id: 'cust-01', name: 'X'.repeat(500) },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '6. Negative Payment Amount',
    collection: 'erp_payments',
    docId: 'pay-01',
    payload: { id: 'pay-01', code: 'PT-01', amount: -500000 },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '7. Unprotected Collection Write',
    collection: 'shadow_collection',
    docId: 'doc-01',
    payload: { hacked: true },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '8. Invalid Entity Code Length',
    collection: 'erp_customers',
    docId: 'cust-02',
    payload: { id: 'cust-02', name: 'Valid Name', entity: 'E'.repeat(50) },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '9. Missing Asset Code',
    collection: 'erp_assets',
    docId: 'ast-01',
    payload: { id: 'ast-01', name: 'Oscilloscope' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '10. Task Progress Out of Bounds',
    collection: 'erp_tasks',
    docId: 'tsk-01',
    payload: { id: 'tsk-01', title: 'Test PCB', progress: 250 },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '11. Missing Employee Code',
    collection: 'erp_employees',
    docId: 'emp-01',
    payload: { id: 'emp-01', fullName: 'Nguyen Van A' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    name: '12. Lead Estimated Value Type Poisoning',
    collection: 'erp_leads',
    docId: 'lead-01',
    payload: { id: 'lead-01', title: 'Deal', customerName: 'EVN', estimatedValue: true },
    expectedResult: 'PERMISSION_DENIED'
  }
];
