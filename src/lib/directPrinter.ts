// Printing straight to a receipt printer, without the print dialog:
//  • Bluetooth (BLE) — Chrome on Android and on computers (Web Bluetooth).
//  • Serial — Chrome on a computer: USB-serial printers, and Bluetooth printers
//    already paired with the computer (classic Bluetooth / SPP) (Web Serial).
// The choice is per device (this phone / this counter PC), kept in localStorage.

export type PrintMethod = 'dialog' | 'bluetooth' | 'serial';
const KEY = 'vyasa_bill_printer';

// ── Minimal typings (Web Bluetooth / Web Serial aren't in TypeScript's DOM lib) ──
interface BtChar { properties: { write: boolean; writeWithoutResponse: boolean }; writeValue(d: BufferSource): Promise<void>; writeValueWithoutResponse?(d: BufferSource): Promise<void> }
interface BtService { getCharacteristics(): Promise<BtChar[]> }
interface BtServer { connected: boolean; connect(): Promise<BtServer>; getPrimaryServices(): Promise<BtService[]> }
interface BtDevice { id: string; name?: string; gatt?: BtServer }
interface Bluetooth { requestDevice(o: unknown): Promise<BtDevice>; getDevices?(): Promise<BtDevice[]> }
interface SerialPortLike { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; writable: WritableStream<Uint8Array> | null; getInfo?(): { usbVendorId?: number; bluetoothServiceClassId?: string } }
interface Serial { requestPort(o?: unknown): Promise<SerialPortLike>; getPorts(): Promise<SerialPortLike[]> }
const nav = () => navigator as unknown as { bluetooth?: Bluetooth; serial?: Serial };

export const canBluetooth = () => typeof navigator !== 'undefined' && !!nav().bluetooth;
export const canSerial = () => typeof navigator !== 'undefined' && !!nav().serial;

export function savedMethod(): { method: PrintMethod; name: string } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as { method?: PrintMethod; name?: string } | null;
    if (v?.method === 'bluetooth' || v?.method === 'serial') return { method: v.method, name: v.name ?? '' };
  } catch { /* fall through */ }
  return { method: 'dialog', name: '' };
}
export function saveMethod(method: PrintMethod, name = '') {
  if (method === 'dialog') localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ method, name }));
}

// Services cheap BLE receipt printers expose for "send bytes to print".
const BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // most Chinese 58/80 mm printers
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // common BLE print service
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip modules
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];

let bt: { device: BtDevice; char: BtChar } | null = null;
let port: SerialPortLike | null = null;

async function findWritable(server: BtServer): Promise<BtChar> {
  for (const svc of await server.getPrimaryServices()) {
    for (const c of await svc.getCharacteristics().catch(() => [] as BtChar[])) {
      if (c.properties.writeWithoutResponse || c.properties.write) return c;
    }
  }
  throw new Error('This printer did not offer a way to receive a bill over Bluetooth. Use the print dialog instead.');
}

/** Pick and pair a Bluetooth printer (must be called from a tap). */
export async function connectBluetooth(): Promise<string> {
  const b = nav().bluetooth;
  if (!b) throw new Error('This browser cannot use Bluetooth printers. Use Chrome on Android or on a computer.');
  const device = await b.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  const server = await device.gatt!.connect();
  bt = { device, char: await findWritable(server) };
  saveMethod('bluetooth', device.name || 'Bluetooth printer');
  return device.name || 'Bluetooth printer';
}

/** Pick a serial port: a USB-serial printer, or a Bluetooth printer paired with this computer. */
export async function connectSerial(): Promise<string> {
  const s = nav().serial;
  if (!s) throw new Error('This browser cannot use serial printers. Use Chrome on a computer.');
  port = await s.requestPort({ allowedBluetoothServiceClassIds: ['00001101-0000-1000-8000-00805f9b34fb'] });
  saveMethod('serial', 'Receipt printer (serial)');
  return 'Receipt printer (serial)';
}

async function btReady(): Promise<{ device: BtDevice; char: BtChar }> {
  if (bt?.device.gatt?.connected) return bt;
  let device = bt?.device ?? null;
  if (!device) {
    // After a reload: the printer this site was allowed to use before (where the browser supports it).
    const known = await nav().bluetooth?.getDevices?.().catch(() => [] as BtDevice[]) ?? [];
    device = known.find(d => d.name === savedMethod().name) ?? known[0] ?? null;
  }
  if (!device?.gatt) throw new Error('Connect the Bluetooth printer first (Bill settings → Printer).');
  const server = await device.gatt.connect();
  bt = { device, char: await findWritable(server) };
  return bt;
}

async function sendBluetooth(data: Uint8Array) {
  const { char } = await btReady();
  // BLE packets are small: send in pieces, with a breath between them.
  for (let i = 0; i < data.length; i += 180) {
    const chunk = data.slice(i, i + 180);
    if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(chunk);
    else await char.writeValue(chunk);
    await new Promise(r => setTimeout(r, 25));
  }
}

async function sendSerial(data: Uint8Array) {
  const s = nav().serial;
  if (!port) port = (await s?.getPorts())?.[0] ?? null;
  if (!port) throw new Error('Connect the printer first (Bill settings → Printer).');
  if (!port.writable) await port.open({ baudRate: 9600 });
  const w = port.writable!.getWriter();
  try { await w.write(data); } finally { w.releaseLock(); }
}

/** Send ready-made ESC/POS bytes to the connected printer. Throws with a readable message. */
export async function printDirect(method: PrintMethod, data: Uint8Array) {
  if (method === 'bluetooth') return sendBluetooth(data);
  if (method === 'serial') return sendSerial(data);
  throw new Error('No direct printer chosen');
}
