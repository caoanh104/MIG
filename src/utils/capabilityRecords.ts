/**
 * Mục 18: thẻ chứng nhận có sẵn (dữ liệu nhập sẵn trong phần mềm, chưa ai duyệt trên hệ thống) và bảng xuất hồ sơ thầu.
 * Hồ sơ thật nằm ở erp_capability_docs, đọc qua hàm máy chủ. Website công khai không dùng file này.
 */
import { CORE_PLATFORMS } from '../data/migData';
import { CATEGORY_LABELS, validityOf, vnToday, type CapabilityCategory, type CapabilityDoc } from '../../functions/src/capability';
import { CAPABILITY_ROOT } from './capabilityLibrary';

export interface SeedCert {
  key: string;
  group: 'COPYRIGHT' | 'STANDARD';
  category: CapabilityCategory;
  title: string;
  /** Chữ in đậm bên phải thẻ, giữ như cũ. */
  tag: string;
  detail: string;
  /** Điền sẵn vào biểu mẫu Cập nhật; người nhập phải đối chiếu với bản giấy. */
  certNumber: string;
  issuer: string;
  issuedOn: string;
}

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const SEED_CERTS: SeedCert[] = [
  ...CORE_PLATFORMS.map((cp): SeedCert => ({
    key: `seed-${slug(cp.certNumber)}`,
    group: 'COPYRIGHT',
    category: 'BAN_QUYEN_PHAN_MEM',
    title: cp.name,
    tag: cp.certNumber,
    detail: `Cấp năm ${cp.certYear} bởi Cục Bản Quyền Tác Giả`,
    certNumber: cp.certNumber,
    issuer: 'Cục Bản quyền tác giả',
    issuedOn: '',
  })),
  {
    key: 'seed-qcvn31-c8i', group: 'STANDARD', category: 'HOP_CHUAN_HOP_QUY',
    title: 'Hợp quy QCVN 31:2014/BGTVT (MIG 4G C8i)', tag: '05/SXLR/2023/CĐBVN',
    detail: 'Cục Đường bộ Việt Nam cấp ngày 20/04/2023',
    certNumber: '05/SXLR/2023/CĐBVN', issuer: 'Cục Đường bộ Việt Nam', issuedOn: '2023-04-20',
  },
  {
    key: 'seed-qcvn12-c8i-c6i-m8i-m6i', group: 'STANDARD', category: 'HOP_CHUAN_HOP_QUY',
    title: 'Hợp quy QCVN 12:2015/BTTTT (C8i, C6i, M8i, M6i)', tag: 'Bộ TTTT',
    detail: 'Chứng nhận thiết bị đầu cuối vô tuyến và di động',
    certNumber: '', issuer: '', issuedOn: '',
  },
  {
    key: 'seed-iso-9001-14001', group: 'STANDARD', category: 'ISO',
    title: 'Chứng nhận ISO 9001:2015 & ISO 14001:2015', tag: 'Meritronics VN',
    detail: 'Sản xuất bảng mạch điện tử bo mạch PCB',
    certNumber: '', issuer: '', issuedOn: '',
  },
];

/** Thẻ có sẵn chưa bị bản đã duyệt thay thế. */
export function visibleSeeds(replaced: readonly string[]): SeedCert[] {
  return SEED_CERTS.filter((s) => !replaced.includes(s.key));
}

export const CATEGORY_FOLDERS: Record<CapabilityCategory, string> = {
  ISO: `${CAPABILITY_ROOT} / Chứng nhận ISO`,
  HOP_CHUAN_HOP_QUY: `${CAPABILITY_ROOT} / Hợp chuẩn, hợp quy`,
  BAN_QUYEN_PHAN_MEM: `${CAPABILITY_ROOT} / Bản quyền phần mềm`,
  GIAY_PHEP: `${CAPABILITY_ROOT} / Giấy phép`,
  GIAI_THUONG: `${CAPABILITY_ROOT} / Giải thưởng`,
  KHAC: `${CAPABILITY_ROOT} / Khác`,
};

export function viDay(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '';
}

/** Ngày Việt Nam của một mốc giờ ISO. */
export function viDayOf(at: string): string {
  const t = Date.parse(at);
  return Number.isFinite(t) ? viDay(vnToday(t)) : '';
}

export function validityLabel(v: { expiresOn: string; noExpiry: boolean }, today: string): string {
  const { state, daysLeft } = validityOf(v, today);
  if (state === 'NO_EXPIRY') return 'Không thời hạn';
  if (state === 'EXPIRED') return `Đã hết hạn từ ${viDay(v.expiresOn)}`;
  if (state === 'EXPIRING') return daysLeft === 0 ? 'Hết hạn hôm nay' : `Còn ${daysLeft} ngày`;
  return `Hiệu lực đến ${viDay(v.expiresOn)}`;
}

/** Hồ sơ cần làm lại giấy tờ, gấp nhất đứng trước. */
export function expiringDocs(docs: CapabilityDoc[], today: string): CapabilityDoc[] {
  return docs
    .filter((d) => d.current && ['EXPIRING', 'EXPIRED'].includes(validityOf(d.current, today).state))
    .sort((a, b) => (a.current?.expiresOn || '').localeCompare(b.current?.expiresOn || ''));
}

export const inEntity = (d: Pick<CapabilityDoc, 'entity'>, selected: string) => selected === 'ALL' || d.entity === selected;

/** Bảng xuất hồ sơ thầu: chỉ bản đã được Ban TGĐ duyệt, không lấy bản chờ duyệt hay thẻ có sẵn. */
export function tenderRows(docs: CapabilityDoc[], today: string): string[][] {
  const rows = docs
    .filter((d) => d.current)
    .sort((a, b) => a.entity.localeCompare(b.entity) || (a.current?.title || '').localeCompare(b.current?.title || '', 'vi'))
    .map((d) => {
      const c = d.current!;
      return [
        d.entity, CATEGORY_LABELS[c.category], c.title, c.certNumber, c.issuer, viDay(c.issuedOn),
        c.noExpiry ? 'Không thời hạn' : viDay(c.expiresOn), validityLabel(c, today), c.scope, c.file?.name || '', c.approvedBy, viDayOf(c.approvedAt),
      ];
    });
  return [
    ['Pháp nhân', 'Loại', 'Tên hồ sơ', 'Số hiệu', 'Nơi cấp', 'Ngày cấp', 'Ngày hết hạn', 'Tình trạng', 'Phạm vi áp dụng', 'Tệp đính kèm', 'Người duyệt', 'Ngày duyệt'],
    ...rows,
  ];
}
