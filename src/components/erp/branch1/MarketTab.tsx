import React, { useMemo, useState } from 'react';
import { Megaphone, Store } from 'lucide-react';
import { downloadXlsx, xlsxFailureMessage } from '../../../utils/xlsxExport';
import {
  CAMPAIGN_CHANNELS,
  CAMPAIGN_KIND,
  CAMPAIGN_STATES,
  PARTNER_KIND,
  PARTNER_STATES,
  PARTNER_TYPES,
  PLAN_KIND,
  applyPartnerState,
  campaignIssue,
  campaignMetrics,
  campaignStateLabel,
  canLeadBranch1Work,
  checkCampaignState,
  checkPartnerState,
  formatVnd,
  moveablePartnerStates,
  newBase,
  ofKind,
  parseAmount,
  partnerDiscountWarning,
  partnerIssue,
  partnerStateLabel,
  partnerTypeLabel,
  withEdits,
  type Campaign,
  type CampaignState,
  type ChannelPartner,
  type PartnerState,
  type PartnerType
} from '../../../utils/branch1';
import { BTN_DARK, BTN_OK, BTN_PRIMARY, BTN_SOFT, EmptyNote, Field, INPUT, Pill, Stat, Timeline, useAskText, type Branch1Ctx } from './shared';

type PartnerForm = {
  partnerName: string;
  partnerType: PartnerType;
  region: string;
  contactName: string;
  phone: string;
  email: string;
  taxCode: string;
  planId: string;
  discountPercent: string;
  discountPolicy: string;
  targetRevenueVnd: string;
  contractRef: string;
  description: string;
};
const EMPTY_PARTNER: PartnerForm = {
  partnerName: '',
  partnerType: 'DAI_LY',
  region: '',
  contactName: '',
  phone: '',
  email: '',
  taxCode: '',
  planId: '',
  discountPercent: '',
  discountPolicy: '',
  targetRevenueVnd: '',
  contractRef: '',
  description: ''
};

type CampaignForm = {
  campaignName: string;
  planId: string;
  channel: string;
  startDate: string;
  endDate: string;
  costVnd: string;
  description: string;
};
const EMPTY_CAMPAIGN: CampaignForm = { campaignName: '', planId: '', channel: '', startDate: '', endDate: '', costVnd: '', description: '' };

const partnerTone = (s: PartnerState) => (s === 'HOP_TAC' ? 'emerald' : s === 'DAM_PHAN' ? 'blue' : s === 'TAM_DUNG' ? 'amber' : s === 'CHAM_DUT' ? 'rose' : 'slate');
const campaignTone = (s: CampaignState) => (s === 'DANG_CHAY' ? 'blue' : s === 'DA_KET_THUC' ? 'emerald' : s === 'HUY' ? 'rose' : 'slate');

const pct = (raw: string): number => {
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
};

const MarketTab: React.FC<{ ctx: Branch1Ctx }> = ({ ctx }) => {
  const { user, actor, uid, busy, save, toast } = ctx;
  const plans = useMemo(() => ofKind(ctx.records, PLAN_KIND), [ctx.records]);
  const partners = useMemo(() => ofKind(ctx.records, PARTNER_KIND).sort((a, b) => a.partnerName.localeCompare(b.partnerName, 'vi')), [ctx.records]);
  const campaigns = useMemo(() => ofKind(ctx.records, CAMPAIGN_KIND).sort((a, b) => String(b.startDate).localeCompare(String(a.startDate))), [ctx.records]);
  const [pForm, setPForm] = useState<PartnerForm>(EMPTY_PARTNER);
  const [pEditing, setPEditing] = useState<string | null>(null);
  const [cForm, setCForm] = useState<CampaignForm>(EMPTY_CAMPAIGN);
  const [cEditing, setCEditing] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { leads: string; orders: string; revenueVnd: string; resultNote: string; costVnd: string }>>({});
  const [region, setRegion] = useState('');
  const { askText, dialog } = useAskText();
  const canWrite = canLeadBranch1Work(user);
  const actx = () => ({ by: actor, byUid: uid() });
  const planLabel = (id?: string) => {
    const p = plans.find((x) => x.id === id);
    return p ? `${p.code} · ${p.productName} (${p.period})` : '';
  };

  // ---------------- Đối tác ----------------
  const partnerData = (f: PartnerForm) => ({
    partnerName: f.partnerName.trim(),
    partnerType: f.partnerType,
    region: f.region.trim(),
    contactName: f.contactName.trim(),
    phone: f.phone.trim(),
    email: f.email.trim(),
    taxCode: f.taxCode.trim(),
    planId: f.planId,
    discountPercent: pct(f.discountPercent || '0'),
    discountPolicy: f.discountPolicy.trim().slice(0, 2000),
    targetRevenueVnd: parseAmount(f.targetRevenueVnd),
    contractRef: f.contractRef.trim(),
    title: `Đối tác phân phối ${f.partnerName.trim()} – ${f.region.trim()}`.slice(0, 300),
    description: (f.description.trim() || `${partnerTypeLabel(f.partnerType)} ${f.partnerName.trim()}`).slice(0, 4000)
  });

  const submitPartner = async (event: React.FormEvent) => {
    event.preventDefault();
    const data = partnerData(pForm);
    const issue = partnerIssue(data);
    if (issue) return toast(issue, 'error');
    if (pEditing) {
      const current = partners.find((p) => p.id === pEditing);
      if (!current) return;
      if (await save(withEdits(current, data), `Đã cập nhật ${current.code}.`, 'CN1_SUA_DOI_TAC')) {
        setPEditing(null);
        setPForm(EMPTY_PARTNER);
      }
      return;
    }
    const record: ChannelPartner = {
      ...newBase(PARTNER_KIND, { title: data.title, description: data.description, entity: ctx.entity }, actx(), 'Ghi nhận đối tác phân phối'),
      recordKind: PARTNER_KIND,
      ...data,
      partnerState: 'TIEM_NANG',
      stateLog: []
    };
    if (await save(record, `Đã thêm đối tác ${record.partnerName}.`, 'CN1_THEM_DOI_TAC')) setPForm(EMPTY_PARTNER);
  };

  const editPartner = (p: ChannelPartner) => {
    setPEditing(p.id);
    setPForm({
      partnerName: p.partnerName,
      partnerType: p.partnerType,
      region: p.region,
      contactName: p.contactName,
      phone: p.phone,
      email: p.email,
      taxCode: p.taxCode,
      planId: p.planId || '',
      discountPercent: String(p.discountPercent ?? ''),
      discountPolicy: p.discountPolicy,
      targetRevenueVnd: p.targetRevenueVnd ? String(p.targetRevenueVnd) : '',
      contractRef: p.contractRef,
      description: p.description
    });
  };

  const movePartner = (p: ChannelPartner, to: PartnerState) => {
    const run = (comment: string) => {
      const check = checkPartnerState(p, to, comment);
      if (check.ok === false) return toast(check.reason, 'error');
      void save(applyPartnerState(p, to, actx(), comment), `${p.partnerName}: ${partnerStateLabel(to)}.`, 'CN1_TRANG_THAI_DOI_TAC');
    };
    if (to === 'TAM_DUNG' || to === 'CHAM_DUT') {
      askText({ title: `${partnerStateLabel(to)}: ${p.partnerName}`, message: 'Lý do được lưu vào lịch sử đối tác.', fieldLabel: 'Lý do', confirmLabel: partnerStateLabel(to), run });
    } else run('');
  };

  // ---------------- Chiến dịch ----------------
  const campaignData = (f: CampaignForm) => ({
    campaignName: f.campaignName.trim(),
    planId: f.planId,
    channel: f.channel,
    startDate: f.startDate,
    endDate: f.endDate,
    costVnd: parseAmount(f.costVnd),
    title: `Chiến dịch ${f.campaignName.trim()}`.slice(0, 300),
    description: (f.description.trim() || f.campaignName.trim()).slice(0, 4000)
  });

  const submitCampaign = async (event: React.FormEvent) => {
    event.preventDefault();
    const data = campaignData(cForm);
    const issue = campaignIssue(data);
    if (issue) return toast(issue, 'error');
    if (cEditing) {
      const current = campaigns.find((c) => c.id === cEditing);
      if (!current) return;
      if (await save(withEdits(current, data), `Đã cập nhật ${current.code}.`, 'CN1_SUA_CHIEN_DICH')) {
        setCEditing(null);
        setCForm(EMPTY_CAMPAIGN);
      }
      return;
    }
    const record: Campaign = {
      ...newBase(CAMPAIGN_KIND, { title: data.title, description: data.description, entity: ctx.entity }, actx(), 'Lập chiến dịch quảng bá'),
      recordKind: CAMPAIGN_KIND,
      ...data,
      leads: 0,
      orders: 0,
      revenueVnd: 0,
      resultNote: '',
      campaignState: 'KE_HOACH'
    };
    if (await save(record, `Đã lập chiến dịch ${record.code}.`, 'CN1_LAP_CHIEN_DICH')) setCForm(EMPTY_CAMPAIGN);
  };

  const editCampaign = (c: Campaign) => {
    setCEditing(c.id);
    setCForm({ campaignName: c.campaignName, planId: c.planId || '', channel: c.channel, startDate: c.startDate, endDate: c.endDate, costVnd: c.costVnd ? String(c.costVnd) : '', description: c.description });
  };

  const resultOf = (c: Campaign) =>
    results[c.id] || { leads: String(c.leads || ''), orders: String(c.orders || ''), revenueVnd: c.revenueVnd ? String(c.revenueVnd) : '', resultNote: c.resultNote || '', costVnd: c.costVnd ? String(c.costVnd) : '' };

  const saveResult = async (c: Campaign, to?: CampaignState) => {
    const r = resultOf(c);
    const next = withEdits(c, {
      leads: parseAmount(r.leads),
      orders: parseAmount(r.orders),
      revenueVnd: parseAmount(r.revenueVnd),
      costVnd: parseAmount(r.costVnd),
      resultNote: r.resultNote.trim().slice(0, 2000),
      ...(to ? { campaignState: to } : {})
    });
    if (to) {
      const check = checkCampaignState(next, to);
      if (check.ok === false) return toast(check.reason, 'error');
    }
    await save(next, `${c.code}: ${to ? campaignStateLabel(to) : 'đã cập nhật kết quả'}.`, 'CN1_KET_QUA_CHIEN_DICH');
  };

  const exportSheet = () =>
    void downloadXlsx(
      'chi-nhanh-1-doi-tac-chien-dich.xlsx',
      [
        ['ĐẠI LÝ / NHÀ PHÂN PHỐI'],
        ['Mã', 'Tên', 'Loại', 'Khu vực', 'Liên hệ', 'Điện thoại', 'Email', 'MST', 'Kế hoạch', 'Chiết khấu %', 'Chính sách', 'Chỉ tiêu', 'Hợp đồng', 'Trạng thái'],
        ...partners.map((p) => [p.code, p.partnerName, partnerTypeLabel(p.partnerType), p.region, p.contactName, p.phone, p.email, p.taxCode, planLabel(p.planId), p.discountPercent, p.discountPolicy, p.targetRevenueVnd, p.contractRef, partnerStateLabel(p.partnerState)]),
        [],
        ['CHIẾN DỊCH QUẢNG BÁ'],
        ['Mã', 'Tên', 'Kế hoạch', 'Kênh', 'Bắt đầu', 'Kết thúc', 'Chi phí', 'Khách tiềm năng', 'Đơn hàng', 'Doanh số', 'Chi phí / khách', 'Kết quả', 'Trạng thái'],
        ...campaigns.map((c) => [c.code, c.campaignName, planLabel(c.planId), c.channel, c.startDate, c.endDate, c.costVnd, c.leads, c.orders, c.revenueVnd, campaignMetrics(c).costPerLead ?? '', c.resultNote, campaignStateLabel(c.campaignState)])
      ],
      { sheetName: 'Đối tác & chiến dịch' }
    ).catch((error: unknown) => toast(xlsxFailureMessage(error), 'error'));

  const regions = [...new Set(partners.map((p) => p.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  const shownPartners = partners.filter((p) => !region || p.region === region);
  const totalCost = campaigns.filter((c) => c.campaignState !== 'HUY').reduce((s, c) => s + (c.costVnd || 0), 0);
  const totalLeads = campaigns.reduce((s, c) => s + (c.leads || 0), 0);
  const pSet = (key: keyof PartnerForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setPForm((prev) => ({ ...prev, [key]: e.target.value }));
  const cSet = (key: keyof CampaignForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setCForm((prev) => ({ ...prev, [key]: e.target.value }));
  const planOptions = (
    <>
      <option value="">— Không gắn kế hoạch —</option>
      {plans.map((p) => (
        <option key={p.id} value={p.id}>
          {planLabel(p.id)}
        </option>
      ))}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Đối tác đang hợp tác" value={partners.filter((p) => p.partnerState === 'HOP_TAC').length} />
        <Stat label="Đang đàm phán / tiềm năng" value={partners.filter((p) => p.partnerState === 'DAM_PHAN' || p.partnerState === 'TIEM_NANG').length} />
        <Stat label="Chi phí chiến dịch" value={formatVnd(totalCost)} />
        <Stat label="Khách tiềm năng thu được" value={totalLeads.toLocaleString('vi-VN')} />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={exportSheet} className={BTN_SOFT}>
          Xuất Excel
        </button>
      </div>

      {/* ĐẠI LÝ / NHÀ PHÂN PHỐI */}
      <section className="space-y-2">
        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Store className="h-4 w-4 text-teal-600" /> Đại lý, nhà phân phối
        </h4>
        {canWrite && (
          <form onSubmit={submitPartner} className="grid grid-cols-1 gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 md:grid-cols-4">
            <Field label="Tên đại lý / nhà phân phối *">
              <input required value={pForm.partnerName} onChange={pSet('partnerName')} maxLength={200} className={INPUT} />
            </Field>
            <Field label="Loại">
              <select value={pForm.partnerType} onChange={pSet('partnerType')} className={INPUT}>
                {PARTNER_TYPES.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Khu vực phụ trách *" hint="Tỉnh/thành hoặc miền">
              <input required list="cn1-regions" value={pForm.region} onChange={pSet('region')} maxLength={120} className={INPUT} />
              <datalist id="cn1-regions">
                {regions.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </Field>
            <Field label="Mã số thuế">
              <input value={pForm.taxCode} onChange={pSet('taxCode')} maxLength={20} className={INPUT} />
            </Field>
            <Field label="Người liên hệ">
              <input value={pForm.contactName} onChange={pSet('contactName')} maxLength={120} className={INPUT} />
            </Field>
            <Field label="Điện thoại">
              <input value={pForm.phone} onChange={pSet('phone')} maxLength={30} className={INPUT} />
            </Field>
            <Field label="Email">
              <input type="email" value={pForm.email} onChange={pSet('email')} maxLength={120} className={INPUT} />
            </Field>
            <Field label="Theo kế hoạch kinh doanh">
              <select value={pForm.planId} onChange={pSet('planId')} className={INPUT}>
                {planOptions}
              </select>
            </Field>
            <Field label="Chiết khấu (%)">
              <input inputMode="decimal" value={pForm.discountPercent} onChange={pSet('discountPercent')} className={INPUT} />
            </Field>
            <Field label="Chính sách chiết khấu, thưởng" className="md:col-span-2">
              <input value={pForm.discountPolicy} onChange={pSet('discountPolicy')} maxLength={2000} placeholder="Bậc doanh số, thưởng quý, hỗ trợ trưng bày, công nợ" className={INPUT} />
            </Field>
            <Field label="Chỉ tiêu doanh số (đồng)">
              <input inputMode="numeric" value={pForm.targetRevenueVnd} onChange={pSet('targetRevenueVnd')} className={INPUT} />
            </Field>
            <Field label="Số hợp đồng đại lý / thỏa thuận">
              <input value={pForm.contractRef} onChange={pSet('contractRef')} maxLength={120} className={INPUT} />
            </Field>
            <Field label="Ghi chú" className="md:col-span-2">
              <input value={pForm.description} onChange={pSet('description')} maxLength={4000} className={INPUT} />
            </Field>
            <div className="flex items-end gap-2">
              <button disabled={busy} className={BTN_PRIMARY}>
                {pEditing ? 'Lưu thay đổi' : 'Thêm đối tác'}
              </button>
              {pEditing && (
                <button type="button" className={BTN_SOFT} onClick={() => (setPEditing(null), setPForm(EMPTY_PARTNER))}>
                  Hủy
                </button>
              )}
            </div>
          </form>
        )}
        {regions.length > 1 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">Khu vực:</span>
            <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Lọc đối tác theo khu vực" className={`${INPUT} w-auto`}>
              <option value="">Tất cả</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        )}
        {shownPartners.length === 0 && <EmptyNote>Chưa có đối tác phân phối.</EmptyNote>}
        {shownPartners.map((p) => {
          const warn = partnerDiscountWarning(p, plans.find((x) => x.id === p.planId));
          return (
            <article key={p.id} className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-mono font-bold text-teal-700">{p.code}</span>
                    <span className="ml-2 font-bold text-slate-900">{p.partnerName}</span>
                    <span className="ml-1 text-slate-500">· {partnerTypeLabel(p.partnerType)} · {p.region}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Liên hệ: {p.contactName || '—'} {p.phone ? `· ${p.phone}` : ''} {p.email ? `· ${p.email}` : ''} {p.taxCode ? `· MST ${p.taxCode}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-700">
                    Chiết khấu {p.discountPercent}%{p.discountPolicy ? ` · ${p.discountPolicy}` : ''}
                    {p.targetRevenueVnd ? ` · Chỉ tiêu ${formatVnd(p.targetRevenueVnd)}` : ''}
                    {p.contractRef ? ` · HĐ ${p.contractRef}` : ''}
                    {p.planId ? ` · ${planLabel(p.planId)}` : ''}
                  </p>
                  {warn && <p className="text-[11px] font-semibold text-rose-700">{warn}</p>}
                </div>
                <Pill tone={partnerTone(p.partnerState)}>{partnerStateLabel(p.partnerState)}</Pill>
              </div>
              {canWrite && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.partnerState !== 'CHAM_DUT' && (
                    <button type="button" disabled={busy} onClick={() => editPartner(p)} className={BTN_DARK}>
                      Sửa
                    </button>
                  )}
                  {moveablePartnerStates(p.partnerState).map((to) => (
                    <button key={to} type="button" disabled={busy} onClick={() => movePartner(p, to)} className={to === 'HOP_TAC' ? BTN_OK : BTN_SOFT}>
                      → {partnerStateLabel(to)}
                    </button>
                  ))}
                </div>
              )}
              <Timeline history={p.history} extra={p.stateLog} label={partnerStateLabel} />
            </article>
          );
        })}
      </section>

      {/* CHIẾN DỊCH */}
      <section className="space-y-2">
        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Megaphone className="h-4 w-4 text-teal-600" /> Chiến dịch quảng bá, marketing
        </h4>
        {canWrite && (
          <form onSubmit={submitCampaign} className="grid grid-cols-1 gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 md:grid-cols-4">
            <Field label="Tên chiến dịch *">
              <input required value={cForm.campaignName} onChange={cSet('campaignName')} maxLength={200} className={INPUT} />
            </Field>
            <Field label="Kênh *">
              <select required value={cForm.channel} onChange={cSet('channel')} className={INPUT}>
                <option value="">— Chọn kênh —</option>
                {CAMPAIGN_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bắt đầu *">
              <input required type="date" value={cForm.startDate} onChange={cSet('startDate')} className={INPUT} />
            </Field>
            <Field label="Kết thúc *">
              <input required type="date" value={cForm.endDate} onChange={cSet('endDate')} className={INPUT} />
            </Field>
            <Field label="Theo kế hoạch kinh doanh" hint="Chi phí cộng vào ngân sách quảng bá của kế hoạch">
              <select value={cForm.planId} onChange={cSet('planId')} className={INPUT}>
                {planOptions}
              </select>
            </Field>
            <Field label="Chi phí dự kiến (đồng)" hint={parseAmount(cForm.costVnd) ? formatVnd(parseAmount(cForm.costVnd)) : undefined}>
              <input inputMode="numeric" value={cForm.costVnd} onChange={cSet('costVnd')} className={INPUT} />
            </Field>
            <Field label="Nội dung, thông điệp, đối tượng" className="md:col-span-2">
              <input value={cForm.description} onChange={cSet('description')} maxLength={4000} className={INPUT} />
            </Field>
            <div className="flex items-end gap-2">
              <button disabled={busy} className={BTN_PRIMARY}>
                {cEditing ? 'Lưu thay đổi' : 'Lập chiến dịch'}
              </button>
              {cEditing && (
                <button type="button" className={BTN_SOFT} onClick={() => (setCEditing(null), setCForm(EMPTY_CAMPAIGN))}>
                  Hủy
                </button>
              )}
            </div>
          </form>
        )}
        {campaigns.length === 0 && <EmptyNote>Chưa có chiến dịch.</EmptyNote>}
        {campaigns.map((c) => {
          const m = campaignMetrics(c);
          const open = c.campaignState === 'KE_HOACH' || c.campaignState === 'DANG_CHAY';
          const r = resultOf(c);
          const setR = (key: keyof typeof r) => (e: React.ChangeEvent<HTMLInputElement>) => setResults((prev) => ({ ...prev, [c.id]: { ...resultOf(c), [key]: e.target.value } }));
          return (
            <article key={c.id} className="rounded-xl border border-slate-200 p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div>
                    <span className="font-mono font-bold text-teal-700">{c.code}</span>
                    <span className="ml-2 font-bold text-slate-900">{c.campaignName}</span>
                    <span className="ml-1 text-slate-500">· {c.channel}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {c.startDate ? new Date(c.startDate).toLocaleDateString('vi-VN') : '—'} → {c.endDate ? new Date(c.endDate).toLocaleDateString('vi-VN') : '—'} · Chi phí {formatVnd(c.costVnd)}
                    {c.planId ? ` · ${planLabel(c.planId)}` : ''}
                  </p>
                  {c.description && <p className="text-[11px] text-slate-600">{c.description}</p>}
                  <p className="text-[11px] text-slate-700">
                    Kết quả: {c.leads} khách tiềm năng · {c.orders} đơn · {formatVnd(c.revenueVnd)}
                    {m.costPerLead !== null ? ` · ${formatVnd(m.costPerLead)}/khách` : ''}
                    {m.conversionPercent !== null ? ` · chuyển đổi ${m.conversionPercent}%` : ''}
                    {m.roas !== null ? ` · doanh số/chi phí ${m.roas}` : ''}
                  </p>
                  {c.resultNote && <p className="text-[11px] text-slate-600">Nhận xét: {c.resultNote}</p>}
                </div>
                <Pill tone={campaignTone(c.campaignState)}>{campaignStateLabel(c.campaignState)}</Pill>
              </div>
              {canWrite && open && (
                <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-6">
                  <input aria-label="Chi phí thực tế" placeholder="Chi phí thực tế" inputMode="numeric" value={r.costVnd} onChange={setR('costVnd')} className={INPUT} />
                  <input aria-label="Khách tiềm năng" placeholder="Khách tiềm năng" inputMode="numeric" value={r.leads} onChange={setR('leads')} className={INPUT} />
                  <input aria-label="Đơn hàng" placeholder="Đơn hàng" inputMode="numeric" value={r.orders} onChange={setR('orders')} className={INPUT} />
                  <input aria-label="Doanh số" placeholder="Doanh số (đồng)" inputMode="numeric" value={r.revenueVnd} onChange={setR('revenueVnd')} className={INPUT} />
                  <input aria-label="Nhận xét kết quả" placeholder="Nhận xét kết quả" value={r.resultNote} onChange={setR('resultNote')} maxLength={2000} className={`${INPUT} md:col-span-2`} />
                  <div className="flex flex-wrap gap-2 md:col-span-6">
                    <button type="button" disabled={busy} onClick={() => saveResult(c)} className={BTN_DARK}>
                      Lưu kết quả
                    </button>
                    {c.campaignState === 'KE_HOACH' && (
                      <>
                        <button type="button" disabled={busy} onClick={() => editCampaign(c)} className={BTN_SOFT}>
                          Sửa
                        </button>
                        <button type="button" disabled={busy} onClick={() => saveResult(c, 'DANG_CHAY')} className={BTN_PRIMARY}>
                          Bắt đầu chạy
                        </button>
                      </>
                    )}
                    {c.campaignState === 'DANG_CHAY' && (
                      <button type="button" disabled={busy} onClick={() => saveResult(c, 'DA_KET_THUC')} className={BTN_OK}>
                        Kết thúc, chốt kết quả
                      </button>
                    )}
                    <button type="button" disabled={busy} onClick={() => saveResult(c, 'HUY')} className={BTN_SOFT}>
                      Hủy chiến dịch
                    </button>
                  </div>
                </div>
              )}
              <Timeline history={c.history} />
            </article>
          );
        })}
      </section>
      {dialog(busy)}
      <p className="text-[10px] text-slate-500">Trạng thái: {PARTNER_STATES.map((s) => s.label).join(' → ')}. Chiến dịch: {CAMPAIGN_STATES.map((s) => s.label).join(' → ')}.</p>
    </div>
  );
};

export default MarketTab;
