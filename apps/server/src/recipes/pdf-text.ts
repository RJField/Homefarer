import { extractText, getDocumentProxy } from "unpdf";

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Text of a PDF, one line per line on the page. Empty for scans. */
export async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(bytes);
  try {
    if (pdf.numPages > 40) throw new Error("too many pages");
    const { text } = await extractText(pdf, { mergePages: false });
    return text.join("\n").trim();
  } finally {
    await pdf.cleanup();
  }
}

export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 5 && String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
}
