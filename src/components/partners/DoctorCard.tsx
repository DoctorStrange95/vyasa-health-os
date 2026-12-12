import { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, ExternalLink, Loader2, MapPin, MessageCircle, Phone, Stethoscope, Video, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { partnerLinksApi, type DoctorLinkRequest, type LinkedDoctor } from '@/lib/doctorPartners';

const rupees = (n: number | null) => (n == null ? '' : `₹${n.toLocaleString('en-IN')}`);
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** A doctor this pharmacy / lab works with: who they are, where and when they see patients — and booking a visit for a patient. */
export function DoctorCard({ link }: { link: DoctorLinkRequest }) {
  const [d, setD] = useState<LinkedDoctor | null>(null);
  const [booking, setBooking] = useState(false);
  useEffect(() => {
    let alive = true;
    partnerLinksApi.doctor(link.id).then(r => { if (alive) setD(r); }).catch(() => {});
    return () => { alive = false; };
  }, [link.id]);
  const initials = link.doctorName.replace(/^dr\.?\s+/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const phone = (d?.phone ?? link.doctorPhone ?? '').replace(/\D/g, '').slice(-10);

  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
      <div className="flex items-start gap-3">
        {d?.photoUrl
          ? <img src={d.photoUrl} alt="" className="w-14 h-14 rounded-full object-cover border border-slate-200 flex-none" />
          : <span className="w-14 h-14 rounded-full bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center flex-none">{initials}</span>}
        <div className="min-w-0 flex-1">
          <div className="font-bold text-slate-900">{link.doctorName}</div>
          <div className="text-xs text-slate-600">{[d?.degrees, d?.specialty || link.specialty].filter(Boolean).join(' · ')}{d?.experience ? ` · ${d.experience} yrs` : ''}</div>
          <div className="text-xs text-slate-500 mt-0.5">{link.orders} {link.orders === 1 ? 'order' : 'orders'} sent to you</div>
        </div>
      </div>

      {!d && <div className="py-2 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {d && (
        <>
          {d.clinics.map(c => (
            <div key={c.id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-teal-600" /> {c.name}</div>
              <div>{c.address}</div>
              <div className="text-slate-500">{[c.days.length ? c.days.join(', ') : '', c.timings, c.fee != null ? `Fee ${rupees(c.fee)}` : ''].filter(Boolean).join(' · ')}</div>
            </div>
          ))}
          {(d.video || d.phoneConsult) && (
            <div className="text-xs text-slate-600 flex items-center gap-1"><Video className="w-3.5 h-3.5 text-teal-600" /> Also {[d.video && 'video', d.phoneConsult && 'phone'].filter(Boolean).join(' & ')} consultations{d.teleFee != null ? ` · ${rupees(d.teleFee)}` : ''}</div>
          )}
          <div className="flex flex-wrap gap-2">
            {d.bookable
              ? <button type="button" className="btn-primary btn-sm" onClick={() => setBooking(true)}><CalendarPlus className="w-3.5 h-3.5" /> Book a visit for a patient</button>
              : <span className="text-xs text-slate-500 self-center">Not taking online bookings right now</span>}
            {phone && <a className="btn-secondary btn-sm" href={`tel:${phone}`}><Phone className="w-3.5 h-3.5" /> Call</a>}
            {phone && <a className="btn-secondary btn-sm !text-emerald-700" href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer"><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</a>}
            {d.publicUrl && <a className="btn-secondary btn-sm" href={d.publicUrl} target="_blank" rel="noreferrer"><ExternalLink className="w-3.5 h-3.5" /> Profile</a>}
          </div>
        </>
      )}
      {booking && d && <BookForPatient linkId={link.id} doctor={d} onClose={() => setBooking(false)} />}
    </div>
  );
}

/** Book a visit with this doctor for a patient at the counter. The doctor sees who booked it. */
function BookForPatient({ linkId, doctor, onClose }: { linkId: number; doctor: LinkedDoctor; onClose: () => void }) {
  const [clinicId, setClinicId] = useState(doctor.clinics[0]?.id ?? '');
  const [kind, setKind] = useState<'offline' | 'video'>('offline');
  const [days, setDays] = useState<{ date: string; slots: string[] }[] | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [f, setF] = useState({ name: '', phone: '', age: '', gender: 'M', reason: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    partnerLinksApi.slots(doctor.slug, kind === 'offline' ? clinicId : '')
      .then(r => { if (!alive) return; const open = r.days.filter(x => x.slots.length); setDays(open); setDate(open[0]?.date ?? ''); })
      .catch(() => { if (alive) setDays([]); });
    return () => { alive = false; };
  }, [doctor.slug, clinicId, kind]);
  const slots = days?.find(x => x.date === date)?.slots ?? [];

  async function book() {
    if (f.name.trim().length < 2) { setErr("Enter the patient's name"); return; }
    if (f.phone.replace(/\D/g, '').length < 10) { setErr("Enter the patient's 10-digit mobile"); return; }
    if (!date || !time) { setErr('Choose a day and time'); return; }
    setBusy(true); setErr('');
    try {
      await partnerLinksApi.book(linkId, {
        patient_name: f.name.trim(), patient_phone: f.phone, patient_age: f.age ? Number(f.age) : undefined, patient_gender: f.gender,
        reason: f.reason.trim() || undefined, preferred_date: date, preferred_time: time, clinic_id: kind === 'offline' ? clinicId : undefined, consultation_type: kind,
      });
      setDone(true);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not book'); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92svh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-indigo-600" /> Book with {doctor.name}</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        {done ? (
          <div className="p-5 space-y-3">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-none" />
              Booked for {f.name} — {dayLabel(date)} at {time}. {doctor.name}'s clinic will confirm it; they can see it came from you.</div>
            <button type="button" className="btn-primary w-full justify-center" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <div className="overflow-y-auto px-5 py-4 space-y-3">
              {doctor.video && (
                <div className="flex rounded-xl bg-slate-100 p-1">
                  {([['offline', 'At the clinic'], ['video', 'Video call']] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => { if (k !== kind) { setDays(null); setDate(''); setTime(''); setKind(k); } }} className={cn('flex-1 rounded-lg py-1.5 text-sm font-semibold', kind === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{l}</button>
                  ))}
                </div>
              )}
              {kind === 'offline' && doctor.clinics.length > 1 && (
                <div><label className="label" htmlFor="bk-clinic">Clinic</label>
                  <select id="bk-clinic" className="input" value={clinicId} onChange={e => { setDays(null); setDate(''); setTime(''); setClinicId(e.target.value); }}>
                    {doctor.clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></div>
              )}
              <div>
                <span className="label">Day</span>
                {!days ? <Loader2 className="w-5 h-5 animate-spin text-teal-500" /> : !days.length ? <p className="text-sm text-slate-500">No free slots in the next two weeks.</p> : (
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {days.map(x => (
                      <button key={x.date} type="button" onClick={() => { setDate(x.date); setTime(''); }}
                        className={cn('rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap', date === x.date ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>{dayLabel(x.date)}</button>
                    ))}
                  </div>
                )}
              </div>
              {slots.length > 0 && (
                <div>
                  <span className="label">Time</span>
                  <div className="flex flex-wrap gap-1.5">
                    {slots.map(t => (
                      <button key={t} type="button" onClick={() => setTime(t)}
                        className={cn('rounded-lg border px-2.5 py-1 text-xs font-semibold', time === t ? 'border-teal-500 bg-teal-600 text-white' : 'border-slate-200 text-slate-700')}>{t}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2"><label className="label" htmlFor="bk-name">Patient's name</label><input id="bk-name" className="input" value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} /></div>
                <div><label className="label" htmlFor="bk-phone">Mobile</label><input id="bk-phone" className="input" inputMode="tel" value={f.phone} onChange={e => setF(x => ({ ...x, phone: e.target.value }))} /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label" htmlFor="bk-age">Age</label><input id="bk-age" className="input" inputMode="numeric" value={f.age} onChange={e => setF(x => ({ ...x, age: e.target.value.replace(/\D/g, '').slice(0, 3) }))} /></div>
                  <div><label className="label" htmlFor="bk-sex">Sex</label>
                    <select id="bk-sex" className="input" value={f.gender} onChange={e => setF(x => ({ ...x, gender: e.target.value }))}><option value="M">M</option><option value="F">F</option><option value="Other">Other</option></select></div>
                </div>
                <div className="col-span-2"><label className="label" htmlFor="bk-reason">Reason <span className="font-normal text-slate-400">(optional)</span></label><input id="bk-reason" className="input" value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} placeholder="e.g. Fever for 3 days" /></div>
              </div>
              <p className="text-xs text-slate-500">Book only with the patient's permission. The doctor sees it was booked by you.</p>
              {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => { void book(); }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarPlus className="w-4 h-4" />} Book</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
