/** Chạy: tsx src/utils/financeScreenSafety.test.ts — rà mã nguồn màn Tài chính, không cần trình duyệt. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../components/erp/${path}`, import.meta.url), 'utf8');
const manager = read('FinanceManager.tsx');

// Phiếu thu không tự sinh số tham chiếu ngân hàng: số này in lên phiếu và phải do người lập nhập theo sao kê.
assert.ok(!/TCB-FT/.test(manager), 'không còn số tham chiếu mẫu');
assert.ok(!/Math\.random\(\)[^\n]*\n?[^\n]*bankRef|bankRef[^\n]*Math\.random/i.test(manager), 'số tham chiếu không sinh ngẫu nhiên');
assert.match(manager, /const \[rBankRef, setRBankRef\] = useState\(''\)/);
assert.match(manager, /id="receipt-bank-ref"/, 'có ô nhập số tham chiếu');

// Số tiền mặc định trên phiếu thu, phiếu chi là 0: bấm lưu mà chưa nhập thì bị chặn (resolvePosting đòi số tiền > 0).
assert.match(manager, /const \[rAmount, setRAmount\] = useState<number>\(0\)/);
assert.match(manager, /const \[eAmount, setEAmount\] = useState<number>\(0\)/);
assert.match(manager, /const \[eRecipient, setERecipient\] = useState\(''\)/);

// Tên collection không hiện trên giao diện.
for (const name of ['erp_payments', 'erp_expenses', 'erp_contracts', 'erp_finance_entries']) {
  assert.ok(!new RegExp(`\\(${name}\\)|<code>${name}</code>`).test(manager), `${name} không nằm trong chữ hiển thị`);
}

// Lỗi lưu đi qua saveErrorText: lớp ghi Firestore ném chuỗi JSON có email và đường dẫn tài liệu.
const screens = [
  'FinanceManager.tsx',
  'finance/AdvancePanel.tsx',
  'finance/CostingPanel.tsx',
  'finance/FixedAssetsPanel.tsx',
  'finance/FinancialReportsPanel.tsx',
  'finance/InvoicePanel.tsx',
  'finance/purchase/InputInvoiceForm.tsx',
  'finance/purchase/InputInvoiceList.tsx',
  'finance/purchase/InputVatView.tsx',
  'finance/purchase/PayablesView.tsx',
  'finance/BankBooksPanel.tsx',
  'finance/ReceivablesPanel.tsx',
  'fulfillment/AfterSaleSection.tsx'
];
for (const path of screens) {
  const source = path === 'FinanceManager.tsx' ? manager : read(path);
  assert.match(source, /saveErrorText\(/, `${path} dùng saveErrorText`);
  assert.ok(
    !/instanceof Error \? \w+\.message : 'Không (lưu|trình) được/.test(source),
    `${path} không hiện nguyên văn lỗi lưu`
  );
}

console.log('financeScreenSafety: ok');
