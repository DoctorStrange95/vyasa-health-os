import { useState } from 'react';
import { ChevronDown, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { usePadStore, DEFAULT_HEADINGS, DEFAULT_NOTE_LINES, type HeadingKey } from '@/store/usePadStore';
import { cn } from '@/lib/utils';

const HEADING_ORDER: HeadingKey[] = ['cc', 'dx', 'rx', 'inv', 'advice', 'followup', 'exam', 'vaccines', 'procedures', 'note'];

/**
 * The wording printed on the prescription that the doctor can change:
 * the "Note:" lines at the bottom and every section heading.
 */
export function PadWordingEditor() {
  const { settings: S, setSettings } = usePadStore();
  const [headingsOpen, setHeadingsOpen] = useState(false);
  const lines = S.noteLines ?? DEFAULT_NOTE_LINES;
  const setLines = (next: string[]) => setSettings({ noteLines: next });
  const custom = Object.values(S.headings ?? {}).filter(v => v?.trim()).length;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="label mb-0">Notes at the bottom of the prescription</label>
          {JSON.stringify(lines) !== JSON.stringify(DEFAULT_NOTE_LINES) && (
            <button type="button" onClick={() => setSettings({ noteLines: [...DEFAULT_NOTE_LINES] })}
              className="text-xs font-semibold text-slate-500 hover:text-slate-700 inline-flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Default notes
            </button>
          )}
        </div>
        {lines.length === 0 && (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">No notes — the "Note:" section is left off the prescription.</p>
        )}
        {lines.map((l, i) => (
          <div key={i}>
          <div className="flex items-start gap-2">
            <span className="text-xs text-slate-400 w-4 pt-2.5 text-right">{i + 1}.</span>
            <textarea rows={2} value={l} maxLength={300} aria-label={`Note ${i + 1}`}
              onChange={e => setLines(lines.map((x, j) => (j === i ? e.target.value : x)))}
              className="input text-sm resize-y flex-1" />
            <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={`Remove note ${i + 1}`}
              className="p-2 rounded-lg text-red-500 hover:bg-red-50 mt-0.5"><Trash2 className="w-4 h-4" /></button>
          </div>
          {l.trim() === DEFAULT_NOTE_LINES[1] && (
            <p className="text-[11px] text-slate-500 ml-6 mt-0.5">Printed only on phone and video consults.</p>
          )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {lines.length < 10 && (
            <button type="button" onClick={() => setLines([...lines, ''])} className="btn-secondary btn-sm"><Plus className="w-3.5 h-3.5" /> Add a note</button>
          )}
          {lines.length > 0 && (
            <button type="button" onClick={() => setLines([])} className="btn-ghost btn-sm text-red-600">Remove all notes</button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <button type="button" onClick={() => setHeadingsOpen(o => !o)} aria-expanded={headingsOpen}
          className="w-full flex items-center justify-between gap-2 text-left">
          <span className="label mb-0">Section headings{custom ? ` · ${custom} renamed` : ''}</span>
          <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', headingsOpen && 'rotate-180')} />
        </button>
        {headingsOpen && (
          <>
            <p className="text-xs text-slate-500">Rename any heading, e.g. "Medication Advised" → "Rx". Leave blank for the default.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {HEADING_ORDER.map(k => (
                <div key={k}>
                  <label className="text-[11px] font-semibold text-slate-500">{DEFAULT_HEADINGS[k]}</label>
                  <input className="input text-sm" maxLength={60} placeholder={DEFAULT_HEADINGS[k]}
                    value={S.headings?.[k] ?? ''}
                    onChange={e => setSettings({ headings: { ...(S.headings ?? {}), [k]: e.target.value } })} />
                </div>
              ))}
            </div>
            {custom > 0 && (
              <button type="button" onClick={() => setSettings({ headings: {} })}
                className="text-xs font-semibold text-slate-500 hover:text-slate-700 inline-flex items-center gap-1">
                <RotateCcw className="w-3 h-3" /> Default headings
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
