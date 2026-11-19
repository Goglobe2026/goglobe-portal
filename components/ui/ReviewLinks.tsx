'use client';

// Shown on the client's own status page once the visa is approved: a warm thank-you and the firm's review links. Opening a link is
// noted on the client's file (so the team can see the request worked); the review itself is posted on Google / Facebook, not here.
export function ReviewLinks({ referenceCode, links }: { referenceCode: string; links: { id: string; label: string; icon: string; url: string }[] }) {
  function noted(channel: string) {
    try { fetch('/api/review-click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: referenceCode, channel }), keepalive: true }).catch(() => {}); } catch { /* the link still opens */ }
  }
  return (
    <div className="rounded-xl px-4 py-5 mb-5 text-center" style={{ background: 'var(--green-50)', border: '1px solid #CFE8DA' }} data-testid="status-approved">
      <div className="text-[28px] leading-none mb-1.5">🎉</div>
      <div className="font-display text-[18px] font-semibold" style={{ color: 'var(--green)' }}>Alhamdulillah — your visa is approved!</div>
      <p className="text-[13px] text-[var(--muted)] mt-1.5 mb-3.5">Congratulations from all of us at GoGlobe Consultant. It was a pleasure to help you.</p>
      {links.length > 0 && (
        <>
          <div className="text-[13px] font-medium mb-2.5">If you are happy with our service, a short review helps other families find us:</div>
          <div className="flex gap-2 justify-center flex-wrap" data-testid="status-review-links">
            {links.map(l => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" onClick={() => noted(l.id)} data-testid={`status-review-${l.id}`}
                className="btn btn-sm" style={{ background: '#fff', borderColor: '#CFE8DA', color: 'var(--ink)' }}>{l.icon} Review us on {l.label}</a>
            ))}
          </div>
        </>
      )}
      <p className="text-[12px] text-[var(--muted)] mt-3.5">Know someone who needs visa help? Send them to us — mention your reference <b>{referenceCode}</b> and we will thank you properly.</p>
    </div>
  );
}
