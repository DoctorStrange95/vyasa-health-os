import { useState, useCallback, useEffect } from 'react';

// Default order of consult sections
export const DEFAULT_SECTION_ORDER = [
  's-prev',
  's-vitals',
  's-cc',
  's-hopi',
  's-past',
  's-exam',
  's-inv',
  's-dx',
  's-rx',
  's-vax',
  's-proc',
  's-attach',
  's-advice',
] as const;

export type SectionId = typeof DEFAULT_SECTION_ORDER[number];

// A ward round reads in the order it is taken: how the patient has been, today's
// findings, diagnosis, medicines, tests, then the orders for the nurses.
export const IPD_SECTION_ORDER: SectionId[] = [
  's-prev', 's-vitals', 's-cc', 's-hopi', 's-exam', 's-dx', 's-rx', 's-inv', 's-advice', 's-vax', 's-proc', 's-attach', 's-past',
];

type Mode = 'opd' | 'ipd';
const STORAGE_KEY: Record<Mode, string> = { opd: 'vyasa_consult_section_order', ipd: 'vyasa_round_section_order' };
const DEFAULTS: Record<Mode, readonly SectionId[]> = { opd: DEFAULT_SECTION_ORDER, ipd: IPD_SECTION_ORDER };

function loadOrder(mode: Mode): SectionId[] {
  const def = DEFAULTS[mode];
  try {
    const raw = localStorage.getItem(STORAGE_KEY[mode]);
    if (!raw) return [...def];
    const parsed = JSON.parse(raw) as string[];
    // Merge: keep stored order but add any new sections at end
    const stored = parsed.filter(id => def.includes(id as SectionId)) as SectionId[];
    const missing = def.filter(id => !stored.includes(id));
    return [...stored, ...missing];
  } catch {
    return [...def];
  }
}

function saveOrder(mode: Mode, order: SectionId[]) {
  try { localStorage.setItem(STORAGE_KEY[mode], JSON.stringify(order)); } catch {}
}

/** The doctor's own order of the consultation sections; ward rounds keep theirs separately. */
export function useConsultSectionOrder(mode: Mode = 'opd') {
  const [order, setOrderState] = useState<SectionId[]>(() => loadOrder(mode));
  useEffect(() => { setOrderState(loadOrder(mode)); }, [mode]);

  const reorder = useCallback((newOrder: SectionId[]) => {
    setOrderState(newOrder);
    saveOrder(mode, newOrder);
  }, [mode]);

  const reset = useCallback(() => {
    const def = [...DEFAULTS[mode]];
    setOrderState(def);
    saveOrder(mode, def);
  }, [mode]);

  return { order, reorder, reset };
}
