/**
 * meet.jit.si only starts a meeting once a host signs in. The doctor joins
 * first and taps "Log-in" (Google / GitHub / Facebook) once; the patient
 * waits in the lobby until then.
 */
export function JitsiHostHint({ link, className = '' }: { link?: string | null; className?: string }) {
  if (!link || !link.includes('meet.jit.si')) return null;
  return (
    <p className={`text-[11px] text-slate-500 ${className}`}>
      Free Jitsi room: join a few minutes early and tap <b>Log-in</b> (Google) once — the call starts when you, the host, arrive; the patient waits until then.
    </p>
  );
}
