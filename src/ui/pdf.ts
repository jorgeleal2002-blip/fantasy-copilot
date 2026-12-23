/**
 * A one-page PDF holding one JPEG, written out by hand.
 *
 * A PDF of a picture is five short objects and an index of where each begins;
 * the libraries that do it weigh more than the rest of a screen put together.
 */
export function jpegPdf(jpeg: Uint8Array, pxW: number, pxH: number, ptW: number): Blob {
  const ptH = Math.round((ptW * pxH) / pxW);
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const at: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: () => void) => { at[n] = size; put(n + ' 0 obj\n'); body(); put('\nendobj\n'); };

  put('%PDF-1.4\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] `
    + '/Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>'));
  obj(4, () => {
    put(`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB `
      + `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    put(jpeg);
    put('\nendstream');
  });
  const draw = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im Do Q`;
  obj(5, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  const index = size;
  put('xref\n0 6\n0000000000 65535 f \n');
  for (let n = 1; n <= 5; n++) put(String(at[n]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${index}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}
