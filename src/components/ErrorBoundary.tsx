import React from 'react';
import { failureExplanation, isLoadFailure } from '../utils/loadFailure';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  /** Đổi giá trị này (ví dụ mã phân hệ đang mở) thì khung lỗi được gỡ để thử hiển thị lại. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  loadFailure: boolean;
}

/** Chặn một màn hình lỗi làm trắng toàn bộ ứng dụng. */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, loadFailure: false };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { hasError: true, loadFailure: isLoadFailure(error) };
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    // Một phân hệ lỗi không được khóa các phân hệ khác: sang màn hình khác thì thử lại.
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, loadFailure: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    return (
      <div className="m-4 rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm" role="alert">
        <h2 className="text-base font-bold text-slate-900">
          {this.props.title || 'Không hiển thị được màn hình này'}
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          {failureExplanation(this.state.loadFailure, online)}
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
