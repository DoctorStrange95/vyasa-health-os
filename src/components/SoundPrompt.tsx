import { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { onSoundChange, soundChosen, soundOn, testRing } from '@/lib/ringer';

/**
 * Browsers keep a page silent until it is tapped once, so a doctor who opens
 * Vyasa (or whose page reloaded after an update) and leaves it would not hear a
 * new booking ring. Say so, with one tap to turn the ring on. Any tap anywhere
 * does it too; the bar then goes away by itself — and stays away on later visits (remembered
 * on this device), the first tap of each visit turning the sound on quietly.
 */
export function SoundPrompt({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(() => soundOn() || soundChosen());
  useEffect(() => onSoundChange(nowOn => {
    if (!nowOn) { setOn(false); return; }
    // Sound turns on the moment a finger or mouse button goes down. Removing the bar right then
    // moved everything below it up mid-tap, so that first tap missed the button it was on (or
    // landed on the one below). Remove it once the tap has finished; after a key press (no
    // click follows), shortly after.
    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      window.removeEventListener('click', hide, true);
      setTimeout(() => setOn(true), 0); // after the click has reached its button
    };
    window.addEventListener('click', hide, true);
    setTimeout(hide, 1500);
  }), []);
  if (on) return null;
  return (
    <div className={`rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white px-3 py-2 sm:px-4 sm:py-3 flex flex-wrap items-center gap-2 sm:gap-3 ${className}`} role="region" aria-label="Sound for new bookings">
      <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-none"><Volume2 className="w-4 h-4" /></span>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-bold text-slate-900">Turn on the ring for new bookings</div>
        <div className="text-xs text-slate-600">Your browser keeps Vyasa silent until you tap once after opening it.</div>
      </div>
      <button type="button" className="btn-primary btn-sm" onClick={testRing}><Volume2 className="w-3.5 h-3.5" /> Turn on sound</button>
    </div>
  );
}
