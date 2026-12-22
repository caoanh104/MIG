import React from 'react';
import { getCompanyProfile } from '../../config/company';

/** Báo cho người lập giấy biết pháp nhân này chưa xác nhận người đại diện. Đã xác nhận thì không hiện gì. */
export function RepresentativeNotice({ entity }: { entity?: string }) {
  const company = getCompanyProfile(entity);
  if (company.representativeConfirmed) return null;
  return (
    <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-900">
      Chưa xác nhận người đại diện của {company.name}. Giấy in ra để trống họ tên, chức danh và chỗ ký của bên mình để
      người lập điền tay. Phần mềm không tự gắn chữ ký và con dấu.
    </p>
  );
}
