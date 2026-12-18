import { apiFetch, api } from '@/lib/api';
import { shrinkImage } from '@/lib/image';

export type FileKind = 'lab' | 'prescription' | 'scan' | 'discharge' | 'other';
export const FILE_KINDS: [FileKind, string][] = [
  ['lab', 'Lab report'], ['prescription', 'Old prescription'], ['scan', 'Scan / X-ray'], ['discharge', 'Discharge summary'], ['other', 'Other'],
];
export const FILE_KIND_LABEL: Record<FileKind, string> = Object.fromEntries(FILE_KINDS) as Record<FileKind, string>;

export interface PatientFile {
  id: string; kind: FileKind; title: string; docDate: string; mime: string; size: number; fileName: string;
  profileId: string | null; createdAt: string;
  sharedWith: { doctorId: number; doctorName: string; bookingId: number | null; sharedAt: string; seen: boolean }[];
}
/** A doctor I can send files to: through a confirmed booking, or the doctor of one of my clinic records. */
export interface FileTarget { bookingId: number | null; patientId: string | null; doctorId: number; date: string; time: string; profileId: string | null; mode: string; doctorName: string; clinicName: string }
/** A file as the doctor sees it. */
export interface DoctorFile {
  id: string; kind: FileKind; title: string; docDate: string; mime: string; size: number; fileName: string;
  sharedAt: string; sharedWith: string; bookingId: number | null; isNew: boolean;
}

export const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const fileTitle = (f: { title: string; fileName: string; kind: FileKind }) => f.title || f.fileName || FILE_KIND_LABEL[f.kind];

/** Photos are made smaller (still readable); PDFs go as they are. */
async function prepare(file: File): Promise<Blob> {
  if (file.type.startsWith('image/') && file.size > 1.2 * 1024 * 1024) {
    const dataUrl = await shrinkImage(file, 2200, 0.85);
    return (await fetch(dataUrl)).blob();
  }
  return file;
}

export const patientFilesApi = {
  list: () => api.get<{ ready: boolean; files: PatientFile[] }>('/portal/files'),
  targets: () => api.get<FileTarget[]>('/portal/files/targets'),
  async upload(file: File, meta: { kind: FileKind; title?: string; date?: string; profileId: string }) {
    const body = await prepare(file);
    const q = new URLSearchParams({ kind: meta.kind, profileId: meta.profileId, name: file.name });
    if (meta.title) q.set('title', meta.title);
    if (meta.date) q.set('date', meta.date);
    return apiFetch<PatientFile>(`/portal/files?${q.toString()}`, {
      method: 'POST', body, headers: { 'Content-Type': body.type || 'application/octet-stream' },
    });
  },
  share: (fileIds: string[], to: { bookingId?: number | null; patientId?: string | null }) =>
    api.post<{ ok: true; shared: number }>('/portal/files/share', to.bookingId ? { fileIds, bookingId: to.bookingId } : { fileIds, patientId: to.patientId }),
  unshare: (id: string, doctorId: number) => api.post<{ ok: true }>(`/portal/files/${encodeURIComponent(id)}/unshare`, { doctorId }),
  link: (id: string) => api.get<{ url: string }>(`/portal/files/${encodeURIComponent(id)}/link`),
  remove: (id: string) => api.del<{ ok: true }>(`/portal/files/${encodeURIComponent(id)}`),
  // the doctor
  forPatient: (patientId: string) => api.get<DoctorFile[]>(`/patient-files?patientId=${encodeURIComponent(patientId)}`),
  doctorLink: (id: string) => api.get<{ url: string }>(`/patient-files/${encodeURIComponent(id)}/link`),
  /** Per patient: how many files, and how many I haven't opened. */
  counts: (patientIds: string[]) => api.get<Record<string, { count: number; fresh: number }>>(`/patient-files/counts?patientIds=${encodeURIComponent(patientIds.join(','))}`),
};

/** Open a file in a new tab. The tab opens first (pop-up blockers), then gets the short-lived link. */
export async function openFile(getLink: () => Promise<{ url: string }>) {
  const w = window.open('', '_blank');
  try {
    const { url } = await getLink();
    if (w) w.location.href = url; else window.location.href = url;
  } catch (e) {
    w?.close();
    throw e;
  }
}
