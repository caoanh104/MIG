import { Modal } from '../common/Modal';
import { DraftRestoreNotice } from '../common/DraftRestoreNotice';
import { useDraftAutosave } from '../../hooks/useDraftAutosave';
import React, { useState, useRef } from 'react';
import { useERP } from '../../context/ERPContext';
import { vietnamIso, vietnamYear } from '../../utils/vietnamYear';
import { saveErrorText } from '../../utils/saveErrorText';
import { nextSeriesCode, nextSeriesCodes } from '../../utils/seriesCode';
import { csvImportIssue, CSV_IMPORT_MAX_BYTES } from '../../utils/uploadLimits';
import { downloadXlsx, readXlsxMatrix, xlsxFailureMessage } from '../../utils/xlsxExport';
import { ERPCustomer, ERPLead, LeadStage, OrderType } from '../../types/erp';
import { CUSTOMER_CATEGORIES, customerPointOfContactSummary } from '../../utils/customerProfile';
import { CustomerB2BEditModal } from './CustomerB2BEditModal';
import { LegalEntityId } from '../../types/mig';
import { FeasibilityActions, OpportunityQuoteButton, OrderTypeSelect, SalesThresholdBar } from './SalesProcessPanel';
import { ProjectDossierButton } from './ProjectProfilePanel';
import { orderTypeLabel, orderTypesForEntity } from '../../utils/salesProcess';
import { recordEntityFor } from '../../utils/dutyRoles';
import { blankTextFields, fillBlankFields, importedContactFields, mergeImportedCustomer } from '../../utils/customerImport';
import { createLeadStageBlock, quoteStageBlock } from '../../utils/leadFunnelStage';
import { pipelineTotals, STAGE_PROBABILITY, withLeadStage } from '../../utils/leadStageChange';
import {
  OTHER_LEAD_CUSTOMER_ID,
  customersForLeadSelect,
  leadEntityLabel,
  nextLeadCustomerId,
  resolveLeadCustomer
} from '../../utils/leadCustomer';
import {
  Plus,
  Search,
  Building2,
  Phone,
  Mail,
  X,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Sparkles,
  RefreshCw
} from 'lucide-react';

interface CRMManagerProps {
  selectedEntity: LegalEntityId;
  onNavigateToQuotes: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  initialTab?: 'pipeline' | 'customers';
  onOpenCustomer360?: (customerId: string) => void;
}

const STAGE_META: Record<LeadStage, { label: string; colorClass: string }> = {
  NEW: { label: '01. Mới tiếp nhận', colorClass: 'text-slate-700 bg-slate-100' },
  QUALIFIED: { label: '02. Đã xác minh nhu cầu', colorClass: 'text-sky-800 bg-sky-100' },
  SURVEY: { label: '02b. Khảo sát kỹ thuật', colorClass: 'text-amber-800 bg-amber-100' },
  SOLUTION: { label: '03. Tư vấn & Giải pháp', colorClass: 'text-indigo-800 bg-indigo-100' },
  DEMO_SAMPLE: { label: '03b. Gửi mẫu EVT/DVT', colorClass: 'text-blue-800 bg-blue-100' },
  QUOTING: { label: '04. Báo giá', colorClass: 'text-purple-800 bg-purple-100' },
  NEGOTIATION: { label: '05. Đàm phán thương mại', colorClass: 'text-orange-800 bg-orange-100' },
  WON: { label: '06. Thắng thầu / Đã ký HĐ', colorClass: 'text-emerald-800 bg-emerald-100' },
  LOST: { label: '07. Thất bại / Đóng', colorClass: 'text-rose-800 bg-rose-100' },
  ON_HOLD: { label: '08. Tạm hoãn', colorClass: 'text-red-800 bg-red-100' }
};

interface ParsedCustomerRow {
  tempId: string;
  code: string;
  name: string;
  taxId: string;
  category: ERPCustomer['category'];
  address: string;
  representative: string;
  position: string;
  phone: string;
  email: string;
  bankAccount: string;
  entity: LegalEntityId;
  isDuplicateTaxId: boolean;
  existingCustomerId?: string;
  isValid: boolean;
  errorMsg?: string;
  /** Cột để trống trong tệp và chưa ai gõ ở bảng xem trước: giá trị đang hiện lấy từ hồ sơ đang lưu hoặc mặc định. */
  blank: string[];
}

type RawCustomerRow = Omit<
  ParsedCustomerRow,
  'tempId' | 'isDuplicateTaxId' | 'isValid' | 'existingCustomerId' | 'errorMsg' | 'blank'
> & { blank?: string[] };

const SAMPLE_EXCEL_CUSTOMERS: RawCustomerRow[] = [
  {
    code: 'KH-EVNNPC',
    name: 'Tổng Công ty Điện lực Miền Bắc (EVNNPC)',
    taxId: '0100100417',
    category: 'Tập đoàn Viễn thông / Điện lực',
    address: 'Số 20 Trần Nguyên Hãn, Quận Hoàn Kiếm, TP Hà Nội',
    representative: 'Ông Nguyễn Đức Thiện',
    position: 'Tổng Giám đốc',
    phone: '024.2210.0628',
    email: 'vanhanhluoidien@npc.com.vn',
    bankAccount: '112000019283 - VietinBank CN Hà Nội',
    entity: 'MIG'
  },
  {
    code: 'KH-VIETTEL-NET',
    name: 'Tổng Công ty Mạng lưới Viettel (Viettel Networks)',
    taxId: '0100109106-019',
    category: 'Tập đoàn Viễn thông / Điện lực',
    address: 'Tòa nhà Viettel, Phố Duy Tân, Quận Cầu Giấy, TP Hà Nội',
    representative: 'Ông Đào Xuân Vũ',
    position: 'Tổng Giám đốc',
    phone: '0983.198.198',
    email: 'noc-procurement@viettel.com.vn',
    bankAccount: '211100088999 - MB Bank Hội Sở',
    entity: 'MIG'
  },
  {
    code: 'KH-MAI-LINH',
    name: 'Công ty Cổ phần Tập đoàn Mai Linh',
    taxId: '0300981029',
    category: 'Doanh nghiệp B2B Nội địa',
    address: '22 Nguyễn Bỉnh Khiêm, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
    representative: 'Ông Hồ Huy',
    position: 'Chủ tịch HĐQT',
    phone: '028.3829.8888',
    email: 'fleet-management@mailinh.vn',
    bankAccount: '0071000881920 - Vietcombank CN TP.HCM',
    entity: 'MSG'
  },
  {
    code: 'KH-VINFAST',
    name: 'Công ty TNHH Sản xuất và Kinh doanh VinFast',
    taxId: '0107894416',
    category: 'Doanh nghiệp B2B Nội địa',
    address: 'Khu kinh tế Đình Vũ - Cát Hải, Đảo Cát Hải, TP Hải Phòng',
    representative: 'Bà Lê Thị Thu Thủy',
    position: 'Tổng Giám đốc Điều hành',
    phone: '0225.399.8888',
    email: 'supplychain.iot@vinfast.vn',
    bankAccount: '19032888999011 - Techcombank Hội Sở',
    entity: 'MVN'
  },
  {
    code: 'KH-SAMSUNG-RD',
    name: 'Trung tâm Nghiên cứu & Phát triển Samsung Việt Nam (SRV)',
    taxId: '0101245918',
    category: 'Đối tác Quốc tế (FDI / Xuất khẩu)',
    address: 'Lô B1-CC3 Khu đô thị Tây Hồ Tây, Quận Bắc Từ Liêm, TP Hà Nội',
    representative: 'Ông Suk Jiwon',
    position: 'Giám đốc Trung tâm R&D',
    phone: '024.3768.9000',
    email: 'partner.srv@samsung.com',
    bankAccount: '700019283711 - Shinhan Bank Việt Nam',
    entity: 'MIG'
  }
];

function normalizeCategory(raw: string): ERPCustomer['category'] {
  const val = (raw || '').trim().toLowerCase();
  if (val.includes('nhà nước') || val.includes('an ninh') || val.includes('cơ quan')) {
    return 'Cơ quan Nhà nước / An ninh';
  }
  if (val.includes('viễn thông') || val.includes('điện lực') || val.includes('tập đoàn')) {
    return 'Tập đoàn Viễn thông / Điện lực';
  }
  if (val.includes('cá nhân') || val.includes('ca nhan') || val.includes('retail')) {
    return 'Cá nhân';
  }
  if (val.includes('quốc tế') || val.includes('fdi') || val.includes('xuất khẩu')) {
    return 'Đối tác Quốc tế (FDI / Xuất khẩu)';
  }
  return 'Doanh nghiệp B2B Nội địa';
}

function normalizeEntity(
  raw: string,
  user: Parameters<typeof recordEntityFor>[0],
  fallback: LegalEntityId
): 'MIG' | 'MVN' | 'MSG' {
  const val = (raw || '').trim().toUpperCase();
  const picked = val === 'MIG' || val === 'MVN' || val === 'MSG' ? val : fallback;
  return recordEntityFor(user, picked);
}

export const CRMManager: React.FC<CRMManagerProps> = ({
  selectedEntity,
  onNavigateToQuotes,
  onShowToast,
  initialTab = 'customers',
  onOpenCustomer360
}) => {
  const { customers, leads, quotes, upsertCustomer, upsertLead, canCreateEdit, currentUser } = useERP();
  const [activeTab, setActiveTab] = useState<'pipeline' | 'customers'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [orderTypeFilter, setOrderTypeFilter] = useState<string>('ALL');

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Modals for adding Lead, Customer, or Bulk Excel Import
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [isCustModalOpen, setIsCustModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);

  // Bulk Excel Upload State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedCustomerRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0
  });

  // Lead Form State
  const [leadTitle, setLeadTitle] = useState('');
  const [leadCustomerId, setLeadCustomerId] = useState('');
  const [leadCustomerNameOther, setLeadCustomerNameOther] = useState('');
  // Mặc định trống / người đang đăng nhập: không gán cơ hội mới cho người mẫu hay số tiền mẫu.
  const [leadProduct, setLeadProduct] = useState('');
  const [leadValue, setLeadValue] = useState<number>(0);
  const [leadStage, setLeadStage] = useState<LeadStage>('NEW');
  const [leadAssignee, setLeadAssignee] = useState(currentUser?.fullName || '');
  const [leadNotes, setLeadNotes] = useState('');
  const [leadOrderType, setLeadOrderType] = useState<OrderType | ''>('');

  // Customer Form State
  const [custName, setCustName] = useState('');
  const [custTaxId, setCustTaxId] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custRep, setCustRep] = useState('');
  const [custPosition, setCustPosition] = useState('Giám đốc');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custBank, setCustBank] = useState('');
  const [custCategory, setCustCategory] = useState<ERPCustomer['category']>('Doanh nghiệp B2B Nội địa');
  const leadDraft = useDraftAutosave('crm-lead', {
    leadTitle,
    leadCustomerId,
    leadCustomerNameOther,
    leadProduct,
    leadValue,
    leadStage,
    leadAssignee,
    leadNotes,
    leadOrderType
  });
  const customerDraft = useDraftAutosave('crm-customer', {
    custName, custTaxId, custAddress, custRep, custPosition, custPhone, custEmail, custBank, custCategory
  });

  const leadCustomerOptions = customersForLeadSelect(customers, selectedEntity);

  React.useEffect(() => {
    setLeadCustomerId((current) => nextLeadCustomerId(customers, selectedEntity, current));
  }, [selectedEntity, customers]);

  const filteredLeads = leads.filter((l) => {
    const matchEntity = selectedEntity === 'ALL' || l.entity === selectedEntity;
    const matchStage = stageFilter === 'ALL' || l.stage === stageFilter;
    const matchOrder =
      orderTypeFilter === 'ALL' ||
      (orderTypeFilter === 'UNSET' && !l.orderType) ||
      l.orderType === orderTypeFilter;
    const matchSearch =
      !searchQuery ||
      l.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.code.toLowerCase().includes(searchQuery.toLowerCase());
    return matchEntity && matchStage && matchOrder && matchSearch;
  });

  const filteredCustomers = customers.filter((c) => {
    const matchEntity = selectedEntity === 'ALL' || c.entity === selectedEntity;
    const matchSearch =
      !searchQuery ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.taxId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.representative.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.code.toLowerCase().includes(searchQuery.toLowerCase());
    return matchEntity && matchSearch;
  });

  const totalPipelineValue = pipelineTotals(filteredLeads).value;

  // ============================================================================
  // EXCEL TEMPLATE DOWNLOAD & EXPORT
  // ============================================================================
  const handleDownloadExcelTemplate = () => {
    const headers = [
      'STT',
      'Mã Khách Hàng (Tự sinh nếu để trống)',
      'Tên Pháp Nhân / Doanh Nghiệp (*)',
      'Mã Số Thuế (*)',
      'Nhóm Khách Hàng',
      'Địa Chỉ Trụ Sở',
      'Người Đại Diện Pháp Luật',
      'Chức Vụ',
      'Số Điện Thoại',
      'Email Liên Hệ',
      'Tài Khoản Ngân Hàng',
      'Pháp Nhân Phụ Trách (MIG/MVN/MSG)'
    ];
    const rows = SAMPLE_EXCEL_CUSTOMERS.map((item, idx) => [
      idx + 1,
      item.code,
      item.name,
      item.taxId,
      item.category,
      item.address,
      item.representative,
      item.position,
      item.phone,
      item.email,
      item.bankAccount,
      item.entity
    ]);

    void downloadXlsx('Mau_Nhap_Danh_Sach_Khach_Hang_B2B_MIG.xlsx', [headers, ...rows], { sheetName: 'Mẫu khách hàng' })
      .then(() => onShowToast('Đã tải file mẫu Excel (.xlsx) gồm 5 doanh nghiệp mẫu.', 'success'))
      .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));
  };

  const handleExportExistingCustomersToExcel = () => {
    const headers = [
      'STT',
      'Mã Khách Hàng',
      'Tên Pháp Nhân / Doanh Nghiệp',
      'Mã Số Thuế',
      'Nhóm Khách Hàng',
      'Địa Chỉ Trụ Sở',
      'Người Đại Diện Pháp Luật',
      'Chức Vụ',
      'Số Điện Thoại',
      'Email Liên Hệ',
      'Tài Khoản Ngân Hàng',
      'Pháp Nhân',
      'Cập Nhật Lần Cuối'
    ];
    const rows = filteredCustomers.map((c, idx) => [
      idx + 1,
      c.code,
      c.name,
      c.taxId,
      c.category,
      c.address,
      c.representative,
      c.position,
      c.phone,
      c.email,
      c.bankAccount || '',
      c.entity,
      c.updatedAt ? new Date(c.updatedAt).toLocaleString('vi-VN') : ''
    ]);

    void downloadXlsx(
      `Danh_Ba_Khach_Hang_B2B_MIG_${vietnamIso()}.xlsx`,
      [headers, ...rows],
      { sheetName: 'Khách hàng' }
    )
      .then(() => onShowToast(`Đã xuất ${rows.length} hồ sơ khách hàng B2B ra file Excel.`, 'info'))
      .catch((error: unknown) => onShowToast(xlsxFailureMessage(error), 'error'));
  };

  // ============================================================================
  // EXCEL UPLOAD PARSING & VALIDATION
  // ============================================================================
  /** Giá trị cho ô để trống khi dòng không khớp khách nào đang có. */
  const importDefaults = () => ({
    code: '',
    representative: 'Đại diện Pháp luật',
    position: 'Giám đốc',
    address: 'Việt Nam',
    phone: '',
    email: '',
    bankAccount: '',
    category: normalizeCategory(''),
    entity: normalizeEntity('', currentUser, selectedEntity)
  });

  const buildValidatedRows = (rawItems: RawCustomerRow[]): ParsedCustomerRow[] => {
    // Mã cấp sẵn cho các dòng để trống mã: nối tiếp mã đang có, không trùng nhau trong cùng tệp.
    const spareCodes = nextSeriesCodes(
      [...customers.map((c) => c.code), ...rawItems.map((item) => item.code)],
      'KH-',
      rawItems.length,
      { floor: 1001 }
    );
    return rawItems.map((item, index) => {
      const cleanName = (item.name || '').trim();
      const cleanTaxId = String(item.taxId || '').trim();
      const existingByTax = cleanTaxId
        ? customers.find((c) => c.taxId.trim().toLowerCase() === cleanTaxId.toLowerCase())
        : undefined;

      const isValid = Boolean(cleanName && cleanTaxId);
      const errorMsg = !cleanName
        ? 'Thiếu Tên doanh nghiệp'
        : !cleanTaxId
        ? 'Thiếu Mã số thuế'
        : undefined;

      // Khách đã có: ô trống trong tệp giữ giá trị đang lưu (kể cả mã, nhóm, pháp nhân).
      const blank = [...blankTextFields(item), ...(item.blank || [])];
      const filled = fillBlankFields(item, blank, existingByTax, importDefaults());
      return {
        ...filled,
        tempId: `row-${Date.now()}-${index}`,
        code: String(filled.code || '').trim() || spareCodes[index],
        name: cleanName,
        taxId: cleanTaxId,
        ...importedContactFields(filled),
        blank,
        isDuplicateTaxId: Boolean(existingByTax),
        existingCustomerId: existingByTax?.id,
        isValid,
        errorMsg
      };
    });
  };

  const applyCustomerMatrix = (matrix: string[][], fileName: string) => {
    if (matrix.length <= 1) {
      onShowToast('File dữ liệu đang trống hoặc không có dòng khách hàng nào!', 'error');
      return;
    }
    const [headerCols, ...dataRows] = matrix;
    const jsonRows = dataRows.map((vals) => {
      const rowObj: Record<string, string> = {};
      headerCols.forEach((h, colIdx) => {
        rowObj[h] = vals[colIdx] || '';
      });
      return rowObj;
    });

    const mapped = jsonRows
      .map((row) => {
        const getField = (keywords: string[], skip?: (lowerKey: string) => boolean): string => {
          const foundKey = Object.keys(row).find((k) => {
            const lowerKey = k.toLowerCase().trim();
            if (skip?.(lowerKey)) return false;
            return keywords.some((kw) => lowerKey.includes(kw));
          });
          return foundKey ? String(row[foundKey] ?? '').trim() : '';
        };

        const code = getField(['mã kh', 'mã khách', 'code', 'ma kh']);
        // Cột "Mã khách hàng" chứa chữ "khách hàng" nhưng không phải tên doanh nghiệp.
        const name = getField(
          [
            'tên pháp nhân',
            'tên doanh nghiệp',
            'tên công ty',
            'khách hàng',
            'company',
            'name',
            'đơn vị'
          ],
          (key) => key.startsWith('mã ') || key.startsWith('ma ')
        );
        const taxId = getField(['mã số thuế', 'mst', 'tax']);
        const rawCategory = getField(['nhóm khách', 'phân loại', 'loại hình', 'category']);
        const address = getField(['địa chỉ', 'trụ sở', 'address']);
        const representative = getField(['người đại diện', 'đại diện', 'giám đốc', 'rep', 'liên hệ']);
        const position = getField(['chức vụ', 'chức danh', 'position', 'title']);
        const phone = getField(['điện thoại', 'sđt', 'phone', 'hotline', 'mobile']);
        const email = getField(['email', 'thư điện tử', 'mail']);
        const bankAccount = getField(['ngân hàng', 'tài khoản', 'bank', 'stk']);
        const rawEntity = getField(['pháp nhân phụ trách', 'entity', 'chi nhánh']);

        return {
          code,
          name,
          taxId,
          category: normalizeCategory(rawCategory),
          address,
          representative,
          position,
          phone,
          email,
          bankAccount,
          entity: normalizeEntity(rawEntity, currentUser, selectedEntity),
          // Nhóm, pháp nhân để trống trong tệp: khách đã có giữ giá trị đang lưu (buildValidatedRows).
          blank: [...(rawCategory ? [] : ['category']), ...(rawEntity ? [] : ['entity'])]
        };
      })
      .filter((r) => r.name || r.taxId || r.phone || r.email);

    const validated = buildValidatedRows(mapped);
    setUploadedFileName(fileName);
    setParsedRows(validated);
    setActiveTab('customers');
    setIsExcelModalOpen(true);
    onShowToast(
      `Đã đọc thành công ${validated.length} khách hàng từ file "${fileName}". Vui lòng kiểm tra trước khi lưu!`,
      'info'
    );
  };

  const handleExcelFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const clearInput = () => {
      e.target.value = '';
    };
    if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
      clearInput();
      onShowToast('Định dạng .xls cũ không đọc được. Hãy lưu thành .xlsx hoặc .csv (UTF-8).', 'error');
      return;
    }

    if (lowerName.endsWith('.xlsx')) {
      if (file.size <= 0) {
        clearInput();
        onShowToast('Tệp Excel đang trống.', 'error');
        return;
      }
      if (file.size > CSV_IMPORT_MAX_BYTES) {
        clearInput();
        onShowToast('Tệp Excel tối đa 2 MB.', 'error');
        return;
      }
      void file.arrayBuffer()
        .then((buffer) => readXlsxMatrix(buffer))
        .then((matrix) => applyCustomerMatrix(matrix, file.name))
        .catch((error: unknown) => {
          const message = error instanceof Error && error.message
            ? error.message
            : 'Không thể đọc file Excel. Hãy dùng file mẫu .xlsx hoặc tệp .csv (UTF-8).';
          onShowToast(message, 'error');
        })
        .finally(clearInput);
      return;
    }

    const csvIssue = csvImportIssue(file);
    if (csvIssue) {
      clearInput();
      onShowToast(csvIssue, 'error');
      return;
    }
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const rawText = String(evt.target?.result || '').replace(/^\uFEFF/, '');
        if (rawText.startsWith('PK\x03\x04')) {
          onShowToast('File đang là Excel (.xlsx) nhưng mang đuôi .csv. Hãy chọn đúng file .xlsx.', 'error');
          return;
        }
        const lines = rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        const parseCsvLine = (line: string): string[] => {
          const delimiter = line.includes('\t') && !line.includes(',') ? '\t' : ',';
          const result: string[] = [];
          let current = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
              if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
              } else {
                inQuotes = !inQuotes;
              }
            } else if (ch === delimiter && !inQuotes) {
              result.push(current.trim());
              current = '';
            } else {
              current += ch;
            }
          }
          result.push(current.trim());
          return result;
        };

        applyCustomerMatrix(lines.map(parseCsvLine), file.name);
      } catch (err) {
        onShowToast('Không thể đọc file dữ liệu. Vui lòng kiểm tra định dạng .csv!', 'error');
      } finally {
        clearInput();
      }
    };

    reader.readAsText(file, 'utf-8');
  };

  const handleLoadSampleRowsIntoModal = () => {
    const validated = buildValidatedRows(SAMPLE_EXCEL_CUSTOMERS);
    setUploadedFileName('Mau_5_Khach_Hang_B2B_MIG.xlsx (Dữ liệu mẫu)');
    setParsedRows(validated);
    setIsExcelModalOpen(true);
    onShowToast('Đã nạp 5 khách hàng doanh nghiệp B2B mẫu vào bảng xem trước!', 'info');
  };

  const handleUpdateParsedRow = (
    tempId: string,
    field: keyof ParsedCustomerRow,
    value: string
  ) => {
    setParsedRows((prev) =>
      prev.map((row) => {
        if (row.tempId !== tempId) return row;
        // Ô vừa gõ không còn là ô trống của tệp.
        const blank = field === 'taxId' ? row.blank : row.blank.filter((name) => name !== field);
        let updated = { ...row, [field]: value, blank };
        const cleanName = updated.name.trim();
        const cleanTaxId = updated.taxId.trim();
        const existingByTax = cleanTaxId
          ? customers.find((c) => c.taxId.trim().toLowerCase() === cleanTaxId.toLowerCase())
          : undefined;
        // Sửa mã số thuế làm dòng khớp sang khách khác: các ô trống lấy lại theo khách mới, không mang giá trị của khách cũ sang.
        if (existingByTax?.id !== row.existingCustomerId) {
          updated = { ...fillBlankFields(updated, blank, existingByTax, importDefaults()), blank };
        }
        const isValid = Boolean(cleanName && cleanTaxId);
        const errorMsg = !cleanName
          ? 'Thiếu Tên doanh nghiệp'
          : !cleanTaxId
          ? 'Thiếu Mã số thuế'
          : undefined;
        return {
          ...updated,
          isDuplicateTaxId: Boolean(existingByTax),
          existingCustomerId: existingByTax?.id,
          isValid,
          errorMsg
        };
      })
    );
  };

  const handleRemoveParsedRow = (tempId: string) => {
    setParsedRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleConfirmBulkImport = async () => {
    const validRows = parsedRows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      onShowToast('Không có dòng khách hàng hợp lệ nào để lưu. Vui lòng kiểm tra Tên DN và MST!', 'error');
      return;
    }

    setIsImporting(true);
    setImportProgress({ current: 0, total: validRows.length });

    try {
      let completed = 0;
      const nowIso = new Date().toISOString();
      // Dòng bị xóa trắng mã ở bảng xem trước vẫn nhận mã riêng.
      const spareCodes = nextSeriesCodes(
        [...customers.map((c) => c.code), ...validRows.map((row) => row.code)],
        'KH-',
        validRows.length,
        { floor: 1001 }
      );

      await Promise.all(
        validRows.map(async (row, idx) => {
          // Khách đã có (trùng mã số thuế): giữ các phần tệp Excel không mang, nhất là danh sách người liên hệ.
          // Thiếu danh sách này thì email của người liên hệ bị gỡ khỏi quyền xem cổng khách hàng.
          const existing = row.existingCustomerId ? customers.find((c) => c.id === row.existingCustomerId) : undefined;
          const customerPayload: ERPCustomer = mergeImportedCustomer(existing, {
            id: row.existingCustomerId || `cust-excel-${Date.now()}-${idx}`,
            code: row.code.trim() || spareCodes[idx],
            name: row.name.trim(),
            taxId: row.taxId.trim(),
            // Bảng xem trước đã điền sẵn ô trống của tệp; ô còn trống lúc lưu là do người dùng tự xóa, không lấy lại giá trị cũ.
            ...importedContactFields(row),
            category: row.category,
            entity: recordEntityFor(currentUser, row.entity),
            updatedAt: nowIso
          });
          await upsertCustomer(customerPayload);
          completed += 1;
          setImportProgress({ current: completed, total: validRows.length });
        })
      );

      setIsExcelModalOpen(false);
      setParsedRows([]);
      setUploadedFileName('');
      setActiveTab('customers');
      onShowToast(
        `Đã nhập hàng loạt thành công ${validRows.length} khách hàng B2B!`,
        'success'
      );
    } catch (error) {
      console.error('Bulk import error:', error);
      onShowToast('Chưa lưu xong danh sách khách hàng. Kiểm tra mạng và quyền của tài khoản rồi thử lại.', 'error');
    } finally {
      setIsImporting(false);
    }
  };

  // ============================================================================
  // SINGLE CREATE HANDLERS
  // ============================================================================
  // Đổi loại đơn, đổi bước ngay trên bảng: lưu không được thì phải báo, nếu không ô chọn chỉ lặng lẽ quay về giá trị cũ.
  const saveLeadChange = (next: ERPLead) => {
    upsertLead(next).catch((error: unknown) => onShowToast(saveErrorText(error, 'Chưa lưu được thay đổi của cơ hội. Thử lại sau.'), 'error'));
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolved = resolveLeadCustomer({
      customers,
      selectedEntity,
      leadCustomerId,
      leadCustomerNameOther
    });
    if (!resolved.ok) {
      onShowToast(resolved.error, 'error');
      return;
    }
    const stageIssue = createLeadStageBlock(leadStage);
    if (stageIssue) {
      onShowToast(stageIssue, 'error');
      return;
    }
    const newLead: ERPLead = {
      id: `lead-${Date.now()}`,
      code: nextSeriesCode(leads.map((item) => item.code), `OPP-${vietnamYear()}-`, { floor: 101 }),
      title: leadTitle,
      customerId: resolved.customerId,
      customerName: resolved.customerName,
      contactPerson: resolved.contactPerson,
      phone: resolved.phone,
      productInterest: leadProduct,
      estimatedValue: Number(leadValue) || 0,
      stage: leadStage,
      probability: STAGE_PROBABILITY[leadStage],
      assignedTo: leadAssignee,
      notes: leadNotes,
      orderType: leadOrderType || undefined,
      entity: recordEntityFor(currentUser, selectedEntity),
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertLead(newLead);
    } catch (error) {
      console.error('Create lead error:', error);
      onShowToast('Không lưu được cơ hội bán hàng, xin thử lại.', 'error');
      return;
    }
    setIsLeadModalOpen(false);
    setLeadTitle('');
    setLeadNotes('');
    setLeadCustomerId('');
    setLeadCustomerNameOther('');
    setLeadProduct('');
    setLeadValue(0);
    setLeadStage('NEW');
    setLeadAssignee(currentUser?.fullName || '');
    leadDraft.clearSavedDraft();
    onShowToast(`Đã thêm cơ hội bán hàng ${newLead.code}!`, 'success');
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const newCustomer: ERPCustomer = {
      id: `cust-${Date.now()}`,
      code: nextSeriesCode(customers.map((c) => c.code), 'KH-', { floor: 101 }),
      name: custName,
      taxId: custTaxId,
      address: custAddress,
      representative: custRep,
      position: custPosition,
      phone: custPhone,
      email: custEmail,
      bankAccount: custBank,
      category: custCategory,
      entity: recordEntityFor(currentUser, selectedEntity),
      updatedAt: new Date().toISOString()
    };
    try {
      await upsertCustomer(newCustomer);
    } catch (error) {
      console.error('Create customer error:', error);
      onShowToast(
        'Không lưu được hồ sơ khách hàng. Kiểm tra pháp nhân đang chọn hoặc quyền của phòng ban, rồi thử lại.',
        'error'
      );
      return;
    }
    setIsCustModalOpen(false);
    setCustName('');
    setCustTaxId('');
    customerDraft.clearSavedDraft();
    onShowToast(`Đã lưu hồ sơ khách hàng ${newCustomer.name}!`, 'success');
  };

  const editingCustomer =
    canCreateEdit && editingCustomerId
      ? customers.find((item) => item.id === editingCustomerId) || null
      : null;

  const validCount = parsedRows.filter((r) => r.isValid).length;
  const updateCount = parsedRows.filter((r) => r.isValid && r.isDuplicateTaxId).length;
  const newCount = validCount - updateCount;

  return (
    <div className="space-y-6">
      {/* Hidden File Input for Quick Excel Upload */}
      <input
        ref={quickFileInputRef}
        type="file"
        accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleExcelFileUpload}
        className="hidden"
      />

      {/* Top CRM Bar */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Phân hệ 04: Quản trị khách hàng doanh nghiệp (CRM) và phễu cơ hội bán hàng
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cập nhật tức thời • Hỗ trợ tải tệp mẫu Excel & tải lên hàng loạt danh sách khách hàng B2B trong 1 lần
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-indigo-50/80 border border-indigo-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('pipeline')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'pipeline'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-900/70 hover:text-indigo-950'
                }`}
              >
                Phễu cơ hội ({filteredLeads.length})
              </button>
              <button
                onClick={() => setActiveTab('customers')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'customers'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-900/70 hover:text-indigo-950'
                }`}
              >
                Danh Bạ Khách Hàng B2B ({filteredCustomers.length})
              </button>
            </div>

            {/* Excel Template & Bulk Upload Buttons Always Accessible */}
            <button
              onClick={handleDownloadExcelTemplate}
              className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              title="Tải file Excel mẫu chuẩn (.xlsx) để điền danh sách khách hàng"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" /> Tải Mẫu Excel (.xlsx)
            </button>

            <button
              onClick={() => {
                setActiveTab('customers');
                setIsExcelModalOpen(true);
              }}
              className="px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Up Hàng Loạt Bằng Excel
            </button>

            {activeTab === 'pipeline' ? (
              <button
                onClick={() => setIsLeadModalOpen(true)}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-4 h-4" /> Thêm Cơ Hội Mới
              </button>
            ) : (
              <button
                onClick={() => setIsCustModalOpen(true)}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-4 h-4" /> Thêm Khách Hàng B2B
              </button>
            )}
          </div>
        </div>

        {/* Dedicated Bulk Excel Import Banner on Customers Tab */}
        {activeTab === 'customers' && (
          <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-50/90 via-teal-50/70 to-indigo-50/60 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-wide">
                    Nhập Hàng Loạt Danh Sách Khách Hàng Doanh Nghiệp Bằng Excel (.xlsx / .csv)
                  </h4>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-bold">
                    Tự động kiểm tra trùng MST
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Bước 1: Tải file mẫu Excel chuẩn của MIG • Bước 2: Điền danh sách khách hàng B2B • Bước 3: Tải tệp lên để nhập toàn bộ trong 1 lần duy nhất.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadExcelTemplate}
                className="px-3 py-2 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" /> 1. Tải File Mẫu (.xlsx)
              </button>

              <button
                onClick={() => quickFileInputRef.current?.click()}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" /> 2. Chọn File Excel Upload Ngay
              </button>

              <button
                onClick={handleLoadSampleRowsIntoModal}
                className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="Nạp thử 5 khách hàng mẫu để kiểm tra tính năng nhập hàng loạt"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Nạp Thử 5 KH Mẫu
              </button>

              <button
                onClick={handleExportExistingCustomersToExcel}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="Xuất danh sách khách hàng hiện tại ra file Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" /> Xuất Danh Bạ ({filteredCustomers.length})
              </button>
            </div>
          </div>
        )}

        {/* Filter & KPI Row */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo mã cơ hội, tên khách hàng, MST, người đại diện..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {activeTab === 'pipeline' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Tổng giá trị phễu:</span>
              <span className="font-mono font-black text-indigo-700 text-sm tabular-nums">
                {totalPipelineValue.toLocaleString('vi-VN')} VNĐ
              </span>
              <select
                value={orderTypeFilter}
                onChange={(e) => setOrderTypeFilter(e.target.value)}
                className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold"
              >
                <option value="ALL">Mọi phân loại đơn</option>
                <option value="UNSET">Chưa phân loại</option>
                {orderTypesForEntity(selectedEntity).map((item) => (
                  <option key={item} value={item}>
                    {orderTypeLabel(item)}
                  </option>
                ))}
              </select>
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="ml-2 p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold"
              >
                <option value="ALL">Tất cả giai đoạn ({leads.length})</option>
                {(Object.keys(STAGE_META) as LeadStage[]).map((st) => (
                  <option key={st} value={st}>
                    {STAGE_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeTab === 'pipeline' && <SalesThresholdBar entity={selectedEntity} />}

        {/* Tab 1: Pipeline Table */}
        {activeTab === 'pipeline' && (
          <div className="overflow-x-auto border border-indigo-100 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-indigo-50/70 text-indigo-950 font-bold uppercase text-[11px] border-b border-indigo-100">
                <tr>
                  <th className="p-3 whitespace-nowrap">Mã Cơ Hội</th>
                  <th className="p-3 min-w-[200px]">Khách Hàng / Chủ Đầu Tư</th>
                  <th className="p-3 min-w-[190px]">Giải Pháp & Sản Phẩm</th>
                  <th className="p-3 whitespace-nowrap">Phân loại đơn</th>
                  <th className="p-3 text-right whitespace-nowrap">Giá Trị Dự Kiến</th>
                  <th className="p-3 whitespace-nowrap">Phụ Trách</th>
                  <th className="p-3 whitespace-nowrap">Giai đoạn phễu</th>
                  <th className="p-3 text-right whitespace-nowrap">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="p-3 font-mono font-bold text-indigo-700 whitespace-nowrap">
                      {lead.code}
                    </td>
                    <td className="p-3 max-w-[260px]">
                      <div className="font-bold text-slate-900 leading-snug">{lead.customerName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{lead.title}</div>
                    </td>
                    <td className="p-3 text-slate-700 max-w-[220px]">
                      <div className="font-semibold leading-snug">{lead.productInterest}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{lead.notes}</div>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <OrderTypeSelect
                        entity={lead.entity}
                        value={lead.orderType}
                        onChange={(orderType) =>
                          saveLeadChange({ ...lead, orderType, updatedAt: new Date().toISOString() })
                        }
                      />
                      <FeasibilityActions lead={lead} onToast={onShowToast} />
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {(lead.estimatedValue || 0).toLocaleString('vi-VN')} đ
                    </td>
                    <td className="p-3 text-slate-700 whitespace-nowrap">{lead.assignedTo}</td>
                    <td className="p-3 whitespace-nowrap">
                      <select
                        value={lead.stage}
                        onChange={(e) => {
                          const next = e.target.value as LeadStage;
                          const blocked = quoteStageBlock(lead, next, quotes);
                          if (blocked) {
                            onShowToast(blocked, 'error');
                            return;
                          }
                          void upsertLead(withLeadStage(lead, next, currentUser?.fullName || 'Kinh doanh', 'Đổi bước ở bảng cơ hội')).catch(() =>
                            onShowToast(`Chưa đổi được bước của ${lead.code}. Kiểm tra mạng và quyền của tài khoản rồi thử lại.`, 'error')
                          );
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border border-slate-200 ${
                          STAGE_META[lead.stage]?.colorClass || 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {(Object.keys(STAGE_META) as LeadStage[]).map((st) => (
                          <option key={st} value={st}>
                            {STAGE_META[st].label}
                          </option>
                        ))}
                      </select>
                      {lead.stage === 'QUOTING' && quoteStageBlock({ ...lead, stage: 'SOLUTION' }, 'QUOTING', quotes) && (
                        <div className="text-[10px] text-amber-700 mt-0.5">Chưa có báo giá — phễu chưa tính đã gửi</div>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <ProjectDossierButton lead={lead} onToast={onShowToast} />
                      <OpportunityQuoteButton lead={lead} onDone={onNavigateToQuotes} onToast={onShowToast} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Corporate Customers Directory */}
        {activeTab === 'customers' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCustomers.map((cust) => (
              <div
                key={cust.id}
                className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 text-xs flex flex-col justify-between hover:border-indigo-200 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-mono font-bold text-blue-700">{cust.code}</span>
                    <span>•</span>
                    <span>
                      MST: <strong className="font-mono text-slate-800">{cust.taxId}</strong>
                    </span>
                    <span>•</span>
                    <span className="truncate">{cust.category}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    {cust.name}
                  </h4>
                  <p className="text-slate-600">{cust.address}</p>
                </div>

                <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div>
                    Người đại diện: <strong className="text-slate-900">{cust.representative}</strong> ({cust.position})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 whitespace-nowrap">
                      <Phone className="w-3 h-3 text-blue-600 shrink-0" /> {cust.phone}
                    </span>
                    <span className="flex items-center gap-1 truncate max-w-[160px]">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" /> {cust.email}
                    </span>
                    {cust.pointOfContact === 'PM' && cust.pmContact?.fullName && (
                      <span className="truncate max-w-[180px] text-indigo-800 font-semibold">
                        {customerPointOfContactSummary(cust)}
                      </span>
                    )}
                    {canCreateEdit && (
                      <button
                        type="button"
                        onClick={() => setEditingCustomerId(cust.id)}
                        className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[10px] whitespace-nowrap"
                      >
                        Sửa hồ sơ
                      </button>
                    )}
                    {onOpenCustomer360 && cust.id && (
                      <button
                        onClick={() => onOpenCustomer360(cust.id)}
                        className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-[10px] whitespace-nowrap shadow-2xs transition-colors"
                      >
                        Hồ Sơ 360°
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL: BULK EXCEL UPLOAD & PREVIEW                                    */}
      {/* ===================================================================== */}
      {isExcelModalOpen && (
        <Modal open onClose={() => setIsExcelModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold">
                    Nhập Hàng Loạt Danh Sách Khách Hàng Doanh Nghiệp (B2B) Từ Excel
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Hỗ trợ định dạng <code>.xlsx</code>, <code>.csv</code> • Kiểm tra dữ liệu trực tiếp & lưu toàn bộ trong 1 lần
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsExcelModalOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              {/* Step 1 & Step 2 Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Step 1: Download Template Card */}
                <div className="lg:col-span-5 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-3">
                  <div className="space-y-1">
                    <span className="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-bold uppercase">
                      Bước 1 • Chuẩn Bị File Mẫu
                    </span>
                    <h5 className="text-xs font-bold text-slate-900">
                      Tải File Excel Mẫu Chuẩn (Có sẵn cấu trúc cột & 5 KH mẫu)
                    </h5>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      File mẫu gồm các cột: Mã KH, Tên Pháp Nhân (*), Mã Số Thuế (*), Nhóm Khách Hàng, Địa Chỉ, Người Đại Diện, Chức Vụ, SĐT, Email, Tài Khoản NH, Pháp Nhân.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleDownloadExcelTemplate}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" /> Tải Mẫu Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadSampleRowsIntoModal}
                      className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Nạp Thử 5 KH Mẫu
                    </button>
                  </div>
                </div>

                {/* Step 2: Upload Excel Dropzone */}
                <div className="lg:col-span-7">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleExcelFileUpload}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="h-full min-h-[130px] p-5 rounded-xl border-2 border-dashed border-emerald-400 bg-emerald-50/40 hover:bg-emerald-50/80 transition-colors cursor-pointer flex flex-col items-center justify-center text-center space-y-2"
                  >
                    <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Bước 2: Nhấn vào đây để chọn file Excel (<code>.xlsx</code>, <code>.csv</code>) từ máy tính
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {uploadedFileName ? (
                          <span className="text-emerald-700 font-semibold">
                            Đang chọn: {uploadedFileName} ({parsedRows.length} dòng)
                          </span>
                        ) : (
                          'Hệ thống tự động nhận diện tiêu đề cột Tiếng Việt và kiểm tra Mã số thuế trùng lặp'
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Preview Table Section */}
              {parsedRows.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 px-4 py-2.5 rounded-xl border border-slate-200 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-bold text-slate-800">
                        Bảng Xem Trước & Chỉnh Sửa Nhanh ({parsedRows.length} dòng):
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Hợp lệ: {validCount}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold text-[11px]">
                        Thêm mới: {newCount}
                      </span>
                      {updateCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]">
                          Trùng MST (Sẽ cập nhật): {updateCount}
                        </span>
                      )}
                      {parsedRows.length - validCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-red-100 text-red-800 font-bold text-[11px]">
                          <AlertCircle className="w-3.5 h-3.5" /> Lỗi thiếu TT: {parsedRows.length - validCount}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setParsedRows([]);
                        setUploadedFileName('');
                      }}
                      className="text-red-600 hover:text-red-800 font-semibold text-[11px] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Xóa danh sách xem trước
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-[360px]">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-900 text-white font-bold uppercase text-[10px] sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5 whitespace-nowrap">#</th>
                          <th className="p-2.5 whitespace-nowrap">Trạng Thái</th>
                          <th className="p-2.5 min-w-[110px]">Mã KH</th>
                          <th className="p-2.5 min-w-[220px]">Tên Pháp Nhân / Doanh Nghiệp (*)</th>
                          <th className="p-2.5 min-w-[130px]">Mã Số Thuế (*)</th>
                          <th className="p-2.5 min-w-[180px]">Nhóm Khách Hàng</th>
                          <th className="p-2.5 min-w-[150px]">Người Đại Diện</th>
                          <th className="p-2.5 min-w-[110px]">Chức Vụ</th>
                          <th className="p-2.5 min-w-[120px]">Điện Thoại</th>
                          <th className="p-2.5 min-w-[160px]">Email</th>
                          <th className="p-2.5 min-w-[200px]">Địa Chỉ Trụ Sở</th>
                          <th className="p-2.5 text-center whitespace-nowrap">Xóa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {parsedRows.map((row, idx) => (
                          <tr
                            key={row.tempId}
                            className={
                              !row.isValid
                                ? 'bg-red-50/60'
                                : row.isDuplicateTaxId
                                ? 'bg-amber-50/40'
                                : 'hover:bg-slate-50'
                            }
                          >
                            <td className="p-2 font-mono text-slate-500">{idx + 1}</td>
                            <td className="p-2 whitespace-nowrap">
                              {!row.isValid ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]">
                                  <AlertCircle className="w-3 h-3" /> {row.errorMsg}
                                </span>
                              ) : row.isDuplicateTaxId ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                                  Cập nhật MST cũ
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" /> Mới hợp lệ
                                </span>
                              )}
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.code}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'code', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] font-bold text-indigo-700"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.name}
                                placeholder="Nhập tên công ty..."
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'name', e.target.value)
                                }
                                className={`w-full px-2 py-1 border rounded font-bold text-[11px] ${
                                  !row.name.trim()
                                    ? 'border-red-400 bg-red-50'
                                    : 'border-slate-200 bg-slate-50'
                                }`}
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.taxId}
                                placeholder="Mã số thuế..."
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'taxId', e.target.value)
                                }
                                className={`w-full px-2 py-1 border rounded font-mono text-[11px] ${
                                  !row.taxId.trim()
                                    ? 'border-red-400 bg-red-50'
                                    : 'border-slate-200 bg-slate-50'
                                }`}
                              />
                            </td>
                            <td className="p-2">
                              <select
                                value={row.category}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'category', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              >
                                {CUSTOMER_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.representative}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'representative', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.position}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'position', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.phone}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'phone', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-[11px]"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.email}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'email', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={row.address}
                                onChange={(e) =>
                                  handleUpdateParsedRow(row.tempId, 'address', e.target.value)
                                }
                                className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px]"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveParsedRow(row.tempId)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                title="Xóa dòng này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                  <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">
                    Chưa có dữ liệu khách hàng trong bảng xem trước
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Hãy nhấn <strong>&ldquo;Tải Mẫu Excel (.xlsx)&rdquo;</strong> để lấy biểu mẫu chuẩn, điền danh sách khách hàng rồi chọn file tải lên — hoặc nhấn <strong>&ldquo;Nạp Thử 5 KH Mẫu&rdquo;</strong> để trải nghiệm ngay.
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-600">
                {isImporting ? (
                  <span className="inline-flex items-center gap-2 font-bold text-emerald-700">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Đang lưu ({importProgress.current}/{importProgress.total} khách hàng)...
                  </span>
                ) : (
                  <span>
                    Sẵn sàng nhập <strong>{validCount}</strong> khách hàng doanh nghiệp hợp lệ vào phân hệ CRM.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setIsExcelModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={isImporting || validCount === 0}
                  onClick={handleConfirmBulkImport}
                  className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isImporting
                    ? `Đang Lưu (${importProgress.current}/${importProgress.total})...`
                    : `Xác Nhận Nhập Hàng Loạt (${validCount} Khách Hàng)`}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Add Lead */}
      {isLeadModalOpen && (
        <Modal open onClose={() => setIsLeadModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Thêm cơ hội bán hàng mới</h4>
              <button onClick={() => setIsLeadModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateLead} className="p-5 space-y-3.5 text-xs">
              <DraftRestoreNotice
                visible={!!leadDraft.savedDraft}
                onDismiss={leadDraft.dismissDraft}
                onRestore={() => {
                  const saved = leadDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.leadTitle === 'string') setLeadTitle(saved.leadTitle);
                  if (typeof saved.leadProduct === 'string') setLeadProduct(saved.leadProduct);
                  if (typeof saved.leadNotes === 'string') setLeadNotes(saved.leadNotes);
                  if (typeof saved.leadValue === 'number') setLeadValue(saved.leadValue);
                  if (typeof saved.leadCustomerId === 'string') setLeadCustomerId(saved.leadCustomerId);
                  if (typeof saved.leadCustomerNameOther === 'string') {
                    setLeadCustomerNameOther(saved.leadCustomerNameOther);
                  }
                  leadDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Khách hàng / Đối tác:</label>
                <select
                  value={leadCustomerId}
                  onChange={(e) => setLeadCustomerId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-semibold"
                >
                  <option value="">-- Chọn khách hàng / đối tác --</option>
                  {leadCustomerOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (MST: {c.taxId})
                    </option>
                  ))}
                  <option value={OTHER_LEAD_CUSTOMER_ID}>Khác (điền tên khách hàng)…</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Nếu khách hàng chưa có trong danh bạ, chọn “Khác (điền tên khách hàng)…” hoặc thêm hồ sơ đủ ở tab “Danh Bạ Khách Hàng B2B” rồi quay lại chọn.
                </p>
                {leadCustomerOptions.length === 0 && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Pháp nhân {leadEntityLabel(selectedEntity)} chưa có hồ sơ khách hàng nào trong danh bạ. Chọn “Khác (điền tên khách hàng)…” để điền tên, hoặc thêm khách hàng ở tab “Danh Bạ Khách Hàng B2B”.
                  </p>
                )}
                {leadCustomerId === OTHER_LEAD_CUSTOMER_ID && (
                  <div className="mt-2">
                    <label className="block font-semibold text-slate-700 mb-1">Tên khách hàng / đối tác:</label>
                    <input
                      type="text"
                      value={leadCustomerNameOther}
                      onChange={(e) => setLeadCustomerNameOther(e.target.value)}
                      placeholder="Nhập tên doanh nghiệp hoặc đối tác"
                      aria-required="true"
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên cơ hội / Gói thầu:</label>
                <input
                  type="text"
                  required
                  value={leadTitle}
                  onChange={(e) => setLeadTitle(e.target.value)}
                  placeholder="VD: Cung cấp 1.000 bộ MIG-4G-C8i & Phần mềm giám sát..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sản phẩm quan tâm:</label>
                  <input
                    type="text"
                    required
                    value={leadProduct}
                    onChange={(e) => setLeadProduct(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giá trị dự kiến (VNĐ):</label>
                  <input
                    type="number"
                    required
                    value={leadValue}
                    onChange={(e) => setLeadValue(Number(e.target.value))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phân loại đơn:</label>
                  <OrderTypeSelect
                    entity={recordEntityFor(currentUser, selectedEntity)}
                    value={leadOrderType}
                    onChange={setLeadOrderType}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Giai đoạn hiện tại:</label>
                  <select
                    value={leadStage}
                    onChange={(e) => setLeadStage(e.target.value as LeadStage)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(STAGE_META) as LeadStage[])
                      .filter((st) => st !== 'QUOTING' && st !== 'NEGOTIATION' && st !== 'WON')
                      .map((st) => (
                      <option key={st} value={st}>
                        {STAGE_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhân sự phụ trách:</label>
                  <input
                    type="text"
                    value={leadAssignee}
                    onChange={(e) => setLeadAssignee(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Ghi chú kỹ thuật / Yêu cầu đặc biệt:</label>
                <textarea
                  rows={2}
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsLeadModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  Lưu Cơ Hội
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {editingCustomer && (
        <CustomerB2BEditModal
          customer={editingCustomer}
          customers={customers}
          updatedBy={currentUser?.fullName || currentUser?.email || ''}
          onClose={() => setEditingCustomerId(null)}
          onSave={upsertCustomer}
          onShowToast={onShowToast}
        />
      )}

      {/* Modal: Add Corporate Customer */}
      {isCustModalOpen && (
        <Modal open onClose={() => setIsCustModalOpen(false)} className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold">Thêm Hồ Sơ Khách Hàng Doanh Nghiệp (B2B)</h4>
              <button onClick={() => setIsCustModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomer} className="p-5 space-y-3 text-xs">
              <DraftRestoreNotice
                visible={!!customerDraft.savedDraft}
                onDismiss={customerDraft.dismissDraft}
                onRestore={() => {
                  const saved = customerDraft.savedDraft;
                  if (!saved) return;
                  if (typeof saved.custName === 'string') setCustName(saved.custName);
                  if (typeof saved.custTaxId === 'string') setCustTaxId(saved.custTaxId);
                  if (typeof saved.custPhone === 'string') setCustPhone(saved.custPhone);
                  if (typeof saved.custEmail === 'string') setCustEmail(saved.custEmail);
                  customerDraft.dismissDraft();
                }}
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tên pháp nhân Khách hàng / Chủ đầu tư:</label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="VD: Tổng Công ty Điện lực Miền Bắc..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mã số thuế:</label>
                  <input
                    type="text"
                    required
                    value={custTaxId}
                    onChange={(e) => setCustTaxId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nhóm khách hàng:</label>
                  <select
                    value={custCategory}
                    onChange={(e) => setCustCategory(e.target.value as ERPCustomer['category'])}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    {CUSTOMER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Địa chỉ trụ sở:</label>
                <input
                  type="text"
                  required
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Người đại diện pháp luật:</label>
                  <input
                    type="text"
                    required
                    value={custRep}
                    onChange={(e) => setCustRep(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Chức vụ:</label>
                  <input
                    type="text"
                    required
                    value={custPosition}
                    onChange={(e) => setCustPosition(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số điện thoại:</label>
                  <input
                    type="text"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email:</label>
                  <input
                    type="email"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCustModalOpen(false)}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg font-semibold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold"
                >
                  Lưu Khách Hàng
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
