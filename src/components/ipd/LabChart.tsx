import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { LabOrder } from '@/types';
import { flagOf, panelParts, soleParam, supersededOrders } from '@/lib/labs';

const COMMON = ['CBC', 'KFT', 'LFT', 'Electrolytes', 'Hb', 'TLC', 'Platelets', 'RBS', 'Urea', 'Creatinine', 'Na', 'K', 'CRP', 'SGPT', 'Bilirubin'];
// Doctors and nurses type bedside values. The lab works in its own work list;
// its results arrive here when it approves them, and only the lab corrects them.
const EDITORS = ['doctor', 'clinic_admin', 'nurse'];
/** A cell the ward may not type into: the lab approved it, or the sample is in the lab. */
const lockedLab = (l?: LabOrder) => !!l && (!!l.releasedAt || l.status === 'collected' || l.status === 'processing');
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (l: LabOrder) => iso(new Date(l.resultTime || l.orderedAt));
const uid = () => `lab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

interface Row { key: string; test: string; param?: string; unit?: string; ref?: string }

/**
 * Lab values over the stay: tests as rows, days as columns. A doctor or nurse
 * types today's bedside value in the test's row; each cell is a real lab result
 * (an ordered test is completed by filling its cell). Values the lab approved
 * show here read-only.
 */
export function LabChart({ patientId }: { patientId: string }) {
  const role = useAuthStore(s => s.user?.role);
  const name = useAuthStore(s => s.user?.name ?? '');
  const { labOrders, saveLabResult, showToast } = useAppStore();
  // An order whose result came as a record of its own is done: not shown as still "ordered".
  const labs = useMemo(() => {
    const all = labOrders[patientId] ?? [];
    const done = supersededOrders(all);
    return done.size ? all.filter(l => !done.has(l.id)) : all;
  }, [labOrders, patientId]);
  const canEdit = EDITORS.includes(role ?? '');
  const today = iso(new Date());
  const [extra, setExtra] = useState<string[]>([]);
  const [newTest, setNewTest] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});

  const [allDays, setAllDays] = useState(false);
  const everyDate = useMemo(() => [...new Set([...labs.map(dayOf), today])].sort(), [labs, today]);
  // The last 10 days by default; every earlier date one tap away.
  const dates = allDays ? everyDate : everyDate.slice(-10);
  const rows = useMemo(() => {
    const out = new Map<string, Row>();
    const addParts = (test: string, parts: { name: string; unit?: string; ref?: string }[]) =>
      parts.forEach(p => { const key = `${test}›${p.name}`.toLowerCase(); if (!out.has(key)) out.set(key, { key, test, param: p.name, unit: p.unit, ref: p.ref }); });
    for (const l of [...labs].sort((a, b) => a.orderedAt.localeCompare(b.orderedAt))) {
      // A panel (CBC, LFT, KFT…) is its values, one row each — never one box for the whole test.
      // A one-value test sent as its single value (HbA1c → HbA1c 7.1 %) stays in the test's own row.
      const sole = soleParam(l);
      const parts = sole ? null : l.params?.length ? l.params : panelParts(l.testName);
      if (parts?.length) addParts(l.testName, parts);
      // An older single value typed for a panel stays visible in its own row.
      const k = l.testName.toLowerCase();
      if ((!l.params?.length || sole) && (!parts?.length || l.result?.trim())) out.set(k, { key: k, test: l.testName, unit: sole?.unit || l.unit || out.get(k)?.unit, ref: sole?.ref || l.refRange || out.get(k)?.ref });
    }
    for (const t of extra) {
      const parts = panelParts(t);
      if (parts?.length) addParts(t, parts);
      else if (!out.has(t.toLowerCase())) out.set(t.toLowerCase(), { key: t.toLowerCase(), test: t });
    }
    return [...out.values()];
  }, [labs, extra]);

  /** The lab order behind a cell: a result that day, else an order waiting for its value. */
  function cellLab(r: Row, d: string): LabOrder | undefined {
    const same = labs.filter(l => l.testName.toLowerCase() === r.test.toLowerCase() && dayOf(l) === d
      && (r.param ? (l.params?.length ? l.params.some(p => p.name === r.param) : !!panelParts(l.testName)?.some(p => p.name === r.param)) : !l.params?.length || !!soleParam(l)));
    return same.find(l => l.status === 'resulted' || l.status === 'critical') ?? same[0];
  }
  function cellValue(r: Row, d: string): string {
    const l = cellLab(r, d);
    if (!l) return '';
    return r.param ? l.params?.find(p => p.name === r.param)?.value ?? '' : soleParam(l)?.value ?? l.result ?? '';
  }

  function commit(r: Row, d: string, value: string) {
    const v = value.trim();
    const k = `${r.key}|${d}`;
    setDraft(x => { const n = { ...x }; delete n[k]; return n; });
    if (v === cellValue(r, d)) return;
    const when = d === today ? new Date().toISOString() : `${d}T09:00:00`;
    const existing = cellLab(r, d);
    if (lockedLab(existing)) return;
    if (r.param) {
      // One value of a panel: the order keeps all its values (empty ones too) and a readable summary.
      const base = existing?.params?.length ? existing.params : panelParts(r.test) ?? [];
      const params = base.some(p => p.name === r.param)
        ? base.map(p => (p.name === r.param ? { ...p, value: v } : p))
        : [...base, { name: r.param, value: v, unit: r.unit ?? '', ref: r.ref ?? '' }];
      const result = params.filter(p => p.value?.trim()).map(p => `${p.name} ${p.value}${p.unit ? ` ${p.unit}` : ''}`).join('; ');
      if (existing) saveLabResult(existing, { params, result, status: 'resulted', resultTime: existing.resultTime ?? when });
      else if (v) saveLabResult({ id: uid(), patientId, testName: r.test, panel: 'Ward chart', orderedBy: name, orderedAt: when, status: 'ordered', urgency: 'routine' }, { params, result, status: 'resulted', resultTime: when });
      else return;
    } else if (existing && soleParam(existing)) {
      // The test's one value, kept where it came: in its value list, and the summary beside it.
      const params = (existing.params ?? []).map(p => ({ ...p, value: v }));
      const p = params[0];
      saveLabResult(existing, { params, result: v ? `${p.name} ${v}${p.unit ? ` ${p.unit}` : ''}` : '', status: 'resulted', resultTime: existing.resultTime ?? when });
    } else if (existing) {
      saveLabResult(existing, { result: v, status: 'resulted', resultTime: existing.resultTime ?? when });
    } else if (v) {
      const lab: LabOrder = { id: uid(), patientId, testName: r.test, panel: 'Ward chart', orderedBy: name, orderedAt: when, status: 'ordered', urgency: 'routine', unit: r.unit, refRange: r.ref };
      saveLabResult(lab, { result: v, unit: r.unit, refRange: r.ref, status: 'resulted', resultTime: when });
    } else return;
    showToast(`${r.param ?? r.test}: ${v || 'cleared'}`, 'success');
  }

  function addRow(t: string) {
    const n = t.trim();
    if (!n) return;
    setExtra(x => (x.some(y => y.toLowerCase() === n.toLowerCase()) ? x : [...x, n]));
    setNewTest('');
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-bold text-slate-900">Lab chart</h2>
        <p className="text-xs text-slate-500">Values by day; high / low against the reference range are in red. {canEdit ? 'Type a bedside value in the test’s row — it saves when you leave the box. Lab results arrive when the lab approves them.' : 'Doctors and nurses enter bedside values; lab results arrive when the lab approves them.'}</p>
      </div>
      {everyDate.length > 10 && (
        <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setAllDays(a => !a)}>
          {allDays ? 'Show the last 10 days only' : `Show all ${everyDate.length} dates`}
        </button>
      )}
      <div className="rounded-xl border border-slate-200 overflow-x-auto">
        <table className="text-sm min-w-full">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="text-left px-3 py-2 sticky left-0 bg-slate-50 min-w-[150px]">Test</th>
              {dates.map(d => <th key={d} className={cn('px-2 py-2 text-center whitespace-nowrap', d === today && 'text-teal-700')}>{d === today ? 'Today' : new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</th>)}
              <th className="text-left px-2 py-2">Ref.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && <tr><td colSpan={dates.length + 2} className="px-3 py-5 text-center text-slate-500">No tests yet.{canEdit ? ' Add one below.' : ''}</td></tr>}
            {rows.map(r => (
              <tr key={r.key}>
                <td className="px-3 py-1.5 sticky left-0 bg-white"><div className="font-semibold text-slate-800">{r.param ?? r.test}{r.unit ? <span className="font-normal text-[11px] text-slate-500"> ({r.unit})</span> : null}</div>{r.param && <div className="text-[10px] text-slate-500">{r.test}</div>}</td>
                {dates.map(d => {
                  const k = `${r.key}|${d}`;
                  const lab = cellLab(r, d);
                  const val = draft[k] ?? cellValue(r, d);
                  const waiting = lab && (lab.status === 'ordered' || lab.status === 'collected' || lab.status === 'processing');
                  const inLab = lab && (lab.status === 'collected' || lab.status === 'processing');
                  const flag = flagOf(val, r.ref);
                  return (
                    <td key={d} className={cn('px-1 py-1 text-center', d === today && 'bg-teal-50/40')}>
                      {canEdit && !lockedLab(lab)
                        ? <input className={cn('input !py-1 !px-1.5 text-sm text-center w-20', (lab?.critical || flag) && 'text-red-700 font-bold', flag && '!border-red-300 bg-red-50', waiting && '!border-amber-300')}
                            title={flag === 'H' ? 'High' : flag === 'L' ? 'Low' : undefined} value={val} placeholder={waiting ? 'ordered' : ''}
                            onChange={e => setDraft(x => ({ ...x, [k]: e.target.value }))} onBlur={e => commit(r, d, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            aria-label={`${r.param ?? r.test} on ${d}`} />
                        : <span className={cn((lab?.critical || flag) && 'text-red-700 font-bold', waiting && 'text-amber-700 text-xs')}>{val || (inLab ? 'in lab' : waiting ? 'ordered' : '—')}{val && flag ? <span className="ml-0.5 text-[10px]">{flag === 'H' ? '↑' : '↓'}</span> : null}</span>}
                    </td>
                  );
                })}
                <td className="px-2 text-xs text-slate-500 whitespace-nowrap">{r.ref ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input className="input !py-1.5 text-sm !w-44" placeholder="Add a test row" value={newTest} onChange={e => setNewTest(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addRow(newTest); }} aria-label="New test" />
          <button type="button" className="btn-secondary btn-sm" onClick={() => addRow(newTest)}><Plus className="w-3.5 h-3.5" /> Add</button>
          {COMMON.filter(t => !rows.some(r => r.test.toLowerCase() === t.toLowerCase())).map(t => (
            <button key={t} type="button" className="text-[11px] font-semibold rounded-full border border-slate-200 px-2 py-0.5 text-slate-600 hover:border-teal-300" onClick={() => addRow(t)}>+ {t}</button>
          ))}
        </div>
      )}
    </div>
  );
}
