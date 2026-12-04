import { useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ABD_REGIONS, BACK_AREAS, BODY_JOINTS, CHIPS, FOOT_JOINTS, GENERAL_SIGNS, HAND_JOINTS, JOINT_GROUPS, ORGANS,
  SPINE_LEVELS, SPINE_TESTS, SYSTEM_NORMALS, buildExamSummary, normalGeneralExam, jointCounts, kindOf, labelOf, smallJointId, smallJointShort,
  type ExamData,
} from '@/lib/examModel';

type Brush = 'Write' | 'Tender' | 'Swollen' | 'Both';
type View = 'front' | 'back' | 'organs';

interface Props {
  data: ExamData;
  onChange: (patch: Partial<ExamData>) => void;
}

const BRUSHES: { key: Brush; label: string; swatch?: CSSProperties }[] = [
  { key: 'Write', label: '✎ Write' },
  { key: 'Tender', label: 'Tender', swatch: { background: '#f97316', border: '2px solid #c2410c' } },
  { key: 'Swollen', label: 'Swollen', swatch: { background: '#fff', border: '3px solid #2563eb' } },
  { key: 'Both', label: 'Both', swatch: { background: '#f97316', border: '3px solid #1d4ed8' } },
];
const HINT: Record<Brush, string> = {
  Write: 'Tap any joint, spine level or organ to write what you found. Tap more to write once for all of them.',
  Tender: 'Quick count: each tap marks a joint tender and opens the box to write.',
  Swollen: 'Quick count: each tap marks a joint swollen and opens the box to write.',
  Both: 'Quick count: each tap marks a joint tender and swollen and opens the box to write.',
};

// Spine, SI joints and their findings are one family for multi-select.
const family = (id: string) => (kindOf(id) === 'si' ? 'spine' : kindOf(id));

const HAND_SHAPE = (
  <g fill="#f1f5f9" stroke="#64748b" strokeWidth="1.2">
    <path d="M66 190 L66 168 Q54 160 54 140 L54 108 Q54 92 70 92 L118 92 Q132 92 132 108 L132 150 Q132 164 120 170 L120 190" />
    <rect x="58" y="30" width="16" height="72" rx="8" />
    <rect x="77" y="18" width="16" height="84" rx="8" />
    <rect x="96" y="26" width="16" height="76" rx="8" />
    <rect x="115" y="46" width="15" height="56" rx="7.5" />
    <rect x="32" y="82" width="16" height="60" rx="8" transform="rotate(-30 40 140)" />
  </g>
);
const FOOT_SHAPE = (
  <g fill="#f1f5f9" stroke="#64748b" strokeWidth="1.2">
    <rect x="36" y="64" width="14" height="26" rx="7" />
    <rect x="52" y="56" width="15" height="30" rx="7.5" />
    <rect x="69" y="50" width="16" height="34" rx="8" />
    <rect x="87" y="44" width="17" height="40" rx="8.5" />
    <rect x="106" y="34" width="22" height="48" rx="11" />
    <path d="M36 84 Q26 130 46 176 Q76 186 106 176 Q128 130 128 74 Q100 80 70 82 Q50 84 36 84 Z" />
  </g>
);
const BODY_HALF = 'M100 8 C84 8 74 20 74 36 C74 50 80 60 88 64 C90 66 91 72 90 78 C84 82 70 84 60 88 C52 91 47 98 46 108 C44 122 42 140 40 156 C38 168 36 180 34 192 C31 208 28 222 27 236 C25 246 24 258 27 268 C29 274 34 276 37 272 C40 266 41 254 40 244 C40 238 41 232 42 226 C45 210 48 196 50 184 C52 168 55 140 60 118 C62 130 62 148 64 162 C66 172 65 184 62 196 C60 206 60 220 62 232 C63 260 66 290 70 318 C71 330 71 340 70 350 C69 372 71 392 74 410 C74 418 70 424 70 428 C74 432 86 432 92 428 C93 422 91 416 90 410 C92 390 93 370 92 352 C92 338 93 326 94 312 C96 290 98 268 100 250';

export function BodyExam({ data, onChange }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [view, setView] = useState<View>('front');
  const [brush, setBrush] = useState<Brush>('Write');
  const [sel, setSel] = useState<string[]>([]);
  const [regionsOn, setRegionsOn] = useState(false);

  const f = data.bodyFindings ?? {};
  const notes = data.bodyNotes ?? {};
  const signs = data.bodySigns ?? [];
  const tests = data.spineTests ?? [];
  const general = data.generalExam ?? '';
  const systemic = data.systemicExam ?? '';

  const has = (id: string, c: string) => (f[id] ?? []).includes(c);
  const noteOf = (id: string) => (notes[id] ?? '').trim();
  const marked = (id: string) => (f[id] ?? []).length > 0 || !!noteOf(id);
  const counts = jointCounts(f);
  const summary = buildExamSummary(data);
  const recorded = Array.from(new Set([...Object.keys(f), ...Object.keys(notes)])).filter(marked);
  const filledCount = recorded.length + signs.length + tests.length;

  // ── selection & marking ──
  const selectMany = (id: string) => {
    const same = sel.filter(x => family(x) === family(id));
    setSel(same.includes(id) ? same.filter(x => x !== id) : [...same, id]);
  };
  const quickMarks = brush === 'Both' ? ['Tender', 'Swollen'] : [brush];
  /** Quick modes: mark (or clear) the joints; a single tap also opens them for writing. */
  const paint = (list: string[], openSheet: boolean) => {
    const all = list.every(id => quickMarks.every(m => has(id, m)));
    const next = { ...f };
    list.forEach(id => {
      const cur = next[id] ?? [];
      next[id] = all ? cur.filter(x => !quickMarks.includes(x)) : Array.from(new Set([...cur.filter(x => x !== 'Normal'), ...quickMarks]));
    });
    onChange({ bodyFindings: next });
    if (openSheet) {
      const id = list[0];
      const same = sel.filter(x => family(x) === family(id) && x !== id);
      setSel(all ? same : [...same, id]);
    }
  };
  const tapJoint = (id: string) => (brush === 'Write' ? selectMany(id) : paint([id], true));
  const tapSpine = (id: string) => {
    if (brush === 'Tender' || brush === 'Both') {
      const cur = f[id] ?? [], on = cur.includes('Tender');
      onChange({ bodyFindings: { ...f, [id]: on ? cur.filter(x => x !== 'Tender') : [...cur.filter(x => x !== 'Normal'), 'Tender'] } });
      const same = sel.filter(x => family(x) === 'spine' && x !== id);
      setSel(on ? same : [...same, id]);
      return;
    }
    selectMany(id);
  };
  const openOne = (id: string) => setSel(sel.length === 1 && sel[0] === id ? [] : [id]);
  const tapGroup = (list: string[]) => {
    if (brush === 'Write') {
      const same = list.length === sel.length && list.every(id => sel.includes(id));
      setSel(same ? [] : list);
    } else paint(list, false);
  };
  const groupOn = (list: string[]) => (brush === 'Write'
    ? list.length === sel.length && list.every(id => sel.includes(id))
    : list.every(id => quickMarks.every(m => has(id, m))));

  // ── sheet ──
  const selKind = sel.length ? kindOf(sel[0]) : null;
  const chips = (selKind && CHIPS[selKind]) || [];
  const allHave = (c: string) => sel.length > 0 && sel.every(id => has(id, c));
  const toggleChip = (c: string) => {
    const all = allHave(c), next = { ...f };
    sel.forEach(id => {
      const cur = next[id] ?? [];
      next[id] = all ? cur.filter(x => x !== c) : c === 'Normal' ? ['Normal'] : Array.from(new Set([...cur.filter(x => x !== 'Normal'), c]));
    });
    onChange({ bodyFindings: next });
  };
  const sharedNote = sel.length && sel.every(id => (notes[id] ?? '') === (notes[sel[0]] ?? '')) ? (notes[sel[0]] ?? '') : '';
  const writeNote = (text: string) => {
    const next = { ...notes };
    sel.forEach(id => { next[id] = text; });
    onChange({ bodyNotes: next });
  };
  const multi = sel.length > 1;
  const selTitle = multi ? `${sel.length} ${selKind === 'joint' ? 'joints' : selKind === 'spine' || selKind === 'si' ? 'spine levels' : 'areas'} selected` : sel[0] ? labelOf(sel[0]) : '';
  const selNames = sel.map(labelOf);
  const selSub = multi
    ? (selNames.length > 6 ? `${selNames.slice(0, 6).join(', ')} +${selNames.length - 6} more` : selNames.join(', '))
    : selKind === 'joint' ? 'Tap more joints to add them.' : selKind === 'spine' || selKind === 'si' ? 'Tap more levels to add them.' : '';

  // ── dot styles ──
  const dotStyle = (id: string, size: number): CSSProperties => {
    const t = has(id, 'Tender'), w = has(id, 'Swollen'), any = marked(id);
    const base: CSSProperties = {
      width: size, height: size, borderRadius: '50%', padding: 0, cursor: 'pointer', display: 'flex',
      alignItems: 'center', justifyContent: 'center', lineHeight: 1, fontWeight: 700,
      fontSize: size >= 26 ? 10 : size >= 20 ? 8 : 7.5,
    };
    const look: CSSProperties = t && w ? { background: '#f97316', color: '#fff', border: '3px solid #1d4ed8' }
      : t ? { background: '#f97316', color: '#fff', border: '2px solid #c2410c' }
      : w ? { background: '#fff', color: '#1d4ed8', border: '3px solid #2563eb' }
      : any ? { background: '#cbd5e1', color: '#0f172a', border: '2px solid #475569' }
      : { background: '#fff', color: '#334155', border: '2px solid #64748b' };
    return { ...base, ...look, ...(sel.includes(id) ? { boxShadow: '0 0 0 4px rgba(13,148,136,0.5)' } : {}) };
  };
  const dot = (id: string, x: number, y: number, size: number, text: string) => (
    <button key={id} type="button" onClick={() => tapJoint(id)} aria-pressed={marked(id) || sel.includes(id)}
      aria-label={labelOf(id) + ((f[id] ?? []).length ? ': ' + f[id].join(', ') : '')}
      style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, ...dotStyle(id, size) }}>
      {text}
    </button>
  );
  const pillStyle = (id: string): CSSProperties => (sel.includes(id)
    ? { background: '#0d9488', color: '#fff', border: '1px solid #0d9488' }
    : marked(id) ? { background: '#fff7ed', color: '#9a3412', border: '1px solid #fb923c' }
    : { background: 'rgba(255,255,255,0.94)', color: '#1e293b', border: '1px solid #94a3b8' });
  const vertStyle = (id: string): CSSProperties => (sel.includes(id)
    ? { background: '#ccfbf1', color: '#0f766e', border: '2px solid #0d9488', boxShadow: '0 0 0 3px rgba(13,148,136,0.35)' }
    : has(id, 'Tender') ? { background: '#f97316', color: '#fff', border: '2px solid #c2410c' }
    : marked(id) ? { background: '#cbd5e1', color: '#1e293b', border: '2px solid #475569' }
    : { background: '#f8fafc', color: '#475569', border: '1px solid #94a3b8' });

  const isBack = view === 'back';
  const switchView = (v: View) => { setView(v); setSel([]); };

  const vertebra = (id: string, text: string, w: number, h: number, style?: CSSProperties) => (
    <button key={id} type="button" onClick={() => tapSpine(id)} aria-pressed={marked(id) || sel.includes(id)}
      aria-label={labelOf(id) + ((f[id] ?? []).length ? ': ' + f[id].join(', ') : '')}
      style={{ width: w, height: h, padding: 0, borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer', ...vertStyle(id), ...style }}>
      {text}
    </button>
  );

  // Spine levels joined into ranges for the "marked" list beside the column.
  const spineRuns: { ids: string[]; text: string }[] = [];
  [...SPINE_LEVELS.map(l => l[0]), 'sacrum', 'coccyx'].forEach((id, i, order) => {
    if (!marked(id)) return;
    const text = [(f[id] ?? []).join(', '), noteOf(id)].filter(Boolean).join(' · ');
    const last = spineRuns[spineRuns.length - 1];
    if (last && last.text === text && order.indexOf(last.ids[last.ids.length - 1]) === i - 1 && id.startsWith('sp-')) last.ids.push(id);
    else spineRuns.push({ ids: [id], text });
  });

  const chipCls = (on: boolean) => cn('min-h-[34px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
    on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400');

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
      <button type="button" onClick={() => setCollapsed(c => !c)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-slate-50 hover:bg-slate-100 transition-colors">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-700">Body Diagram &amp; Examination</span>
          {filledCount > 0 && (
            <span className="text-[10px] font-bold bg-teal-500 text-white px-1.5 py-0.5 rounded-full">{filledCount}</span>
          )}
        </div>
        {collapsed ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
      </button>

      {!collapsed && (
        <div className="p-3 sm:p-4 space-y-3">
          {/* Controls */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="grid grid-cols-3 gap-1 bg-slate-100 rounded-xl p-1 flex-1 min-w-[240px] max-w-sm" role="tablist" aria-label="Diagram view">
                {(['front', 'back', 'organs'] as View[]).map(v => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => switchView(v)}
                    className={cn('min-h-[36px] rounded-lg text-[13px] font-semibold transition-all',
                      view === v ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
                    {v === 'front' ? 'Front' : v === 'back' ? 'Back' : 'Organs'}
                  </button>
                ))}
              </div>
              {view !== 'organs' && counts.tjc68 + counts.sjc66 > 0 && (
                <div className="text-right leading-tight">
                  <div className="text-xs text-slate-600">DAS28 <b className="text-[15px] text-orange-700">{counts.tjc}</b> tender · <b className="text-[15px] text-blue-700">{counts.sjc}</b> swollen</div>
                  <div className="text-[11px] text-slate-500">Full count {counts.tjc68}/68 tender · {counts.sjc66}/66 swollen</div>
                </div>
              )}
            </div>
            {view !== 'organs' && (
              <>
                <div className="flex gap-1.5 max-w-md" role="group" aria-label="What a tap does">
                  {BRUSHES.map(b => (
                    <button key={b.key} type="button" aria-pressed={brush === b.key} onClick={() => { setBrush(b.key); setSel([]); }}
                      className={cn('flex-1 min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border',
                        brush === b.key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300')}>
                      {b.swatch && <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={b.swatch} />}
                      {b.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">{HINT[brush]}</p>
              </>
            )}
            {view === 'front' && (
              <div className="flex gap-1.5 overflow-x-auto pb-1 items-center" role="group" aria-label="Mark a group of joints at once">
                <span className="flex-none text-xs font-semibold text-slate-500">Groups:</span>
                {JOINT_GROUPS.map(([l, list]) => (
                  <button key={l} type="button" aria-pressed={groupOn(list)} onClick={() => tapGroup(list)}
                    className={cn(chipCls(groupOn(list)), 'flex-none min-h-[32px] whitespace-nowrap')}>{l}</button>
                ))}
              </div>
            )}
          </div>

          {view !== 'organs' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Figure */}
              <div className="border border-slate-200 rounded-2xl py-2 flex flex-col items-center">
                <div className="flex justify-between w-[250px] text-[10px] font-bold text-slate-500 tracking-wider">
                  <span>{isBack ? "PATIENT'S L" : "PATIENT'S R"}</span><span>{isBack ? "PATIENT'S R" : "PATIENT'S L"}</span>
                </div>
                <div className="relative" style={{ width: 200, height: 440 }}>
                  <svg aria-hidden width="200" height="440" viewBox="0 0 200 440" className="absolute inset-0">
                    <g fill="#f1f5f9" stroke="#64748b" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
                      <path d={BODY_HALF} />
                      <path d={BODY_HALF} transform="translate(200 0) scale(-1 1)" />
                    </g>
                    {isBack ? (
                      <g fill="none" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round">
                        <path d="M100 70 L100 238" strokeWidth="2" strokeDasharray="4 3" />
                        <path d="M66 100 Q74 96 86 98 L90 130 Q76 136 66 126 Z" />
                        <path d="M134 100 Q126 96 114 98 L110 130 Q124 136 134 126 Z" />
                        <path d="M70 250 Q84 262 98 252" /><path d="M130 250 Q116 262 102 252" />
                        <path d="M76 342 Q81 346 86 342" /><path d="M114 342 Q119 346 124 342" />
                      </g>
                    ) : (
                      <g fill="none" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round">
                        <path d="M90 84 Q78 86 64 92" /><path d="M110 84 Q122 86 136 92" />
                        <path d="M70 124 Q84 134 98 128" /><path d="M130 124 Q116 134 102 128" />
                        <path d="M100 96 L100 160" strokeDasharray="2 4" />
                        <circle cx="100" cy="180" r="1.6" fill="#94a3b8" />
                        <path d="M70 230 Q86 244 100 246" /><path d="M130 230 Q114 244 100 246" />
                      </g>
                    )}
                  </svg>
                  {BODY_JOINTS.filter(j => !isBack || j[6]).map(([id, , short, x, y, size]) => (
                    dot(id, isBack ? 200 - x : x, y, size, short)
                  ))}
                  {isBack && BACK_AREAS.map(([id, l, x, y]) => (
                    <button key={id} type="button" onClick={() => openOne(id)}
                      className="absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap"
                      style={{ left: x, top: y, ...pillStyle(id) }}>
                      {l.replace(' zone', '').replace('renal angle', 'renal')}
                    </button>
                  ))}
                </div>
                {!isBack && <span className="text-[11px] text-slate-500 px-3 text-center">Small dots: TMJ, sternoclavicular (SC), acromioclavicular (AC)</span>}
              </div>

              {/* Spine */}
              <div className="border border-slate-200 rounded-2xl p-3 flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] font-semibold text-slate-800">Spine <span className="font-normal text-slate-500">· tap any level</span></span>
                  <span className="text-[11px] text-slate-500">viewed from behind</span>
                </div>
                <div className="flex gap-3 items-start">
                  <div className="flex-none w-[132px] flex flex-col items-center gap-0.5 py-1"
                    style={{ background: 'linear-gradient(90deg, transparent 47%, #e2e8f0 47%, #e2e8f0 53%, transparent 53%)' }}>
                    {SPINE_LEVELS.map(([id, l], i) => (
                      vertebra(id, l, i < 7 ? 56 : i < 19 ? 68 : 84, i < 19 ? 18 : 22, i === 7 || i === 19 ? { marginTop: 6 } : undefined)
                    ))}
                    <div className="flex items-center gap-1 mt-0.5">
                      {vertebra('l-si', 'L SI', 34, 34, { borderRadius: '50%', fontSize: 10 })}
                      {vertebra('sacrum', 'Sacrum', 56, 40, { borderRadius: '6px 6px 28px 28px', fontSize: 10 })}
                      {vertebra('r-si', 'R SI', 34, 34, { borderRadius: '50%', fontSize: 10 })}
                    </div>
                    {vertebra('coccyx', 'Co', 22, 18, { borderRadius: '4px 4px 12px 12px', fontSize: 10 })}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                    {spineRuns.length === 0 && !marked('l-si') && !marked('r-si') && (
                      <p className="text-xs text-slate-500 leading-snug">{brush === 'Write' ? 'Tap one or more levels, then pick findings and write notes.' : 'Each tap marks a level tender and opens the box to write.'}</p>
                    )}
                    {spineRuns.map(r => (
                      <button key={r.ids[0]} type="button" onClick={() => setSel(r.ids)}
                        className="text-left px-2.5 py-2 rounded-lg border border-orange-300 bg-orange-50">
                        <span className="block text-[13px] font-bold text-orange-800">
                          {r.ids.length > 1 ? `${labelOf(r.ids[0])}–${labelOf(r.ids[r.ids.length - 1])}` : labelOf(r.ids[0])}
                        </span>
                        <span className="block text-xs text-orange-900">{r.text}</span>
                        <span className="block text-[11px] font-semibold text-teal-700">✎ Write / edit</span>
                      </button>
                    ))}
                    {(['l-si', 'r-si'] as const).filter(marked).map(id => (
                      <button key={id} type="button" onClick={() => setSel([id])}
                        className="text-left px-2.5 py-2 rounded-lg border border-orange-300 bg-orange-50">
                        <span className="block text-[13px] font-bold text-orange-800">{labelOf(id)}</span>
                        <span className="block text-xs text-orange-900">{[(f[id] ?? []).join(', '), noteOf(id)].filter(Boolean).join(' · ')}</span>
                        <span className="block text-[11px] font-semibold text-teal-700">✎ Write / edit</span>
                      </button>
                    ))}
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-500">Spine tests</span>
                <div className="flex flex-wrap gap-1.5">
                  {SPINE_TESTS.map(t => {
                    const on = tests.includes(t);
                    return (
                      <button key={t} type="button" aria-pressed={on} className={chipCls(on)}
                        onClick={() => onChange({ spineTests: on ? tests.filter(x => x !== t) : [...tests, t] })}>{t}</button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {view === 'front' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="border border-slate-200 rounded-2xl p-3">
                <div className="text-[13px] font-semibold text-slate-800">Hands <span className="font-normal text-slate-500">· MCP 1–5, PIP 1–5, DIP 2–5</span></div>
                <div className="grid grid-cols-2 justify-items-center gap-1.5">
                  {(['r', 'l'] as const).map(sd => (
                    <div key={sd} className="flex flex-col items-center">
                      <div className="relative" style={{ width: 160, height: 190 }}>
                        <svg aria-hidden width="160" height="190" viewBox="0 0 160 190" className="absolute inset-0">
                          {sd === 'r' ? HAND_SHAPE : <g transform="translate(160 0) scale(-1 1)">{HAND_SHAPE}</g>}
                        </svg>
                        {HAND_JOINTS.map(([t, n, x, y]) => (
                          dot(smallJointId(sd, t, n), sd === 'r' ? x : 160 - x, y, 18, smallJointShort(t, n))
                        ))}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">{sd === 'r' ? 'Right hand' : 'Left hand'}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="border border-slate-200 rounded-2xl p-3">
                <div className="text-[13px] font-semibold text-slate-800">Feet <span className="font-normal text-slate-500">· MTP 1–5, toe IP 1–5, tarsus</span></div>
                <div className="grid grid-cols-2 justify-items-center gap-1.5">
                  {(['r', 'l'] as const).map(sd => (
                    <div key={sd} className="flex flex-col items-center">
                      <div className="relative" style={{ width: 150, height: 186 }}>
                        <svg aria-hidden width="150" height="186" viewBox="0 0 150 186" className="absolute inset-0">
                          {sd === 'r' ? FOOT_SHAPE : <g transform="translate(150 0) scale(-1 1)">{FOOT_SHAPE}</g>}
                        </svg>
                        {FOOT_JOINTS.map(([t, n, x, y]) => (
                          dot(smallJointId(sd, t, n), sd === 'r' ? x : 150 - x, y, t === 'tarsus' ? 24 : 16, smallJointShort(t, n))
                        ))}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">{sd === 'r' ? 'Right foot' : 'Left foot'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {view === 'organs' && (
            <div className="border border-slate-200 rounded-2xl p-3 flex flex-col items-center gap-2">
              <div className="self-stretch flex items-center justify-between text-[13px] font-semibold text-slate-800">
                <span>9 abdominal regions</span>
                <button type="button" role="switch" aria-checked={regionsOn} aria-label="Show 9 abdominal regions"
                  onClick={() => { setRegionsOn(r => !r); setSel([]); }}
                  className={cn('relative w-11 h-[26px] rounded-full transition-colors', regionsOn ? 'bg-teal-600' : 'bg-slate-300')}>
                  <span className={cn('absolute top-[3px] w-5 h-5 rounded-full bg-white shadow transition-all', regionsOn ? 'left-[21px]' : 'left-[3px]')} />
                </button>
              </div>
              <div className="relative" style={{ width: 300, height: 340 }}>
                <svg aria-hidden width="300" height="340" viewBox="0 0 300 340" className="absolute inset-0">
                  <path d="M70 8 Q150 -2 230 8 Q256 14 262 40 L268 150 Q272 250 252 332 L48 332 Q28 250 32 150 L38 40 Q44 14 70 8 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.3" />
                  <path d="M146 6 L146 42 M154 6 L154 42 M146 42 Q138 50 128 54 M154 42 Q162 50 172 54" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
                  <path d="M140 46 Q110 34 92 46 Q72 72 70 120 Q70 140 84 146 Q112 150 140 138 Z" fill="#dbeafe" stroke="#60a5fa" strokeWidth="1.2" />
                  <path d="M74 94 Q104 88 136 98 M80 132 Q108 108 138 76" fill="none" stroke="#93c5fd" />
                  <path d="M160 46 Q190 34 208 46 Q228 72 230 120 Q230 140 216 146 Q194 150 182 146 Q172 128 172 112 Q170 90 160 46 Z" fill="#dbeafe" stroke="#60a5fa" strokeWidth="1.2" />
                  <path d="M226 128 Q196 106 168 72" fill="none" stroke="#93c5fd" />
                  <path d="M156 100 C156 78 178 72 186 86" fill="none" stroke="#dc2626" strokeWidth="5" strokeLinecap="round" opacity="0.7" />
                  <path d="M150 96 C168 82 196 88 200 108 C204 130 182 146 162 156 C150 146 138 132 140 116 C141 104 144 99 150 96 Z" fill="#fecaca" stroke="#ef4444" strokeWidth="1.2" />
                  <path d="M70 152 Q110 136 150 146 Q190 136 230 152" fill="none" stroke="#94a3b8" strokeDasharray="4 3" />
                  <path d="M66 158 Q120 146 176 162 Q168 180 140 192 Q100 206 74 198 Q60 182 66 158 Z" fill="#fed7aa" stroke="#f97316" strokeWidth="1.2" />
                  <path d="M120 152 Q124 172 118 194" fill="none" stroke="#fdba74" />
                  <ellipse cx="122" cy="198" rx="7" ry="10" fill="#bbf7d0" stroke="#22c55e" />
                  <path d="M172 162 Q206 150 224 170 Q232 198 210 216 Q190 226 172 216 Q164 208 178 202 Q194 198 196 186 Q186 178 172 178 Z" fill="#fde68a" stroke="#f59e0b" strokeWidth="1.2" />
                  <ellipse cx="242" cy="172" rx="10" ry="22" transform="rotate(20 242 172)" fill="#e9d5ff" stroke="#a855f7" />
                  <path d="M134 210 Q172 200 214 214 Q190 224 150 222 Z" fill="#fef3c7" stroke="#d97706" strokeDasharray="3 2" />
                  <ellipse cx="98" cy="222" rx="11" ry="21" fill="none" stroke="#a16207" strokeDasharray="3 3" />
                  <ellipse cx="204" cy="222" rx="11" ry="21" fill="none" stroke="#a16207" strokeDasharray="3 3" />
                  <path d="M96 300 L94 242 Q96 228 110 228 L192 228 Q206 228 206 242 L206 290 Q206 306 186 306 L170 306" fill="none" stroke="#f472b6" strokeWidth="9" strokeLinecap="round" opacity="0.5" />
                  <path d="M118 244 Q150 234 186 246 Q194 272 170 288 Q140 296 122 282 Q110 264 118 244 Z" fill="#fce7f3" stroke="#f472b6" />
                  <path d="M126 256 Q140 248 152 258 Q164 268 178 258 M130 272 Q146 262 160 274" fill="none" stroke="#f9a8d4" />
                  <path d="M94 302 Q90 312 96 318" fill="none" stroke="#ec4899" strokeWidth="4" strokeLinecap="round" />
                  <ellipse cx="150" cy="318" rx="20" ry="11" fill="#ccfbf1" stroke="#14b8a6" />
                </svg>
                {!regionsOn && ORGANS.map(([id, l, x, y]) => (
                  <button key={id} type="button" onClick={() => openOne(id)}
                    className="absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap"
                    style={{ left: x, top: y, ...pillStyle(id) }}>{l}</button>
                ))}
                {regionsOn && (
                  <div className="absolute grid grid-cols-3 gap-0.5" style={{ left: 60, top: 156, width: 180, height: 170 }}>
                    {ABD_REGIONS.map(([id, short]) => {
                      const rid = `abd-${id}`;
                      return (
                        <button key={id} type="button" onClick={() => openOne(rid)}
                          className="text-[10px] font-semibold leading-tight p-0.5 rounded-md"
                          style={sel.includes(rid) ? { background: 'rgba(13,148,136,0.85)', color: '#fff', border: '1px solid #0f766e' }
                            : marked(rid) ? { background: 'rgba(251,146,60,0.55)', color: '#7c2d12', border: '1px solid #ea580c' }
                            : { background: 'rgba(255,255,255,0.75)', color: '#334155', border: '1px dashed #64748b' }}>
                          {short}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">Dashed outlines lie behind (kidneys, pancreas). Patient's right is on your left.</p>
            </div>
          )}

          {/* General examination: signs + one-tap normal + free text */}
          <div className="border border-slate-200 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-slate-800">General examination</span>
              <button type="button" onClick={() => {
                const line = normalGeneralExam(signs);
                onChange({ generalExam: general.includes(line) ? general.replace(line, '').trim() : [general.trim(), line].filter(Boolean).join('\n') });
              }}
                className={chipCls(general.includes(normalGeneralExam(signs)))}>✓ All normal</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GENERAL_SIGNS.map(c => {
                const on = signs.includes(c);
                return (
                  <button key={c} type="button" aria-pressed={on} className={chipCls(on)}
                    onClick={() => onChange({ bodySigns: on ? signs.filter(s => s !== c) : [...signs, c] })}>{c}</button>
                );
              })}
            </div>
            <textarea value={general} onChange={e => onChange({ generalExam: e.target.value })} rows={2}
              aria-label="General examination"
              placeholder="Tap ✓ All normal, or write: built, nourishment, hydration, JVP, thyroid…"
              className="input resize-y text-sm w-full" />
          </div>

          {/* Systemic examination: one-tap normals + free text */}
          <div className="border border-slate-200 rounded-2xl p-3 space-y-2">
            <span className="text-[13px] font-semibold text-slate-800">Systemic examination <span className="font-normal text-slate-500">· CVS / RS / P/A / CNS</span></span>
            <div className="flex flex-wrap gap-1.5">
              {SYSTEM_NORMALS.map(([l, line]) => {
                const on = systemic.includes(line);
                return (
                  <button key={l} type="button" aria-pressed={on} className={chipCls(on)}
                    onClick={() => onChange({
                      systemicExam: on
                        ? systemic.split('\n').filter(x => x.trim() !== line).join('\n')
                        : [systemic.trim(), line].filter(Boolean).join('\n'),
                    })}>
                    ✓ {l}
                  </button>
                );
              })}
            </div>
            <textarea value={systemic} onChange={e => onChange({ systemicExam: e.target.value })} rows={3}
              aria-label="Systemic examination"
              placeholder="Tap the normals above, or write what you found, e.g. RS: bilateral basal crepitations"
              className="input resize-y text-sm w-full" />
          </div>

          {/* What will print */}
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-teal-800">Examination summary <span className="font-normal text-teal-700">· prints on the prescription</span></span>
              {filledCount > 0 && (
                <button type="button" className="text-xs font-semibold text-red-700 px-1"
                  onClick={() => { if (window.confirm('Clear everything marked on the body diagram?')) { onChange({ bodyFindings: {}, bodyNotes: {}, bodySigns: [], spineTests: [] }); setSel([]); } }}>
                  Clear all
                </button>
              )}
            </div>
            {summary.length ? (
              <div className="space-y-1">
                {summary.map((l, i) => <p key={i} className="text-[13px] leading-relaxed text-teal-950">{l}</p>)}
              </div>
            ) : (
              <p className="text-[13px] text-teal-900">Nothing recorded yet. Findings you mark are written here automatically.</p>
            )}
            {recorded.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-teal-800">Tap to write more about any finding</span>
                <div className="flex flex-wrap gap-1.5">
                  {recorded.map(id => (
                    <button key={id} type="button" onClick={() => setSel([id])}
                      className="min-h-[30px] px-2.5 rounded-full border border-teal-300 bg-white text-teal-700 text-xs font-semibold">
                      ✎ {labelOf(id)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {/* Room so the sheet never hides the last finding. */}
          {sel.length > 0 && <div aria-hidden style={{ height: 300 }} />}
        </div>
      )}

      {/* Writing panel. Portalled so no transformed ancestor can trap its fixed position. */}
      {sel.length > 0 && createPortal(
        <div role="dialog" aria-label={selTitle}
          className="fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-xl bg-white rounded-t-2xl border border-slate-200 p-4 pt-2 flex flex-col gap-2.5 max-h-[60vh] overflow-y-auto"
          style={{ boxShadow: '0 -10px 30px rgba(15,23,42,0.18)', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <div aria-hidden className="w-10 h-1 rounded bg-slate-300 self-center" />
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-base font-bold text-slate-900">{selTitle}</div>
              {selSub && <div className="text-xs text-slate-500">{selSub}</div>}
            </div>
            <button type="button" onClick={() => setSel([])}
              className="flex-none min-h-[36px] px-4 rounded-lg bg-teal-600 text-white text-[13px] font-bold">Done</button>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
            {multi ? `Write findings (saved for all ${sel.length})` : 'Write findings'}
            <textarea rows={3} autoFocus={brush === 'Write'} value={sharedNote} onChange={e => writeNote(e.target.value)}
              placeholder={selKind === 'joint' ? 'e.g. moderate effusion, painful ROM, Bouchard node'
                : selKind === 'spine' || selKind === 'si' ? 'e.g. tender over spinous process, painful flexion, radiates to L leg'
                : 'Type what you found…'}
              className="input text-[15px] font-normal leading-snug resize-y border-2 border-teal-600" />
          </label>
          {chips.length > 0 && (
            <>
              <span className="text-xs font-semibold text-slate-600">Quick picks</span>
              <div className="flex flex-wrap gap-2">
                {chips.map(c => (
                  <button key={c} type="button" aria-pressed={allHave(c)} onClick={() => toggleChip(c)}
                    className={cn('min-h-[38px] px-3 rounded-lg text-[13px] font-semibold border',
                      allHave(c) ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-300')}>
                    {c}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
