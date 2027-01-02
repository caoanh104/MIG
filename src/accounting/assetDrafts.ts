/** Điền sẵn thẻ kế toán từ tài sản đã có trên phần mềm hoặc từ chứng từ mua, để kế toán chỉ phải soát lại. */
import type { IncreaseSource } from './assetChecks';
import { addMonths, assetCardId, costAccountFits, expenseAccountFits, FIXED_ASSET_MIN_COST, isPrepaidType, wearAccountFits, type AssetCard, type AssetCardType } from './depreciation';
import type { CompanyEntity } from './types';
import { toIsoDay } from '../utils/receivables';

/** Phần thông tin cần của thẻ quản lý tài sản (erp_assets). */
export interface AssetLike {
  id: string;
  assetCode: string;
  name: string;
  category?: string;
  value?: number;
  purchaseDate?: string;
  department?: string;
  holderDept?: string;
}

const PRODUCTION_GROUPS: readonly string[] = ['Dây chuyền Máy SMT / FA', 'Khuôn mẫu & Đồ gá Jig'];
const OFFICE_GROUPS: readonly string[] = ['Máy trạm & Hạ tầng CNTT', 'Thiết bị CNTT', 'Đồ dùng văn phòng', 'Nội thất'];

const DEFAULTS: Readonly<Record<AssetCardType, { cost: readonly string[]; wear: string; expense: readonly string[] }>> = {
  TANGIBLE: { cost: ['2112', '211'], wear: '2141', expense: ['6424', '642'] },
  INTANGIBLE: { cost: ['2135', '213'], wear: '2143', expense: ['6424', '642'] },
  TOOL: { cost: ['242'], wear: '', expense: ['6423', '642'] },
  PREPAID: { cost: ['242'], wear: '', expense: ['6428', '642'] }
};

/** Mã đầu tiên đang mở; không mã nào mở thì để trống cho kế toán chọn. */
function firstOpen(codes: readonly string[], open: ReadonlySet<string>): string {
  return codes.find((code) => open.has(code)) || '';
}

export function blankCard(entity: CompanyEntity, today: string, open: ReadonlySet<string>): AssetCard {
  return withType(
    {
      id: '',
      entity,
      assetType: 'TANGIBLE',
      assetCode: '',
      assetName: '',
      assetId: '',
      costAccount: '',
      wearAccount: '',
      expenseAccount: '',
      originalCost: 0,
      openingAccumulated: 0,
      increaseDate: today,
      startMonth: addMonths(today.slice(0, 7), 1),
      months: 0,
      department: '',
      contractCode: '',
      sourceRef: '',
      sourceCode: '',
      changes: [],
      disposalDate: '',
      disposalReason: '',
      voided: false,
      note: '',
      updatedAt: ''
    },
    'TANGIBLE',
    open
  );
}

/** Đổi loại tài sản: TK nào không còn hợp thì thay bằng TK thường dùng của loại mới. */
export function withType(card: AssetCard, type: AssetCardType, open: ReadonlySet<string>): AssetCard {
  const usual = DEFAULTS[type];
  const keepExpense = card.assetType === type && expenseAccountFits(card.expenseAccount);
  return {
    ...card,
    assetType: type,
    costAccount: costAccountFits(type, card.costAccount) ? card.costAccount : firstOpen(usual.cost, open),
    wearAccount: wearAccountFits(type, card.wearAccount) ? card.wearAccount : firstOpen([usual.wear], open),
    expenseAccount: keepExpense ? card.expenseAccount : firstOpen(usual.expense, open)
  };
}

/** Ghi tăng trong tháng này thì tháng sau mới trích, trừ khi tháng đó đã nằm trong số dư đầu kỳ. */
function startAfter(increaseDate: string, openingDate: string): string {
  const next = addMonths(increaseDate.slice(0, 7), 1);
  const opening = openingDate.slice(0, 7);
  return opening && next < opening ? opening : next;
}

export function fromAsset(card: AssetCard, asset: AssetLike, open: ReadonlySet<string>, openingDate = ''): AssetCard {
  const originalCost = Math.max(0, Math.round(Number(asset.value) || 0)) || card.originalCost;
  const increaseDate = toIsoDay(asset.purchaseDate) || card.increaseDate;
  const category = asset.category || '';
  const small = category === 'Công cụ dụng cụ' || (originalCost > 0 && originalCost < FIXED_ASSET_MIN_COST);
  const typed = withType({ ...card, costAccount: '', wearAccount: '', expenseAccount: '' }, small ? 'TOOL' : 'TANGIBLE', open);
  const next: AssetCard = {
    ...typed,
    assetId: asset.id,
    assetCode: asset.assetCode || card.assetCode,
    assetName: asset.name || card.assetName,
    originalCost,
    increaseDate,
    startMonth: startAfter(increaseDate, openingDate),
    department: asset.holderDept || asset.department || card.department
  };
  if (small) return next;
  if (category === 'Phương tiện') next.costAccount = firstOpen(['2113', next.costAccount], open);
  if (OFFICE_GROUPS.includes(category)) next.costAccount = firstOpen(['2114', next.costAccount], open);
  if (PRODUCTION_GROUPS.includes(category)) next.expenseAccount = firstOpen(['6274', '627', next.expenseAccount], open);
  return next;
}

/** Gắn chứng từ mua: lấy nguyên giá, ngày, TK và mã đơn trên chứng từ. Trống là bỏ gắn. */
export function fromSource(card: AssetCard, source: IncreaseSource | undefined, open: ReadonlySet<string>, openingDate = ''): AssetCard {
  if (!source) return { ...card, sourceRef: '', sourceCode: '' };
  const head = source.account.slice(0, 3);
  const type: AssetCardType = head === '211' ? 'TANGIBLE' : head === '213' ? 'INTANGIBLE' : isPrepaidType(card.assetType) ? card.assetType : 'PREPAID';
  const typed = withType(card, type, open);
  return {
    ...typed,
    costAccount: source.account,
    sourceRef: source.docId,
    sourceCode: source.code,
    originalCost: source.amount,
    increaseDate: source.date,
    startMonth: startAfter(source.date, openingDate),
    contractCode: typed.contractCode || source.contractCode,
    assetName: typed.assetName || source.note.slice(0, 200)
  };
}

/** Chốt thẻ mới trước khi lưu: id suy từ mã. Thẻ đã lưu giữ nguyên id. */
export function sealCard(card: AssetCard): AssetCard {
  const assetCode = card.assetCode.trim().replace(/\s+/g, ' ').slice(0, 64);
  return {
    ...card,
    id: card.id || assetCardId(card.entity, assetCode),
    assetCode,
    assetName: card.assetName.trim().slice(0, 300),
    department: card.department.trim().slice(0, 300),
    contractCode: card.contractCode.trim().slice(0, 64),
    note: card.note.trim().slice(0, 2000)
  };
}
