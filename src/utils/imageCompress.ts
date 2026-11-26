/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Compresses an uploaded image File into a lightweight JPEG data URL
 * so product photos stay fast in LocalStorage and within Firestore document limits.
 */
export function compressImageFile(
  file: File,
  options: { maxDim?: number; quality?: number } = {}
): Promise<string> {
  const { maxDim = 420, quality = 0.76 } = options;

  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('يرجى اختيار ملف صورة صالح (JPG, PNG, WEBP)'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));

    reader.onload = (event) => {
      const src = event.target?.result as string;
      if (!src) {
        reject(new Error('ملف الصورة فارغ'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('تعذر معالجة الصورة المختارة'));
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.max(1, Math.round((height * maxDim) / width));
              width = maxDim;
            } else {
              width = Math.max(1, Math.round((width * maxDim) / height));
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('تعذر تهيئة محرك ضغط الصور'));
            return;
          }

          // Fill white background for transparent PNGs converted to JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('فشل ضغط الصورة'));
        }
      };

      img.src = src;
    };

    reader.readAsDataURL(file);
  });
}
