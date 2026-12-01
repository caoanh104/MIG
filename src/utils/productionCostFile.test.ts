import assert from 'node:assert/strict';
import {
  PCOST_MAX_BYTES,
  PCOST_XLSX_TYPE,
  productionCostExcel,
  productionCostFileIssue,
  productionCostFileName,
  productionCostLeaf,
} from './productionCostFile';

const xlsx = PCOST_XLSX_TYPE;

assert.equal(productionCostFileIssue({ name: 'gia-thanh.xlsx', type: xlsx, size: 1200 }), '');
assert.equal(productionCostFileIssue({ name: 'gia-thanh.xlsx', type: '', size: 1200 }), '');
assert.equal(productionCostFileIssue({ name: 'C:\\tep\\gia-thanh.xlsx', type: xlsx, size: PCOST_MAX_BYTES - 1 }), '');
assert.match(productionCostFileIssue({ name: 'gia-thanh.xls', type: xlsx, size: 10 }), /Excel/);
assert.match(productionCostFileIssue({ name: 'gia-thanh.xlsx', type: 'text/plain', size: 10 }), /Excel/);
assert.match(productionCostFileIssue({ name: 'gia-thanh.xlsx', type: xlsx, size: 0 }), /10 MB/);
assert.match(productionCostFileIssue({ name: 'gia-thanh.xlsx', type: xlsx, size: PCOST_MAX_BYTES }), /10 MB/);
assert.match(productionCostFileIssue({ name: '../gia-thanh.xlsx', type: xlsx, size: 10 }), /Excel/);

assert.equal(productionCostFileName('C:\\tep\\Báo giá.xlsx'), 'Báo giá.xlsx');
assert.equal(productionCostFileName('bang-tinh'), 'bang-tinh.xlsx');
assert.equal(productionCostLeaf().endsWith('.xlsx'), true);

const path = 'mig-pcost/MIG/pcost-lead-01/sx-1/bangtinh.xlsx';
const file = { name: 'Báo giá.xlsx', storagePath: path, contentType: xlsx, size: 1200, uploaderUid: 'sx-1' };
assert.equal(productionCostExcel({ id: 'pcost-lead-01', attachments: [file] })?.name, 'Báo giá.xlsx');
assert.equal(productionCostExcel({ id: 'pcost-lead-01' }), null);
assert.equal(productionCostExcel({ id: 'pcost-lead-01', attachments: [] }), null);
assert.equal(productionCostExcel({ id: 'pcost-other', attachments: [file] }), null);
assert.equal(productionCostExcel({ id: 'pcost-lead-01', attachments: [{ ...file, contentType: 'text/plain' }] }), null);
assert.equal(productionCostExcel({ id: 'pcost-lead-01', attachments: [{ ...file, storagePath: 'mig-orders/MIG/pcost-lead-01/sx-1/bangtinh.xlsx' }] }), null);

console.log('productionCostFile.test.ts: ok');
