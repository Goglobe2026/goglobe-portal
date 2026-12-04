'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Accounts } from './Accounts';
import { Reports } from './Reports';
import { DailyBook } from './DailyBook';
import { AccountsView } from './AccountsView';
import { LoansView } from './LoansView';
import { ProfitGrowth } from './ProfitGrowth';
import { MonthlyClosing } from './MonthlyClosing';

// Finance has five places, listed once in the left menu (nothing is repeated across the top of the page):
//   Money · Daily Book · Who Owes Us · Salaries & Bonuses · Monthly Report
// "payouts" is the old address of Money; "profit" and "closing" are two views of Monthly Report; "reports" is the old name of the Daily Book's last view.
export const FINANCE_TABS: string[] = ['money', 'accounts', 'billing', 'payouts', 'profit', 'closing', 'reports'];

export function FinanceFrame({ children }: { tab?: string; go?: (id: string) => void; children: ReactNode }) {
  return <div data-testid="finance-frame">{children}</div>;
}

const seg = (on: boolean) => (on ? 'on' : '');

/** Monthly Report: what we kept (Profit & growth) and locking the month (Month-end), one switch apart. */
export function MonthlyReport({ view, go }: { view: 'profit' | 'closing'; go: (id: string) => void }) {
  return (
    <div data-testid="monthly-report">
      <div className="mb-4 no-print">
        <div className="seg">
          <button className={seg(view === 'profit')} data-testid="mr-profit" onClick={() => go('profit')}>Profit &amp; growth</button>
          <button className={seg(view === 'closing')} data-testid="mr-closing" onClick={() => go('closing')}>Close the month</button>
        </div>
      </div>
      {view === 'profit' ? <ProfitGrowth /> : <MonthlyClosing />}
    </div>
  );
}

// Daily Book: write each day's money, see every account, track loans — and, last, the reports & set-up.
type BookView = 'daybook' | 'accounts' | 'loans' | 'banks';
const BOOK_VIEWS: BookView[] = ['daybook', 'accounts', 'loans', 'banks'];

function Setup({ go }: { go: (id: string) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <Reports openLoans={() => go('loans')} />
      <div className="mt-5 no-print">
        <button className="btn" onClick={() => setAll(v => !v)} data-testid="books-entries-toggle">{all ? '▾ Hide' : '▸ Show'} the full list of every entry</button>
        {all && <div className="mt-3" data-testid="books-entries"><Accounts /></div>}
      </div>
    </div>
  );
}

export function BooksAndBanks({ start = 'daybook', go }: { start?: BookView; go?: (id: string) => void }) {
  const [view, setView] = useState<BookView>(start);
  const goTo = go || (() => {});
  // a button elsewhere ("Loan…", "Account balances") asks for a particular view of the Daily Book
  useEffect(() => {
    try {
      const v = sessionStorage.getItem('books-view') as BookView | null;
      if (v) { sessionStorage.removeItem('books-view'); if (BOOK_VIEWS.includes(v)) setView(v); }
    } catch { /* ignore */ }
  }, []);
  return (
    <div>
      <div className="mb-4 no-print">
        <div className="seg">
          <button className={seg(view === 'daybook')} data-testid="books-daybook" onClick={() => setView('daybook')}>Today’s book</button>
          <button className={seg(view === 'accounts')} data-testid="books-accounts" onClick={() => setView('accounts')}>Accounts &amp; statements</button>
          <button className={seg(view === 'loans')} data-testid="books-loans" onClick={() => setView('loans')}>Loans</button>
          <button className={seg(view === 'banks')} data-testid="books-banks" onClick={() => setView('banks')}>Reports &amp; set-up</button>
        </div>
      </div>
      {view === 'daybook' && <DailyBook go={goTo} />}
      {view === 'accounts' && <AccountsView go={goTo} />}
      {view === 'loans' && <LoansView go={goTo} />}
      {view === 'banks' && <Setup go={(v) => setView(v as BookView)} />}
    </div>
  );
}
