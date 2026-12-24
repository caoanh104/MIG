import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const DEMO_DATA_DEFAULT_MESSAGE = 'Số liệu minh họa – chưa kết nối dữ liệu thật';

/** Amber notice for screens that still render hardcoded sample figures. */
export const DemoDataBanner: React.FC<{ className?: string; message?: string }> = ({
  className = '',
  message = DEMO_DATA_DEFAULT_MESSAGE
}) => (
  <div
    role="status"
    className={`flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 ${className}`}
  >
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
    <span>{message}</span>
  </div>
);
