import { create } from 'zustand';

/**
 * Phones, while a doctor writes a consult note: as the note scrolls down, the consult page sets
 * `compact`, and the app's top bar and alerts bar step aside (the consult header slims down too),
 * so more of the screen is left for writing. Scrolling up a little, or leaving the page, brings
 * everything back.
 */
export const useCompactChrome = create<{ compact: boolean; setCompact: (compact: boolean) => void }>(set => ({
  compact: false,
  setCompact: compact => set({ compact }),
}));
