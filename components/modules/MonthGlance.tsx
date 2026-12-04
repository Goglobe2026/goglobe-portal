'use client';
import { useMemo } from 'react';
import { money, today } from '@/lib/constants';
import { glanceFor } from '@/lib/monthGlance';
import { useMoneyInput } from '@/components/shell/useMoney';

// The month at a glance: what came in, what went out (pay first), what we kept, what is in the account,
// and what is still on its way — in both directions. Used under the Pay Run.

const GREEN = 'hsl(152 62% 32%)';
const RED = 'hsl(352 62% 44%)';
const AMBER = 'hsl(28 88% 42%)';
const INK = 'var(--accent-ink)';

function Row({ label, value, sub, strong, tone, testid, hint }: { label: string; value: string; sub?: boolean; strong?: boolean; tone?: string; testid?: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[5px]" style={{ borderTop: strong ? '1.5px solid var(--accent-line)' : undefined, marginTop: strong ? 4 : 0, paddingTop: strong ? 8 : undefined }}>
      <div style={{ paddingLeft: sub ? 16 : 0, fontSize: sub ? 13 : 14.5, color: sub ? 'var(--muted)' : undefined, fontWeight: strong ? 700 : 400 }}>
        {label}{hint && <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{hint}</div>}
      </div>
      <div className="font-mono-ui whitespace-nowrap" style={{ fontSize: strong ? 16 : sub ? 13 : 14.5, fontWeight: strong ? 700 : 600, color: tone || (sub ? 'var(--muted)' : undefined) }} data-testid={testid}>{value}</div>
    </div>
  );
}

export function MonthGlance({ month, compact }: { month: string; compact?: boolean }) {
  const input = useMoneyInput();
  const todayStr = today();
  const g = useMemo(() => glanceFor(month, input, todayStr), [month, input, todayStr]);
  const keptTone = g.kept >= 0 ? GREEN : RED;

  if (compact) {
    const tiles: [string, string, string, string, string][] = [
      ['glance-received', 'Received', money(g.received), GREEN, 'clients + other income'],
      ['glance-staff', 'Staff pay', money(g.staffTotal), INK, g.staffToPay > 0 ? `${money(g.staffPaid)} paid · ${money(g.staffToPay)} still to pay` : g.staffTotal > 0 ? 'all paid' : g.estimate ? `about ${money(g.estimate.amount)} due when payroll is made` : 'none yet'],
      ['glance-other', 'Other costs', money(g.otherCosts), RED, 'embassy fees, ads, rent, bills'],
      ['glance-kept', 'What we kept', `${g.kept < 0 ? '− ' : ''}${money(Math.abs(g.kept))}`, keptTone, 'received − pay − other costs'],
      ['glance-account', 'In the account now', money(g.accountNow), INK, g.laterFromClients.amount > 0 ? `${money(g.laterFromClients.amount)} still to come from ${g.label} clients` : 'cash and bank'],
    ];
    return (
      <div data-testid="glance-compact">
        <div className="text-[11.5px] font-bold uppercase tracking-[.1em] mb-2" style={{ color: 'var(--muted)' }}>What this means for {g.label}</div>
        <div className="grid gap-3 max-lg:grid-cols-2" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          {tiles.map(([id, label, value, tone, hint]) => (
            <div key={id} className="card" style={{ padding: '12px 14px' }} data-testid={id}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--muted)' }}>{label}</div>
              <div className="font-display" style={{ fontSize: 22, fontWeight: 700, color: tone, lineHeight: 1.2 }}>{value}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>{hint}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const staffNote = g.runStatus === 'none'
    ? (g.estimate && g.estimate.amount > 0 ? `No pay run yet — about ${money(g.estimate.amount)} for ${g.estimate.staff} staff will be due (basic salary and allowance). Not counted below until the pay run is created.` : 'No pay run yet.')
    : g.runStatus === 'Draft' ? 'The pay run is still a draft — these amounts can still change.' : g.runStatus === 'Approved' ? 'The pay run is approved and waiting to be paid.' : 'The pay run is fully paid.';

  return (
    <div className="rounded-[22px] bg-white p-5 mt-5" style={{ border: '1px solid var(--accent-line)' }} data-testid="glance">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-1">
        <div>
          <div className="font-display text-[19px] font-semibold" style={{ color: INK }}>{g.label} — the whole picture</div>
          <div className="text-[12.5px] text-[var(--muted)]">Pay is counted in the month it was earned — whether it has been paid out yet or not.</div>
        </div>
        <span className="chip" style={{ background: g.isCurrent ? '#FCF1DC' : g.closed ? '#E4F5EC' : 'var(--accent-soft-2)', color: g.isCurrent ? '#9A6212' : g.closed ? '#0B6E4F' : INK }}>{g.isCurrent ? 'Month still running' : g.closed ? 'Month closed' : 'Month finished, not closed yet'}</span>
      </div>

      <div className="grid gap-x-8 gap-y-4 mt-3 max-lg:grid-cols-1" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <div className="text-[11.5px] font-bold uppercase tracking-[.1em]" style={{ color: GREEN }}>Came in</div>
          <Row label="Clients paid" value={money(g.receivedClients)} testid="glance-clients" />
          {g.receivedOther > 0 && <Row label="Other income" value={money(g.receivedOther)} />}
          <Row label="Total received" value={money(g.received)} strong tone={GREEN} testid="glance-received" />

          <div className="text-[11.5px] font-bold uppercase tracking-[.1em] mt-5" style={{ color: RED }}>Went out — staff</div>
          <Row label="Salaries and allowances" value={money(g.salary.paid + g.salary.toPay)} testid="glance-salary" />
          {g.salary.toPay > 0 && <Row sub label="…of which not paid out yet" value={money(g.salary.toPay)} />}
          {(g.commission.paid + g.commission.toPay) > 0 && <Row label="Commission" value={money(g.commission.paid + g.commission.toPay)} testid="glance-commission" />}
          {(g.bonus.paid + g.bonus.toPay) > 0 && <Row label="Bonuses and appreciation" value={money(g.bonus.paid + g.bonus.toPay)} testid="glance-bonus" />}
          {g.advances > 0 && <Row label="Salary advances given" value={money(g.advances)} />}
          <Row label="Total for staff" value={money(g.staffTotal)} strong testid="glance-staff-total" hint={`${money(g.staffPaid)} paid · ${money(g.staffToPay)} still to pay`} />
          <div className="text-[12px] text-[var(--muted)] mt-1" data-testid="glance-staff-note">{staffNote}</div>

          <div className="text-[11.5px] font-bold uppercase tracking-[.1em] mt-5" style={{ color: RED }}>Went out — everything else</div>
          {g.embassy > 0 && <Row label="Embassy and appointment fees (paid for clients)" value={money(g.embassy)} />}
          {g.advertising > 0 && <Row label="Advertising" value={money(g.advertising)} />}
          {g.referral > 0 && <Row label="Partner commissions" value={money(g.referral)} />}
          <Row label="Rent, bills and other costs" value={money(g.office)} />
          <Row label="Total other costs" value={money(g.otherCosts)} strong testid="glance-other-total" />
        </div>

        <div>
          <div className="rounded-2xl p-4" style={{ background: `color-mix(in srgb, ${keptTone} 8%, white)`, border: `1px solid color-mix(in srgb, ${keptTone} 28%, white)` }}>
            <div className="text-[11.5px] font-bold uppercase tracking-[.1em]" style={{ color: keptTone }}>What we kept in {g.label}</div>
            <div className="font-display text-[30px] font-semibold leading-tight" style={{ color: keptTone }} data-testid="glance-kept">{g.kept < 0 ? '− ' : ''}{money(Math.abs(g.kept))}</div>
            <div className="text-[12.5px] text-[var(--muted)]">{money(g.received)} received − {money(g.staffTotal)} staff − {money(g.otherCosts)} other costs</div>
          </div>

          <div className="text-[11.5px] font-bold uppercase tracking-[.1em] mt-5" style={{ color: INK }}>In the account</div>
          <Row label="Cash and bank today" value={money(g.accountNow)} testid="glance-account" />
          {g.accountAtEnd !== null && <Row sub label={`…at the end of ${g.label}`} value={money(g.accountAtEnd)} testid="glance-account-end" />}

          <div className="text-[11.5px] font-bold uppercase tracking-[.1em] mt-5" style={{ color: AMBER }}>Still on its way</div>
          <Row label={`Still to come in from ${g.label} clients`} value={money(g.laterFromClients.amount)} tone={AMBER} testid="glance-later"
            hint={g.laterFromClients.files ? `${g.laterFromClients.files} client${g.laterFromClients.files === 1 ? '' : 's'} have not paid in full yet` : 'every client of that month has paid'} />
          {g.allOwed.amount > g.laterFromClients.amount && <Row sub label="Owed by all clients, every month" value={money(g.allOwed.amount)} />}
          <Row label="Salary still to be paid out" value={`− ${money(g.stillToPay.amount)}`} tone={RED} testid="glance-topay"
            hint={g.stillToPay.staff ? `${g.stillToPay.staff} staff, from every pay run not yet paid` : 'nothing waiting'} />
          <Row label="The account would hold, once both happen" value={money(g.afterBoth)} strong testid="glance-after" hint="today’s balance + what clients will still pay − salary still to pay" />
        </div>
      </div>
    </div>
  );
}
