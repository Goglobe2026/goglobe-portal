import { readCollection, runInProject, PROJECT_IDS } from './store';

function maskName(n: string) {
  const parts = n.trim().split(/\s+/);
  return parts.map(p => p.length <= 2 ? p : p[0] + '*'.repeat(p.length - 1)).join(' ');
}
function maskCode(c: string) {
  return c.length <= 4 ? c : c.slice(0, -4).replace(/./g, '*') + c.slice(-4);
}

// A public link or QR code does not say which project it belongs to, so every project is looked in, one at a time.
export function getVerificationData(code: string) {
  for (const p of PROJECT_IDS) {
    const found = runInProject(p, () => look(code));
    if (found) return found;
  }
  return null;
}

function look(code: string) {
  const members = readCollection('tourmembers');
  const member = members.find(m => m.referenceCode === code);
  if (!member) return null;

  const tours = readCollection('grouptours');
  const tour = tours.find(t => t.id === member.tourId);
  const groupMembers = members.filter(m => m.tourId === member.tourId);

  return {
    referenceCode: member.referenceCode,
    memberName: member.name,
    status: member.status,
    bookingDate: member.bookingDate,
    tour: tour ? {
      name: tour.name,
      destination: tour.destination,
      startDate: tour.startDate,
      endDate: tour.endDate,
      planPdf: tour.planPdf || '',
      planPdfName: tour.planPdfName || '',
    } : null,
    groupMembers: groupMembers.map(m => ({
      referenceCode: m.referenceCode === code ? m.referenceCode : maskCode(m.referenceCode),
      name: m.referenceCode === code ? m.name : maskName(m.name),
      status: m.status,
      isThisRecord: m.referenceCode === code,
    })),
  };
}
