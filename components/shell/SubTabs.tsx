'use client';
import type { ReactNode } from 'react';

// Two related screens that share one place in the left menu: a small switch on top, and each screen keeps its own address.
export function SubTabs({ current, items, go, children }: { current: string; items: [string, string][]; go: (id: string) => void; children: ReactNode }) {
  return (
    <div data-testid="subtabs">
      <div className="mb-4 no-print">
        <div className="seg">
          {items.map(([id, label]) => <button key={id} className={current === id ? 'on' : ''} data-testid={`subtab-${id}`} onClick={() => go(id)}>{label}</button>)}
        </div>
      </div>
      {children}
    </div>
  );
}
