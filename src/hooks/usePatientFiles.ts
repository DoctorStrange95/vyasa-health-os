import { useCallback, useEffect, useState } from 'react';
import { isApiEnabled } from '@/lib/api';
import { onRealtime } from '@/lib/socket';
import { patientFilesApi, type DoctorFile } from '@/lib/patientFiles';

/** Hook: files this patient sent to the clinic (live — new ones appear as they arrive). */
export function usePatientFiles(patientId: string | null | undefined) {
  const [files, setFiles] = useState<DoctorFile[]>([]);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(() => {
    if (!isApiEnabled() || !patientId) return;
    patientFilesApi.forPatient(patientId).then(r => setFiles(Array.isArray(r) ? r : [])).catch(() => {}).finally(() => setLoaded(true));
  }, [patientId]);
  useEffect(() => {
    load();
    return onRealtime<{ patientId?: string }>('patient_files', d => { if (!d?.patientId || d.patientId === patientId) load(); });
  }, [load, patientId]);
  return { files, reload: load, setFiles, loaded };
}
