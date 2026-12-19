import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanLine } from 'lucide-react';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';
import { healthCardApi } from '@/lib/portal';
import { normHealthId } from '@/components/patient/HealthIdConnect';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * The Vyasa Health ID from what was scanned: the QR on the patient's health card (a link to its
 * emergency page, which carries the ID), or the ID itself (typed, or from a barcode scanner).
 */
export async function healthIdFromScan(code: string): Promise<string> {
  const plain = normHealthId(code);
  if (plain) return plain;
  const token = /\/health-card\/([A-Za-z0-9_-]+)/.exec(code)?.[1];
  if (!token) throw new Error('That is not a Vyasa health card. Type the Vyasa ID printed on the card.');
  try {
    const card = await healthCardApi.emergency(token);
    if (card.healthId) return card.healthId;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw new Error('Could not read the card — check the internet and try again.');
  }
  throw new Error("This card's QR is turned off or was replaced. Type the Vyasa ID printed on the card.");
}

/** The camera, reading a Vyasa health card; gives back the Health ID (or a plain reason it could not). */
export function ScanHealthCard({ onHealthId, onError, onClose }: {
  onHealthId: (healthId: string) => void; onError: (message: string) => void; onClose: () => void;
}) {
  return (
    <BarcodeScanner title="Scan Vyasa health card" onClose={onClose}
      placeholder="Or type the Vyasa ID" hint="Hold the QR on the card inside the box, about a hand's length from the camera."
      onCode={code => {
        onClose();
        healthIdFromScan(code).then(onHealthId, (e: unknown) => onError(e instanceof Error ? e.message : 'Could not read the card'));
      }} />
  );
}

/** A small "Scan card" button that opens the camera. */
export function ScanCardButton({ onHealthId, onError, className, label = 'Scan card' }: {
  onHealthId: (healthId: string) => void; onError: (message: string) => void; className?: string; label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Scan the QR on the patient's Vyasa health card"
        className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
        <ScanLine className="w-4 h-4" /> {label && <span>{label}</span>}
      </button>
      {/* Over the whole page, outside any form or box the button sits in. */}
      {open && createPortal(<ScanHealthCard onHealthId={onHealthId} onError={onError} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
