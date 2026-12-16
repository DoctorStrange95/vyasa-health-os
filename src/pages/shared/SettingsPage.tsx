import { useState, useEffect } from 'react';
import { ClinicLetterheadFields } from '@/components/org/ClinicLetterheadFields';
import { PadWordingEditor } from '@/components/PadWordingEditor';
import { ClinicProfileTab } from '@/components/org/ClinicProfileTab';
import { RxPadLivePreview } from '@/components/RxPadLivePreview';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  Pill, Building2, Save, Plus, Trash2, CheckCircle2,
  RefreshCw, Printer,
  Settings, QrCode, PenLine, Upload, Shield, ChevronDown,
  Loader2, Video,
} from 'lucide-react';
import { usePadStore } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { api, isApiEnabled } from '@/lib/api';
import { PWAInstallGuide } from '@/components/PWAInstallGuide';
import { cn } from '@/lib/utils';

type Tab = 'rxpad' | 'video' | 'legal' | 'clinic';

// ─── Rx Pad tab ───────────────────────────────────────────────────────────────

const THEMES = [
  { id: 'teal',   label: 'Teal',   color: '#0d9488' },
  { id: 'navy',   label: 'Navy',   color: '#0a1628' },
  { id: 'maroon', label: 'Maroon', color: '#7f1d1d' },
  { id: 'dark',   label: 'Slate',  color: '#1e293b' },
] as const;

function RxPadTab() {
  const { settings: S, setSettings, resetSettings, eSignUrl, setESign } = usePadStore();
  const { user } = useAuthStore();
  const { showToast } = useAppStore();
  const [saved, setSaved] = useState(false);
  const [eSignUploading, setESignUploading] = useState(false);
  const set = (k: string, v: unknown) => setSettings({ [k]: v } as never);

  // Autofill from backend if pad is still at defaults (never configured)
  useEffect(() => {
    if (S.doctorName) return; // Already configured by user — don't overwrite
    const fromUser = () => {
      if (user?.name) setSettings({ doctorName: user.name, specialty: user.specialty || S.specialty });
    };
    if (isApiEnabled()) {
      api.get<Record<string, unknown>>('/auth/me').then(data => {
        setSettings({
          doctorName: (data.doctor_name as string) || (data.name as string) || user?.name || '',
          degrees: (data.pad_degrees as string) || (data.degrees as string) || '',
          specialty: (data.pad_specialty as string) || (data.specialty as string) || user?.specialty || '',
          regNumber: (data.pad_reg as string) || (data.reg_number as string) || '',
          clinicName: (data.clinic_name as string) || '',
          phone: (data.pad_phone as string) || (data.phone as string) || '',
          address: (data.address as string) || '',
          timings: (data.timings as string) || S.timings,
        });
      }).catch(fromUser);
    } else {
      fromUser();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const displayName = S.doctorName || user?.name || 'Dr. Your Name';

  async function handleSave() {
    // Explicit save — push all current settings + esign to backend right now
    if (isApiEnabled()) {
      try {
        await api.put('/clinics/pad', {
          doctorName: S.doctorName, degrees: S.degrees, specialty: S.specialty,
          regNumber: S.regNumber, address: S.address, phone: S.phone,
          email: S.email, timings: S.timings, clinicName: S.clinicName,
          footerNote: S.footerNote, quote: S.quote, showQuote: S.showQuote,
          showTimings: S.showTimings, theme: S.theme,
          customFields: JSON.stringify(S.customFields),
          noteLines: S.noteLines, headings: S.headings,
          eSignUrl,
        });
      } catch (e) { console.warn('Save failed:', e); }
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Prescription Pad</h2>
          <p className="text-sm text-slate-500">Configure your letterhead — appears on every printed prescription</p>
        </div>
        <div className="flex gap-2">
          <button onClick={resetSettings} className="btn-secondary btn-sm"><RefreshCw className="w-3.5 h-3.5" /> Reset</button>
          <button onClick={handleSave} className="btn-primary btn-sm">
            {saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {saved ? 'Saved!' : 'Save'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Form */}
        <div className="space-y-4">
          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-teal-600">Doctor Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'doctorName', label: 'Full Name', placeholder: 'Dr. Nilanjan Roy', span: 2 },
                { key: 'degrees', label: 'Degrees / Qualifications', placeholder: 'MBBS, MD (Internal Medicine)', span: 2 },
                { key: 'specialty', label: 'Specialty', placeholder: 'General Medicine' },
                { key: 'regNumber', label: 'Reg. No (NMC)', placeholder: 'NMC-12345' },
              ].map(f => (
                <div key={f.key} className={f.span === 2 ? 'sm:col-span-2' : ''}>
                  <label className="label">{f.label}</label>
                  <input value={(S as never)[f.key]} onChange={e => set(f.key, e.target.value)} placeholder={f.placeholder} className="input" />
                </div>
              ))}
              <div className="sm:col-span-2">
                <label className="label">Tagline / Quote</label>
                <input value={S.quote} onChange={e => set('quote', e.target.value)} placeholder="Your health, our priority" className="input" />
              </div>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-teal-600">Clinic Details</h3>
            <ClinicLetterheadFields />
          </div>

          <div className="card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-widest text-teal-600">Payment Collection</h3>
            <p className="text-xs text-slate-500">Your receptionist uses your payment QR to collect at the front desk.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
              <div>
                <label className="label">Consultation Fee (₹)</label>
                <input type="number" className="input" value={S.fee ?? ''} onChange={e => set('fee', e.target.value ? Number(e.target.value) : undefined)} placeholder="e.g. 500" />
              </div>
              <div>
                <label className="label">UPI / Payment QR Code</label>
                <div className="flex items-center gap-3">
                  {S.qrCodeUrl
                    ? <img src={S.qrCodeUrl} alt="QR" className="w-16 h-16 rounded-xl border border-slate-200 object-contain" />
                    : <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-200 flex items-center justify-center"><QrCode className="w-7 h-7 text-slate-300" /></div>}
                  <p className="text-xs text-slate-500">
                    {S.qrCodeUrl ? 'Same QR patients pay to online.' : 'Not added yet.'}{' '}
                    <Link to="/app/profile" className="text-teal-600 font-semibold hover:underline">{S.qrCodeUrl ? 'Change' : 'Add'} your UPI ID & QR in Profile → Getting paid</Link>
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="card p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-widest text-teal-600">Theme & Display</h3>
            <div className="flex gap-2 flex-wrap">
              {THEMES.map(t => (
                <button key={t.id} type="button" onClick={() => set('theme', t.id)}
                  className={cn('flex items-center gap-2 px-3 py-2 rounded-xl border-2 text-sm font-medium transition-all',
                    S.theme === t.id ? 'border-current shadow-sm' : 'border-slate-200 text-slate-600 hover:border-slate-300')}
                  style={S.theme === t.id ? { color: t.color, borderColor: t.color, background: t.color + '15' } : {}}>
                  <span className="w-3 h-3 rounded-full" style={{ background: t.color }} />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {[
                { key: 'showQuote', label: 'Show tagline on pad' },
                { key: 'showTimings', label: 'Show clinic timings' },
              ].map(o => (
                <label key={o.key} className="flex items-center gap-3 cursor-pointer">
                  <button type="button" onClick={() => set(o.key, !(S as never)[o.key])}
                    className={cn('relative w-10 h-5 rounded-full transition-colors flex-shrink-0',
                      (S as never)[o.key] ? 'bg-teal-500' : 'bg-slate-200')}>
                    <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform',
                      (S as never)[o.key] ? 'translate-x-5' : 'translate-x-0.5')} />
                  </button>
                  <span className="text-sm text-slate-700">{o.label}</span>
                </label>
              ))}
            </div>
            <PadWordingEditor />
            <div>
              <label className="label flex items-center gap-1.5"><PenLine className="w-3.5 h-3.5 text-teal-500" /> E-Signature</label>
              <p className="text-xs text-slate-400 mb-2">Upload your signature image (PNG/JPG with transparent background works best). It will appear above your name when printing.</p>
              {eSignUrl && (
                <div className="mb-2 flex items-center gap-3">
                  <img src={eSignUrl} alt="E-Signature" className="h-12 object-contain border border-slate-200 rounded-lg px-3 bg-white" />
                  <button type="button" onClick={() => setESign('')} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"><Trash2 className="w-3 h-3" /> Remove</button>
                </div>
              )}
              <label className={cn('flex items-center gap-2 cursor-pointer btn-secondary btn-sm w-fit', eSignUploading && 'opacity-60 pointer-events-none')}>
                {eSignUploading
                  ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Processing…</>
                  : <><Upload className="w-3.5 h-3.5" />{eSignUrl ? 'Change Signature' : 'Upload Signature'}</>
                }
                <input type="file" accept="image/*" className="hidden" disabled={eSignUploading} onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setESignUploading(true);
                  const reader = new FileReader();
                  reader.onload = ev => {
                    const src = ev.target?.result as string;
                    const img = new Image();
                    img.onload = () => {
                      const MAX_W = 400, MAX_H = 150;
                      const scale = Math.min(MAX_W / img.width, MAX_H / img.height, 1);
                      const canvas = document.createElement('canvas');
                      canvas.width = Math.round(img.width * scale);
                      canvas.height = Math.round(img.height * scale);
                      const ctx = canvas.getContext('2d')!;
                      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                      const compressed = canvas.toDataURL('image/png', 0.9);
                      setESign(compressed);
                      setESignUploading(false);
                    };
                    img.onerror = () => setESignUploading(false);
                    img.src = src;
                  };
                  reader.onerror = () => setESignUploading(false);
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }} />
              </label>
            </div>

            {/* ── Clinic Logo & Stamp ── */}
            <div>
              <label className="label flex items-center gap-1.5"><QrCode className="w-3.5 h-3.5 text-teal-500" /> Clinic Logo <span className="text-slate-400 font-normal normal-case">(shows top-left of prescription header)</span></label>
              <p className="text-xs text-slate-400 mb-2">PNG/JPG, max 2 MB. Replaces the ℞ badge at the top of the prescription.</p>
              {S.logoUrl && (
                <div className="mb-2 flex items-center gap-3">
                  <img src={S.logoUrl} alt="Logo" className="h-12 max-w-[100px] object-contain border border-slate-200 rounded-lg px-2 bg-white" />
                  <button type="button" onClick={() => set('logoUrl', '')} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"><Trash2 className="w-3 h-3" /> Remove</button>
                </div>
              )}
              <label className="flex items-center gap-2 cursor-pointer btn-secondary btn-sm w-fit">
                <Upload className="w-3.5 h-3.5" />
                {S.logoUrl ? 'Change Logo' : 'Upload Logo'}
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) { showToast('Logo must be under 2 MB', 'error'); return; }
                  const reader = new FileReader();
                  reader.onload = ev => set('logoUrl', ev.target?.result as string);
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }} />
              </label>
            </div>

            <div>
              <label className="label flex items-center gap-1.5"><PenLine className="w-3.5 h-3.5 text-teal-500" /> Doctor's Stamp / Seal</label>
              <p className="text-xs text-slate-400 mb-2">Appears below the signature. PNG with transparent background recommended.</p>
              {(S as { stampUrl?: string }).stampUrl && (
                <div className="mb-2 flex items-center gap-3">
                  <img src={(S as { stampUrl?: string }).stampUrl} alt="Stamp" className="h-12 max-w-[100px] object-contain border border-slate-200 rounded-lg px-2 bg-white" />
                  <button type="button" onClick={() => set('stampUrl', '')} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"><Trash2 className="w-3 h-3" /> Remove</button>
                </div>
              )}
              <label className="flex items-center gap-2 cursor-pointer btn-secondary btn-sm w-fit">
                <Upload className="w-3.5 h-3.5" />
                {(S as { stampUrl?: string }).stampUrl ? 'Change Stamp' : 'Upload Stamp'}
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) { showToast('Stamp must be under 2 MB', 'error'); return; }
                  const reader = new FileReader();
                  reader.onload = ev => set('stampUrl', ev.target?.result as string);
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }} />
              </label>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-teal-600">Custom Fields</h3>
              <button type="button" onClick={() => setSettings({ customFields: [...S.customFields, { label: '', value: '' }] })}
                className="btn-secondary btn-sm"><Plus className="w-3.5 h-3.5" /> Add Field</button>
            </div>
            {S.customFields.length === 0 && (
              <p className="text-xs text-slate-400">Add any field you want on your pad (e.g. UPI, Visiting hours)</p>
            )}
            {S.customFields.map((cf, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input value={cf.label}
                  onChange={e => setSettings({ customFields: S.customFields.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })}
                  placeholder="Label (e.g. UPI)" className="input flex-1 text-sm" />
                <input value={cf.value}
                  onChange={e => setSettings({ customFields: S.customFields.map((x, j) => j === i ? { ...x, value: e.target.value } : x) })}
                  placeholder="Value (e.g. 9876543210@upi)" className="input flex-1 text-sm" />
                <button type="button" onClick={() => setSettings({ customFields: S.customFields.filter((_, j) => j !== i) })}
                  className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>

        {/* Live preview */}
        <div className="lg:sticky lg:top-4 self-start">
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Printer className="w-4 h-4 text-teal-500" /> Live Preview</span>
            </div>
            <div className="p-4 bg-slate-50 overflow-auto max-h-[60vh]">
              <RxPadLivePreview pad={{ ...S, doctorName: displayName }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Video Consult Tab ───────────────────────────────────────────────────────

function VideoTab() {
  const { showToast } = useAppStore();
  const [meetLink, setMeetLink] = useState('');
  // Nothing to load without a server, so it is never "loading" then.
  const [loading, setLoading] = useState(() => isApiEnabled());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isApiEnabled()) return;
    api.get<{ video_meet_link?: string }>('/auth/me/public-profile')
      .then(d => setMeetLink(d?.video_meet_link ?? ''))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    if (!isApiEnabled()) { showToast('Connect to backend first', 'warning'); return; }
    setSaving(true);
    try {
      await api.patch('/auth/me/public-profile', { video_meet_link: meetLink.trim() });
      showToast('Video consultation link saved', 'success');
    } catch {
      showToast('Could not save. Please try again.', 'error');
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Video Consultation</h2>
        <p className="text-sm text-slate-500 mt-0.5">Set up your Google Meet link for online patient consultations</p>
      </div>

      {/* How it works */}
      <div className="card p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
          Your Google Meet Link
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          Create a <strong>reusable</strong> Google Meet room and paste it here. Every patient who books a video consultation will connect with you on this link.
        </p>

        {/* Steps */}
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-indigo-700 uppercase tracking-wide">How to create your Meet link</p>
          {[
            { n: 1, t: 'Go to', link: 'meet.google.com', href: 'https://meet.google.com', rest: '' },
            { n: 2, t: 'Click', link: '"New meeting"', href: null, rest: '' },
            { n: 3, t: 'Select', link: '"Create a meeting for later"', href: null, rest: '' },
            { n: 4, t: 'Copy the link and paste it below', link: null, href: null, rest: '' },
          ].map(s => (
            <div key={s.n} className="flex items-start gap-3 text-sm text-indigo-800">
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{s.n}</span>
              <span>
                {s.t}{' '}
                {s.link && s.href && <a href={s.href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{s.link}</a>}
                {s.link && !s.href && <strong>{s.link}</strong>}
                {s.rest}
              </span>
            </div>
          ))}
        </div>

        {/* Input */}
        {loading ? (
          <div className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
        ) : (
          <div className="space-y-2">
            <label className="label">Google Meet Link</label>
            <div className="flex gap-2">
              <input
                type="url"
                className="input flex-1"
                placeholder="https://meet.google.com/abc-defg-hij"
                value={meetLink}
                onChange={e => setMeetLink(e.target.value)}
              />
              <button
                onClick={handleSave}
                disabled={saving}
                className="btn-primary flex-shrink-0 gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
            {meetLink && (
              <div className="flex items-center gap-3 mt-2">
                <a href={meetLink} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors no-underline">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
                  Test Meet Link
                </a>
                <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Link saved
                </span>
              </div>
            )}
            <p className="text-xs text-slate-400 mt-1">
              This link is used automatically when a patient books a video consultation with you.
            </p>
          </div>
        )}
      </div>

      {/* How video bookings work */}
      <div className="card p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-800">How Video Consultations Work</h3>
        <div className="space-y-3">
          {[
            { step: 'Patient books', desc: 'Patient selects "Video Consultation" on your public booking page and picks a time slot.' },
            { step: 'You confirm', desc: 'The booking appears in your Booking Requests. Click Confirm — the Meet link is attached automatically.' },
            { step: 'Join the call', desc: 'At the appointment time, click "Join Meet" on your Dashboard or Booking Requests page to open Google Meet.' },
            { step: 'Consult', desc: 'Patient joins the same Meet link. Discuss, prescribe, and write the visit note in the Consult page as normal.' },
          ].map((item, i) => (
            <div key={i} className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</div>
              <div>
                <div className="text-sm font-semibold text-slate-800">{item.step}</div>
                <div className="text-xs text-slate-500 mt-0.5">{item.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Legal Tab ────────────────────────────────────────────────────────────────

function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-slate-50 transition-colors"
      >
        <span className="font-bold text-slate-800">{title}</span>
        <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-5 pb-6 border-t border-slate-100 text-sm text-slate-600 leading-relaxed space-y-4 max-h-[60vh] overflow-y-auto">
          {children}
        </div>
      )}
    </div>
  );
}

function LegalTab() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Legal & Policies</h2>
        <p className="text-sm text-slate-500 mt-0.5">Privacy, cookies and terms of service for Vyasa Integrated Healthcare Pvt. Ltd.</p>
      </div>

      {/* Privacy Policy */}
      <LegalSection title="Privacy Policy">
        <p className="text-xs text-slate-400 pt-3">Last updated: June 2026</p>

        <p>Vyasa Integrated Healthcare Pvt. Ltd. ("Vyasa", "the Company", "we" or "us") owns and operates <strong>vyasaa.com</strong> and <strong>app.vyasaa.com</strong>. We are committed to your privacy.</p>

        <p>This Privacy Policy is published in compliance of Section 43A of the IT Act 2000, Regulation 4 of the SPI Rules 2011, and Regulation 3(1) of the IT (Intermediary Guidelines) Rules 2011.</p>

        <p className="font-semibold text-slate-700">Information We Collect</p>
        <p>We collect information when you register or use the platform — including name, email, phone number, and (for doctors) NMC registration number, qualifications and practice details. For patients, medical records and visit history may be stored on your doctor's behalf.</p>

        <p className="font-semibold text-slate-700">How We Use Your Information</p>
        <ul className="list-disc list-inside space-y-1">
          <li>To create and manage your account</li>
          <li>To facilitate appointment bookings</li>
          <li>To send appointment confirmations and notifications</li>
          <li>To improve platform features</li>
          <li>To comply with legal obligations</li>
        </ul>

        <p className="font-semibold text-slate-700">Data Security</p>
        <p>We use HTTPS encryption, JWT-based authentication and role-based access controls. Patient data is accessible only to the treating doctor and their authorised clinic staff.</p>

        <p className="font-semibold text-slate-700">Data Retention & Deletion</p>
        <p>Your data is retained for as long as your account is active. To request deletion, email <strong>support@vyasaa.com</strong> with subject "Data Deletion Request" and your registered email. We process requests within 30 days. Some data may be retained where required by law.</p>

        <p className="font-semibold text-slate-700">Doctor Profiles</p>
        <p>Upon approval, your professional profile (name, specialty, city, qualification, booking availability) is listed publicly on app.vyasaa.com/doctors and accessible to all users.</p>

        <p>For the full policy visit <a href="https://vyasaa.com/privacy" target="_blank" rel="noopener noreferrer" className="text-teal-600 hover:underline">vyasaa.com/privacy</a></p>
      </LegalSection>

      {/* Cookie Policy */}
      <LegalSection title="Cookie Policy">
        <p className="text-xs text-slate-400 pt-3">Last updated: June 2026</p>

        <p>This Cookie Policy explains how Vyasa Integrated Healthcare Pvt. Ltd. uses cookies and similar local storage technologies on app.vyasaa.com.</p>

        <p className="font-semibold text-slate-700">What We Store</p>
        <ul className="list-disc list-inside space-y-1">
          <li><strong>Authentication token (localStorage):</strong> A JWT token that keeps you logged in during your session. This is required for the app to function.</li>
          <li><strong>App preferences (localStorage):</strong> Your Rx Pad settings, theme, and clinic configuration are saved locally so they persist across sessions.</li>
          <li><strong>Session state (sessionStorage):</strong> Temporary UI state such as active tab or current queue view.</li>
        </ul>

        <p className="font-semibold text-slate-700">What We Do NOT Use</p>
        <ul className="list-disc list-inside space-y-1">
          <li>We do not use third-party advertising cookies</li>
          <li>We do not use tracking pixels or cross-site tracking</li>
          <li>We do not share any stored data with advertisers</li>
        </ul>

        <p className="font-semibold text-slate-700">Controlling Storage</p>
        <p>You can clear all locally stored data by logging out and clearing your browser's site data for app.vyasaa.com. Note that this will also log you out and reset your local Rx Pad settings.</p>

        <p>If you have questions about our storage practices, contact us at <strong>support@vyasaa.com</strong>.</p>
      </LegalSection>

      {/* Terms of Service */}
      <LegalSection title="Terms of Service">
        <p className="text-xs text-slate-400 pt-3">Last updated: June 2026</p>

        <p>By accessing or using app.vyasaa.com, you agree to be bound by these Terms of Service. If you do not agree, do not use the platform.</p>

        <p className="font-semibold text-slate-700">1. Eligibility</p>
        <p>Doctors and clinic staff must be licensed to practice medicine in India and hold a valid NMC or State Medical Council registration. You must provide accurate and up-to-date information during registration.</p>

        <p className="font-semibold text-slate-700">2. Platform Use</p>
        <ul className="list-disc list-inside space-y-1">
          <li>Vyasa is a clinical workflow tool — it does not provide medical advice</li>
          <li>Doctors are solely responsible for the accuracy of prescriptions, diagnoses and patient records created on the platform</li>
          <li>You may not use the platform for unlawful purposes or to impersonate another person</li>
          <li>You may not attempt to reverse-engineer, scrape or disrupt the platform</li>
        </ul>

        <p className="font-semibold text-slate-700">3. Patient Data</p>
        <p>Doctors are responsible for obtaining patient consent before creating digital records. Vyasa stores this data on your behalf as a data processor. You remain the data controller for all patient information.</p>

        <p className="font-semibold text-slate-700">4. Accounts & Approval</p>
        <p>All doctor accounts are subject to verification and approval by Vyasa. We reserve the right to suspend or terminate accounts found to have provided false credentials or that violate these Terms.</p>

        <p className="font-semibold text-slate-700">5. Disclaimer of Liability</p>
        <p>Vyasa Integrated Healthcare Pvt. Ltd. is not responsible for outcomes of medical treatments arranged through or recorded on the platform. The platform is a tool — clinical judgment remains with the treating doctor.</p>

        <p className="font-semibold text-slate-700">6. Changes to Terms</p>
        <p>We may update these Terms at any time. Continued use of the platform after changes constitutes your acceptance of the updated Terms.</p>

        <p className="font-semibold text-slate-700">7. Governing Law</p>
        <p>These Terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of the courts of India.</p>

        <p>For any questions, contact us at <strong>support@vyasaa.com</strong></p>
      </LegalSection>
    </div>
  );
}

// ─── Main Settings Page ───────────────────────────────────────────────────────

const TABS: { id: Tab; label: string; icon: typeof Settings; desc: string }[] = [
  { id: 'clinic',  label: 'Clinic profile', icon: Building2, desc: 'Name · address · logo · letterhead' },
  { id: 'rxpad',   label: 'Rx Pad',     icon: Pill,      desc: 'Letterhead & prescription format' },
  { id: 'video',   label: 'Video',      icon: Video,     desc: 'Google Meet · video consultations' },
  { id: 'legal',   label: 'Legal',      icon: Shield,    desc: 'Privacy · Cookies · Terms of Service' },
];

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const org = usePadStore(s => s.org);
  const isClinicAdmin = user?.role === 'clinic_admin';
  // The clinic manager owns the clinic but is not a doctor: clinic profile,
  // locations, staff and legal — no Rx pad or video settings of their own.
  const isManager = user?.role === 'clinic_manager';
  const canEditClinic = !!org && (isManager || org.owner_id === user?.id);

  const rawTab = searchParams.get('tab') as Tab | null;
  const visibleTabs = TABS.filter(t =>
    t.id === 'clinic' ? canEditClinic
    : isManager ? t.id === 'legal'
    : true);
  // Staff and clinics now live under My Clinic (My Team, Clinics & branches).
  // Old links — in the app, emails and campaigns — still land in the right place.
  const oldTab = searchParams.get('tab');
  if (oldTab === 'staff') return <Navigate to="/app/team" replace />;
  if (oldTab === 'clinics') {
    const edit = searchParams.get('edit');
    return <Navigate to={`/app/clinics${edit ? `?edit=${encodeURIComponent(edit)}` : ''}`} replace />;
  }
  const activeTab: Tab = (rawTab && visibleTabs.some(t => t.id === rawTab)) ? rawTab as Tab : visibleTabs[0]?.id ?? 'rxpad';

  // Invited doctors use /app/pad-settings for their personal Rx Pad; the
  // clinic itself is managed by its manager.
  if (!isClinicAdmin && !isManager) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-6">
        <Settings className="w-10 h-10 text-slate-300 mb-4" />
        <h2 className="text-lg font-bold text-slate-700 mb-1">Settings not available</h2>
        <p className="text-sm text-slate-400 max-w-xs">
          Clinic settings are managed by the clinic admin. Use <strong>Rx Pad Settings</strong> in the sidebar to configure your personal prescription pad.
        </p>
      </div>
    );
  }

  function setTab(t: Tab) { setSearchParams({ tab: t }); }

  return (
    <div className="p-0 md:p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-teal-500" /> Settings
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">Your prescription pad, video consults and clinic profile. Staff and branches are under My Clinic.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {visibleTabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={cn('flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition-all',
              activeTab === t.id ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white hover:border-teal-200 hover:bg-slate-50')}>
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0',
              activeTab === t.id ? 'bg-teal-500 text-white' : 'bg-slate-100 text-slate-500')}>
              <t.icon className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className={cn('text-sm font-bold', activeTab === t.id ? 'text-teal-700' : 'text-slate-800')}>{t.label}</div>
              <div className="text-xs text-slate-400 truncate hidden sm:block">{t.desc}</div>
            </div>
          </button>
        ))}
      </div>

      <div>
        {activeTab === 'clinic'  && <ClinicProfileTab />}
        {activeTab === 'rxpad'   && <RxPadTab />}
        {activeTab === 'video'   && <VideoTab />}
        {activeTab === 'legal'   && <LegalTab />}
      </div>

      {/* Install App banner — always visible at the bottom of Settings */}
      <PWAInstallGuide compact />
    </div>
  );
}
