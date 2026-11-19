'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, today } from '@/lib/constants';
import { Field, SectionHead, EmptyState } from '@/components/ui/Primitives';
import { approvalMessage, brandNumbers, parseBrand, reviewLinks, reviewState, safeUrl, topReferrers, waLink, type ReviewState } from '@/lib/brand';
import type { Case } from '@/lib/types';

type Filter = 'all' | ReviewState;
const RS: Record<ReviewState, { label: string; color: string; order: number }> = {
  toAsk: { label: 'Not asked yet', color: 'var(--gold)', order: 0 },
  asked: { label: 'Requested', color: 'var(--blue)', order: 1 },
  opened: { label: 'Opened the link', color: 'var(--blue)', order: 2 },
  posted: { label: 'Review posted ✓', color: 'var(--green)', order: 3 },
};

function openFile(caseId: string) {
  try { sessionStorage.setItem('open-case', caseId); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('goto-tab', { detail: 'cases' }));
}

/**
 * Brand & Reviews — the Head Manager's view of how the brand is growing: visas approved, reviews asked for and posted, what
 * clients say privately, and which clients are sending us their friends and family. The review links and monthly targets live here.
 */
export function BrandReviews() {
  const { cases, setCases, testimonials, clientFeedback, brandSettings, setBrandSettings, logActivity } = useAppData();
  const toast = useToast();
  const brand = parseBrand(brandSettings);
  const t = today();
  const nums = useMemo(() => brandNumbers(cases, clientFeedback, t), [cases, clientFeedback, t]);
  const approved = useMemo(() => cases.filter(c => c.status === 'Approved').sort((a, b) => RS[reviewState(a)].order - RS[reviewState(b)].order || (b.decisionDate || b.createdAt || '').localeCompare(a.decisionDate || a.createdAt || '')), [cases]);
  const [filter, setFilter] = useState<Filter>('all');
  const shown = approved.filter(c => filter === 'all' || reviewState(c) === filter);
  const referrers = useMemo(() => topReferrers(cases), [cases]);
  const storiesThisMonth = testimonials.filter(s => (s.createdAt || '').slice(0, 7) === t.slice(0, 7)).length;
  const links = reviewLinks(brand);
  const latest = [...clientFeedback].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).filter(f => f.comment).slice(0, 4);

  const [g, setG] = useState(brand.googleUrl), [fb, setFb] = useState(brand.facebookUrl), [web, setWeb] = useState(brand.websiteUrl);
  const [tr, setTr] = useState(String(brand.reviewsTarget)), [ts, setTs] = useState(String(brand.storiesTarget)), [tf, setTf] = useState(String(brand.referralsTarget));
  function saveSettings() {
    const bad = [['Google', g], ['Facebook', fb], ['Website', web]].find(([, v]) => v.trim() && !safeUrl(v));
    if (bad) { toast(`The ${bad[0]} link does not look like a web address (it should start with https://)`); return; }
    const n = (v: string, d: number) => (isFinite(+v) && +v >= 0 && v.trim() !== '' ? Math.round(+v) : d);
    setBrandSettings(JSON.stringify({ googleUrl: safeUrl(g), facebookUrl: safeUrl(fb), websiteUrl: safeUrl(web), reviewsTarget: n(tr, 10), storiesTarget: n(ts, 4), referralsTarget: n(tf, 5) }));
    toast('Brand settings saved');
  }

  const statusUrl = (c: Case) => (typeof window !== 'undefined' ? `${window.location.origin}/case-status/${c.referenceCode}` : '');
  const patch = (c: Case, p: Partial<Case>) => setCases(prev => prev.map(x => x.id === c.id ? { ...x, ...p } : x));
  function asked(c: Case) { patch(c, { reviewAskedAt: c.reviewAskedAt || today(), referralAskedAt: c.referralAskedAt || today() }); logActivity(`${c.name} — review & referral request sent`); }

  const checklist: [string, boolean, string][] = [
    ['Google review link saved', !!brand.googleUrl, 'Google Business Profile → “Get more reviews” → copy the link'],
    ['Facebook page review link saved', !!brand.facebookUrl, 'Your Facebook page → Reviews → copy the page link'],
    ['Website review page saved', !!brand.websiteUrl, 'A page on the website where clients can leave a review'],
    ['Every approved client has been asked for a review', nums.approvals > 0 && nums.toAsk === 0, `${nums.toAsk} still to ask`],
    ['At least 3 success stories with permission', testimonials.filter(s => s.consentGiven).length >= 3, `${testimonials.filter(s => s.consentGiven).length} so far`],
    ['At least one client has sent us a new client', nums.referredClients > 0, `${nums.referredClients} so far`],
  ];

  return (
    <div data-testid="brand-reviews">
      <div className="grid grid-cols-4 gap-3.5 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <Stat label="Visas approved" value={String(nums.approvals)} tone="var(--green)" note={`${nums.approvalRate}% of decided files · ${nums.approvedThisMonth} this month`} testid="br-approved" />
        <Stat label="Reviews to ask for" value={String(nums.toAsk)} tone={nums.toAsk ? '#8A5A00' : undefined} note="approved clients not yet asked" testid="br-toask" />
        <Stat label="Reviews posted" value={String(nums.posted)} tone="var(--navy)" note={`${nums.asked + nums.opened} more requested`} testid="br-posted" />
        <Stat label="Private rating" value={nums.ratingCount ? `${nums.avgRating} ★` : '—'} note={nums.ratingCount ? `${nums.ratingCount} rating${nums.ratingCount === 1 ? '' : 's'} · ${nums.recommendPct}% would recommend` : 'no ratings yet'} testid="br-rating" />
      </div>

      <SectionHead title="This month’s brand goals" count={t.slice(0, 7)} />
      <div className="card" data-testid="br-goals">
        <Goal label="Reviews posted by clients" now={nums.reviewsThisMonth} target={brand.reviewsTarget} />
        <Goal label="Success stories (with permission)" now={storiesThisMonth} target={brand.storiesTarget} />
        <Goal label="New clients sent by existing clients" now={nums.referralsThisMonth} target={brand.referralsTarget} />
      </div>

      <SectionHead title="Review requests" count={`${approved.length} approved client${approved.length === 1 ? '' : 's'}`} />
      {links.length === 0 && (
        <div className="rounded-lg px-3.5 py-3 mb-3 text-[13px]" style={{ background: '#FCF1DC', color: '#8A5A00' }} data-testid="br-nolinks">
          Add at least one review link below first — the message to the client contains these links.
        </div>
      )}
      <div className="flex gap-2 flex-wrap mb-3" data-testid="br-filters">
        {(['all', 'toAsk', 'asked', 'opened', 'posted'] as Filter[]).map(f => (
          <button key={f} className="btn btn-sm" onClick={() => setFilter(f)} data-testid={`br-filter-${f}`}
            style={filter === f ? { background: 'var(--navy)', color: '#fff', borderColor: 'transparent' } : {}}>{f === 'all' ? 'All' : RS[f].label}</button>
        ))}
      </div>
      {approved.length === 0 ? (
        <EmptyState title="No approved visas yet" body="When a visa is approved — press “Visa approved” on the client’s file — the client appears here, ready for the review request. Alhamdulillah, may there be many." />
      ) : shown.length === 0 ? <EmptyState title="Nothing in this list" body="Try another filter." /> : (
        <div className="card p-0 overflow-auto">
          <table>
            <thead><tr><th>Client</th><th>Country</th><th>Approved</th><th>Review</th><th>Brought</th><th></th></tr></thead>
            <tbody>
              {shown.map(c => {
                const rs = reviewState(c);
                const brought = c.queryNo ? cases.filter(x => x.referredByQueryNo === c.queryNo).length : 0;
                return (
                  <tr key={c.id} data-testid="br-row" data-case={c.id} data-state={rs}>
                    <td className="font-medium">{c.name}<div className="text-xs text-[var(--muted)]">{c.referenceCode}{c.queryNo ? ` · ${c.queryNo}` : ''}</div></td>
                    <td>{c.destination}<div className="text-xs text-[var(--muted)]">{c.visaType}</div></td>
                    <td className="font-mono-ui text-xs">{c.decisionDate ? fmtDate(c.decisionDate) : '—'}</td>
                    <td><span className="chip" style={{ color: RS[rs].color, fontWeight: 600 }}>{RS[rs].label}</span>{c.reviewAskedAt && <div className="text-xs text-[var(--muted)] mt-1">asked {fmtDate(c.reviewAskedAt)}</div>}</td>
                    <td>{brought ? <b>{brought}</b> : <span className="text-[var(--muted)]">0</span>}</td>
                    <td>
                      <div className="flex gap-1.5 justify-end flex-wrap">
                        {c.phone && <a className="btn btn-sm" style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)', color: '#fff' }} target="_blank" rel="noreferrer" onClick={() => asked(c)} href={waLink(c.phone, approvalMessage(c, brand, statusUrl(c)))} data-testid="br-wa">{c.reviewAskedAt ? 'Ask again' : 'Ask on WhatsApp'}</a>}
                        {rs !== 'posted' ? <button className="btn btn-sm" onClick={() => { patch(c, { reviewConfirmed: true, reviewAskedAt: c.reviewAskedAt || today() }); toast('Marked as posted'); }} data-testid="br-posted-btn">Posted</button>
                          : <button className="btn btn-sm btn-ghost" onClick={() => patch(c, { reviewConfirmed: false })}>Undo</button>}
                        <button className="btn btn-sm btn-ghost" onClick={() => openFile(c.id)}>Open file</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <SectionHead title="Clients who send us clients" count={`${nums.referredClients} new client${nums.referredClients === 1 ? '' : 's'} so far`} />
      {referrers.length === 0 ? (
        <div className="card text-[13px] text-[var(--muted)]" data-testid="br-noreferrers">
          Nobody has been recorded as sending a new client yet. When a new client says “GG12 told me about you”, put that client’s number in <b>“Referred by”</b> on the new file — they appear here with the count.
        </div>
      ) : (
        <div className="card p-0 overflow-auto"><table>
          <thead><tr><th>Client</th><th>Query no.</th><th>Brought</th><th>Their files</th></tr></thead>
          <tbody>{referrers.map(({ c, brought }) => (
            <tr key={c.id} data-testid="br-referrer"><td className="font-medium">{c.name}<div className="text-xs text-[var(--muted)]">{c.destination} · {c.status}</div></td>
              <td className="font-mono-ui text-xs">{c.queryNo}</td><td><b>{brought.length}</b></td>
              <td className="text-[12.5px]">{brought.map(b => b.name).join(', ')}</td></tr>
          ))}</tbody></table></div>
      )}

      {clientFeedback.length > 0 && (
        <>
          <SectionHead title="What clients tell us privately" count={`${clientFeedback.length} response${clientFeedback.length === 1 ? '' : 's'}`} action={<button className="btn btn-sm btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent('goto-tab', { detail: 'complaints' }))}>All feedback →</button>} />
          <div className="card">{latest.length ? latest.map(f => (
            <div key={f.id} className="py-2 text-[13px]" style={{ borderTop: '1px solid var(--line)' }}><b>{f.clientName}</b> <span style={{ color: 'var(--gold)' }}>{'★'.repeat(f.rating)}</span> — {f.comment}</div>
          )) : <div className="text-[13px] text-[var(--muted)]">No written comments yet.</div>}</div>
        </>
      )}

      <SectionHead title="Review links & monthly goals" count="the Head Manager sets these" />
      <div className="card" data-testid="br-settings">
        <div className="grid grid-cols-1 gap-0">
          <Field label="Google review link"><input value={g} onChange={e => setG(e.target.value)} placeholder="https://g.page/r/…/review" data-testid="br-google" /></Field>
          <Field label="Facebook page review link"><input value={fb} onChange={e => setFb(e.target.value)} placeholder="https://www.facebook.com/yourpage/reviews" data-testid="br-facebook" /></Field>
          <Field label="Website review page"><input value={web} onChange={e => setWeb(e.target.value)} placeholder="https://yourwebsite.com/reviews" data-testid="br-website" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
          <Field label="Reviews wanted each month"><input type="number" min={0} value={tr} onChange={e => setTr(e.target.value)} data-testid="br-t-reviews" /></Field>
          <Field label="Success stories each month"><input type="number" min={0} value={ts} onChange={e => setTs(e.target.value)} /></Field>
          <Field label="Client-sent new clients each month"><input type="number" min={0} value={tf} onChange={e => setTf(e.target.value)} /></Field>
        </div>
        <button className="btn btn-primary" onClick={saveSettings} data-testid="br-save">Save</button>
        <div className="text-[12px] text-[var(--muted)] mt-3 leading-relaxed">
          Clients are shown these links to <b>everyone</b>, whatever rating they give — Google and Facebook do not allow asking only happy customers for a public review. The portal can see when a client opens a link, but not whether they posted; press <b>Posted</b> once you have seen the review.
        </div>
      </div>

      <SectionHead title="Brand building checklist" count={`${checklist.filter(x => x[1]).length} of ${checklist.length} done`} />
      <div className="card" data-testid="br-checklist">
        {checklist.map(([label, ok, hint]) => (
          <div key={label} className="flex items-start gap-3 py-2 text-[13.5px]" style={{ borderTop: '1px solid var(--line)' }}>
            <span className="w-5 h-5 rounded-full flex items-center justify-center flex-none text-[11px] mt-0.5" style={{ background: ok ? 'var(--green)' : 'var(--line)', color: ok ? '#fff' : 'var(--faint)' }}>{ok ? '✓' : ''}</span>
            <span><b style={{ fontWeight: 600 }}>{label}</b><div className="text-[12px] text-[var(--muted)]">{hint}</div></span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, note, tone, testid }: { label: string; value: string; note: string; tone?: string; testid?: string }) {
  return (
    <div className="card">
      <div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">{label}</div>
      <div className="font-display text-[26px] font-semibold mt-1.5" style={tone ? { color: tone } : {}} data-testid={testid}>{value}</div>
      <div className="text-[11.5px] text-[var(--faint)] mt-1">{note}</div>
    </div>
  );
}

function Goal({ label, now, target }: { label: string; now: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((now / target) * 100)) : 0;
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex justify-between text-[13px] mb-1"><span>{label}</span><b>{now}{target ? ` / ${target}` : ''}</b></div>
      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--line)' }}><div className="h-full rounded-full" style={{ width: pct + '%', background: pct >= 100 ? 'var(--green)' : 'var(--navy)' }} /></div>
    </div>
  );
}
