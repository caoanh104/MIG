import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, CornerDownLeft } from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { auth, saveErpDocument, subscribeErpCollection } from '../../../lib/firebase';
import { listEntityScope } from '../../../utils/dutyRoles';
import { teamsOfUnit, leadersOfUnit } from '../../../utils/orgTeams';
import {
  BRANCH1_KINDS,
  BRANCH1_MODULE,
  BRANCH1_UNIT_ID,
  branch1Flow,
  canLeadBranch1Work,
  canOpenBranch1,
  isBoard,
  isTechMember,
  type Branch1Record,
  type Branch1User,
  type FlowStep
} from '../../../utils/branch1';
import type { Branch1Ctx } from './shared';
import HandoverTab, { type RefRecord } from './HandoverTab';
import PlanTab from './PlanTab';
import MarketTab from './MarketTab';
import FeedbackTab from './FeedbackTab';

interface Branch1PanelProps {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type TabKey = FlowStep['tab'];

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'handover', label: '1. Tiếp nhận sản phẩm', hint: 'Ban Công nghệ chuyển giao, Chi nhánh 1 xác nhận đã nhận' },
  { key: 'plan', label: '2. Kế hoạch kinh doanh', hint: 'Mục tiêu, kênh B2C/B2B, giá, ngân sách; Ban TGĐ duyệt' },
  { key: 'market', label: '3. Đối tác & chiến dịch', hint: 'Đại lý, nhà phân phối, chiến dịch quảng bá và kết quả' },
  { key: 'feedback', label: '4. Phản hồi & lộ trình', hint: 'Thu phản hồi khách, Ban Công nghệ đưa vào lộ trình' }
];

function entityOf(user: { entity?: string } | null): 'MIG' | 'MVN' | 'MSG' {
  if (user?.entity === 'MVN' || user?.entity === 'MSG') return user.entity;
  return 'MIG';
}

/** Lưu đồ VIII.2 vẽ bằng mũi tên, mỗi bước có số hồ sơ đang chờ / đã xong; bấm để mở tab. */
const FlowStrip: React.FC<{ steps: FlowStep[]; active: TabKey; onOpen: (tab: TabKey) => void }> = ({ steps, active, onOpen }) => (
  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3">
    <div className="mb-2 text-[11px] font-bold uppercase text-teal-800">Lưu đồ VIII.2 – Bán sản phẩm rộng rãi ra thị trường trong nước</div>
    <ol className="flex flex-wrap items-stretch gap-1">
      {steps.map((step, index) => (
        <li key={step.key} className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOpen(step.tab)}
            className={`min-w-[120px] rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
              active === step.tab ? 'border-teal-600 bg-white shadow-sm' : 'border-teal-200 bg-white/70 hover:bg-white'
            }`}
          >
            <div className="font-mono text-[9px] font-bold uppercase text-teal-700">{step.who}</div>
            <div className="font-bold text-slate-900">{step.label}</div>
            <div className="text-[10px] text-slate-600">
              {step.waiting > 0 ? <strong className="text-amber-700">{step.waiting} đang chờ</strong> : 'Không có việc chờ'} · {step.done} xong
            </div>
          </button>
          {index < steps.length - 1 && <ArrowRight className="h-4 w-4 shrink-0 text-teal-500" aria-hidden />}
        </li>
      ))}
      <li className="flex items-center gap-1 text-[10px] font-semibold text-teal-800">
        <CornerDownLeft className="h-4 w-4 text-teal-500" aria-hidden /> Phiên bản mới quay lại bước 1
      </li>
    </ol>
  </div>
);

const Branch1Panel: React.FC<Branch1PanelProps> = ({ onShowToast }) => {
  const { currentUser, recordAuditLog } = useERP();
  const user = currentUser as unknown as Branch1User | null;
  const [records, setRecords] = useState<Branch1Record[]>([]);
  const [refs, setRefs] = useState<RefRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<TabKey>(() => {
    try {
      const saved = sessionStorage.getItem('mig.cn1.tab');
      return (TABS.some((t) => t.key === saved) ? saved : 'handover') as TabKey;
    } catch {
      return 'handover';
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('mig.cn1.tab', tab);
    } catch {
      /* chế độ riêng tư: bỏ qua */
    }
  }, [tab]);

  useEffect(() => {
    const scope = listEntityScope(currentUser);
    const entity = scope ? [{ field: 'entity', value: scope }] : [];
    const stopMain = subscribeErpCollection<Branch1Record>('erp_ecn', setRecords, 1000, undefined, entity, [
      { field: 'recordKind', values: [...BRANCH1_KINDS] }
    ]);
    // Ý tưởng sản phẩm (KD04) và biên bản chuyển giai đoạn (06) để gắn vào phiếu chuyển giao.
    const stopRefs = subscribeErpCollection<RefRecord>('erp_ecn', setRefs, 300, undefined, entity, [
      { field: 'recordKind', values: ['PRODUCT_IDEA', 'GATE_REVIEW'] }
    ]);
    return () => {
      stopMain();
      stopRefs();
    };
  }, [currentUser]);

  const actor = currentUser?.fullName || 'Nhân sự MIG';
  const ctx: Branch1Ctx = {
    user,
    actor,
    uid: () => auth.currentUser?.uid || currentUser?.id || '',
    entity: entityOf(currentUser),
    busy,
    records,
    toast: onShowToast,
    save: async (record, summary, action) => {
      setBusy(true);
      try {
        await saveErpDocument('erp_ecn', record);
        await recordAuditLog({ moduleCode: BRANCH1_MODULE, action, targetCode: record.code, summary }).catch(() => undefined);
        onShowToast(summary, 'success');
        return true;
      } catch (error) {
        onShowToast(error instanceof Error ? error.message : 'Không lưu được hồ sơ.', 'error');
        return false;
      } finally {
        setBusy(false);
      }
    }
  };

  const flow = useMemo(() => branch1Flow(records), [records]);
  const teams = teamsOfUnit(BRANCH1_UNIT_ID);
  const leaders = leadersOfUnit(BRANCH1_UNIT_ID);
  const role = isBoard(user)
    ? 'Ban Tổng Giám đốc: xem toàn bộ, duyệt kế hoạch kinh doanh'
    : canLeadBranch1Work(user)
      ? 'Chi nhánh 1: nhận sản phẩm, lập kế hoạch, quản lý đại lý, chiến dịch, phản hồi'
      : isTechMember(user)
        ? 'Ban Công nghệ: chuyển giao sản phẩm, cập nhật lộ trình từ phản hồi khách'
        : '';

  if (!canOpenBranch1(user)) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-900">
        Màn hình Chi nhánh 1 dành cho Chi nhánh 1, Ban Công nghệ và Ban Tổng Giám đốc.
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-teal-600" /> Chi nhánh 1: Bán sản phẩm trong nước
          </h3>
          <p className="text-xs text-slate-500">
            {teams.map((t) => t.name).join(' • ')}
            {leaders.length > 0 ? ` · Phụ trách: ${leaders.map((l) => `${l.title} ${l.person}`).join(', ')}` : ''}
          </p>
          {role && <p className="mt-1 text-[11px] font-semibold text-teal-800">Vai trò của bạn: {role}</p>}
        </div>
      </div>

      <FlowStrip steps={flow} active={tab} onOpen={setTab} />

      <div role="tablist" aria-label="Chi nhánh 1" className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            title={t.hint}
            onClick={() => setTab(t.key)}
            className={`rounded-t-lg px-3 py-2 text-xs font-bold ${
              tab === t.key ? 'border border-b-white border-slate-200 bg-white text-teal-700 -mb-px' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">{TABS.find((t) => t.key === tab)?.hint}</p>

      {tab === 'handover' && <HandoverTab ctx={ctx} refs={refs} />}
      {tab === 'plan' && <PlanTab ctx={ctx} />}
      {tab === 'market' && <MarketTab ctx={ctx} />}
      {tab === 'feedback' && <FeedbackTab ctx={ctx} />}
    </div>
  );
};

export default Branch1Panel;
