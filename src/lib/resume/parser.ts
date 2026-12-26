import mammoth from "mammoth";

const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".txt", ".md"]);

export function validateResumeFile(fileName: string, mimeType: string, size: number, maxBytes: number) {
  const lower = fileName.toLowerCase();
  const ext = lower.slice(lower.lastIndexOf("."));
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error("Unsupported file format. Please upload a PDF, DOCX, or TXT resume.");
  }
  if (size <= 0) {
    throw new Error("The uploaded file is empty.");
  }
  if (size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`Resume file exceeds the maximum allowed size of ${mb} MB.`);
  }
  return { ext, mimeType: mimeType || "application/octet-stream" };
}

export async function extractTextFromResume(
  buffer: Buffer,
  fileName: string
): Promise<string> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) {
    // Import internal lib directly to avoid pdf-parse's index.js test fixture read bug
    const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
    const pdfParse = pdfParseModule.default || pdfParseModule;
    const result = await pdfParse(buffer);
    return (result.text || "").trim();
  }
  if (lower.endsWith(".docx")) {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || "").trim();
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return buffer.toString("utf8").trim();
  }
  throw new Error("Unsupported file format. Please upload a PDF, DOCX, or TXT resume.");
}
