// MRNs are issued by the server (one running number per clinic/organisation,
// e.g. MRN-0042) the moment a new patient is saved. Until then the device
// holds a temporary placeholder, which is never shown as if it were real.

export const tempMrn = () => `TMP-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
export const isTempMrn = (mrn?: string | null) => !mrn || mrn.startsWith('TMP-');
/** The MRN to show a person: the real one, or a note that it is on its way. */
export const showMrn = (mrn?: string | null) => (isTempMrn(mrn) ? 'MRN pending' : mrn!);
/** Search match for an MRN as people type it: "MRN-0042", "mrn 42", "MRN0042", "42". */
export const mrnMatches = (mrn: string | null | undefined, query: string) => {
  const m = (mrn ?? '').toLowerCase(), q = query.trim().toLowerCase();
  if (!q) return false;
  if (m.includes(q)) return true;
  const n = /^mrn[\s\-:#]*0*(\d+)$/.exec(q)?.[1];
  return !!n && m.replace(/\D/g, '').replace(/^0+/, '') === n;
};
