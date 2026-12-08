import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPECIALTY_GROUPS } from '@/lib/specialties';
import { optionMatches } from '@/lib/searchMatch';

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Specialty picker for sign-up. Pick from the list, or just type your own.
 * Whatever is in the box is the value, so a specialty that isn't listed still saves.
 */
export function SpecialtyCombobox({ value, onChange, error, inputClassName, inputStyle }: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  inputClassName?: string;
  inputStyle?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // filter only once they start typing
  const [active, setActive] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const q = typed ? value : '';
  const groups = useMemo(() => SPECIALTY_GROUPS
    .map(g => ({ label: g.label, options: g.options.filter(o => optionMatches(o, q)) }))
    .filter(g => g.options.length), [q]);
  const flat = useMemo(() => groups.flatMap(g => g.options), [groups]);
  const exact = SPECIALTY_GROUPS.some(g => g.options.some(o => norm(o) === norm(value)));
  const custom = typed && value.trim() && !exact ? value.trim() : '';

  const pick = (s: string) => { onChange(s); setOpen(false); setTyped(false); setActive(-1); };

  useEffect(() => {
    if (active < 0 || !listRef.current) return;
    listRef.current.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(i => Math.min(i + 1, flat.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, -1)); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); if (active >= 0 && flat[active]) pick(flat[active]); else pick(value.trim()); }
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Tab') setOpen(false);
  };

  const starts = groups.map((_, gi) => groups.slice(0, gi).reduce((n, g) => n + g.options.length, 0));
  return (
    <div ref={ref}>
      <div style={{ position: 'relative' }}>
      <input
        type="text"
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        className={cn(inputClassName, error && 'border-red-400')}
        style={inputStyle}
        value={value}
        placeholder="Search or type your specialty"
        onFocus={() => { setOpen(true); setTyped(false); setActive(-1); }}
        onChange={e => { onChange(e.target.value); setTyped(true); setOpen(true); setActive(-1); }}
        onBlur={() => { if (value !== value.trim()) onChange(value.trim()); }}
        onKeyDown={onKey}
      />
      {open && (
        <div ref={listRef} role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-[200] bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto py-1 text-left">
          {custom && (
            <button type="button" onMouseDown={e => { e.preventDefault(); pick(custom); }}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm text-teal-800 hover:bg-teal-50 border-b border-slate-100">
              <Plus className="w-4 h-4 flex-none" />
              <span className="truncate">Use “<b>{custom}</b>”</span>
            </button>
          )}
          {groups.map((g, gi) => (
            <div key={g.label}>
              <div className="px-3.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{g.label}</div>
              {g.options.map((o, oi) => {
                const idx = starts[gi] + oi;
                const selected = norm(o) === norm(value);
                return (
                  <div key={o} data-i={idx} role="option" aria-selected={selected}
                    onMouseDown={e => { e.preventDefault(); pick(o); }}
                    onMouseEnter={() => setActive(idx)}
                    className={cn('flex items-center gap-2 px-3.5 py-2 text-[13px] cursor-pointer text-slate-800',
                      idx === active ? 'bg-teal-50' : selected ? 'bg-teal-50/60' : '')}>
                    <span className="flex-1">{o}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-teal-600" />}
                  </div>
                );
              })}
            </div>
          ))}
          {!custom && flat.length === 0 && (
            <div className="px-3.5 py-3 text-[13px] text-slate-400">Type your specialty</div>
          )}
        </div>
      )}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Not in the list? Just type it.</p>
    </div>
  );
}
