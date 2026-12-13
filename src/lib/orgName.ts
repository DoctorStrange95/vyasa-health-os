/** A doctor's sign-up name that is really a hospital, clinic, lab or pharmacy name. */
export const looksLikeOrgName = (name: string) =>
  /\b(hospitals?|clinics?|nursing\s*home|medical\s*(cent(er|re)|college|store)|health\s*care|healthcare|diagnostics?|polyclinic|pharmacy|chemists?|labs?|laboratory|pvt\.?|private\s+limited|ltd\.?|trust|foundation)\b/i.test(name);

export const ORG_NAME_HINT = "This looks like a hospital or clinic name. Enter the doctor's own name, as on the registration certificate.";
