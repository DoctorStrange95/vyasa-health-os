import { Clock, Stethoscope, LogOut, RefreshCw, CheckCircle2, AlertTriangle, FileText, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, refreshSession } from '@/lib/api';
import { INDIAN_MEDICAL_COUNCILS } from '@/lib/medicalCouncils';
import { CertificateUpload, type CertificateFile } from '@/components/auth/CertificateUpload';

interface CertStatus { uploaded: boolean; fileName?: string; uploadedAt?: string }
interface Me { approvalStatus: string; rejectionReason?: string | null; name: string; degrees?: string; specialty?: string; phone?: string; licenseNumber?: string; reg_number?: string; medicalCouncil?: string; regState?: string }

export default function PendingApprovalPage() {
  const { logout, user } = useAuthStore();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState<'info' | 'success' | 'error'>('info');
  // Registration certificate: whether it's in, and uploading it (or a clearer one).
  const [cert, setCert] = useState<CertStatus | null>(null);
  const [file, setFile] = useState<CertificateFile | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [sending, setSending] = useState(false);
  const [certError, setCertError] = useState('');
  // Where the application stands: waiting, approved (go in), or needs a correction.
  const [me, setMe] = useState<Me | null>(null);
  const [form, setForm] = useState({ name: '', licenseNumber: '', medicalCouncil: '', regState: '', degrees: '', specialty: '', phone: '' });
  const [resubmitting, setResubmitting] = useState(false);
  const [resubmitError, setResubmitError] = useState('');
  useEffect(() => {
    let alive = true;
    api.get<Me>('/auth/me').then(async m => {
      if (!alive) return;
      if (m.approvalStatus === 'approved') {
        useAuthStore.setState({ approvalStatus: 'approved' });
        await refreshSession();
        navigate('/app/dashboard', { replace: true });
        return;
      }
      useAuthStore.setState({ approvalStatus: m.approvalStatus as 'pending' | 'rejected' });
      setMe(m);
      setForm({ name: m.name ?? '', licenseNumber: m.licenseNumber ?? m.reg_number ?? '', medicalCouncil: m.medicalCouncil ?? '', regState: m.regState ?? '',
        degrees: m.degrees ?? '', specialty: m.specialty ?? '', phone: m.phone ?? '' });
    }).catch(() => {});
    return () => { alive = false; };
  }, [navigate]);
  async function resubmit() {
    setResubmitting(true); setResubmitError('');
    try {
      await api.post('/auth/reapply', form);
      useAuthStore.setState({ approvalStatus: 'pending' });
      setMe(m => m && { ...m, approvalStatus: 'pending', rejectionReason: null });
      setStatusType('success'); setStatusMsg('Sent for review again. We will email you once it is checked.');
    } catch (e) { setResubmitError(e instanceof Error ? e.message : 'Could not send — please try again'); }
    finally { setResubmitting(false); }
  }
  const rejected = me?.approvalStatus === 'rejected';
  useEffect(() => {
    let alive = true;
    api.get<CertStatus>('/auth/registration-certificate').then(r => { if (alive) setCert(r); }).catch(() => { if (alive) setCert({ uploaded: false }); });
    return () => { alive = false; };
  }, []);
  async function sendCertificate() {
    if (!file) return;
    setSending(true); setCertError('');
    try {
      const r = await api.post<CertStatus>('/auth/registration-certificate', { regCertificate: { name: file.name, data: file.data } });
      setCert(r); setFile(null); setReplacing(false);
    } catch (e) { setCertError(e instanceof Error ? e.message : 'Could not upload — please try again'); }
    finally { setSending(false); }
  }

  async function checkStatus() {
    setChecking(true);
    setStatusMsg('');
    try {
      const data = await api.get<Me>('/auth/me');
      if (data.approvalStatus === 'approved') {
        useAuthStore.setState({ approvalStatus: 'approved' });
        await refreshSession(); // the new sign-in carries full access
        navigate('/app/dashboard');
      } else if (data.approvalStatus === 'rejected') {
        // Show the reason and the fix-and-resend form instead of "still pending".
        useAuthStore.setState({ approvalStatus: 'rejected' });
        setMe(data);
        setForm({ name: data.name ?? '', licenseNumber: data.licenseNumber ?? data.reg_number ?? '', medicalCouncil: data.medicalCouncil ?? '', regState: data.regState ?? '',
          degrees: data.degrees ?? '', specialty: data.specialty ?? '', phone: data.phone ?? '' });
      } else {
        setStatusType('info');
        setStatusMsg('Still pending. Our team will notify you by email once approved.');
      }
    } catch {
      setStatusType('error');
      setStatusMsg('Could not check status — please check your connection and try again.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3 justify-center mb-8">
          <div className="w-10 h-10 rounded-xl bg-teal-500 flex items-center justify-center">
            <Stethoscope className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl font-bold text-slate-900">Vyasa Integrated Healthcare</span>
        </div>

        <div className="card p-8 shadow-xl text-center">
          {rejected ? (
            <div className="text-left space-y-4 mb-6">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto"><AlertTriangle className="w-8 h-8 text-red-500" /></div>
              <h1 className="text-2xl font-bold text-slate-900 text-center">Please correct your application</h1>
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">
                <div className="font-bold">What needs fixing</div>
                <div className="mt-1 whitespace-pre-line">{me?.rejectionReason || 'Your registration could not be verified.'}</div>
              </div>
              <p className="text-sm text-slate-600">Correct your details below, upload a clear certificate if needed, and send it for review again.</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2 block"><span className="text-xs font-semibold text-slate-600">Name as on the certificate</span><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
                <label className="block"><span className="text-xs font-semibold text-slate-600">Registration no.</span><input className="input" value={form.licenseNumber} onChange={e => setForm(f => ({ ...f, licenseNumber: e.target.value }))} /></label>
                <label className="block"><span className="text-xs font-semibold text-slate-600">State of registration</span><input className="input" value={form.regState} onChange={e => setForm(f => ({ ...f, regState: e.target.value }))} /></label>
                <label className="col-span-2 block"><span className="text-xs font-semibold text-slate-600">Medical council</span>
                  <select className="input" value={form.medicalCouncil} onChange={e => setForm(f => ({ ...f, medicalCouncil: e.target.value }))}>
                    <option value="">Choose</option>
                    {form.medicalCouncil && !INDIAN_MEDICAL_COUNCILS.some(c => c.id === form.medicalCouncil) && <option value={form.medicalCouncil}>{form.medicalCouncil}</option>}
                    {INDIAN_MEDICAL_COUNCILS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="text-xs font-semibold text-slate-600">Degrees</span><input className="input" value={form.degrees} onChange={e => setForm(f => ({ ...f, degrees: e.target.value }))} placeholder="MBBS, MD" /></label>
                <label className="block"><span className="text-xs font-semibold text-slate-600">Specialty</span><input className="input" value={form.specialty} onChange={e => setForm(f => ({ ...f, specialty: e.target.value }))} /></label>
                <label className="col-span-2 block"><span className="text-xs font-semibold text-slate-600">Mobile</span><input className="input" inputMode="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
              </div>
            </div>
          ) : (
          <>
          <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-5">
            <Clock className="w-8 h-8 text-amber-500" />
          </div>

          <h1 className="text-2xl font-bold text-slate-900 mb-2">Account Pending Approval</h1>
          <p className="text-slate-500 text-sm leading-relaxed mb-6">
            Hello <span className="font-semibold text-slate-800">{user?.name ?? 'Doctor'}</span>, your account has been created successfully.
            <br /><br />
            Our team is verifying your <strong>medical registration</strong> with your certificate. Once approved, you'll have full access to write prescriptions and consult patients.
            This usually takes <strong>a few hours</strong> during business hours.
          </p>

          <div className="space-y-3 bg-slate-50 rounded-xl p-4 text-left text-sm mb-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-teal-500 flex-shrink-0 mt-0.5" />
              <span className="text-slate-600">Account created and email registered</span>
            </div>
            <div className="flex items-start gap-3">
              {cert?.uploaded ? <CheckCircle2 className="w-4 h-4 text-teal-500 flex-shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />}
              <span className={cert?.uploaded ? 'text-slate-600' : 'text-amber-800 font-semibold'}>{cert?.uploaded ? 'Registration certificate uploaded' : 'Registration certificate needed — upload it below'}</span>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <span className="text-slate-600">Registration being verified by our team</span>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-4 h-4 rounded-full border-2 border-slate-300 flex-shrink-0 mt-0.5" />
              <span className="text-slate-400">Full access to clinical workspace</span>
            </div>
          </div>

          </>
          )}

          {/* Registration certificate */}
          <div className="text-left mb-6">
            <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Medical registration certificate</div>
            {!cert ? (
              <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>
            ) : cert.uploaded && !replacing ? (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <FileText className="w-5 h-5 text-emerald-700 flex-none" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{cert.fileName}</div>
                  <div className="text-xs text-slate-500">Uploaded{cert.uploadedAt ? ` ${new Date(cert.uploadedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''} — our team will check it</div>
                </div>
                <button type="button" onClick={() => setReplacing(true)} className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap">Upload a clearer one</button>
              </div>
            ) : (
              <div className="space-y-2">
                <CertificateUpload value={file} onChange={f => { setFile(f); setCertError(''); }} error={certError} />
                <div className="flex gap-2">
                  <button type="button" onClick={() => { void sendCertificate(); }} disabled={!file || sending} className="btn-primary flex-1 justify-center">
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Send certificate
                  </button>
                  {replacing && <button type="button" onClick={() => { setReplacing(false); setFile(null); }} className="btn-secondary">Cancel</button>}
                </div>
              </div>
            )}
          </div>

          {/* Inline status message (replaces alert()) */}
          {statusMsg && (
            <div className={`flex items-start gap-3 rounded-xl px-4 py-3 mb-4 text-left text-sm ${
              statusType === 'error' ? 'bg-red-50 border border-red-200 text-red-700' :
              statusType === 'success' ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' :
              'bg-amber-50 border border-amber-200 text-amber-700'
            }`}>
              {statusType === 'error'
                ? <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                : <Clock className="w-4 h-4 flex-shrink-0 mt-0.5" />
              }
              {statusMsg}
            </div>
          )}

          <div className="flex flex-col gap-3">
            {rejected && (
              <>
                {resubmitError && <p className="text-sm font-semibold text-red-600 text-left">{resubmitError}</p>}
                <button onClick={() => { void resubmit(); }} disabled={resubmitting || !cert?.uploaded} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
                  {resubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Send for review again
                </button>
                {!cert?.uploaded && <p className="text-xs text-amber-700">Upload your registration certificate above first.</p>}
              </>
            )}
            {!rejected && <button onClick={checkStatus} disabled={checking} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking…' : 'Check Approval Status'}
            </button>}
            <button onClick={() => { logout(); navigate('/login'); }} className="btn-secondary w-full py-3 flex items-center justify-center gap-2">
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>

          <p className="text-xs text-slate-400 mt-4">
            Questions? Email us at{' '}
            <a href="mailto:support@vyasaa.com" className="text-teal-600 underline">support@vyasaa.com</a>
          </p>
        </div>

        <div className="mt-5 card p-4 text-center">
          <p className="text-sm text-slate-600 mb-2">Want to explore the app now?</p>
          <button onClick={() => {
            const { loginAsDemo } = useAuthStore.getState();
            loginAsDemo('clinic_admin');
            import('@/store/useAppStore').then(({ useAppStore }) =>
              useAppStore.getState().loadDemo()
            );
            navigate('/app/dashboard');
          }} className="text-teal-600 font-semibold text-sm hover:underline">
            Try Demo Mode →
          </button>
        </div>
      </div>
    </div>
  );
}
