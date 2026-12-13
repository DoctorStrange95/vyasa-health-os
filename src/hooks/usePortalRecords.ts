import { useCallback, useEffect, useState } from 'react';
import { bookingApi, type PortalRecords } from '@/lib/portal';

/** The account's prescriptions, lab results and clinic records (loaded once per page; reload after adding a hospital record). */
export function useRecords() {
  const [data, setData] = useState<PortalRecords | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    bookingApi.records()
      .then(r => { if (alive) setData(r && Array.isArray(r.visits) ? r : { visits: [], labs: [], clinics: [] }); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load records'); });
    return () => { alive = false; };
  }, [n]);
  const reload = useCallback(() => setN(x => x + 1), []);
  return { data, error, reload };
}
