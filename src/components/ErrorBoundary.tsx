import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Chặn một màn hình lỗi làm trắng toàn bộ ứng dụng. */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="m-4 rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm" role="alert">
        <h2 className="text-base font-bold text-slate-900">
          {this.props.title || 'Không hiển thị được màn hình này'}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Dữ liệu vừa tải thiếu một số trường bắt buộc. Phần còn lại của hệ thống vẫn dùng được. Hãy tải lại trang để thử tiếp.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700"
        >
          Tải lại trang
        </button>
      </div>
    );
  }
}
