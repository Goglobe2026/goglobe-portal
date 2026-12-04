// Maps the existing, unchanged module tabs into the grouped, drill-down
// navigation structure. Group ids are deliberately prefixed ("grp-...") so
// they never collide with the leaf tab ids they contain — "cases" the
// module and "grp-cases" the group hub are two different screens.

export type NavTile = { id: string; label: string; blurb: string; also?: string[] };   // `also`: other screen ids that live under this menu item
export type NavGroup =
  | { id: string; label: string; standalone: true; blurb: string }
  | { id: string; label: string; standalone?: false; tiles: NavTile[]; blurb: string };

export const NAV_GROUPS: NavGroup[] = [
  { id: 'dashboard', label: 'Dashboard', standalone: true, blurb: 'Business status across every country, at a glance' },
  { id: 'dailyreport', label: 'Daily Report', standalone: true, blurb: 'Your whole business in one WhatsApp message, every evening' },
  {
    id: 'grp-marketing', label: 'Marketing', blurb: 'Leads, campaigns, and everything that brings clients in',
    tiles: [
      { id: 'leads', label: 'Leads', blurb: 'Every enquiry, from first message to conversion' },
      { id: 'leadsources', label: 'Lead Sources', blurb: 'One link per ad form — country-wise leads, answers and results' },
      { id: 'coach', label: 'Sales Coach', blurb: 'Follow-up and conversion steps, ready-made posts, and an assistant for the sales team' },
      { id: 'campaigns', label: 'Ads & Campaigns', also: ['adsmanager'], blurb: 'Ad performance, cost per lead and per conversion — and live Meta spend, status and leads' },
      { id: 'brand', label: 'Brand & Reviews', also: ['testimonials'], blurb: 'Visas approved, reviews on Google and Facebook, clients who send clients, success stories — and your monthly brand goals' },
    ],
  },
  {
    id: 'grp-cases', label: 'Cases & Clients', blurb: 'Active visa cases, appointments, quality checks and referral partners',
    tiles: [
      { id: 'cases', label: 'Cases', blurb: 'Active and closed visa applications' },
      { id: 'appointments', label: 'Appointments', blurb: 'Embassy dates, consultations, document collection' },
      { id: 'visafollowups', label: 'Visa Follow-ups', blurb: 'Passports at the embassy — day count, when to ask for the status, and who is taking too long' },
      { id: 'referralagents', label: 'Referral Agents', blurb: 'External partners and their commissions' },
      { id: 'complaints', label: 'Complaints & Feedback', blurb: 'Client complaints, resolution tracking and ratings' },
      { id: 'clientdocs', label: 'Client Documents', blurb: 'Originals received, held, submitted and returned' },
      { id: 'qc', label: 'Quality Control', blurb: 'Pre-submission checklist for every case, with pass / fail history' },
      { id: 'pricing', label: 'Pricing by Country', blurb: 'Consultation, visa service, and appointment fees' },
    ],
  },
  { id: 'grouptours', label: 'Group Tours', standalone: true, blurb: 'Package tour registrations and QR verification' },
  {
    id: 'grp-hr', label: 'HR', blurb: 'Your team — records, attendance, notices and messages',
    tiles: [
      { id: 'hr', label: 'HR Department', blurb: 'Employee records, roles, contracts, performance' },
      { id: 'perfwatch', label: 'Performance Watch', blurb: 'Who is falling behind — untouched leads, missed follow-ups, lateness and targets, flagged automatically' },
      { id: 'attendance', label: 'Attendance', blurb: 'Check-in, check-out and duty timings, tracked daily' },
      { id: 'announcements', label: 'Announcements', blurb: 'Notices every employee sees in their portal' },
      { id: 'messages', label: 'Team Messages', blurb: 'Private one-to-one chat between you and each team member' },
      { id: 'letters', label: 'Letters & Certificates', blurb: 'Experience, salary, appointment and warning letters' },
    ],
  },
  {
    id: 'grp-finance', label: 'Finance', blurb: 'Write the day’s money, see what is owed, what goes out, what staff are paid, and what we keep — all in plain words',
    tiles: [
      { id: 'money', label: 'Money', also: ['payouts'], blurb: 'Everything in one page — what came in and what went out, who still owes us, what is still to pay, and finishing the month' },
      { id: 'accounts', label: 'Daily Book', also: ['reports'], blurb: 'Write each day’s money in and out — accounts, loans, cash count' },
      { id: 'billing', label: 'Who Owes Us', blurb: 'Clients with a balance, who is late, and one-tap WhatsApp reminders' },
      { id: 'payroll', label: 'Salaries & Bonuses', also: ['appraisal', 'commission', 'rewards', 'staffloans'], blurb: 'Pay runs and payslips, commission by client, small wins and step bonuses, targets, and loans to staff and directors' },
      { id: 'profit', label: 'Monthly Report', also: ['closing'], blurb: 'What we kept this month, growth — and closing the month' },
    ],
  },
];

// What the sidebar shows: every module as its own link, under small group
// headings. Group Tours is listed with Cases & Clients here.
export type SidebarSection = { id: string; label: string; groupId: string; items: NavTile[] };
export function sidebarSections(): SidebarSection[] {
  const out: SidebarSection[] = [];
  for (const g of NAV_GROUPS) {
    if (g.standalone) continue;
    const items = [...g.tiles];
    if (g.id === 'grp-cases') items.push({ id: 'grouptours', label: 'Group Tours', blurb: 'Package tour registrations and QR verification' });
    out.push({ id: g.id, label: g.label, groupId: g.id, items });
  }
  return out;
}

// Given any leaf tab id (e.g. "leads"), finds which group it lives under —
// used both for the sidebar's "back to..." link and for highlighting the
// right group as active while you're inside one of its tiles.
export function findGroupForTab(tabId: string): NavGroup | null {
  for (const g of NAV_GROUPS) {
    if (g.id === tabId) return g;
    if (!g.standalone && g.tiles.some(t => t.id === tabId || t.also?.includes(tabId))) return g;
  }
  return null;
}

export function isGroupHub(id: string): boolean {
  return NAV_GROUPS.some(g => g.id === id && !g.standalone);
}

/** Every screen id the portal can open — used to accept a ?tab= link in the address bar (so any screen can open in its own browser tab). */
export const ALL_TAB_IDS: string[] = Array.from(new Set(NAV_GROUPS.flatMap(g => g.standalone ? [g.id] : [g.id, ...g.tiles.flatMap(t => [t.id, ...(t.also || [])])]).concat(['hub', 'closing', 'reports'])));
