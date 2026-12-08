import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { api } from '@/lib/api';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';

interface Note { id: number; type: string; title: string; message: string; link: string; read: boolean; createdAt: string }
const when = (d: string) => {
  const t = new Date(d);
  return t.toDateString() === new Date().toDateString()
    ? t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** The bell for patients, pharmacies and labs: updates from Vyasa, kept until cleared. */
export function PortalBell() {
  const [list, setList] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const load = useCallback(() => { api.get<Note[]>('/portal/notifications').then(r => setList(Array.isArray(r) ? r : [])).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    const off = onRealtime('notification', load);
    return () => { clearInterval(t); off(); };
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const unread = list.filter(n => !n.read).length;
  function toggle() {
    const next = !open; setOpen(next);
    if (next && unread) { setList(xs => xs.map(n => ({ ...n, read: true }))); void api.patch('/portal/notifications/read-all', {}).catch(() => {}); }
  }
  function go(n: Note) {
    setOpen(false);
    if (!n.link) return;
    if (/^https?:\/\//.test(n.link)) window.open(n.link, '_blank', 'noopener'); else navigate(n.link);
  }
  const clear = (id: number) => { setList(xs => xs.filter(n => n.id !== id)); void api.patch(`/portal/notifications/${id}/clear`, {}).catch(() => {}); };
  const clearAll = () => { setList([]); void api.patch('/portal/notifications/clear-all', {}).catch(() => {}); };

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={toggle} className="relative btn-secondary btn-sm !px-2.5" aria-label={unread ? `Notifications — ${unread} new` : 'Notifications'}>
        <Bell className="w-4 h-4" />
        {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[min(92vw,340px)] bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-sm font-bold text-slate-800">Notifications</span>
            {list.length > 0 && <button type="button" onClick={clearAll} className="text-xs font-semibold text-slate-500 hover:text-slate-800">Clear all</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {list.length === 0 && <div className="py-10 text-center text-sm text-slate-400"><Bell className="w-7 h-7 mx-auto mb-2 opacity-30" />No notifications</div>}
            {list.map(n => (
              <div key={n.id} className={cn('flex items-start border-b border-slate-50 hover:bg-slate-50', !n.read && 'bg-teal-50/40')}>
                <button type="button" onClick={() => go(n)} className="flex-1 min-w-0 text-left pl-4 pr-1 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{n.title}</span>
                    <span className="text-[10px] text-slate-400 flex-none">{when(n.createdAt)}</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 line-clamp-3 whitespace-pre-line">{n.message}</div>
                </button>
                <button type="button" aria-label="Clear" onClick={() => clear(n.id)} className="p-2 mt-1.5 mr-1 rounded-lg text-slate-300 hover:text-slate-600 hover:bg-slate-100"><X className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
