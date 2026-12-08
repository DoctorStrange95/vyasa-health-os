import { useEffect, useState } from 'react';
import { isApiEnabled } from '@/lib/api';
import { onRealtime } from '@/lib/socket';
import { patientFilesApi } from '@/lib/patientFiles';

/** Reports sent by these patients (for schedule / dashboard rows). Live: refreshes when a patient sends more. */
export function usePatientFileCounts(patientIds: (string | null | undefined)[]) {
  const key = [...new Set(patientIds.filter((x): x is string => !!x))].sort().join(',');
  const [counts, setCounts] = useState<Record<string, { count: number; fresh: number }>>({});
  useEffect(() => {
    if (!isApiEnabled() || !key) return;
    let alive = true;
    const load = () => patientFilesApi.counts(key.split(',')).then(r => { if (alive) setCounts(r ?? {}); }).catch(() => {});
    load();
    const off = onRealtime('patient_files', load);
    return () => { alive = false; off(); };
  }, [key]);
  return counts;
}
