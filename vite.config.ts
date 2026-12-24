import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * public/assets/aistudio là nơi lưu tệp đính kèm lúc làm việc trong AI Studio. Vite chép nguyên thư mục
 * public vào bản phát hành, nên tài liệu đặt ở đó sẽ tải được từ web thật. Ảnh thì giữ vì giao diện
 * có thể dùng; tài liệu (báo cáo, bảng tính, tệp nén) thì gỡ khỏi bản phát hành.
 */
const STUDIO_DOCUMENT = /\.(md|txt|pdf|docx?|xlsx?|pptx?|csv|json|zip)$/i;

function dropStudioDocuments(): Plugin {
  let outDir = 'dist';
  return {
    name: 'mig-drop-studio-documents',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const dir = path.join(outDir, 'assets', 'aistudio');
      if (!fs.existsSync(dir)) return;
      for (const name of fs.readdirSync(dir)) {
        if (STUDIO_DOCUMENT.test(name)) fs.rmSync(path.join(dir, name), {force: true});
      }
    },
  };
}

export default defineConfig(() => {
  return {
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version || '0.0.0'),
      __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [react(), tailwindcss(), dropStudioDocuments()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify — file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          // Dạng hàm theo đường dẫn node_modules: dạng object để chunk vendor-react rỗng
          // vì React được gộp qua react/jsx-runtime và react-dom/client
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
            if (/[\\/]node_modules[\\/](@firebase|firebase)[\\/]/.test(id)) return 'vendor-firebase';
            if (/[\\/]node_modules[\\/]exceljs[\\/]/.test(id)) return 'vendor-excel';
            if (/[\\/]node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/.test(id)) return 'vendor-charts';
            if (/[\\/]node_modules[\\/](lucide-react|motion|framer-motion)[\\/]/.test(id)) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
  };
});
