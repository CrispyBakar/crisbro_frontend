export const MAX_BANNER_BYTES = 2 * 1024 * 1024;
export function imageMime(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v)) return "image/png";
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (ascii(0,4) === "RIFF" && ascii(8,12) === "WEBP") return "image/webp";
  return null;
}
export function validImageDimensions(width: number, height: number) {
  return width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 16_000_000;
}
export async function validateBannerImage(file: File): Promise<void> {
  if (!file.size || file.size > MAX_BANNER_BYTES) throw new Error("Ukuran gambar harus lebih dari 0 dan maksimal 2 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = imageMime(bytes);
  if (!mime || mime !== file.type) throw new Error("Format gambar harus JPEG, PNG, atau WebP yang valid.");
  // Animated PNG/WebP are not supported by the backend image contract.
  const text = new TextDecoder("latin1").decode(bytes);
  if ((mime === "image/png" && text.includes("acTL")) || (mime === "image/webp" && text.includes("ANIM"))) throw new Error("Gambar animasi tidak didukung.");
  if (mime === "image/png") {
    if (bytes.length < 24) throw new Error("Gambar rusak.");
    const view = new DataView(bytes.buffer);
    if (!validImageDimensions(view.getUint32(16), view.getUint32(20))) throw new Error("Gambar maksimal 8192 px per sisi dan 16 juta piksel.");
  }
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("Gambar rusak atau tidak dapat dibaca."); }
  try {
    if (!validImageDimensions(bitmap.width, bitmap.height)) throw new Error("Gambar maksimal 8192 px per sisi dan 16 juta piksel.");
  } finally { bitmap.close(); }
}
