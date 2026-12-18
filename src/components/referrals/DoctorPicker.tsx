import { useEffect, useRef, useState } from 'react';
import { Building2, Loader2, MessageCircle, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isApiEnabled } from '@/lib/api';
import { referralsApi, type DoctorChoice } from '@/lib/referrals';

const bare = (n: string) => n.replace(/^\s*dr\.?\s+/i, '');

/**
 * Choose the doctor to refer to: this hospital's doctors first (shown as soon as
 * the box is opened), then doctors on Vyasa matching what is typed. A doctor who
 * is not on Vyasa can be invited on WhatsApp with the name typed.
 */
export function DoctorPicker({ value, onText, onPick, onInvite, placeholder = 'Search a doctor or specialty…', autoFocus }: {
  value: string;
  onText: (v: string) => void;
  onPick: (d: DoctorChoice) => void;
  onInvite?: (name: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<DoctorChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const q = value.trim();

  useEffect(() => {
    if (!open || !isApiEnabled()) return;
    let alive = true;
    setBusy(true);
    const t = setTimeout(() => {
      referralsApi.doctors(q).then(r => { if (alive) setList(r); }).catch(() => { if (alive) setList([]); }).finally(() => { if (alive) setBusy(false); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const hospital = list.filter(d => d.where === 'hospital');
  const vyasa = list.filter(d => d.where === 'vyasa');
  const exact = list.some(d => bare(d.name).toLowerCase() === bare(q).toLowerCase());
  const row = (d: DoctorChoice) => (
    <button key={d.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onPick(d); setOpen(false); }}
      className="w-full text-left px-3 py-2 hover:bg-teal-50 border-b border-slate-50 last:border-b-0">
      <div className="text-sm font-semibold text-slate-900">Dr. {bare(d.name)}</div>
      <div className="text-xs text-slate-500 truncate">{[d.specialty, d.city].filter(Boolean).join(' · ') || '—'}</div>
    </button>
  );

  return (
    <div className="relative" ref={box}>
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      <input className="input pl-9" value={value} placeholder={placeholder} autoFocus={autoFocus}
        onFocus={() => setOpen(true)} onChange={e => { onText(e.target.value); setOpen(true); }}
        role="combobox" aria-expanded={open} aria-label="Doctor" />
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-20 max-h-72 overflow-y-auto">
          {busy && list.length === 0 && <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-teal-500" /></div>}
          {hospital.length > 0 && <>
            <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400 flex items-center gap-1"><Building2 className="w-3 h-3" /> In your hospital</div>
            {hospital.map(row)}
          </>}
          {vyasa.length > 0 && <>
            <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">On Vyasa</div>
            {vyasa.map(row)}
          </>}
          {!busy && list.length === 0 && <div className="px-3 py-2 text-xs text-slate-500">{q.length < 2 ? 'Type a name or specialty to search Vyasa' : 'No doctor on Vyasa by that name'}</div>}
          {onInvite && q.length >= 2 && !exact && (
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onInvite(q); setOpen(false); }}
              className={cn('w-full text-left px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100 border-t border-emerald-100 flex items-center gap-2')}>
              <MessageCircle className="w-4 h-4 text-emerald-700 flex-shrink-0" />
              <span className="text-sm"><b className="text-emerald-800">Not on Vyasa? Invite Dr. {bare(q)} on WhatsApp</b>
                <span className="block text-xs text-emerald-700">They join free and see this referral straight away</span></span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
