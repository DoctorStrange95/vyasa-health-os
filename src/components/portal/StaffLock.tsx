import { Lock } from 'lucide-react';

/** Shown to clinic staff where only the clinic owner or manager can make changes. */
export function StaffLock({ what = 'make changes here' }: { what?: string }) {
  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-sm text-indigo-900 flex items-start gap-2">
      <Lock className="w-4 h-4 mt-0.5 flex-none" />
      <span>View only — the clinic owner or manager can {what}. Ask them if something needs changing.</span>
    </div>
  );
}
