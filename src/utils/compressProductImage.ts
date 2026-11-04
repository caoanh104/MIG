import { PRODUCT_IMAGE_DATA_URL_MAX_CHARS, PRODUCT_IMAGE_TARGET_BYTES } from './uploadLimits';

/** Ước lượng byte nhị phân của data URL (base64), trước khi ghi vào tài liệu. */
export function dataUrlBinaryBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const payload = (comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl).replace(/\s/g, '');
  if (!payload) return 0;
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

/** Vừa giới hạn cắt chuỗi của app (~500k ký tự) và mục tiêu ~350 KB. */
export function imageFitsStore(dataUrl: string): boolean {
  return (
    dataUrl.length <= PRODUCT_IMAGE_DATA_URL_MAX_CHARS &&
    dataUrlBinaryBytes(dataUrl) <= PRODUCT_IMAGE_TARGET_BYTES
  );
}

/**
 * Giảm cạnh và chất lượng JPEG cho đến khi data URL nằm trong giới hạn lưu.
 * `encode` do trình duyệt (canvas) hoặc bài test cung cấp.
 */
export function shrinkImageDataUrl(
  encode: (maxEdge: number, quality: number) => string,
  sourceEdge: number
): string {
  let edge = Math.min(1600, Math.max(1, sourceEdge));
  let quality = 0.85;
  let best = '';
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const url = encode(Math.round(edge), quality);
    if (typeof url === 'string' && url.length > 0) best = url;
    if (best && imageFitsStore(best)) return best;
    if (quality > 0.45) {
      quality = Math.round((quality - 0.12) * 100) / 100;
    } else {
      edge = Math.max(480, edge * 0.7);
      quality = 0.7;
    }
  }
  throw new Error('Ảnh vẫn lớn hơn 350 KB sau khi thu nhỏ. Hãy chọn ảnh khác.');
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Không đọc được ảnh.'));
    };
    reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
    reader.readAsDataURL(blob);
  });
}

/** Giữ nguyên ảnh đã nhỏ; ảnh lớn được thu cạnh tối đa 1600px và nén JPEG khoảng 350 KB. */
export async function compressProductImage(file: Blob): Promise<string> {
  if (file.size > 0 && file.size <= PRODUCT_IMAGE_TARGET_BYTES) {
    const direct = await blobToDataUrl(file);
    if (imageFitsStore(direct)) return direct;
  }
  if (typeof createImageBitmap !== 'function') {
    throw new Error('Trình duyệt không thu nhỏ được ảnh.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không xử lý được ảnh trên trình duyệt này.');
    const sourceEdge = Math.max(bitmap.width, bitmap.height, 1);
    return shrinkImageDataUrl((maxEdge, quality) => {
      const scale = Math.min(1, maxEdge / sourceEdge);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', quality);
    }, sourceEdge);
  } finally {
    bitmap.close?.();
  }
}
