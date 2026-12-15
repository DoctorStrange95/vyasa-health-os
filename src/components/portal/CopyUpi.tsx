import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Pay a doctor's UPI ID by copying it into the patient's own UPI app.
 * (A one-tap "upi://pay" link to a personal UPI ID is blocked by GPay / PhonePe
 * "for security reasons"; paying the copied ID from inside the app works.)
 */
export function CopyUpi({ upiId, amount }: { upiId: string; amount: number | string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(upiId);
    } catch {
      // Older phones: select the text so a long-press copies it.
      const el = document.getElementById(`upi-${upiId}`);
      if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  return (
    <div style={{ textAlign: 'left', background: 'white', border: '1px solid #e2e8f0', borderRadius: 12, padding: '12px 14px', width: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: '#64748b' }}>UPI ID</span>
        <b id={`upi-${upiId}`} style={{ fontFamily: 'monospace', fontSize: 15, color: '#0f2040', userSelect: 'all', wordBreak: 'break-all' }}>{upiId}</b>
        <button type="button" onClick={copy}
          style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, background: copied ? '#059669' : '#0f2040', color: 'white', border: 'none', borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          {copied ? <Check style={{ width: 15, height: 15 }} /> : <Copy style={{ width: 15, height: 15 }} />}
          {copied ? 'Copied' : 'Copy UPI ID'}
        </button>
      </div>
      <ol style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12.5, color: '#475569', lineHeight: 1.7 }}>
        <li>Open GPay, PhonePe, Paytm or your bank app</li>
        <li>Choose <b>Pay to UPI ID</b> and paste this ID</li>
        <li>Pay <b>₹{amount}</b>, then come back and tap <b>I've paid</b></li>
      </ol>
    </div>
  );
}
