import { useState } from 'react';
import { Loader2, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { supplierApi, type Supplier, type SupplierDraft } from '@/lib/stock';
import { usePartner } from '@/lib/partnerContext';

const empty: SupplierDraft = { name: '', phone: '', email: '', gstin: '', address: '', note: '' };

/** Add or edit one supplier. */
export function SupplierForm({ supplier, onSaved, onCancel }: { supplier: Supplier | null; onSaved: (s: Supplier) => void; onCancel: () => void }) {
  const [d, setD] = useState<SupplierDraft>(supplier ? { name: supplier.name, phone: supplier.phone, email: supplier.email, gstin: supplier.gstin, address: supplier.address, note: supplier.note } : empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof SupplierDraft, v: string) => setD(x => ({ ...x, [k]: v }));
  async function save() {
    if (d.name.trim().length < 2) { setError('Enter the supplier name'); return; }
    setBusy(true); setError('');
    try { onSaved(supplier ? await supplierApi.update(supplier.id, d) : await supplierApi.create(d)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }
  const input = (k: keyof SupplierDraft, label: string, opts: { required?: boolean; placeholder?: string; span?: boolean; type?: string } = {}) => (
    <div className={opts.span ? 'sm:col-span-2' : ''}>
      <label className="label" htmlFor={`sp-${k}`}>{label}{opts.required && <span className="text-red-500 ml-0.5">*</span>}</label>
      <input id={`sp-${k}`} className="input" type={opts.type ?? 'text'} placeholder={opts.placeholder} value={d[k]} onChange={e => set(k, e.target.value)} />
    </div>
  );
  return (
    <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-3">
      <div className="grid sm:grid-cols-2 gap-3">
        {input('name', 'Supplier / distributor', { required: true, placeholder: 'e.g. Shiv Pharma Distributors' })}
        {input('phone', 'Phone / WhatsApp', { placeholder: 'Indents are sent here', type: 'tel' })}
        {input('gstin', 'GSTIN', { placeholder: 'optional' })}
        {input('email', 'Email', { placeholder: 'optional', type: 'email' })}
        {input('address', 'Address', { placeholder: 'optional', span: true })}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save supplier</button>
      </div>
    </div>
  );
}

/** The pharmacy's suppliers. */
export function SuppliersModal({ suppliers, onChange, onClose }: { suppliers: Supplier[]; onChange: (list: Supplier[]) => void; onClose: () => void }) {
  const [editing, setEditing] = useState<Supplier | 'new' | null>(suppliers.length ? null : 'new');
  const { staff } = usePartner(); // clinic staff can add suppliers, not edit or remove them
  async function remove(s: Supplier) {
    if (!window.confirm(`Remove ${s.name}? Past indents keep their details.`)) return;
    try { await supplierApi.remove(s.id); onChange(suppliers.filter(x => x.id !== s.id)); } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not remove'); }
  }
  return (
    <Modal open onClose={onClose} size="lg" title="Suppliers" footer={<button type="button" className="btn-secondary" onClick={onClose}>Done</button>}>
      <div className="space-y-3">
        {editing === 'new'
          ? <SupplierForm supplier={null} onCancel={() => setEditing(null)} onSaved={s => { onChange([...suppliers, s].sort((a, b) => a.name.localeCompare(b.name))); setEditing(null); }} />
          : <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing('new')}><Plus className="w-4 h-4" /> Add supplier</button>}
        {suppliers.length === 0 && editing !== 'new' && <p className="text-sm text-slate-500">No suppliers yet.</p>}
        <div className="divide-y divide-slate-100">
          {suppliers.map(s => editing !== 'new' && editing?.id === s.id
            ? <div key={s.id} className="py-2"><SupplierForm supplier={s} onCancel={() => setEditing(null)} onSaved={u => { onChange(suppliers.map(x => (x.id === u.id ? u : x))); setEditing(null); }} /></div>
            : (
              <div key={s.id} className="py-2.5 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500 truncate">{[s.phone, s.gstin && `GSTIN ${s.gstin}`, s.address].filter(Boolean).join(' · ') || 'No contact details'}</div>
                </div>
                {s.phone && <a href={`tel:${s.phone}`} className="p-2 rounded-lg hover:bg-slate-100 text-teal-700" aria-label={`Call ${s.name}`}><Phone className="w-4 h-4" /></a>}
{!staff && <>
                <button type="button" className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}><Pencil className="w-4 h-4" /></button>
                <button type="button" className="p-2 rounded-lg hover:bg-red-50 text-red-500" onClick={() => remove(s)} aria-label={`Remove ${s.name}`}><Trash2 className="w-4 h-4" /></button>
                </>}
              </div>
            ))}
        </div>
      </div>
    </Modal>
  );
}
