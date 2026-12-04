import { caseCharge, casePaid, closedOn, monthLabel, monthEnd } from './finance';
import { statementFor } from './profit';
import { payrollCostFor, estimateSalaryBill, unpaidSalaryTotal } from './payrollCalc';
import { totalFunds } from './dailybook';
import type { MoneyInput } from './money';

// ---------------------------------------------------------------------------
// "The month at a glance" — one month, one picture, in the order a manager asks:
// what came in, what went out (pay first), what we kept, what is in the account,
// and what is still on its way — in both directions. Salary, commission and bonus
// count in the month they were EARNED, paid or not, so adding one never seems to
// "disappear" until payday. Nothing is saved; it is worked out every time.
// ---------------------------------------------------------------------------

export interface PayPart { paid: number; toPay: number }
export interface Glance {
  month: string; label: string; isCurrent: boolean; isFuture: boolean; closed: boolean;
  received: number; receivedClients: number; receivedOther: number;
  salary: PayPart; commission: PayPart; bonus: PayPart;           // bonus = closed-case, step bonuses and appreciation
  advances: number;                                               // salary advances given in the month (recovered later from pay)
  staffPaid: number; staffToPay: number; staffTotal: number;
  runStatus: 'none' | 'Draft' | 'Approved' | 'Paid'; unpaidStaff: number;
  estimate: { amount: number; staff: number } | null;             // a rough salary bill when no pay run exists yet — NOT in the totals
  embassy: number; advertising: number; referral: number; office: number; otherCosts: number;
  totalOut: number; kept: number;
  accountNow: number; accountAtEnd: number | null;                // null when the month has not ended
  laterFromClients: { amount: number; files: number };           // still owed by clients whose files were opened this month
  allOwed: { amount: number; files: number };                     // still owed by every client
  stillToPay: { amount: number; staff: number };                  // salary not yet paid out, every month's pay run
  afterBoth: number;                                              // the account once this month's clients have paid and the unpaid pay has gone out
}

const r0 = (n: number) => Math.round(n);

export function glanceFor(month: string, d: MoneyInput, todayIso: string): Glance {
  const cur = todayIso.slice(0, 7);
  const st = statementFor(month, d, todayIso);
  const pc = payrollCostFor(month, d.transactions, d.payRuns);
  const end = monthEnd(month);
  const own = d.cases.filter(c => c.status !== 'Refused');
  const owed = (cs: typeof own) => { let amount = 0; let files = 0; cs.forEach(c => { const left = caseCharge(c) - casePaid(c); if (left > 0) { amount += left; files++; } }); return { amount: r0(amount), files }; };
  const later = owed(own.filter(c => closedOn(c).slice(0, 7) === month));
  const all = owed(own);
  const unpaid = unpaidSalaryTotal(d.payRuns);
  const accountNow = totalFunds(d.bankAccounts, d.transactions, d.transfers || [], todayIso);
  const accountAtEnd = end < todayIso ? totalFunds(d.bankAccounts, d.transactions, d.transfers || [], end) : null;
  const advances = st.advances;
  const otherCosts = st.passThrough + st.advertising + st.referral + st.office;
  return {
    month, label: monthLabel(month), isCurrent: month === cur, isFuture: month > cur, closed: d.monthlyClosings.some(c => c.month === month),
    received: st.totalIn, receivedClients: st.clientMoney, receivedOther: st.otherIncome,
    salary: { paid: pc.paid.Salary, toPay: pc.toPay.Salary },
    commission: { paid: pc.paid.Commission, toPay: pc.toPay.Commission },
    bonus: { paid: pc.paid.Bonus + pc.paid.Appreciation, toPay: pc.toPay.Bonus + pc.toPay.Appreciation },
    advances,
    staffPaid: st.staffPaid, staffToPay: st.staffToPay, staffTotal: st.staffTotal,
    runStatus: pc.runStatus || 'none', unpaidStaff: pc.unpaidStaff,
    estimate: !pc.hasRun && month <= cur ? estimateSalaryBill(d.team, month) : null,
    embassy: st.passThrough, advertising: st.advertising, referral: st.referral, office: st.office, otherCosts,
    totalOut: st.totalOut, kept: st.netProfit,
    accountNow, accountAtEnd,
    laterFromClients: later, allOwed: all, stillToPay: unpaid,
    afterBoth: r0(accountNow - unpaid.amount + later.amount),
  };
}
