import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { optionMatches } from '@/lib/searchMatch';

/**
 * A dropdown you can type into: tap to open, type to filter ("heart" finds
 * Cardiology), arrows + Enter to pick, Esc to close. The first entry is the
 * "any" choice (value '').
 */
export function SearchSelect({ value, onChange, options, anyLabel, placeholder = 'Type to search…', ariaLabel, className }: {
  value: string; onChange: (v: string) => void; options: string[];
  /** Label of the empty choice, e.g. "Any doctor". */
  anyLabel: string; placeholder?: string; ariaLabel?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const shown = ['', ...options.filter(o => optionMatches(o, q))];
  const active = Math.min(hi, shown.length - 1);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('touchstart', away);
    input.current?.focus();
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); };
  }, [open]);

  function pick(v: string) { onChange(v); setOpen(false); setQ(''); setHi(0); }
  function keys(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(active + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(active - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(q && shown.length > 1 && active === 0 ? shown[1] : shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  }

  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" className="input w-full flex items-center justify-between gap-2 text-left" aria-haspopup="listbox" aria-expanded={open}
        aria-label={ariaLabel} onClick={() => { setOpen(o => !o); setQ(''); setHi(0); }}>
        <span className={cn('truncate', !value && 'text-slate-700')}>{value || anyLabel}</span>
        <span className="flex items-center gap-1 flex-none">
          {value && (
            <span role="button" tabIndex={-1} aria-label="Clear" className="p-0.5 rounded hover:bg-slate-100 text-slate-400"
              onClick={e => { e.stopPropagation(); pick(''); }}><X className="w-3.5 h-3.5" /></span>
          )}
          <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', open && 'rotate-180')} />
        </span>
      </button>
      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="relative border-b border-slate-100">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input ref={input} className="w-full pl-9 pr-3 py-2.5 text-sm outline-none" placeholder={placeholder} value={q}
              role="combobox" aria-expanded aria-controls={listId} aria-autocomplete="list"
              onChange={e => { setQ(e.target.value); setHi(e.target.value ? 1 : 0); }} onKeyDown={keys} />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {shown.map((o, k) => (
              <li key={o || '__any'} role="option" aria-selected={value === o}
                onMouseDown={e => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(k)}
                className={cn('px-3 py-2 text-sm cursor-pointer flex items-center justify-between gap-2',
                  k === active ? 'bg-teal-50 text-teal-900' : 'text-slate-700', !o && 'text-slate-500')}>
                <span className="truncate">{o || anyLabel}</span>
                {value === o && <Check className="w-4 h-4 text-teal-600 flex-none" />}
              </li>
            ))}
            {shown.length === 1 && q && <li className="px-3 py-2 text-xs text-slate-500">No match for “{q}” — “{anyLabel}” still works.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
