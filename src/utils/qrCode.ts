import QRCode from 'qrcode';

/** Scannable QR SVG that encodes the given URL (token included by the caller). */
export async function generateQrSvg(text: string, size = 140): Promise<string> {
  const svg = await QRCode.toString(text, {
    type: 'svg',
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' }
  });
  return svg;
}
