import { readCollection, readRaw, runInProject, PROJECT_IDS } from './store';
import { parseBrand, reviewLinks } from './brand';

// A public link or QR code does not say which project it belongs to, so every project is looked in, one at a time.
export function getCaseStatusData(code: string) {
  for (const p of PROJECT_IDS) {
    const found = runInProject(p, () => look(code));
    if (found) return found;
  }
  return null;
}

/** Which project a client's reference code belongs to (a public page cannot say), or null. */
export function findCaseProject(code: string): string | null {
  for (const p of PROJECT_IDS) if (runInProject(p, () => readCollection('cases').some(x => x.referenceCode === code))) return p;
  return null;
}

function look(code: string) {
  const cases = readCollection('cases');
  const c = cases.find(x => x.referenceCode === code);
  if (!c) return null;

  const verifiedDocs = c.documents.filter(d => d.status === 'Verified').length;

  // Deliberately minimal — no phone, no fees, no discount, no internal
  // consultant name. Just enough for a client to feel confident their case
  // is real and see how far along it is.
  return {
    referenceCode: c.referenceCode,
    clientName: c.name,
    destination: c.destination,
    visaType: c.visaType,
    caseStage: c.caseStage,
    status: c.status,
    documentsVerified: verifiedDocs,
    documentsTotal: c.documents.length,
    // Only a client whose visa is approved is invited to review us in public. Review links are the firm's own public addresses.
    reviewLinks: c.status === 'Approved' ? reviewLinks(parseBrand(readRaw('brandsettings', ''))).map(l => ({ id: l.id, label: l.label, icon: l.icon, url: l.url })) : [],
  };
}
