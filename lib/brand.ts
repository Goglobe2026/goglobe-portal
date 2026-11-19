import type { Case, ClientFeedback } from './types';

// Brand building: what happens after the visa is approved — a celebration, a review on Google / Facebook / the website, a
// referral to friends and family — and the numbers that show whether the brand is growing.

export interface BrandSettings {
  googleUrl: string;         // the Google review link ("Get more reviews" in the Google Business Profile)
  facebookUrl: string;       // the Facebook page's reviews / recommendations link
  websiteUrl: string;        // a page on the website where clients can leave a review
  reviewsTarget: number;     // public reviews we want each month
  storiesTarget: number;     // success stories (with the client's permission) we want each month
  referralsTarget: number;   // new clients brought by existing clients each month
}
export const DEFAULT_BRAND: BrandSettings = { googleUrl: '', facebookUrl: '', websiteUrl: '', reviewsTarget: 10, storiesTarget: 4, referralsTarget: 5 };

/** The settings are saved as one piece of text; anything missing or broken falls back to the defaults. */
export function parseBrand(raw: string | undefined | null): BrandSettings {
  if (!raw) return { ...DEFAULT_BRAND };
  try {
    const o = JSON.parse(raw);
    const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.round(v) : d);
    const url = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    return { googleUrl: url(o.googleUrl), facebookUrl: url(o.facebookUrl), websiteUrl: url(o.websiteUrl),
      reviewsTarget: num(o.reviewsTarget, DEFAULT_BRAND.reviewsTarget), storiesTarget: num(o.storiesTarget, DEFAULT_BRAND.storiesTarget), referralsTarget: num(o.referralsTarget, DEFAULT_BRAND.referralsTarget) };
  } catch { return { ...DEFAULT_BRAND }; }
}

/** Only real web addresses are ever shown to a client; anything else is dropped. */
export function safeUrl(u: string): string {
  const t = (u || '').trim();
  if (!t) return '';
  const withScheme = /^https?:\/\//i.test(t) ? t : /^[\w.-]+\.[a-z]{2,}/i.test(t) ? 'https://' + t : '';
  try { const x = new URL(withScheme); return x.protocol === 'http:' || x.protocol === 'https:' ? x.toString() : ''; } catch { return ''; }
}

export type ReviewChannel = 'google' | 'facebook' | 'website';
export const REVIEW_CHANNELS: { id: ReviewChannel; label: string; icon: string }[] = [
  { id: 'google', label: 'Google', icon: '⭐' }, { id: 'facebook', label: 'Facebook', icon: '👍' }, { id: 'website', label: 'Website', icon: '🌐' },
];
export function reviewLinks(b: BrandSettings): { id: ReviewChannel; label: string; icon: string; url: string }[] {
  return REVIEW_CHANNELS.map(ch => ({ ...ch, url: safeUrl(b[(ch.id + 'Url') as 'googleUrl' | 'facebookUrl' | 'websiteUrl']) })).filter(l => l.url);
}

export type ReviewState = 'toAsk' | 'asked' | 'opened' | 'posted';
/** Where an approved client is in the review request. */
export function reviewState(c: Case): ReviewState {
  if (c.reviewConfirmed) return 'posted';
  if ((c.reviewClicks || []).length) return 'opened';
  if (c.reviewAskedAt) return 'asked';
  return 'toAsk';
}

/** The message that congratulates the client and asks for a review and for friends and family. `statusUrl` is the client's own status page. */
export function approvalMessage(c: Case, b: BrandSettings, statusUrl: string): string {
  const first = (c.name || '').split(' ')[0] || 'there';
  const links = reviewLinks(b);
  const lines = [
    `Assalam o Alaikum ${first}! Alhamdulillah — mubarak ho, your ${c.destination} ${c.visaType} visa is approved 🎉`,
    `It was a pleasure to help you. If you are happy with our service, a short review would mean a lot to us:`,
    ...links.map(l => `${l.icon} ${l.label}: ${l.url}`),
    ...(statusUrl ? [`You can also tell us privately how we did: ${statusUrl}`] : []),
    `And if a friend or family member needs visa help, please send them to us and mention your number${c.queryNo ? ' ' + c.queryNo : ''} — we will thank you properly.`,
    `— GoGlobe Consultant`,
  ];
  return lines.join('\n');
}

export function waLink(phone: string, text: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '').replace(/^0/, '92');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Month of a YYYY-MM-DD ("2026-11"). */
const ym = (d?: string) => (d || '').slice(0, 7);

export interface BrandNumbers {
  approvals: number; refusals: number; approvalRate: number;
  approvedThisMonth: number; toAsk: number; asked: number; opened: number; posted: number;
  reviewsThisMonth: number; avgRating: number; ratingCount: number; recommendPct: number;
  referredClients: number; referralsThisMonth: number;
}
/** Every figure on the Brand & Reviews screen, worked out from the client files and the private feedback. */
export function brandNumbers(cases: Case[], feedback: ClientFeedback[], todayStr: string): BrandNumbers {
  const month = ym(todayStr);
  const approved = cases.filter(c => c.status === 'Approved');
  const refused = cases.filter(c => c.status === 'Refused');
  const decided = approved.length + refused.length;
  const monthOf = (c: Case) => ym(c.decisionDate || c.closedDate || c.createdAt);
  const by = (st: ReviewState) => approved.filter(c => reviewState(c) === st).length;
  const rated = feedback.filter(f => f.rating > 0);
  const queryNos = new Set(cases.map(c => c.queryNo).filter(Boolean) as string[]);
  const referred = cases.filter(c => c.referredByQueryNo && queryNos.has(c.referredByQueryNo));
  return {
    approvals: approved.length, refusals: refused.length, approvalRate: decided ? Math.round((approved.length / decided) * 100) : 0,
    approvedThisMonth: approved.filter(c => monthOf(c) === month).length,
    toAsk: by('toAsk'), asked: by('asked'), opened: by('opened'), posted: by('posted'),
    reviewsThisMonth: approved.filter(c => c.reviewConfirmed && ym(c.decisionDate || c.closedDate || c.reviewAskedAt) === month).length,
    avgRating: rated.length ? Math.round((rated.reduce((s, f) => s + f.rating, 0) / rated.length) * 10) / 10 : 0,
    ratingCount: rated.length,
    recommendPct: feedback.length ? Math.round((feedback.filter(f => f.wouldRecommend).length / feedback.length) * 100) : 0,
    referredClients: referred.length,
    referralsThisMonth: referred.filter(c => ym(c.createdAt) === month).length,
  };
}

/** Existing clients who sent other clients: how many each brought (by the query number the new client was given). */
export function topReferrers(cases: Case[]): { c: Case; brought: Case[] }[] {
  const byNo = new Map<string, Case[]>();
  for (const c of cases) if (c.referredByQueryNo) byNo.set(c.referredByQueryNo, [...(byNo.get(c.referredByQueryNo) || []), c]);
  return cases
    .filter(c => c.queryNo && byNo.has(c.queryNo))
    .map(c => ({ c, brought: byNo.get(c.queryNo as string) as Case[] }))
    .sort((a, b) => b.brought.length - a.brought.length || (a.c.name || '').localeCompare(b.c.name || ''));
}
