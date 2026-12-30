import React, { useRef, useState } from 'react';
import { useERP } from '../../context/ERPContext';
import type { ERPLead } from '../../types/erp';
import { openProductionRfqFile, uploadProductionRfqFiles } from '../../lib/productionRfqFile';
import { canAttachProductionRfq, canViewProductionRfq } from '../../utils/productionRfq';
import {
  productionRfqFileIssue,
  productionRfqFiles,
  productionRfqOpensInline,
  RFQ_ACCEPT,
  RFQ_MAX_FILES,
  type ProductionRfqAttachment,
} from '../../utils/productionRfqFile';

type Toast = (message: string, type?: 'success' | 'info' | 'error') => void;

function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function FileRow({
  leadId,
  file,
  onToast,
  onRemove,
}: {
  leadId: string;
  file: ProductionRfqAttachment;
  onToast: Toast;
  onRemove?: () => void;
}) {
  const open = (download: boolean) => {
    const inline = !download && productionRfqOpensInline(file.contentType);
    const popup = inline ? window.open('', '_blank') : null;
    if (popup) popup.opener = null;
    void openProductionRfqFile(leadId, file, download || !inline, popup).catch((error: unknown) => {
      popup?.close();
      onToast(error instanceof Error ? error.message : 'Không mở được tệp.', 'error');
    });
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
      <span>
        <strong>{file.name}</strong>
        <span className="ml-2 text-slate-500">{sizeLabel(file.size)}</span>
      </span>
      <span className="flex gap-2">
        <button type="button" className="font-bold text-indigo-700 underline" onClick={() => open(false)}>
          Mở
        </button>
        <button type="button" className="font-bold text-indigo-700 underline" onClick={() => open(true)}>
          Tải
        </button>
        {onRemove && (
          <button type="button" className="font-bold text-red-700 underline" onClick={onRemove}>
            Gỡ
          </button>
        )}
      </span>
    </li>
  );
}

/** Kinh doanh đính tài liệu yêu cầu báo giá trên cơ hội. */
export function ProductionRfqEditor({ lead, onToast }: { lead: ERPLead; onToast: Toast }) {
  const { currentUser, upsertLead, leads } = useERP();
  const live = leads.find((item) => item.id === lead.id) || lead;
  const files = productionRfqFiles(live);
  const canAttach = canAttachProductionRfq(currentUser, live.entity);
  const canView = canViewProductionRfq(currentUser, live.entity);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const save = async (next: ProductionRfqAttachment[]) => {
    const latest = leads.find((item) => item.id === lead.id) || live;
    await upsertLead({ ...latest, productionRfqFiles: next, updatedAt: new Date().toISOString() });
  };

  const choose = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = '';
    if (!picked.length) return;
    if (!canAttach) {
      onToast('Chỉ Phòng Kinh doanh hoặc Ban Tổng Giám đốc đính tài liệu yêu cầu báo giá.', 'error');
      return;
    }
    for (const file of picked) {
      const issue = productionRfqFileIssue(file);
      if (issue) {
        onToast(issue, 'error');
        return;
      }
    }
    if (files.length + picked.length > RFQ_MAX_FILES) {
      onToast(`Mỗi yêu cầu tối đa ${RFQ_MAX_FILES} tệp.`, 'error');
      return;
    }
    setBusy(true);
    try {
      const latest = leads.find((item) => item.id === lead.id) || live;
      const current = productionRfqFiles(latest);
      if (current.length + picked.length > RFQ_MAX_FILES) {
        onToast(`Mỗi yêu cầu tối đa ${RFQ_MAX_FILES} tệp.`, 'error');
        return;
      }
      const uploaded = await uploadProductionRfqFiles(lead.id, picked, current.length);
      await save([...current, ...uploaded]);
      onToast(`Đã gửi ${uploaded.length} tài liệu của ${lead.code} cho sản xuất.`, 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không tải được tệp.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (path: string) => {
    if (!canAttach) return;
    setBusy(true);
    try {
      const latest = leads.find((item) => item.id === lead.id) || live;
      await save(productionRfqFiles(latest).filter((item) => item.storagePath !== path));
      onToast('Đã gỡ tài liệu khỏi yêu cầu báo giá.', 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Không gỡ được tệp.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!canView && !canAttach) {
    return <p className="text-slate-500">Chỉ Kinh doanh, Quản lý sản xuất cùng pháp nhân hoặc Ban TGĐ xem tài liệu này.</p>;
  }

  return (
    <div className="space-y-2">
      <p className="text-slate-600">
        Ảnh, bản vẽ và file 3D để Quản lý sản xuất xem đúng loại sản phẩm trước khi nhập giá thành.
        Tối đa {RFQ_MAX_FILES} tệp, mỗi tệp tối đa 50 MB. Nhận png, jpg, jpeg, pdf, dwg, dxf, step, stp, xlsx, xls, zip.
      </p>
      {files.length === 0 ? (
        <p className="text-slate-500">Chưa có tài liệu yêu cầu báo giá.</p>
      ) : (
        <ul className="space-y-1">
          {files.map((file) => (
            <FileRow
              key={file.storagePath}
              leadId={lead.id}
              file={file}
              onToast={onToast}
              onRemove={canAttach && !busy ? () => void remove(file.storagePath) : undefined}
            />
          ))}
        </ul>
      )}
      {canAttach && (
        <label className="block text-slate-700">
          Thêm tài liệu
          <input
            ref={inputRef}
            aria-label="Tài liệu yêu cầu báo giá gửi sản xuất"
            type="file"
            multiple
            accept={RFQ_ACCEPT}
            disabled={busy || files.length >= RFQ_MAX_FILES}
            onChange={(event) => void choose(event)}
            className="mt-1 block w-full text-xs"
          />
        </label>
      )}
    </div>
  );
}

/** Quản lý sản xuất xem và tải tài liệu khi nhập giá thành. Không bắt xác nhận đủ tệp. */
export function ProductionRfqViewer({ lead, onToast }: { lead: ERPLead | undefined; onToast: Toast }) {
  const { currentUser } = useERP();
  if (!lead) return null;
  const files = productionRfqFiles(lead);
  if (!canViewProductionRfq(currentUser, lead.entity)) {
    return files.length > 0 ? (
      <p className="text-xs text-slate-500 md:col-span-4">Cơ hội có tài liệu yêu cầu báo giá, nhưng tài khoản này không được xem.</p>
    ) : null;
  }
  return (
    <div className="space-y-1 text-xs md:col-span-4">
      <div className="font-bold text-slate-700">Tài liệu yêu cầu báo giá từ Kinh doanh ({files.length})</div>
      {files.length === 0 ? (
        <p className="text-slate-500">Kinh doanh chưa gửi tài liệu. Vẫn nhập giá thành được.</p>
      ) : (
        <ul className="space-y-1">
          {files.map((file) => (
            <FileRow key={file.storagePath} leadId={lead.id} file={file} onToast={onToast} />
          ))}
        </ul>
      )}
    </div>
  );
}
