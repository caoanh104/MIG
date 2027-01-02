import React, { useMemo, useState } from 'react';
import { disposalError, lastBookedMonth } from '../../../accounting/assetJournals';
import type { IncreaseSource } from '../../../accounting/assetChecks';
import { blankCard, fromAsset, fromSource, sealCard, withType, type AssetLike } from '../../../accounting/assetDrafts';
import { viFromIso } from '../../../accounting/bankCatalogue';
import {
  ASSET_TYPE_LABELS,
  assetCardError,
  costAccountFits,
  disposalLines,
  expenseAccountFits,
  isPrepaidType,
  lastChargeMonth,
  monthText,
  positionAt,
  smallAssetHint,
  wearAccountFits,
  type AssetCard,
  type AssetCardType
} from '../../../accounting/depreciation';
import type { StoredJournalDoc } from '../../../accounting/generalLedger';
import type { ChartAccount, CompanyEntity } from '../../../accounting/types';

const cls = 'w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs';
const primary = 'px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50';
const ghost = 'px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold disabled:opacity-50';
const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block min-w-0 text-xs ${wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
      <span className="mb-1 block font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

function MoneyInput({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  return (
    <input
      inputMode="numeric"
      aria-label={label}
      value={value ? value.toLocaleString('vi-VN') : ''}
      placeholder="0"
      onChange={(event) => onChange(Number(event.target.value.replace(/\D/g, '').slice(0, 15)) || 0)}
      className={`${cls} text-right font-mono`}
    />
  );
}

/** Tháng và năm là hai ô riêng: ô chọn tháng của trình duyệt không có trên mọi máy. */
export function MonthPick({ value, onChange, label }: { value: string; onChange: (month: string) => void; label: string }) {
  const year = value.slice(0, 4);
  const month = value.slice(5, 7);
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <span className="flex gap-1.5">
      <select aria-label={`${label}: tháng`} value={month} onChange={(event) => onChange(`${year}-${event.target.value}`)} className={`${cls} !w-auto`}>
        {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
          <option key={m} value={m}>
            Tháng {Number(m)}
          </option>
        ))}
      </select>
      <input
        inputMode="numeric"
        aria-label={`${label}: năm`}
        value={typing ?? year}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, '').slice(0, 4);
          setTyping(next);
          if (/^(19|20|21)\d{2}$/.test(next)) onChange(`${next}-${month}`);
        }}
        onBlur={() => setTyping(null)}
        className={`${cls} !w-20`}
      />
    </span>
  );
}

function AccountPick({ label, value, accounts, onChange }: { label: string; value: string; accounts: readonly ChartAccount[]; onChange: (code: string) => void }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={`${cls} font-mono`}>
        <option value="">Chọn tài khoản</option>
        {value && !accounts.some((a) => a.code === value) && <option value={value}>{value} không dùng cho thời gian này</option>}
        {accounts.map((a) => (
          <option key={a.code} value={a.code}>
            {a.code} {a.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

export interface FormContext {
  entity: CompanyEntity;
  todayIso: string;
  openingDate: string;
  entries: readonly StoredJournalDoc[];
  cards: readonly AssetCard[];
  /** TK đang mở của pháp nhân theo chế độ kế toán của một tháng. */
  accountsOf: (month: string) => readonly ChartAccount[];
  sources: readonly IncreaseSource[];
  busy: boolean;
  onError: (message: string) => void;
  onCancel: () => void;
}

function sourceLabel(source: IncreaseSource): string {
  return [source.code, viFromIso(source.date), `TK ${source.account}`, vnd(source.amount), source.partner].filter(Boolean).join(' · ');
}

/** Lập thẻ mới hoặc sửa thẻ. */
export function AssetCardForm({
  ctx,
  initial,
  initialSource,
  assets,
  departments,
  contractCodes,
  onSave
}: {
  ctx: FormContext;
  /** Thẻ đang sửa; trống là thẻ mới. */
  initial?: AssetCard;
  initialSource?: IncreaseSource;
  assets: readonly AssetLike[];
  departments: readonly string[];
  contractCodes: readonly string[];
  onSave: (card: AssetCard) => void;
}) {
  const { openingDate } = ctx;
  const codesOf = (month: string) => new Set(ctx.accountsOf(month).map((a) => a.code));
  const [card, setCard] = useState<AssetCard>(() => {
    if (initial) return initial;
    const usual = codesOf(ctx.todayIso.slice(0, 7));
    return fromSource(blankCard(ctx.entity, ctx.todayIso, usual), initialSource, usual, openingDate);
  });
  // TK theo tháng bắt đầu trích của chính thẻ, không theo tháng đang xem ở bảng.
  const accounts = ctx.accountsOf(card.startMonth || ctx.todayIso.slice(0, 7));
  const open = useMemo(() => new Set(accounts.map((a) => a.code)), [accounts]);
  const [months, setMonths] = useState(initial ? String(initial.months) : '');
  const patch = (next: Partial<AssetCard>) => setCard((prev) => ({ ...prev, ...next }));
  const draft: AssetCard = { ...card, months: Number(months) || 0 };
  const booked = initial ? lastBookedMonth(ctx.entries, initial) : '';
  const prepaid = isPrepaidType(card.assetType);
  const first = positionAt(draft, draft.startMonth);
  const last = lastChargeMonth(draft);
  const hint = smallAssetHint(draft);
  // Một chứng từ có thể ghi cả 211 lẫn 242: phân biệt theo chứng từ và TK.
  const keyOf = (source: IncreaseSource) => `${source.docId}|${source.account}`;
  const picked = ctx.sources.find((s) => s.docId === card.sourceRef && s.account === card.costAccount);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const sealed = sealCard(draft);
    const fullyUsed = sealed.openingAccumulated >= sealed.originalCost;
    if (months.trim() === '' && !fullyUsed) {
      ctx.onError('Nhập số tháng còn phải trích. Tài sản không trích (như đất lâu dài) thì nhập 0.');
      return;
    }
    const error = assetCardError(sealed, { cards: ctx.cards, knownAccount: (code) => open.has(code), openingDate });
    if (error) ctx.onError(error);
    else onSave(sealed);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <h4 className="text-sm font-bold text-slate-900">{initial ? `Sửa thẻ ${initial.assetCode}` : 'Lập thẻ kế toán của tài sản'}</h4>
      {booked && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          Thẻ này đã trích đến tháng {monthText(booked)}. Đổi nguyên giá hoặc số tháng ở đây là tính lại từ đầu, số đã ghi sổ sẽ lệch. Nâng cấp hoặc đổi thời gian
          dùng từ một tháng nào đó thì bấm Nâng cấp ở danh sách thẻ.
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!initial && (
          <Field label="Chọn tài sản đã có trên phần mềm" wide hint="Chọn thì tự điền mã, tên, giá mua, ngày mua. Không có thì bỏ qua và nhập tay.">
            <select
              value={card.assetId}
              onChange={(event) => {
                const asset = assets.find((a) => a.id === event.target.value);
                setCard((prev) => (asset ? fromAsset(prev, asset, open, openingDate) : { ...prev, assetId: '' }));
              }}
              className={cls}
            >
              <option value="">Không chọn, nhập tay</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {[a.assetCode, a.name, vnd(Number(a.value) || 0)].join(' · ')}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Chứng từ mua, ghi tăng" wide hint="Gắn để đối chiếu nguyên giá với sổ cái. Tài sản có từ trước số dư đầu kỳ thì để trống.">
          <select
            value={picked ? keyOf(picked) : card.sourceRef ? 'linked' : ''}
            onChange={(event) => {
              const { value } = event.target;
              if (value !== 'linked') setCard((prev) => fromSource(prev, ctx.sources.find((s) => keyOf(s) === value), open, openingDate));
            }}
            className={cls}
          >
            <option value="">Không gắn chứng từ</option>
            {card.sourceRef && !picked && <option value="linked">{card.sourceCode || 'Chứng từ đã gắn'} (đã gắn)</option>}
            {ctx.sources.map((s) => (
              <option key={keyOf(s)} value={keyOf(s)}>
                {sourceLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Loại">
          <select value={card.assetType} onChange={(event) => setCard((prev) => withType(prev, event.target.value as AssetCardType, open))} className={cls}>
            {(Object.keys(ASSET_TYPE_LABELS) as AssetCardType[]).map((type) => (
              <option key={type} value={type}>
                {ASSET_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Mã tài sản" hint={initial ? 'Mã không đổi được sau khi lập thẻ.' : undefined}>
          <input value={card.assetCode} disabled={Boolean(initial)} maxLength={64} onChange={(event) => patch({ assetCode: event.target.value })} className={`${cls} font-mono disabled:text-slate-500`} />
        </Field>
        <Field label="Tên tài sản">
          <input value={card.assetName} maxLength={300} onChange={(event) => patch({ assetName: event.target.value })} className={cls} />
        </Field>
        <Field label="Nguyên giá (đồng)" hint={hint || undefined}>
          <MoneyInput label="Nguyên giá" value={card.originalCost} onChange={(originalCost) => patch({ originalCost })} />
        </Field>
        <Field label="Đã trích trước đó (đồng)" hint="Hao mòn hoặc phần đã phân bổ trước tháng bắt đầu trích bên dưới. Tài sản mới thì để 0.">
          <MoneyInput label="Đã trích trước đó" value={card.openingAccumulated} onChange={(openingAccumulated) => patch({ openingAccumulated })} />
        </Field>
        <Field label="Ngày ghi tăng">
          <input type="date" value={card.increaseDate} onChange={(event) => patch({ increaseDate: event.target.value })} className={cls} />
        </Field>
        <Field label="Tháng bắt đầu trích trên phần mềm">
          <MonthPick label="Tháng bắt đầu trích" value={card.startMonth || ctx.todayIso.slice(0, 7)} onChange={(startMonth) => patch({ startMonth })} />
        </Field>
        <Field label="Số tháng còn phải trích" hint="Tính từ tháng bắt đầu trích ở trên.">
          <input inputMode="numeric" value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, '').slice(0, 4))} className={`${cls} text-right font-mono`} />
        </Field>
        <AccountPick label="TK nguyên giá" value={card.costAccount} accounts={accounts.filter((a) => costAccountFits(card.assetType, a.code))} onChange={(costAccount) => patch({ costAccount })} />
        {!prepaid && (
          <AccountPick label="TK hao mòn" value={card.wearAccount} accounts={accounts.filter((a) => wearAccountFits(card.assetType, a.code))} onChange={(wearAccount) => patch({ wearAccount })} />
        )}
        <AccountPick label="TK chi phí" value={card.expenseAccount} accounts={accounts.filter((a) => expenseAccountFits(a.code))} onChange={(expenseAccount) => patch({ expenseAccount })} />
        <Field label="Bộ phận dùng">
          <input list="asset-card-departments" value={card.department} maxLength={300} onChange={(event) => patch({ department: event.target.value })} className={cls} />
        </Field>
        <Field label="Mã đơn hàng (nếu dùng riêng cho một đơn)">
          <input list="asset-card-contracts" value={card.contractCode} maxLength={64} onChange={(event) => patch({ contractCode: event.target.value })} className={cls} />
        </Field>
        <Field label="Ghi chú">
          <input value={card.note} maxLength={2000} onChange={(event) => patch({ note: event.target.value })} className={cls} />
        </Field>
      </div>
      <datalist id="asset-card-departments">
        {departments.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id="asset-card-contracts">
        {contractCodes.map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
        {first.charge > 0
          ? `Mỗi tháng ${prepaid ? 'phân bổ' : 'trích'} ${vnd(first.charge)}, từ tháng ${monthText(draft.startMonth)} đến hết tháng ${monthText(last)}.`
          : 'Với số liệu đang nhập, thẻ này không trích đồng nào.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={ctx.busy} className={primary}>
          {ctx.busy ? 'Đang lưu…' : 'Lưu thẻ'}
        </button>
        <button type="button" onClick={ctx.onCancel} className={ghost}>
          Đóng
        </button>
      </div>
    </form>
  );
}

/** Nâng cấp, sửa chữa lớn: đổi nguyên giá và số tháng còn lại từ một tháng. */
export function UpgradeForm({ ctx, card, onSave }: { ctx: FormContext; card: AssetCard; onSave: (card: AssetCard) => void }) {
  const booked = lastBookedMonth(ctx.entries, card);
  const current = ctx.todayIso.slice(0, 7);
  const [month, setMonth] = useState(current > booked ? current : booked);
  const [cost, setCost] = useState(0);
  const [left, setLeft] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [note, setNote] = useState('');
  const before = positionAt(card, month);
  const next: AssetCard = {
    ...card,
    changes: [...card.changes, { month, originalCost: cost || before.cost, remainingMonths: Number(left) || 0, sourceRef, note: note.trim() }].sort((a, b) => a.month.localeCompare(b.month))
  };
  const after = positionAt(next, month);
  const sources = ctx.sources.filter((s) => s.account.slice(0, 3) === card.costAccount.slice(0, 3));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (booked && month <= booked) {
      ctx.onError(`Thẻ này đã trích đến tháng ${monthText(booked)}. Chọn tháng sau đó.`);
      return;
    }
    const open = new Set(ctx.accountsOf(month).map((a) => a.code));
    const error = assetCardError(next, { cards: ctx.cards, knownAccount: (code) => open.has(code), openingDate: ctx.openingDate });
    if (error) ctx.onError(error);
    else onSave(next);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <h4 className="text-sm font-bold text-slate-900">
        Nâng cấp, đổi thời gian dùng: {card.assetCode} {card.assetName}
      </h4>
      <p className="text-xs text-slate-600">
        Trước tháng {monthText(month)}: nguyên giá {vnd(before.cost)}, đã trích {vnd(before.opening)}. Tiền nâng cấp vẫn ghi bằng hóa đơn hoặc chứng từ riêng; ở đây chỉ đổi cách trích.
      </p>
      {card.changes.length > 0 && (
        <ul className="space-y-1 text-xs text-slate-700">
          {card.changes.map((change) => (
            <li key={change.month} className="flex flex-wrap items-center gap-2">
              <span>
                Từ tháng {monthText(change.month)}: nguyên giá {vnd(change.originalCost)}, còn {change.remainingMonths} tháng{change.note ? ` · ${change.note}` : ''}
              </span>
              {change.month > booked && (
                <button type="button" disabled={ctx.busy} onClick={() => onSave({ ...card, changes: card.changes.filter((c) => c.month !== change.month) })} className="font-bold text-red-700 underline">
                  Bỏ lần này
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Áp dụng từ tháng">
          <MonthPick label="Áp dụng từ tháng" value={month} onChange={setMonth} />
        </Field>
        <Field label="Nguyên giá mới (đồng)" hint="Cả nguyên giá cũ cộng phần nâng cấp. Để trống nếu chỉ đổi số tháng.">
          <MoneyInput label="Nguyên giá mới" value={cost} onChange={setCost} />
        </Field>
        <Field label="Số tháng còn phải trích từ tháng đó">
          <input inputMode="numeric" value={left} onChange={(event) => setLeft(event.target.value.replace(/\D/g, '').slice(0, 4))} className={`${cls} text-right font-mono`} />
        </Field>
        <Field label="Chứng từ nâng cấp">
          <select value={sourceRef} onChange={(event) => setSourceRef(event.target.value)} className={cls}>
            <option value="">Không gắn chứng từ</option>
            {sources.map((s) => (
              <option key={`${s.docId}-${s.account}`} value={s.docId}>
                {sourceLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Lý do">
          <input value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} className={cls} />
        </Field>
      </div>
      {Number(left) > 0 && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          Mỗi tháng trích {vnd(after.charge)}, từ tháng {monthText(month)} đến hết tháng {monthText(lastChargeMonth(next))}.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={ctx.busy} className={primary}>
          {ctx.busy ? 'Đang lưu…' : 'Lưu nâng cấp'}
        </button>
        <button type="button" onClick={ctx.onCancel} className={ghost}>
          Đóng
        </button>
      </div>
    </form>
  );
}

/** Ghi giảm: thanh lý, nhượng bán, hỏng, mất. */
export function DisposalForm({ ctx, card, onSave }: { ctx: FormContext; card: AssetCard; onSave: (card: AssetCard) => void }) {
  const [date, setDate] = useState(ctx.todayIso);
  const [reason, setReason] = useState('');
  const next: AssetCard = { ...card, disposalDate: date, disposalReason: reason.trim() };
  const error = disposalError({ entries: ctx.entries, card, date, reason: reason || 'x', today: ctx.todayIso, openingDate: ctx.openingDate });
  const lines = error ? [] : disposalLines(next);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const message = disposalError({ entries: ctx.entries, card, date, reason, today: ctx.todayIso, openingDate: ctx.openingDate });
    if (message) ctx.onError(message);
    else onSave(next);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <h4 className="text-sm font-bold text-slate-900">
        Ghi giảm {card.assetCode} {card.assetName}
      </h4>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Ngày ghi giảm" hint="Tháng ghi giảm vẫn trích, từ tháng sau thôi.">
          <input type="date" value={date} max={ctx.todayIso} onChange={(event) => setDate(event.target.value)} className={cls} />
        </Field>
        <Field label="Lý do">
          <input value={reason} maxLength={500} placeholder="Ví dụ: bán thanh lý, hỏng, mất" onChange={(event) => setReason(event.target.value)} className={cls} />
        </Field>
      </div>
      {error ? (
        <p className="text-xs text-red-700">{error}</p>
      ) : (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          {lines.length === 0 ? 'Đã phân bổ hết, không cần chứng từ ghi giảm.' : 'Chứng từ sẽ lập, chờ Kế toán trưởng duyệt:'}
          {lines.map((line) => (
            <div key={line.debitAccount} className="font-mono">
              Nợ {line.debitAccount} / Có {line.creditAccount}: {vnd(line.amount || 0)}
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-500">Tiền thu từ bán thanh lý ghi bằng phiếu thu (TK 711).</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={ctx.busy} className={primary}>
          {ctx.busy ? 'Đang lưu…' : 'Ghi giảm và lập chứng từ'}
        </button>
        <button type="button" onClick={ctx.onCancel} className={ghost}>
          Đóng
        </button>
      </div>
    </form>
  );
}
