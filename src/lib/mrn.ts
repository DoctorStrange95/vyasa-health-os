// MRNs are issued by the server (one running number per clinic/organisation,
// e.g. MRN-0042) the moment a new patient is saved. Until then the device
// holds a temporary placeholder, which is never shown as if it were real.

export const tempMrn = () => `TMP-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
export const isTempMrn = (mrn?: string | null) => !mrn || mrn.startsWith('TMP-');
/** The MRN to show a person: the real one, or a note that it is on its way. */
export const showMrn = (mrn?: string | null) => (isTempMrn(mrn) ? 'MRN pending' : mrn!);
