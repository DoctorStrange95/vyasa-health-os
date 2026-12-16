import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Clinic, DaySchedule, FavDrug, FavPrescription, Medication } from '@/types';
import { api, isApiEnabled, withRetry, tokenUserId } from '@/lib/api';

/** Who is signed in on this device right now (from the sign-in token). */
const currentUserId = () => tokenUserId(localStorage.getItem('vyasa_access_token'));

export interface PadSettings {
  doctorName: string;
  degrees: string;
  specialty: string;
  regNumber: string;
  clinicName: string;
  address: string;
  phone: string;
  email: string;
  timings: string;
  quote: string;
  logoUrl: string;       // clinic/hospital logo (data URL or hosted URL)
  stampUrl: string;      // doctor's rubber stamp image
  footerNote: string;
  theme: 'teal' | 'navy' | 'maroon' | 'dark';
  showLogo: boolean;
  showQuote: boolean;
  showTimings: boolean;
  customFields: { label: string; value: string }[];
  qrCodeUrl?: string;
  fee?: number;
  /** Lines printed under "Note:" at the bottom; an empty list prints no note. */
  noteLines?: string[];
  /** Renamed section headings; anything not set uses the default. */
  headings?: Partial<Record<HeadingKey, string>>;
}

export type HeadingKey = 'cc' | 'dx' | 'rx' | 'inv' | 'advice' | 'followup' | 'exam' | 'vaccines' | 'procedures' | 'note';

export const DEFAULT_HEADINGS: Record<HeadingKey, string> = {
  cc: 'Chief Complaints',
  dx: 'Provisional Diagnosis',
  rx: 'Medication Advised',
  inv: 'Investigations Advised',
  advice: 'Advice',
  followup: 'Follow-up',
  exam: 'Examination Findings',
  vaccines: 'Vaccines Given',
  procedures: 'Procedures Performed',
  note: 'Note:',
};

export const DEFAULT_NOTE_LINES = [
  'This prescription is issued by a registered medical practitioner.',
  'The diagnosis and treatment are provisional. An in-person visit is advised for thorough examination.',
  'The prescription is valid only for the period and dosage advised.',
  'The contents of this prescription are confidential and meant solely for the intended recipient.',
];

/** Headings to print: the doctor's own where set, defaults otherwise. */
export function padHeadings(s: Pick<PadSettings, 'headings'>): Record<HeadingKey, string> {
  const out = { ...DEFAULT_HEADINGS };
  for (const [k, v] of Object.entries(s.headings ?? {})) if (typeof v === 'string' && v.trim()) out[k as HeadingKey] = v.trim();
  return out;
}

/** Note lines to print (defaults until the doctor edits them). */
export function padNoteLines(s: Pick<PadSettings, 'noteLines'>): string[] {
  return (s.noteLines ?? DEFAULT_NOTE_LINES).map(l => l.trim()).filter(Boolean);
}

/** A blank prescription pad; saved settings are laid over it. */
export const DEFAULT_PAD: PadSettings = {
  doctorName: '',
  degrees: '',
  specialty: '',
  regNumber: '',
  clinicName: '',
  address: '',
  phone: '',
  email: '',
  timings: 'Mon–Sat  9am–5pm',
  quote: '',
  logoUrl: '',
  stampUrl: '',
  footerNote: 'This prescription is valid for 30 days from the date of issue.',
  theme: 'teal',
  showLogo: true,
  showQuote: true,
  showTimings: true,
  customFields: [],
  qrCodeUrl: '',
  fee: undefined,
};

function makeSchedule(
  openDays: number[],
  morning: { start: string; end: string },
  evening?: { start: string; end: string },
  cap = 20,
): DaySchedule[] {
  return Array.from({ length: 7 }, (_, d) => ({
    day: d,
    open: openDays.includes(d),
    sessions: openDays.includes(d)
      ? (evening ? [morning, evening] : [morning])
      : [],
    maxPatients: cap,
  }));
}

export const DEMO_CLINICS: Clinic[] = [
  {
    id: 'C1', name: 'Roy Clinic', address: '12 Baguiati Rd, Kolkata – 700059',
    phone: '+91 98765 43210', fee: 500, maxPatients: 25, color: '#0d9488',
    timings: 'Mon–Sat  9am–1pm · 5pm–8pm',
    schedule: makeSchedule([1, 2, 3, 4, 5, 6], { start: '09:00', end: '13:00' }, { start: '17:00', end: '20:00' }, 25),
  },
  {
    id: 'C2', name: 'City Nursing Home OPD', address: '45 VIP Rd, Kolkata – 700052',
    phone: '+91 98123 45678', fee: 300, maxPatients: 15, color: '#0a3d62',
    timings: 'Mon  Wed  Fri  4pm–7pm',
    schedule: makeSchedule([1, 3, 5], { start: '16:00', end: '19:00' }, undefined, 15),
  },
];
// Note: DEMO_CLINICS are only used when seeding demo mode (see useAuthStore loginAsDemo)

/** The clinic / hospital a doctor works in (organisation), if any. */
export interface OrgInfo {
  id: string;
  name: string;
  type: 'clinic' | 'hospital';
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  gstin: string;
  reg_number: string;
  logo_url: string;
  owner_id: number | null;
  membership: { role: string; department: string; joined_at: string } | null;
  owner: { name: string; email: string; phone: string } | null;
  counts: { doctors: number; members: number };
  /** Clinics of this organisation this user works at (empty = all). */
  myClinicIds?: string[];
  /** The organisation's clinics. Patients are shared across all of them. */
  locations?: { id: string; name: string; address?: string; phone?: string; fee?: number; maxPatients?: number; timings?: string; schedule?: Clinic['schedule']; beds?: Clinic['beds']; main?: boolean }[];
}

/** "12 Park St, Kolkata, West Bengal" — empty parts left out. */
export function orgAddress(o: OrgInfo | null | undefined): string {
  return o ? [o.address, o.city, o.state].map(s => s?.trim()).filter(Boolean).join(', ') : '';
}

export interface ClinicDoctor { id: number; name: string; specialty?: string; department?: string; clinic_ids?: string[]; fee?: number | null; tele_fee?: number | null }

interface PadStore {
  org: OrgInfo | null;
  /** Doctors of this clinic a patient can be assigned to. */
  clinicDoctors: ClinicDoctor[];
  loadClinicDoctors: () => Promise<void>;
  loadOrg: () => Promise<void>;
  saveOrg: (patch: Partial<OrgInfo>) => Promise<OrgInfo>;
  settings: PadSettings;
  eSignUrl: string;
  clinics: Clinic[];
  favDrugs: FavDrug[];
  favPrescriptions: FavPrescription[];
  // Consultation page layout. Server-backed so it follows the doctor across devices.
  consultLayout: 'quick' | 'full';
  setConsultLayout: (l: 'quick' | 'full') => void;
  setSettings: (s: Partial<PadSettings>) => void;
  setESign: (url: string) => void;
  resetSettings: () => void;
  addClinic: (c: Clinic) => void;
  updateClinic: (c: Clinic) => void;
  removeClinic: (id: string) => Promise<void>;
  syncClinicsFromApi: () => Promise<void>;
  syncPadFromApi: () => Promise<void>;
  recordPrescriptionUsage: (drugs: Partial<Medication>[], diagnosis: string) => void;
  saveFavBundle: (label: string, drugs: Partial<Medication>[], tags: string[]) => void;
  deleteFavBundle: (id: string) => void;
  // The pad on this device belongs to one person. Without this, a doctor's letterhead, registration
  // number and e-signature cached here were shown to — and saved into — the next person who signed in.
  /** Whose pad this is (false = cached before this check: owner unknown). */
  owned: boolean;
  ownerId: number | null;
  /** Each person's favourite medicines on this device (they live only here). */
  savedFavs: Record<string, { favDrugs: FavDrug[]; favPrescriptions: FavPrescription[] }>;
  /** Switch the pad to whoever is signed in (null at sign-out): their own favourites, nobody else's letterhead. */
  useFor: (userId: number | null) => void;
}

export const usePadStore = create<PadStore>()(
  persist(
    (set, get) => ({
      org: null,
      clinicDoctors: [],
      loadClinicDoctors: async () => {
        if (!isApiEnabled()) return;
        try {
          const r = await api.get<{ doctors: ClinicDoctor[] }>('/org/doctors');
          set({ clinicDoctors: (r?.doctors ?? []).map(d => ({ ...d, id: Number(d.id) })) });
        } catch { /* keep the last list */ }
      },
      loadOrg: async () => {
        if (!isApiEnabled()) return;
        try {
          const r = await api.get<{ org: OrgInfo | null }>('/org/me');
          set({ org: r?.org ?? null });
        } catch { /* keep the last known clinic */ }
      },
      saveOrg: async (patch) => {
        const r = await api.patch<{ org: OrgInfo }>('/org/me', patch);
        await get().loadOrg();
        return r.org;
      },
      owned: false,
      ownerId: null,
      savedFavs: {},
      useFor: (userId) => {
        const st = get();
        if (st.owned && st.ownerId === userId) return;
        const savedFavs = { ...st.savedFavs };
        if (st.owned && st.ownerId != null) savedFavs[String(st.ownerId)] = { favDrugs: st.favDrugs, favPrescriptions: st.favPrescriptions };
        const mine = userId != null ? savedFavs[String(userId)] : undefined;
        set({
          owned: true, ownerId: userId, savedFavs,
          settings: DEFAULT_PAD, eSignUrl: '', clinics: [], org: null, clinicDoctors: [], consultLayout: 'full',
          favDrugs: mine?.favDrugs ?? [], favPrescriptions: mine?.favPrescriptions ?? [],
        });
      },
      settings: DEFAULT_PAD,
      eSignUrl: '',
      clinics: [],        // real users start empty; demo data set via loginAsDemo
      favDrugs: [],
      favPrescriptions: [],
      consultLayout: 'full',
      setConsultLayout: (l) => {
        set({ consultLayout: l });
        if (isApiEnabled()) withRetry(() => api.patch('/clinics/pad/consult-layout', { layout: l }), 'consult layout');
      },
      setESign: (url) => {
        set({ eSignUrl: url });
        // Persist to backend so the signature survives across devices — only into its owner's account.
        import('@/lib/api').then(({ isApiEnabled, api }) => {
          if (isApiEnabled() && get().owned && get().ownerId === currentUserId()) {
            const { settings: s } = get();
            api.put('/clinics/pad', {
              doctorName: s.doctorName, degrees: s.degrees, specialty: s.specialty,
              regNumber: s.regNumber, address: s.address, phone: s.phone,
              email: s.email, timings: s.timings, clinicName: s.clinicName,
              footerNote: s.footerNote, quote: s.quote, showQuote: s.showQuote,
              showTimings: s.showTimings, theme: s.theme,
              customFields: JSON.stringify(s.customFields),
              noteLines: s.noteLines, headings: s.headings,
              eSignUrl: url,
            }).catch(e => console.warn('eSign sync failed:', e));
          }
        });
      },
      setSettings: (s) => {
        set(state => {
          const updated = { ...state.settings, ...s };
          // Sync to backend — only into the account this pad belongs to.
          import('@/lib/api').then(({ isApiEnabled, api }) => {
            if (isApiEnabled() && get().owned && get().ownerId === currentUserId()) {
              api.put('/clinics/pad', {
                doctorName: updated.doctorName,
                degrees: updated.degrees,
                specialty: updated.specialty,
                regNumber: updated.regNumber,
                address: updated.address,
                phone: updated.phone,
                email: updated.email,
                timings: updated.timings,
                clinicName: updated.clinicName,
                footerNote: updated.footerNote,
                quote: updated.quote,
                showQuote: updated.showQuote,
                showTimings: updated.showTimings,
                theme: updated.theme,
                customFields: JSON.stringify(updated.customFields),
                noteLines: updated.noteLines, headings: updated.headings,
                eSignUrl: get().eSignUrl,
              }).catch((e) => console.warn('PAD sync failed:', e));
            }
          });
          return { settings: updated };
        });
      },
      resetSettings: () => set({ settings: DEFAULT_PAD }),
      addClinic: (c) => {
        set(state => ({ clinics: [...state.clinics, c] }));
        if (isApiEnabled()) withRetry(() => api.post('/clinics', c), 'clinic');
      },
      updateClinic: (c) => {
        set(state => ({ clinics: state.clinics.map(x => x.id === c.id ? c : x) }));
        // POST upserts on the backend, so it works for clinics not yet synced
        if (isApiEnabled()) withRetry(() => api.post('/clinics', c), 'clinic');
      },
      removeClinic: async (id) => {
        const prev = get().clinics;
        // Optimistic remove
        set(state => ({ clinics: state.clinics.filter(x => x.id !== id) }));
        if (isApiEnabled()) {
          try {
            await api.del(`/clinics/${id}`);
          } catch (err) {
            // 404 = not on server (was only local) — keep the local removal
            if (err instanceof Error && err.message.includes('404')) return;
            if (err instanceof Error && err.message.includes('not found')) return;
            // Any other error — revert so we don't silently lose a real clinic
            set({ clinics: prev });
            throw new Error('Failed to delete clinic from server', { cause: err });
          }
        }
      },

      // Pull the doctor's real clinics from the backend; replaces local/demo data
      syncClinicsFromApi: async () => {
        if (!isApiEnabled()) return;
        try {
          const rows = await api.get<Clinic[]>('/clinics');
          if (Array.isArray(rows)) {
            const backend = rows.map(r => ({ ...r, schedule: r.schedule ?? [] }));
            // Keep any locally-created clinic whose POST hasn't landed yet
            // (cold-start race) — same protection as prescriptions/labs.
            const backendIds = new Set(backend.map(c => c.id));
            const localOnly = get().clinics.filter(c => !backendIds.has(c.id));
            set({ clinics: [...backend, ...localOnly] });
          }
        } catch { /* offline / demo — keep local clinics */ }
      },

      syncPadFromApi: async () => {
        if (!isApiEnabled()) return;
        const me = currentUserId();
        if (me == null) return;
        const legacy = !get().owned;
        if (!legacy) get().useFor(me); // someone else's pad on this device: start clean
        void get().loadOrg();
        void get().loadClinicDoctors();
        try {
          const d = await api.get<Record<string, unknown>>('/clinics/pad');
          if (!d || typeof d !== 'object') return;
          const empty = Object.keys(d).length === 0;
          if (legacy) {
            // Cached before pads had an owner: keep it only if the account's own saved pad is the same doctor's.
            const sameDoctor = !empty && String(d.doctorName ?? '').trim() !== '' && String(d.doctorName).trim() === get().settings.doctorName.trim();
            set(sameDoctor ? { owned: true, ownerId: me } : { owned: true, ownerId: me, settings: DEFAULT_PAD, eSignUrl: '' });
          }
          if (empty) return; // nothing saved for this person — never push a cached pad up

          const localESign = get().eSignUrl;
          const remoteESign = (d.eSignUrl as string) || '';

          set(state => {
            const s = state.settings;
            let cf = s.customFields;
            if (d.customFields !== undefined) {
              cf = Array.isArray(d.customFields)
                ? d.customFields as PadSettings['customFields']
                : typeof d.customFields === 'string'
                  ? JSON.parse(d.customFields as string) as PadSettings['customFields']
                  : cf;
            }
            const merged: PadSettings = {
              ...s,
              doctorName:  d.doctorName  !== undefined ? String(d.doctorName)  : s.doctorName,
              degrees:     d.degrees     !== undefined ? String(d.degrees)     : s.degrees,
              specialty:   d.specialty   !== undefined ? String(d.specialty)   : s.specialty,
              regNumber:   d.regNumber   !== undefined ? String(d.regNumber)   : s.regNumber,
              address:     d.address     !== undefined ? String(d.address)     : s.address,
              phone:       d.phone       !== undefined ? String(d.phone)       : s.phone,
              email:       d.email       !== undefined ? String(d.email)       : s.email,
              timings:     d.timings     !== undefined ? String(d.timings)     : s.timings,
              clinicName:  d.clinicName  !== undefined ? String(d.clinicName)  : s.clinicName,
              footerNote:  d.footerNote  !== undefined ? String(d.footerNote)  : s.footerNote,
              quote:       d.quote       !== undefined ? String(d.quote)       : s.quote,
              showQuote:   d.showQuote   !== undefined ? Boolean(d.showQuote)  : s.showQuote,
              showTimings: d.showTimings !== undefined ? Boolean(d.showTimings): s.showTimings,
              theme:       d.theme       !== undefined ? (d.theme as PadSettings['theme']) : s.theme,
              customFields: cf,
              noteLines: Array.isArray(d.noteLines) ? (d.noteLines as string[]) : s.noteLines,
              headings: d.headings && typeof d.headings === 'object' ? d.headings as PadSettings['headings'] : s.headings,
            };
            const layout = d.consultLayout === 'quick' || d.consultLayout === 'full' ? d.consultLayout : state.consultLayout;
            // Backend wins if it has an esign; otherwise keep local
            return { eSignUrl: remoteESign || state.eSignUrl, settings: merged, consultLayout: layout };
          });

          // If backend has no esign but this device does, push it up so other devices get it
          if (!remoteESign && localESign) {
            const s = get().settings;
            api.put('/clinics/pad', {
              doctorName: s.doctorName, degrees: s.degrees, specialty: s.specialty,
              regNumber: s.regNumber, address: s.address, phone: s.phone,
              email: s.email, timings: s.timings, clinicName: s.clinicName,
              footerNote: s.footerNote, quote: s.quote, showQuote: s.showQuote,
              showTimings: s.showTimings, theme: s.theme,
              customFields: JSON.stringify(s.customFields),
              noteLines: s.noteLines, headings: s.headings,
              eSignUrl: localESign,
            }).catch(() => {});
          }
        } catch { /* offline — keep local */ }
      },

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      recordPrescriptionUsage: (drugs, _diagnosis) => {
        const now = new Date().toISOString();
        set(state => {
          const updated = [...state.favDrugs];
          for (const d of drugs) {
            if (!d.drug) continue;
            const idx = updated.findIndex(f => f.name === d.drug);
            if (idx >= 0) {
              updated[idx] = { ...updated[idx], usageCount: updated[idx].usageCount + 1 };
            } else {
              updated.push({
                id: `fd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: d.drug,
                dose: d.dose ?? '',
                route: d.route ?? '',
                frequency: d.frequency ?? '',
                duration: d.duration ?? '',
                instructions: d.instructions ?? '',
                usageCount: 1,
              });
            }
          }
          return { favDrugs: updated.sort((a, b) => b.usageCount - a.usageCount).slice(0, 30) };
        });
        // Auto-save bundles with 3+ drugs as a favourite if it doesn't already exist
        if (drugs.length >= 3) {
          const existing = get().favPrescriptions;
          const key = drugs.map(d => d.drug).sort().join('|');
          const alreadySaved = existing.some(p => p.drugs.map(d => d.drug).sort().join('|') === key);
          if (!alreadySaved) {
            set(state => ({
              favPrescriptions: [...state.favPrescriptions, {
                id: `fp-${Date.now()}`,
                label: drugs.slice(0, 2).map(d => d.drug).join(' + '),
                drugs,
                usageCount: 1,
                lastUsed: now,
                tags: [],
              }],
            }));
          } else {
            set(state => ({
              favPrescriptions: state.favPrescriptions.map(p =>
                p.drugs.map(d => d.drug).sort().join('|') === key
                  ? { ...p, usageCount: p.usageCount + 1, lastUsed: now }
                  : p
              ),
            }));
          }
        }
      },

      saveFavBundle: (label, drugs, tags) => {
        set(state => ({
          favPrescriptions: [...state.favPrescriptions, {
            id: `fp-${Date.now()}`,
            label,
            drugs,
            usageCount: 0,
            lastUsed: new Date().toISOString(),
            tags,
          }],
        }));
      },

      deleteFavBundle: (id) => {
        set(state => ({ favPrescriptions: state.favPrescriptions.filter(p => p.id !== id) }));
      },
    }),
    { name: 'vyasa-pad-settings' }
  )
);
