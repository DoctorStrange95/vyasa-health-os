import { useState } from 'react';
import { Loader2, ScanBarcode } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { FORMS, emptyItem, stockApi, type ItemDraft, type StockItem } from '@/lib/stock';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';

/** Add a medicine to the stock list, or edit one. */
export function ItemModal({ item, preset, onClose, onSaved }: {
  item: StockItem | null; preset?: Partial<ItemDraft>; onClose: () => void; onSaved: (i: StockItem) => void;
}) {
  const [d, setD] = useState<ItemDraft>(() => item
    ? { name: item.name, brand: item.brand, salt: item.salt, form: item.form || 'Tab', strength: item.strength, unit: item.unit, barcode: item.barcode,
        hsn: item.hsn, rack: item.rack, gstPct: item.gstPct, mrp: item.mrp, reorderLevel: item.reorderLevel }
    : { ...emptyItem(), ...preset });
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [scan, setScan] = useState(false);
  const set = <K extends keyof ItemDraft>(k: K, v: ItemDraft[K]) => setD(x => ({ ...x, [k]: v }));
  const nameBad = tried && d.name.trim().length < 2;

  async function save() {
    setTried(true);
    if (d.name.trim().length < 2) { setError('Enter the medicine name'); return; }
    setBusy(true); setError('');
    try { onSaved(item ? await stockApi.update(item.id, d) : await stockApi.create(d)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  const field = (k: keyof ItemDraft, label: string, opts: { placeholder?: string; type?: string; required?: boolean; span?: boolean } = {}) => (
    <div className={opts.span ? 'sm:col-span-2' : ''}>
      <label className="label" htmlFor={`it-${k}`}>{label}{opts.required && <span className="text-red-500 ml-0.5">*</span>}</label>
      <input id={`it-${k}`} className={cn('input', k === 'name' && nameBad && '!border-red-400')} type={opts.type ?? 'text'} placeholder={opts.placeholder}
        value={d[k] == null ? '' : String(d[k])} aria-invalid={k === 'name' && nameBad}
        onChange={e => set(k, (opts.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value) as never)} />
    </div>
  );

  return (
    <>
      <Modal open onClose={onClose} size="lg" title={item ? `Edit ${item.name}` : 'Add a medicine'}
        footer={<>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
        </>}>
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            {field('name', 'Medicine name', { placeholder: 'e.g. Glycomet', required: true })}
            {field('salt', 'Salt / generic', { placeholder: 'e.g. Metformin' })}
            <div>
              <label className="label" htmlFor="it-form">Form</label>
              <select id="it-form" className="input" value={d.form} onChange={e => set('form', e.target.value)}>
                {FORMS.map(f => <option key={f}>{f}</option>)}
              </select>
            </div>
            {field('strength', 'Strength', { placeholder: 'e.g. 500 mg' })}
            {field('brand', 'Company', { placeholder: 'e.g. USV' })}
            {field('unit', 'Sold as (unit)', { placeholder: 'e.g. strip of 10, bottle 100 ml' })}
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            {field('mrp', 'MRP per unit (₹)', { type: 'number', placeholder: 'e.g. 32.50' })}
            {field('gstPct', 'GST %', { type: 'number', placeholder: 'e.g. 12' })}
            {field('hsn', 'HSN code', { placeholder: 'e.g. 3004' })}
            {field('rack', 'Rack / shelf', { placeholder: 'e.g. B-3' })}
            {field('reorderLevel', 'Re-order when below', { type: 'number', placeholder: 'e.g. 10' })}
            <div>
              <label className="label" htmlFor="it-barcode">Barcode</label>
              <div className="flex gap-1.5">
                <input id="it-barcode" className="input" inputMode="numeric" placeholder="Scan or type" value={d.barcode} onChange={e => set('barcode', e.target.value)} />
                <button type="button" className="btn-secondary !px-2.5" onClick={() => setScan(true)} aria-label="Scan barcode with camera"><ScanBarcode className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      </Modal>
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={code => { set('barcode', code); setScan(false); }} />}
    </>
  );
}
