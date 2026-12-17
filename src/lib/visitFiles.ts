// Photos, X-rays and reports attached to a consultation. Each file is uploaded
// as soon as it is chosen and stored in file storage (Cloudflare R2); the
// consultation keeps only { fileId, label, type }. Photos are shrunk first, so
// a phone photo of several MB is sent as a few hundred KB.
import { api } from '@/lib/api';
import { shrinkImage } from '@/lib/image';
import type { AttachmentEntry } from '@/types';

const MAX_PDF = 8 * 1024 * 1024;

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });
}

/** Upload one file for a patient; returns the attachment to keep on the consultation. */
export async function uploadVisitFile(patientId: string, file: File, visitId?: string | null): Promise<AttachmentEntry> {
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf';
  if (!isImage && !isPdf) throw new Error('Attach a photo or a PDF');
  if (isPdf && file.size > MAX_PDF) throw new Error(`${file.name} is too large — keep PDFs under 8 MB`);
  const dataUrl = isImage ? await shrinkImage(file, 1800, 0.85) : await readDataUrl(file);
  const r = await api.post<{ fileId: string; mime: string }>(`/patients/${encodeURIComponent(patientId)}/attachments`,
    { file: dataUrl, fileName: file.name, visitId: visitId ?? undefined });
  return {
    id: `att-${r.fileId}`, fileId: r.fileId, mime: r.mime, label: file.name,
    type: isImage ? 'photo' : 'report', uploadedAt: new Date().toISOString(),
  };
}

// Links are signed for 15 minutes; reuse one for 10.
const links = new Map<string, { url: string; at: number }>();
export async function visitFileLink(patientId: string, fileId: string): Promise<string> {
  const hit = links.get(fileId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.url;
  const r = await api.get<{ url: string }>(`/patients/${encodeURIComponent(patientId)}/attachments/${encodeURIComponent(fileId)}/link`);
  links.set(fileId, { url: r.url, at: Date.now() });
  return r.url;
}
