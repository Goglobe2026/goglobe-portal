import { readJsonFile, writeJsonFile } from './store';

// The master switch of the public verification links (the QR codes on group-tour travellers and the /verify/<code> pages).
// While it is OFF, anyone who opens a link or scans a QR code only sees "this link is not active" — no name, no tour, nothing —
// and the page looks the same for a real code and a made-up one, so it also cannot be used to test which codes exist.
// It is OFF until the Head Manager switches it on (Group tours → "Verification links"). One file for the whole firm.

export type VerifySwitch = { on: boolean; at: string; by: string };
const FILE = 'verifyswitch';

export function readVerifySwitch(): VerifySwitch {
  const f = readJsonFile<Partial<VerifySwitch>>(FILE, {});
  return { on: f.on === true, at: typeof f.at === 'string' ? f.at : '', by: typeof f.by === 'string' ? f.by : '' };
}
export function verifyLinksOn(): boolean { return readVerifySwitch().on; }

export function writeVerifySwitch(on: boolean, by: string): VerifySwitch {
  const next: VerifySwitch = { on, at: new Date().toISOString(), by };
  writeJsonFile(FILE, next);
  return next;
}
