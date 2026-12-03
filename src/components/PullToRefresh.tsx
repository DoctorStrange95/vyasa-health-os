import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useSyncNow } from '@/lib/useSyncNow';
import { cn } from '@/lib/utils';

const THRESHOLD = 64;   // drag distance that arms a refresh
const MAX_PULL  = 96;   // how far the sheet can follow the finger
const RESISTANCE = 0.5; // drag feels weighted rather than 1:1

/**
 * Drag down at the top of the page to sync, the way a feed refreshes.
 * Wraps the scrolling <main>, because the gesture has to know the scroll
 * position to avoid hijacking an ordinary upward scroll.
 */
export function PullToRefresh({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLElement | null>(null);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);
  const [pull, setPull] = useState(0);
  const { syncing, sync } = useSyncNow();
  const syncingRef = useRef(false);
  syncingRef.current = syncing;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const setBoth = (v: number) => { pullRef.current = v; setPull(v); };

    const onStart = (e: TouchEvent) => {
      // Only a drag that begins at the very top is a refresh; anything else
      // is a normal scroll and must be left alone.
      startY.current = el.scrollTop <= 0 && !syncingRef.current ? e.touches[0].clientY : null;
    };

    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const delta = e.touches[0].clientY - startY.current;
      if (delta <= 0 || el.scrollTop > 0) { startY.current = null; setBoth(0); return; }
      // Claim the gesture so the browser's own page-reload pull cannot fire.
      e.preventDefault();
      setBoth(Math.min(delta * RESISTANCE, MAX_PULL));
    };

    const onEnd = () => {
      if (startY.current === null) return;
      startY.current = null;
      if (pullRef.current >= THRESHOLD) void sync();
      setBoth(0);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [sync]);

  const armed = pull >= THRESHOLD;
  const offset = syncing ? THRESHOLD : pull;

  return (
    <main
      ref={ref}
      className={cn('flex-1 overflow-y-auto relative', className)}
      // Stops the browser's native pull-to-refresh from reloading the page
      // out from under us while our own gesture is running.
      style={{ overscrollBehaviorY: 'contain' }}
    >
      <div
        aria-hidden={!syncing}
        className="pointer-events-none absolute inset-x-0 top-0 flex justify-center z-20"
        style={{
          transform: `translateY(${Math.max(offset - 34, -34)}px)`,
          opacity: syncing ? 1 : Math.min(pull / THRESHOLD, 1),
          transition: startYIsIdle(pull, syncing) ? 'transform 220ms ease, opacity 220ms ease' : 'none',
        }}
      >
        <div className="mt-2 w-9 h-9 rounded-full bg-white shadow-md border border-slate-200 flex items-center justify-center">
          <RefreshCw
            className={cn('w-4 h-4', syncing ? 'animate-spin text-teal-600' : armed ? 'text-teal-600' : 'text-slate-400')}
            style={{ transform: syncing ? undefined : `rotate(${pull * 3}deg)` }}
          />
        </div>
      </div>

      {/* Only transform while the finger is actually down. Any transform —
          even translateY(0) — makes this div the containing block for every
          position:fixed descendant, which traps page modals inside the scroll
          area instead of covering the screen. At rest it must be 'none'. */}
      <div
        style={{
          transform: pull > 0 ? `translateY(${pull}px)` : 'none',
          transition: pull === 0 ? 'transform 220ms ease' : 'none',
        }}
      >
        {children}
      </div>
    </main>
  );
}

// While the finger is down we follow it exactly; once released (or syncing)
// the indicator animates instead of snapping.
function startYIsIdle(pull: number, syncing: boolean) {
  return pull === 0 || syncing;
}
