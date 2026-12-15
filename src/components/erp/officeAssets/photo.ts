/** Thu nhỏ ảnh phiếu sửa chữa để vừa giới hạn lưu trên hồ sơ. */
export function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Chỉ nhận file ảnh.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const max = 480;
      const scale = Math.min(1, max / Math.max(image.width, image.height, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Không xử lý được ảnh.'));
        return;
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      let quality = 0.72;
      let data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > 150000 && quality > 0.45) {
        quality -= 0.08;
        data = canvas.toDataURL('image/jpeg', quality);
      }
      URL.revokeObjectURL(url);
      if (data.length > 160000) reject(new Error('Ảnh còn quá lớn. Chọn ảnh nhỏ hơn.'));
      else resolve(data);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh.'));
    };
    image.src = url;
  });
}
