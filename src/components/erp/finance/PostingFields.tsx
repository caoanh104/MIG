import React from 'react';
import { bankAccountLabel, vietnamToday } from '../../../accounting/bankCatalogue';
import { bankCodeIssue, findBankSource } from '../../../accounting/bankSide';
import { selectableBanks } from '../../../accounting/bankSources';
import { chartLabel } from '../../../accounting/chartOfAccounts';
import { defaultAccounts, vndEquivalent } from '../../../accounting/posting';
import type { BankSource, ChartAccount, CompanyEntity, LedgerCurrency, PayMethod, PostingDraft, VoucherKind } from '../../../accounting/types';
import { Modal } from '../../common/Modal';
import { AccountSelect } from './AccountSelect';

export type BankSetupTarget = 'banks' | 'chart';

interface PostingFieldsProps {
  voucherKind: VoucherKind;
  method: PayMethod;
  category?: string;
  banks: readonly BankSource[];
  draft: PostingDraft;
  onChange: (patch: Partial<PostingDraft>) => void;
  vndAmount: number;
  onVndAmount?: (amount: number) => void;
  amountLocked: boolean;
  /** Khi số VNĐ đã khóa nhưng phiếu thu chưa có dòng sổ, vẫn cho nhập lại USD. */
  currencyLocked?: boolean;
  /** Hệ thống tài khoản hiệu lực của pháp nhân trên phiếu. */
  accounts?: readonly ChartAccount[];
  /** Pháp nhân ghi sổ, để câu báo thiếu tài khoản chỉ đúng nơi cần khai. */
  entity: CompanyEntity;
  /** Sổ kế toán chưa tải xong thì chưa kết luận là thiếu tài khoản. */
  ledger: 'ready' | 'loading' | 'failed';
  /** Đóng phiếu và mở tab khai tài khoản. */
  onOpenBankSetup: (target: BankSetupTarget) => void;
}

export const PostingFields: React.FC<PostingFieldsProps> = ({
  voucherKind,
  method,
  category,
  banks,
  draft,
  onChange,
  vndAmount,
  onVndAmount,
  amountLocked,
  currencyLocked = false,
  accounts,
  entity,
  ledger,
  onOpenBankSetup
}) => {
  const lockCurrency = amountLocked && currencyLocked;
  const currencyBanks = selectableBanks(banks, draft.currency, draft.bankAccountId);
  const selectedBank = findBankSource(banks, draft.bankAccountId);
  const moneySide = voucherKind === 'PHIEU_THU' ? 'debitAccount' : 'creditAccount';
  const applyDefaults = (patch: Partial<PostingDraft>) => {
    const nextCurrency = patch.currency || draft.currency;
    const nextBankId = patch.bankAccountId !== undefined ? patch.bankAccountId : draft.bankAccountId;
    const found = findBankSource(banks, nextBankId);
    const bank = found?.currency === nextCurrency ? found : undefined;
    const accounts = defaultAccounts({
      voucherKind,
      method,
      currency: nextCurrency,
      category,
      bankLedgerAccount: bank?.ledgerAccount
    });
    onChange({ ...patch, ...accounts, manualAccounts: false, bankAccountId: bank?.id || '' });
  };

  const changeCurrency = (currency: LedgerCurrency) => {
    if (draft.manualAccounts) {
      const bank = selectedBank;
      onChange({
        currency,
        exchangeRate: currency === 'VND' ? 1 : 0,
        bankAccountId: bank && bank.currency === currency ? bank.id : ''
      });
      return;
    }
    applyDefaults({ currency, exchangeRate: currency === 'VND' ? 1 : 0 });
  };

  const changeBank = (bankAccountId: string) => {
    if (!draft.manualAccounts) {
      applyDefaults({ bankAccountId });
      return;
    }
    // Định khoản đã sửa tay: giữ TK đối ứng, chỉ đổi TK bên tiền khi nó không thuộc ngân hàng vừa chọn.
    const bank = findBankSource(banks, bankAccountId);
    const keep = !bank || bankCodeIssue(draft[moneySide], bank, banks, voucherKind) === null;
    onChange(keep ? { bankAccountId } : { bankAccountId, [moneySide]: bank.ledgerAccount, manualAccounts: true });
  };

  const changeAccount = (side: 'debitAccount' | 'creditAccount', code: string) => {
    const patch: Partial<PostingDraft> = { [side]: code, manualAccounts: true };
    if (side === moneySide && method === 'Chuyển khoản Ngân hàng' && !selectedBank) {
      const owner = selectableBanks(banks, draft.currency).find((bank) => bank.chartCodes?.includes(code));
      if (owner) patch.bankAccountId = owner.id;
    }
    onChange(patch);
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">Định khoản Nợ / Có</div>
        <button
          type="button"
          onClick={() => applyDefaults({})}
          className="text-[11px] font-semibold text-blue-700 hover:underline"
        >
          Dùng định khoản mặc định
        </button>
      </div>
      <div>
        <label htmlFor={`${voucherKind}-entry-date`} className="block font-semibold text-slate-700 mb-1">Ngày hạch toán</label>
        <input
          id={`${voucherKind}-entry-date`}
          type="date"
          max={vietnamToday().iso}
          value={draft.entryDate || ''}
          onChange={(event) => onChange({ entryDate: event.target.value })}
          className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
        />
        <p className="mt-1 text-[11px] text-slate-500">
          Ngày {voucherKind === 'PHIEU_THU' ? 'tiền về' : 'chi tiền'} thực tế, quyết định phiếu vào báo cáo tháng nào. Để trống thì lấy ngày trên phiếu.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Loại tiền</label>
          <select
            value={draft.currency}
            disabled={lockCurrency}
            onChange={(event) => changeCurrency(event.target.value === 'USD' ? 'USD' : 'VND')}
            className="w-full p-2.5 bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
          >
            <option value="VND">VND</option>
            <option value="USD">USD</option>
          </select>
        </div>
        {draft.currency === 'VND' ? (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Số tiền (VNĐ)</label>
            {amountLocked || !onVndAmount ? (
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg font-mono font-bold">
                {Math.round(vndAmount).toLocaleString('vi-VN')} đ
              </div>
            ) : (
              <input
                type="number"
                min={0}
                required
                value={vndAmount || ''}
                onChange={(event) => onVndAmount(Number(event.target.value))}
                className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
              />
            )}
          </div>
        ) : (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Số tiền (USD)</label>
            {lockCurrency ? (
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg font-mono font-bold">
                {draft.originalAmount.toLocaleString('en-US')} USD
              </div>
            ) : (
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={draft.originalAmount || ''}
                onChange={(event) => {
                  const originalAmount = Number(event.target.value);
                  onChange({ originalAmount });
                  if (onVndAmount) onVndAmount(vndEquivalent(originalAmount, draft.exchangeRate));
                }}
                className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
              />
            )}
          </div>
        )}
      </div>
      {draft.currency === 'USD' && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tỷ giá (VND / 1 USD)</label>
            {lockCurrency ? (
              <div className="p-2.5 bg-white border border-slate-200 rounded-lg font-mono">
                {draft.exchangeRate.toLocaleString('vi-VN')}
              </div>
            ) : (
              <input
                type="number"
                min={0}
                step="1"
                required
                value={draft.exchangeRate || ''}
                onChange={(event) => {
                  const exchangeRate = Number(event.target.value);
                  onChange({ exchangeRate });
                  if (onVndAmount) onVndAmount(vndEquivalent(draft.originalAmount, exchangeRate));
                }}
                className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-mono"
              />
            )}
          </div>
          <div>
            <div className="block font-semibold text-slate-700 mb-1">Quy đổi</div>
            <div className="p-2.5 bg-white border border-slate-200 rounded-lg font-mono">
              {amountLocked
                ? `${Math.round(vndAmount).toLocaleString('vi-VN')} đ trên phiếu`
                : `${vndEquivalent(draft.originalAmount, draft.exchangeRate).toLocaleString('vi-VN')} đ`}
              {amountLocked && !lockCurrency ? '. Số USD nhân tỷ giá phải đúng số này.' : ''}
            </div>
          </div>
        </div>
      )}
      {method === 'Chuyển khoản Ngân hàng' && (
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Tài khoản ngân hàng</label>
          {currencyBanks.length === 0 ? (
            <MissingBank entity={entity} currency={draft.currency} ledger={ledger} onOpen={onOpenBankSetup} />
          ) : (
            <select
              value={selectedBank && selectedBank.currency === draft.currency ? selectedBank.id : ''}
              aria-label="Tài khoản ngân hàng"
              onChange={(event) => changeBank(event.target.value)}
              className="w-full p-2.5 bg-white border border-slate-300 rounded-lg"
            >
              <option value="">Chọn tài khoản</option>
              {currencyBanks.map((account) => (
                <option key={account.id} value={account.id}>
                  {bankAccountLabel(account)} · TK {account.ledgerAccount}
                  {account.selectable === false ? ' (ngừng theo dõi)' : ''}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <AccountSelect
          id={`${voucherKind}-debit`}
          label="TK Nợ"
          value={draft.debitAccount}
          accounts={accounts}
          onChange={(code) => changeAccount('debitAccount', code)}
        />
        <AccountSelect
          id={`${voucherKind}-credit`}
          label="TK Có"
          value={draft.creditAccount}
          accounts={accounts}
          onChange={(code) => changeAccount('creditAccount', code)}
        />
      </div>
      <p className="text-[11px] text-slate-500">
        {chartLabel(draft.debitAccount, accounts) || 'Chưa chọn Nợ'} / {chartLabel(draft.creditAccount, accounts) || 'Chưa chọn Có'}
        {voucherKind === 'PHIEU_THU' && method === 'Chuyển khoản Ngân hàng' ? ' · Phiếu thu tiền gửi mặc định Nợ 112x / Có 131.' : ''}
      </p>
    </div>
  );
};

function MissingBank(props: {
  entity: CompanyEntity;
  currency: LedgerCurrency;
  ledger: 'ready' | 'loading' | 'failed';
  onOpen: (target: BankSetupTarget) => void;
}) {
  if (props.ledger !== 'ready') {
    return (
      <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2">
        {props.ledger === 'loading'
          ? 'Đang tải danh sách tài khoản ngân hàng.'
          : 'Không tải được sổ kế toán nên chưa có danh sách tài khoản ngân hàng. Tải lại trang rồi thử lại.'}
      </p>
    );
  }
  return (
    <div className="space-y-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
      <p>
        {props.entity} chưa có tài khoản ngân hàng {props.currency}. Khai số tài khoản ở Sổ tiền gửi, mục Danh mục tài khoản, hoặc
        thêm tài khoản con của {props.currency === 'USD' ? '1122' : '1121'} ở Hệ thống tài khoản. Khai xong quay lại lập phiếu.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => props.onOpen('banks')}
          className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-bold"
        >
          Mở Sổ tiền gửi để khai
        </button>
        <button
          type="button"
          onClick={() => props.onOpen('chart')}
          className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white font-bold"
        >
          Mở Hệ thống tài khoản
        </button>
      </div>
    </div>
  );
}

export function PostingDialog(props: PostingFieldsProps & {
  title: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal open onClose={props.onClose} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="bg-slate-900 text-white px-5 py-3.5">
          <h4 className="text-sm font-bold">{props.title}</h4>
        </div>
        <form
          className="p-5 space-y-3 text-xs"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
        >
          <PostingFields {...props} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={props.onClose} className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold">
              Hủy
            </button>
            <button type="submit" disabled={props.saving} className="px-5 py-2 bg-blue-700 text-white rounded-lg font-bold disabled:opacity-60">
              {props.saving ? 'Đang lưu...' : 'Lưu định khoản'}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

// Hệ thống tài khoản: đồng bộ lại AI Studio (15/12/2026)
