import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Lỗi ở thanh trên cùng hoặc trang công khai không làm trắng cả trang. */}
    <ErrorBoundary title="Không mở được trang">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
