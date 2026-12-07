import { useEffect, useState } from 'react';
import { bookingApi, type PortalRecords } from '@/lib/portal';

/** The account's prescriptions, lab results and clinic records (loaded once per page). */
export function useRecords() {
  const [data, setData] = useState<PortalRecords | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    bookingApi.records()
      .then(r => { if (alive) setData(r && Array.isArray(r.visits) ? r : { visits: [], labs: [], clinics: [] }); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load records'); });
    return () => { alive = false; };
  }, []);
  return { data, error };
}

