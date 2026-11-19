'use client';
import { useState, useMemo, useEffect } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { DESTINATIONS, visaTypesFor, LEAD_STAGES, genId, today, fmtDate } from '@/lib/constants';
import { exportToCsv, parseCsv } from '@/lib/csv';
import { campaignStatus, matchesCampaignName } from '@/lib/campaigns';
import { normalizeCountry, normalizePlatformSource, normalizeImportPhone, guessColumnMapping, buildLeadsFromRows } from '@/lib/leadImport';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Modal, ModalTitle, ModalFoot, Field, SectionHead, EmptyState, Stamp } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { THEME, GROUPS, groupStats, totalStats, sortNewest, inTab, isFresh, isDue, followState, cityOf, type LeadTab, type CountryGroup, groupLook } from '@/lib/leadView';
import { LeadsTable } from './LeadsTable';
import { autoAssign, specialtyLabel } from '@/lib/specialty';
import { LeadsDashboard, type Preset } from './LeadsDashboard';
import { LeadDetails, type DetailAction } from './LeadDetails';
import type { Lead, FollowUpTemplate, Campaign } from '@/lib/types';

function waLink(phone: string, text: string) {
  const digits = (phone || '').replace(/[^0-9]/g, '').replace(/^0/, '92');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const PAGE_SIZE = 50;
const TAB_KEY = 'goglobe.leads.tab';
const TAB_LABEL: Record<LeadTab, string> = { dashboard: 'Dashboard', UK: 'UK', Schengen: 'Schengen', Other: 'Other countries', all: 'All leads' };
const TABS: LeadTab[] = ['dashboard', 'UK', 'Schengen', 'Other', 'all'];

export function Leads({ onConvert }: { onConvert: (lead: Lead) => void }) {
  const { leads, setLeads, team, campaigns, followUpTemplates, logActivity, cases, leadSources } = useAppData();
  const toast = useToast();
  const [tab, setTabState] = useState<LeadTab>('UK');
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showSheetSync, setShowSheetSync] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showEngagement, setShowEngagement] = useState(false);
  const [lostReasonFor, setLostReasonFor] = useState<string | null>(null);
  const [escalateFor, setEscalateFor] = useState<string | null>(null);
  const [showMaterialsFor, setShowMaterialsFor] = useState<string | null>(null);
  const [scheduleVisitFor, setScheduleVisitFor] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [msgLead, setMsgLead] = useState<Lead | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showQueue, setShowQueue] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [showCountryNotes, setShowCountryNotes] = useState(false);
  const [tourLeadId, setTourLeadId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [presets, setPresets] = useState<Set<Preset | 'engagement'>>(new Set());
  const [ukFirst, setUkFirst] = useState(true);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  // The clock for "5 min ago" and the NEW highlight: moves on by itself every minute.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNowMs(Date.now()), 60000); return () => clearInterval(t); }, []);
  const todayStr = today();

  // Remember which tab was open last time.
  useEffect(() => {
    try { const v = localStorage.getItem(TAB_KEY) as LeadTab | null; if (v && (TABS as string[]).includes(v)) setTabState(v); } catch { /* private window */ }
  }, []);
  function setTab(t: LeadTab) {
    setTabState(t);
    try { localStorage.setItem(TAB_KEY, t); } catch { /* ignore */ }
  }

  const assignable = team.filter((t: any) => ['Sales', 'Management'].includes(t.department) && (!t.employmentStatus || t.employmentStatus === 'Active'));
  const consultantName = (id: string) => team.find((t: any) => t.id === id)?.name || 'Unassigned';

  const by = useMemo(() => groupStats(leads, nowMs, todayStr), [leads, nowMs, todayStr]);
  const all = useMemo(() => totalStats(by), [by]);

  function isDueForEngagement(l: Lead) {
    if (['Converted', 'Lost'].includes(l.stage)) return false;
    if (!l.lastEngagementSent) return true;
    const days = Math.floor((nowMs - new Date(l.lastEngagementSent).getTime()) / 86400000);
    return days >= 15;
  }

  // Leads of the open tab, before the quick filters: this is what the filter counts are taken from.
  const tabLeads = useMemo(() => leads.filter(l => inTab(l, tab)), [leads, tab]);
  const counts = useMemo(() => ({
    new: tabLeads.filter(l => isFresh(l, nowMs, todayStr)).length,
    due: tabLeads.filter(l => isDue(l, todayStr)).length,
    waiting: tabLeads.filter(l => l.stage === 'New').length,
    unassigned: tabLeads.filter(l => !l.assignedTo && !['Converted', 'Lost'].includes(l.stage)).length,
    vip: tabLeads.filter(l => l.isVip).length,
    engagement: tabLeads.filter(isDueForEngagement).length,
  }), [tabLeads, nowMs, todayStr]);

  function sortValue(l: Lead, col: string): string | number {
    switch (col) {
      case 'name': return l.name.toLowerCase();
      case 'destination': return (l.destination || '').toLowerCase();
      case 'consultant': return consultantName(l.assignedTo).toLowerCase();
      case 'stage': return LEAD_STAGES.indexOf(l.stage as any);
      case 'nextFollowUp': return l.nextFollowUp || '9999';
      default: return '';
    }
  }
  function toggleSort(col: string) {
    if (sortColumn === col) setSortDirection(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortColumn(col); setSortDirection('asc'); }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/[^0-9]/g, '');
    const base = tabLeads.filter(l => {
      if (presets.has('new') && !isFresh(l, nowMs, todayStr)) return false;
      if (presets.has('due') && !isDue(l, todayStr)) return false;
      if (presets.has('waiting') && l.stage !== 'New') return false;
      if (presets.has('unassigned') && (l.assignedTo || ['Converted', 'Lost'].includes(l.stage))) return false;
      if (presets.has('vip') && !l.isVip) return false;
      if (presets.has('engagement') && !isDueForEngagement(l)) return false;
      if (q) {
        const nameMatch = l.name.toLowerCase().includes(q);
        const phoneMatch = qDigits.length > 0 && normalizePhone(l.phone).includes(normalizePhone(qDigits));
        const cityMatch = cityOf(l).toLowerCase().includes(q);
        if (!nameMatch && !phoneMatch && !cityMatch) return false;
      }
      return true;
    });
    if (sortColumn) {
      return [...base].sort((a, b) => {
        const av = sortValue(a, sortColumn), bv = sortValue(b, sortColumn);
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        return sortDirection === 'asc' ? cmp : -cmp;
      });
    }
    // Always: the latest lead on top. In "All leads" the UK ones come first (still newest on top inside).
    return sortNewest(base, { ukFirst: tab === 'all' && ukFirst });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabLeads, presets, search, sortColumn, sortDirection, ukFirst, tab, nowMs, todayStr, team]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageStart = (Math.min(page, totalPages) - 1) * PAGE_SIZE;
  const paginated = filtered.slice(pageStart, pageStart + PAGE_SIZE);
  useEffect(() => { setPage(1); }, [tab, presets, search, sortColumn, sortDirection, ukFirst]);

  function togglePreset(p: Preset | 'engagement') {
    setPresets(prev => { const n = new Set(prev); n.has(p) ? n.delete(p) : n.add(p); return n; });
  }
  function go(t: LeadTab, preset?: Preset) {
    setTab(t); setViewMode('list'); setSearch('');
    setPresets(preset ? new Set([preset]) : new Set());
  }

  function updateStage(id: string, stage: Lead['stage']) {
    setLeads(prev => prev.map(l => l.id === id ? { ...l, stage } : l));
    logActivity(`Lead moved to ${stage}`);
    if (stage === 'Lost') setLostReasonFor(id);
  }
  const setFollowUp = (id: string, date: string) => setLeads(prev => prev.map(l => l.id === id ? { ...l, nextFollowUp: date } : l));
  function autoAssignNow() {
    const only = new Set(tabLeads.map(l => l.id));
    const r = autoAssign(leads, assignable, cases, only);
    if (!r.assigned) { toast(r.skipped ? `No one on the right desk is free for ${r.skipped} lead${r.skipped === 1 ? '' : 's'} — set desks in HR, or assign by hand` : 'Nothing to assign'); return; }
    setLeads(r.leads);
    const parts = Object.entries(r.byDesk).map(([d, n]) => `${d}: ${n}`).join(' · ');
    toast(`Assigned ${r.assigned} lead${r.assigned === 1 ? '' : 's'} (${parts})${r.skipped ? ` — ${r.skipped} left, no one on that desk` : ''}`);
  }
  const assignTo = (id: string, staffId: string) => setLeads(prev => prev.map(l => l.id === id ? { ...l, assignedTo: staffId } : l));
  const toggleVip = (id: string) => setLeads(prev => prev.map(x => x.id === id ? { ...x, isVip: !x.isVip } : x));
  function toggleSelect(id: string) {
    setSelected(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  }
  function toggleSelectAll() {
    // Select-all only applies to the current page — silently selecting hundreds of
    // leads across every page would be a risky footgun for the bulk action that follows.
    const pageIds = paginated.map(l => l.id);
    const allPageSelected = pageIds.length > 0 && pageIds.every(id => selected.has(id));
    setSelected(prev => {
      const next = new Set(prev);
      if (allPageSelected) pageIds.forEach(id => next.delete(id));
      else pageIds.forEach(id => next.add(id));
      return next;
    });
  }
  const selectedLeads = leads.filter(l => selected.has(l.id));
  const detailsLead = detailsId ? leads.find(l => l.id === detailsId) || null : null;

  function exportLeads() {
    const ok = exportToCsv('goglobe-leads', sortNewest(leads, { ukFirst: true }).map(l => ({
      Name: l.name, Phone: l.phone, Country: l.destination, City: cityOf(l), Source: l.source, Campaign: l.campaign,
      'Visa Type': l.visaType, Stage: l.stage, 'Assigned To': consultantName(l.assignedTo),
      'Created': l.createdAt, 'Next Follow-up': l.nextFollowUp, 'Last Contacted': l.lastContacted, Notes: l.notes,
    })));
    if (!ok) toast('No leads yet to export');
  }

  function onDetailAction(l: Lead, a: DetailAction) {
    if (a === 'messages') setMsgLead(l);
    else if (a === 'materials') setShowMaterialsFor(l.id);
    else if (a === 'escalate') setEscalateFor(l.id);
    else if (a === 'resolve') setLeads(prev => prev.map(x => x.id === l.id ? { ...x, escalationResolved: true } : x));
    else if (a === 'visit') setScheduleVisitFor(l.id);
    else if (a === 'tour') setTourLeadId(l.id);
  }

  const waHref = (l: Lead) => waLink(l.phone, pickFollowUpMessage(l, followUpTemplates));
  const topBtn: React.CSSProperties = { background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.55)', borderRadius: 6, fontWeight: 700, fontSize: 12.5, padding: '7px 12px', cursor: 'pointer' };
  const chip = (on: boolean, color: string): React.CSSProperties => ({
    background: on ? color : '#fff', color: on ? '#fff' : '#33445C', border: `1px solid ${on ? color : '#C5CCD8'}`,
    borderRadius: 999, fontWeight: 700, fontSize: 12, padding: '5px 12px', cursor: 'pointer', whiteSpace: 'nowrap',
  });
  const linkBtn: React.CSSProperties = { background: 'none', border: 'none', color: THEME.teal, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', padding: '4px 6px' };
  const isList = tab !== 'dashboard';

  const tabNumbers = (t: LeadTab) => {
    if (t === 'dashboard') return null;
    const s = t === 'all' ? all : by[t as CountryGroup];
    return s;
  };

  return (
    <div className="arial-scope" data-testid="leads-root" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
      {/* Title bands, like the Go Globe lead sheet */}
      <div style={{ background: THEME.navy, color: '#fff', borderRadius: '10px 10px 0 0', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 380px', minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '.01em' }}>GO GLOBE CONSULTANTS — CLIENT LEAD MANAGEMENT</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button style={{ ...topBtn, background: '#fff', color: THEME.navy, border: '1px solid #fff' }} onClick={() => setShowNew(true)}>+ New lead</button>
          <button style={topBtn} onClick={() => setShowSheetSync(true)}>Sync from Google Sheet</button>
          <button style={topBtn} onClick={() => setShowImport(true)}>Import CSV</button>
          <button style={topBtn} onClick={exportLeads}>Export CSV</button>
        </div>
      </div>
      <div style={{ background: THEME.teal, color: '#fff', fontSize: 12.5, padding: '7px 18px' }} data-testid="leads-subbar">
        Leads • Follow-ups • Assignments • Client profile &nbsp;|&nbsp; <b>{all.total}</b> leads &nbsp;·&nbsp; <b>{all.fresh}</b> new &nbsp;·&nbsp; <b>{all.waiting}</b> not contacted &nbsp;·&nbsp; <b>{all.due}</b> follow-ups due
      </div>

      {/* Country tabs: UK first, with the numbers that matter on each */}
      <div role="tablist" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 0, background: '#E4E9F0', borderLeft: '1px solid #D5DCE6', borderRight: '1px solid #D5DCE6' }}>
        {TABS.map(t => {
          const s = tabNumbers(t);
          const on = tab === t;
          const accent = t === 'UK' ? THEME.uk.solid : t === 'Schengen' ? THEME.schengen.solid : t === 'Other' ? THEME.other.solid : THEME.navy;
          return (
            <button key={t} role="tab" aria-selected={on} data-testid={`tab-${t}`} onClick={() => go(t)}
              style={{ textAlign: 'left', cursor: 'pointer', border: 'none', borderTop: `4px solid ${on ? accent : 'transparent'}`, borderRight: '1px solid #D5DCE6', background: on ? '#fff' : t === 'UK' ? '#FFF8E1' : 'transparent', padding: '9px 14px 8px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13, color: on ? THEME.navy : '#33445C', whiteSpace: 'nowrap' }}>
                {TAB_LABEL[t]}
                {t === 'UK' && <span style={{ fontSize: 9, fontWeight: 800, color: '#7A5200', background: THEME.uk.bg, border: `1px solid ${THEME.uk.line}`, borderRadius: 4, padding: '0 4px', letterSpacing: '.05em' }}>PRIORITY</span>}
              </div>
              {s ? (
                <>
                  <div style={{ fontSize: 22, fontWeight: 700, color: accent, lineHeight: 1.15 }} data-testid={`tab-count-${t}`}>{s.total}</div>
                  <div style={{ fontSize: 11.5, color: '#51627A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {s.fresh > 0 ? <b style={{ color: THEME.fresh.fg }}>● {s.fresh} new</b> : <span>0 new</span>}{' · '}{s.due} due
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 22, lineHeight: 1.15 }}>📊</div>
                  <div style={{ fontSize: 11.5, color: '#51627A' }}>Overview of everything</div>
                </>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'dashboard' && (
        <LeadsDashboard
          leads={leads} leadSources={leadSources} team={team} nowMs={nowMs} todayStr={todayStr}
          onGo={go} onOpenLead={l => setDetailsId(l.id)}
          extra={<AgentPerformanceReport leads={leads} team={team} />}
        />
      )}

      {isList && (
        <>
          <div style={{ background: '#fff', border: '1px solid #D5DCE6', borderTop: 'none', padding: '10px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, phone or city…" style={{ width: 240, padding: '6px 10px', fontSize: 13 }} data-testid="leads-search" />
            <button style={chip(presets.has('new'), THEME.fresh.line)} onClick={() => togglePreset('new')} data-testid="chip-new">New {counts.new > 0 && `(${counts.new})`}</button>
            <button style={chip(presets.has('due'), '#B5433A')} onClick={() => togglePreset('due')} data-testid="chip-due">Follow-ups due {counts.due > 0 && `(${counts.due})`}</button>
            <button style={chip(presets.has('waiting'), '#1F4E79')} onClick={() => togglePreset('waiting')} data-testid="chip-waiting">Not contacted {counts.waiting > 0 && `(${counts.waiting})`}</button>
            <button style={chip(presets.has('unassigned'), '#9A6700')} onClick={() => togglePreset('unassigned')} data-testid="chip-unassigned">No consultant {counts.unassigned > 0 && `(${counts.unassigned})`}</button>
            <button style={chip(presets.has('vip'), '#C9922E')} onClick={() => togglePreset('vip')}>★ VIP</button>
            <button style={chip(presets.has('engagement'), THEME.navy)} onClick={() => togglePreset('engagement')}>Due for engagement {counts.engagement > 0 && `(${counts.engagement})`}</button>
            <span style={{ flex: 1 }} />
            {counts.unassigned > 0 && <button style={linkBtn} data-testid="auto-assign" onClick={autoAssignNow} title="Gives every lead without a consultant to the right desk’s person, sharing the work evenly">⚡ Auto-assign by desk ({counts.unassigned})</button>}
            <button style={linkBtn} onClick={() => setViewMode(viewMode === 'list' ? 'calendar' : 'list')}>{viewMode === 'list' ? '📅 Calendar view' : '☰ List view'}</button>
            <button style={linkBtn} onClick={() => setShowCountryNotes(true)}>🌍 Country updates</button>
            <button style={linkBtn} onClick={() => setShowTemplates(true)}>✉ Follow-up messages</button>
          </div>

          <div style={{ background: '#F6F8FB', border: '1px solid #D5DCE6', borderTop: 'none', padding: '6px 14px', fontSize: 12, color: '#51627A', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }} data-testid="sort-note">
            {sortColumn
              ? <>Sorted by {sortColumn === 'nextFollowUp' ? 'follow-up' : sortColumn === 'consultant' ? 'consultant' : sortColumn}. <button style={{ ...linkBtn, padding: 0 }} onClick={() => setSortColumn(null)}>↺ Back to latest first</button></>
              : <><b style={{ color: THEME.fresh.fg }}>●</b> Latest leads are always on top; <span style={{ background: THEME.fresh.bg, border: `1px solid ${THEME.fresh.line}`, borderRadius: 4, padding: '0 6px', fontWeight: 700, color: THEME.fresh.fg }}>green rows</span> are new in the last 48 hours.</>}
            {tab === 'all' && !sortColumn && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, color: '#33445C', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                <input type="checkbox" checked={ukFirst} onChange={e => setUkFirst(e.target.checked)} data-testid="uk-first" /> UK first
              </label>
            )}
            <span style={{ marginLeft: 'auto' }}>{filtered.length} shown</span>
          </div>

          {selected.size > 0 && (
            <div style={{ background: '#EAF1FA', border: '1px solid #D5DCE6', borderTop: 'none', padding: '8px 14px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <b style={{ fontSize: 12.5, color: THEME.navy }}>{selected.size} selected</b>
              <button className="btn btn-sm" style={{ background: '#1FA463', color: '#fff', borderColor: 'transparent' }} onClick={() => setShowQueue(true)}>WhatsApp follow-up</button>
              <button className="btn btn-sm" style={{ background: THEME.navy, color: '#fff', borderColor: 'transparent' }} onClick={() => setShowEngagement(true)}>Send engagement update</button>
              <select className="btn btn-sm" style={{ width: 'auto' }} defaultValue="" onChange={e => {
                if (!e.target.value) return;
                setLeads(prev => prev.map(l => selected.has(l.id) ? { ...l, assignedTo: e.target.value } : l));
                toast(`Assigned ${selected.size} lead${selected.size === 1 ? '' : 's'}`);
                setSelected(new Set());
                e.target.value = '';
              }}>
                <option value="">Assign to…</option>
                {assignable.map((t: any) => <option key={t.id} value={t.id}>{t.name}{t.specialties?.length ? ` — ${specialtyLabel(t)}` : ''}</option>)}
              </select>
              <button style={linkBtn} onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          )}

          {viewMode === 'calendar' && <div style={{ marginTop: 12 }}><FollowUpCalendar leads={tabLeads} /></div>}

          {viewMode === 'list' && (!filtered.length ? (
            <div style={{ background: '#fff', border: '1px solid #D5DCE6', borderTop: 'none', borderRadius: '0 0 10px 10px', padding: '34px 16px', textAlign: 'center', color: '#51627A' }} data-testid="leads-empty">
              <div style={{ fontWeight: 700, fontSize: 15, color: THEME.navy, marginBottom: 4 }}>{leads.length ? 'No leads match this view' : 'No leads yet'}</div>
              <div style={{ fontSize: 13 }}>{leads.length ? 'Try another tab or clear the filters above.' : 'Add your first enquiry, or paste your ad sheet link under “Sync from Google Sheet”.'}</div>
            </div>
          ) : (
            <LeadsTable
              rows={paginated} startIndex={pageStart} showCountry={tab === 'all' || tab === 'Other'}
              selected={selected} assignable={assignable.map((t: any) => ({ id: t.id, name: t.name, specialties: t.specialties }))}
              nowMs={nowMs} todayStr={todayStr} leadSources={leadSources} cases={cases}
              sortColumn={sortColumn} sortDirection={sortDirection} onSort={toggleSort}
              onToggle={toggleSelect} onToggleAll={toggleSelectAll}
              onStage={updateStage} onAssign={assignTo} onFollowUp={setFollowUp} onVip={toggleVip}
              onDetails={l => setDetailsId(l.id)} onConvert={onConvert} waHref={waHref}
            />
          ))}

          {viewMode === 'list' && filtered.length > 0 && (
            <div className="flex items-center justify-between mt-3.5" style={{ fontSize: 12.5, color: '#51627A' }}>
              <div>Showing {pageStart + 1}–{Math.min(pageStart + PAGE_SIZE, filtered.length)} of {filtered.length}</div>
              <div className="flex items-center gap-2">
                <button className="btn btn-sm" disabled={page === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Previous</button>
                <span>Page {Math.min(page, totalPages)} of {totalPages}</span>
                <button className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next →</button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal open={showNew} onClose={() => setShowNew(false)}>
        <div className="arial-scope"><NewLeadForm onClose={() => setShowNew(false)} assignable={assignable} campaigns={campaigns} defaultDest={tab === 'UK' || tab === 'Schengen' ? tab : undefined} /></div>
      </Modal>

      <Modal open={showImport} onClose={() => setShowImport(false)} wide>
        <div className="arial-scope"><ImportLeadsForm onClose={() => setShowImport(false)} /></div>
      </Modal>

      <Modal open={showSheetSync} onClose={() => setShowSheetSync(false)}>
        <div className="arial-scope"><SheetSyncForm onClose={() => setShowSheetSync(false)} /></div>
      </Modal>

      <Modal open={showTemplates} onClose={() => setShowTemplates(false)} wide>
        <div className="arial-scope"><FollowUpTemplatesManager onClose={() => setShowTemplates(false)} /></div>
      </Modal>

      <Modal open={showEngagement} onClose={() => { setShowEngagement(false); }} wide>
        {showEngagement && <div className="arial-scope"><EngagementBroadcast leads={leads.filter(l => selected.has(l.id))} onClose={() => { setShowEngagement(false); setSelected(new Set()); }} /></div>}
      </Modal>

      <Modal open={!!detailsLead} onClose={() => setDetailsId(null)}>
        {detailsLead && (
          <div className="arial-scope">
            <LeadDetails lead={detailsLead} leadSources={leadSources} waHref={waHref(detailsLead)}
              onAction={a => onDetailAction(detailsLead, a)}
              onConvert={() => { setDetailsId(null); onConvert(detailsLead); }}
              onClose={() => setDetailsId(null)} />
          </div>
        )}
      </Modal>

      <Modal open={!!msgLead} onClose={() => setMsgLead(null)}>
        {msgLead && <div className="arial-scope"><MessageLog lead={leads.find(x => x.id === msgLead.id) || msgLead} onClose={() => setMsgLead(null)} /></div>}
      </Modal>

      <Modal open={showQueue} onClose={() => { setShowQueue(false); setSelected(new Set()); }} wide>
        {showQueue && <div className="arial-scope"><WhatsAppQueue leads={selectedLeads} onClose={() => { setShowQueue(false); setSelected(new Set()); }} /></div>}
      </Modal>

      <Modal open={!!tourLeadId} onClose={() => setTourLeadId(null)}>
        {tourLeadId && <div className="arial-scope"><AddToTourModal leadId={tourLeadId} onClose={() => setTourLeadId(null)} /></div>}
      </Modal>

      <Modal open={showCountryNotes} onClose={() => setShowCountryNotes(false)} wide>
        <div className="arial-scope"><CountryNotesPanel onClose={() => setShowCountryNotes(false)} /></div>
      </Modal>

      <Modal open={!!lostReasonFor} onClose={() => setLostReasonFor(null)}>
        {lostReasonFor && <div className="arial-scope"><LostReasonForm leadId={lostReasonFor} onClose={() => setLostReasonFor(null)} /></div>}
      </Modal>

      <Modal open={!!escalateFor} onClose={() => setEscalateFor(null)}>
        {escalateFor && <div className="arial-scope"><EscalateForm leadId={escalateFor} onClose={() => setEscalateFor(null)} /></div>}
      </Modal>

      <Modal open={!!showMaterialsFor} onClose={() => setShowMaterialsFor(null)}>
        {showMaterialsFor && <div className="arial-scope"><SendMaterialsForm leadId={showMaterialsFor} onClose={() => setShowMaterialsFor(null)} /></div>}
      </Modal>

      <Modal open={!!scheduleVisitFor} onClose={() => setScheduleVisitFor(null)}>
        {scheduleVisitFor && <div className="arial-scope"><ScheduleVisitForm leadId={scheduleVisitFor} onClose={() => setScheduleVisitFor(null)} /></div>}
      </Modal>
    </div>
  );
}

function WhatsAppQueue({ leads, onClose }: { leads: Lead[]; onClose: () => void }) {
  const { setLeads, followUpTemplates } = useAppData();
  const [index, setIndex] = useState(0);
  const current = leads[index];
  const done = index >= leads.length;

  function markContactedAndNext() {
    const followUpNumberJustSent = current.messages.length + 1;
    const suggestedNext = suggestedNextFollowUpDate(followUpNumberJustSent, followUpTemplates);
    setLeads(prev => prev.map(l => l.id === current.id
      ? { ...l, lastContacted: today(), nextFollowUp: suggestedNext, messages: [...l.messages, { date: today(), text: 'Followed up via WhatsApp', direction: 'Out' as const, responded: null }] }
      : l));
    setIndex(i => i + 1);
  }
  function skip() { setIndex(i => i + 1); }

  if (done) {
    return (
      <>
        <ModalTitle>All done</ModalTitle>
        <p style={{ marginBottom: 16 }}>You&apos;ve gone through all {leads.length} selected leads.</p>
        <ModalFoot><button className="btn btn-primary" onClick={onClose}>Close</button></ModalFoot>
      </>
    );
  }

  return (
    <>
      <div className="flex justify-between items-center mb-1">
        <ModalTitle>WhatsApp follow-up queue</ModalTitle>
        <span className="text-[12.5px] text-[var(--muted)] font-mono-ui">{index + 1} of {leads.length}</span>
      </div>
      <div className="flex gap-1 mb-4">
        {leads.map((_, i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= index ? 'var(--navy)' : 'var(--line)' }} />
        ))}
      </div>
      <div className="card mb-4">
        <div className="font-display font-semibold text-lg">{current.name}</div>
        <div className="text-[var(--muted)] text-sm mt-1">{current.destination} · {current.visaType} · {current.stage}</div>
        <div className="font-mono-ui text-sm mt-1">{current.phone}</div>
        {current.notes && <div className="text-sm mt-3 text-[var(--muted)]" style={{ whiteSpace: 'pre-line' }}>{current.notes}</div>}
      </div>
      <a
        className="btn btn-primary w-full mb-3 text-center block"
        style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)' }}
        target="_blank"
        href={waLink(current.phone, pickFollowUpMessage(current, followUpTemplates))}
      >
        Open WhatsApp for {current.name}
      </a>
      <div className="text-[11.5px] text-[var(--faint)] mb-3">
        Marking this contacted will schedule the next follow-up for <b>{fmtDate(suggestedNextFollowUpDate(current.messages.length + 1, followUpTemplates))}</b>.
      </div>
      <ModalFoot>
        <button className="btn" onClick={skip}>Skip</button>
        <button className="btn btn-primary" onClick={markContactedAndNext}>Mark contacted &amp; next</button>
      </ModalFoot>
    </>
  );
}

function normalizePhone(p: string) { return (p || '').replace(/[^0-9]/g, '').replace(/^92/, '0'); }

// After sending the Nth follow-up, suggests when the (N+1)th should happen,
// based on the cadence set in Follow-up Messages — falls back to a
// reasonable 3-day gap if that stage was never configured.
function suggestedNextFollowUpDate(followUpNumberJustSent: number, templates: FollowUpTemplate[]): string {
  const template = templates.find(t => t.followUpNumber === followUpNumberJustSent);
  const days = template?.daysUntilNext ?? 3;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Picks the right message for wherever this lead is in the follow-up
// sequence — 1st contact gets the "1st follow-up" template, 2nd gets the
// "2nd" one, and so on. Falls back to a sensible generic message if no
// template has been written for that stage yet, so this never blocks
// someone from reaching out.
function pickFollowUpMessage(lead: Lead, templates: FollowUpTemplate[]): string {
  const followUpNumber = lead.messages.length + 1;
  const exact = templates.find(t => t.followUpNumber === followUpNumber);
  if (exact) return exact.message.replace(/\{name\}/gi, lead.name).replace(/\{destination\}/gi, lead.destination);
  // Beyond the highest numbered template written, keep reusing the last one
  const highest = [...templates].sort((a, b) => b.followUpNumber - a.followUpNumber)[0];
  if (highest && followUpNumber > highest.followUpNumber) {
    return highest.message.replace(/\{name\}/gi, lead.name).replace(/\{destination\}/gi, lead.destination);
  }
  return `Hello ${lead.name}, this is GoGlobe Consultant regarding your ${lead.destination} visa enquiry. Is now a good time to talk?`;
}

function NewLeadForm({ onClose, assignable, campaigns, defaultDest }: any) {
  const { leads, cases, setLeads, logActivity } = useAppData();
  const toast = useToast();
  const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [source, setSource] = useState('WhatsApp'); const [campaign, setCampaign] = useState('');
  const [dest, setDest] = useState<string>(defaultDest || DESTINATIONS[0]); const [visaType, setVisaType] = useState(visaTypesFor(defaultDest || DESTINATIONS[0])[0]);
  const [city, setCity] = useState('');
  const [assignedTo, setAssignedTo] = useState(assignable[0]?.id || ''); const [notes, setNotes] = useState('');
  const [nextFollowUp, setNextFollowUp] = useState(today());

  const normalizedInput = normalizePhone(phone);
  const duplicateLead = normalizedInput.length >= 7 ? leads.find((l: Lead) => normalizePhone(l.phone) === normalizedInput) : null;
  const duplicateCase = normalizedInput.length >= 7 ? cases.find((c: any) => normalizePhone(c.phone) === normalizedInput) : null;

  function save() {
    if (!name.trim()) { toast('Enter a name'); return; }
    setLeads((prev: Lead[]) => [...prev, {
      id: genId('ld'), name, phone, source, campaign, destination: dest, visaType, stage: 'New',
      assignedTo, createdAt: today(), receivedAt: new Date().toISOString(), ...(city.trim() ? { city: city.trim() } : {}),
      notes, messages: [], nextFollowUp, lastContacted: '',
      escalated: false, escalationReason: '', escalationResolved: false, lostReason: '',
      interestLevel: 'Unrated', isVip: false, occupation: '', lastEngagementSent: '',
    }]);
    logActivity(`New lead: ${name}`);
    toast('Lead added');
    onClose();
  }

  return (
    <>
      <ModalTitle>New lead</ModalTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name"><input value={name} onChange={e => setName(e.target.value)} placeholder="Client name" /></Field>
        <Field label="Phone / WhatsApp"><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="03XX XXXXXXX" /></Field>
      </div>
      {(duplicateLead || duplicateCase) && (
        <div className="card mb-3" style={{ background: 'var(--gold-50)' }}>
          <div className="text-[12.5px]" style={{ color: '#6b4e10' }}>
            ⚠ This phone number already exists {duplicateLead ? `as a lead for ${duplicateLead.name}` : ''}{duplicateLead && duplicateCase ? ' and ' : ''}{duplicateCase ? `as a case for ${duplicateCase.name}` : ''}. You can still save this — just worth checking it's not the same person before two people end up chasing them separately.
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Source">
          <select value={source} onChange={e => setSource(e.target.value)}>
            {['WhatsApp', 'Website', 'Facebook', 'Instagram', 'Referral', 'Walk-in'].map(s => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Campaign (if any)">
          <select value={campaign} onChange={e => setCampaign(e.target.value)}>
            <option value="">— None —</option>
            {campaigns.filter((c: any) => campaignStatus(c) !== 'Closed').map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Destination">
          <select value={dest} onChange={e => { setDest(e.target.value); setVisaType(visaTypesFor(e.target.value)[0]); }}>
            {DESTINATIONS.map(d => <option key={d}>{d}</option>)}
          </select>
        </Field>
        <Field label="Visa type">
          <select value={visaType} onChange={e => setVisaType(e.target.value)}>
            {visaTypesFor(dest).map(v => <option key={v}>{v}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City"><input value={city} onChange={e => setCity(e.target.value)} placeholder="e.g. Lahore" /></Field>
        <Field label="Next follow-up"><input type="date" value={nextFollowUp} onChange={e => setNextFollowUp(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <Field label="Assign to">
          <select value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
            {assignable.map((t: any) => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Notes"><textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save lead</button>
      </ModalFoot>
    </>
  );
}

function MessageLog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { setLeads } = useAppData();
  const [text, setText] = useState(''); const [direction, setDirection] = useState<'In' | 'Out'>('In');
  const toast = useToast();

  function add() {
    if (!text.trim()) { toast('Enter a message'); return; }
    setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, messages: [...l.messages, { date: today(), text, direction, responded: null }] } : l));
    setText('');
  }
  function setResponded(messageIndex: number, responded: 'Yes' | 'No') {
    setLeads(prev => prev.map(l => l.id === lead.id
      ? { ...l, messages: l.messages.map((m, i) => i === messageIndex ? { ...m, responded: m.responded === responded ? null : responded } : m) }
      : l));
  }
  const current = useAppData().leads.find(l => l.id === lead.id) || lead;

  return (
    <>
      <ModalTitle>Message log — {lead.name}</ModalTitle>
      {current.notes && (
        <div className="card mb-3.5" style={{ background: 'var(--navy-50)', padding: '10px 14px' }}>
          <div className="text-[11px] uppercase tracking-wide font-semibold text-[var(--muted)] mb-1">What they told us on the form</div>
          <div className="text-[13px] leading-relaxed" style={{ whiteSpace: 'pre-line' }}>{current.notes}</div>
        </div>
      )}
      <div className="max-h-64 overflow-auto mb-3.5">
        {current.messages.length ? current.messages.map((m, i) => (
          <div key={i} className="flex gap-2.5 py-2 border-b last:border-0 items-start" style={{ borderColor: 'var(--line)' }}>
            <Stamp text={m.direction === 'In' ? 'New' : 'Active'} className="!transform-none" />
            <span className="flex-1">
              {m.text}<div className="font-mono-ui text-xs mt-0.5">{m.date}</div>
              {m.direction === 'Out' && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-[11px] text-[var(--faint)]">Did they respond?</span>
                  <button className="btn btn-sm" style={m.responded === 'Yes' ? { background: 'var(--green)', color: '#fff' } : {}} onClick={() => setResponded(i, 'Yes')}>Yes</button>
                  <button className="btn btn-sm" style={m.responded === 'No' ? { background: 'var(--red)', color: '#fff' } : {}} onClick={() => setResponded(i, 'No')}>No</button>
                </div>
              )}
            </span>
          </div>
        )) : <div className="text-[var(--muted)] py-2.5">No messages logged yet.</div>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Direction">
          <select value={direction} onChange={e => setDirection(e.target.value as any)}>
            <option value="In">Inbound</option><option value="Out">Outbound</option>
          </select>
        </Field>
        <Field label="Message"><input value={text} onChange={e => setText(e.target.value)} placeholder="What was said" /></Field>
      </div>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn btn-primary" onClick={add}>Add to log</button>
      </ModalFoot>
    </>
  );
}

function FollowUpCalendar({ leads }: { leads: Lead[] }) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const byDay: Record<string, Lead[]> = {};
  leads.forEach(l => { if (l.nextFollowUp && l.nextFollowUp.slice(0, 7) === month) { (byDay[l.nextFollowUp] ||= []).push(l); } });

  return (
    <div className="card mb-4">
      <div className="flex items-center justify-between mb-3.5">
        <button className="btn btn-sm" onClick={() => { const d = new Date(y, m - 2, 1); setMonth(d.toISOString().slice(0, 7)); setSelectedDay(null); }}>‹ Prev</button>
        <div className="font-display font-semibold text-[15px]">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>
        <button className="btn btn-sm" onClick={() => { const d = new Date(y, m, 1); setMonth(d.toISOString().slice(0, 7)); setSelectedDay(null); }}>Next ›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-1.5">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="font-mono-ui text-[10.5px] text-[var(--faint)] text-center">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: startPad }).map((_, i) => <div key={'pad' + i} />)}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const d = i + 1;
          const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const dayLeads = byDay[dateStr] || [];
          const isToday = dateStr === today();
          const isSelected = dateStr === selectedDay;
          return (
            <div key={d} onClick={() => setSelectedDay(dayLeads.length ? dateStr : null)}
              className="rounded-[10px] p-1.5 min-h-16 cursor-pointer transition-shadow hover:shadow-sm"
              style={{ border: `1px solid ${isSelected ? 'var(--navy)' : isToday ? 'var(--navy-light)' : 'var(--line)'}`, background: isSelected ? 'var(--navy-50)' : isToday ? '#F7FBF9' : '#fff' }}>
              <div className="font-mono-ui text-[11px]" style={{ color: isToday ? 'var(--navy)' : 'var(--muted)', fontWeight: isToday ? 700 : 500 }}>{d}</div>
              <div className="flex flex-wrap gap-0.5 mt-1">
                {dayLeads.slice(0, 4).map(l => <span key={l.id} title={l.name} className="w-[7px] h-[7px] rounded-full" style={{ background: 'var(--red)' }} />)}
                {dayLeads.length > 4 && <span className="font-mono-ui text-[9.5px] text-[var(--faint)]">+{dayLeads.length - 4}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[11.5px] text-[var(--faint)] mt-2.5">Red dots show leads due for follow-up that day. Click a day to see who.</div>
      {selectedDay && (
        <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--line)' }}>
          <div className="text-[12.5px] font-semibold mb-2">Follow-ups due {fmtDate(selectedDay)}</div>
          {(byDay[selectedDay] || []).map(l => (
            <div key={l.id} className="flex justify-between items-center py-1.5 text-[13px]">
              <span>{l.name} <span className="text-[var(--muted)] text-[11px]">— {l.destination}</span></span>
              <Stamp text={l.stage} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AddToTourModal({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { leads, groupTours, tourMembers, setTourMembers, setLeads, logActivity } = useAppData();
  const toast = useToast();
  const lead = leads.find(l => l.id === leadId)!;
  const [tourId, setTourId] = useState(groupTours[0]?.id || '');

  function genMemberCode(tourCode: string, tId: string) {
    const n = tourMembers.filter(m => m.tourId === tId).length + 1;
    return `GG-${tourCode}-${String(n).padStart(3, '0')}`;
  }

  function save() {
    if (!tourId) { toast('Create a group tour first'); return; }
    const tour = groupTours.find(t => t.id === tourId)!;
    const referenceCode = genMemberCode(tour.tourCode, tourId);
    setTourMembers(prev => [...prev, {
      id: genId('tmb'), tourId, referenceCode, name: lead.name, fatherName: '', phone: lead.phone, whatsapp: lead.phone,
      email: '', cnic: '', passportNumber: '', passportExpiry: '', nationality: 'Pakistani', emergencyContact: '',
      address: '', paid: 0, totalDue: tour.packagePrice, status: 'Registered', bookingDate: today(),
    }]);
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, stage: 'Converted' } : l));
    logActivity(`${lead.name} registered for tour: ${tour.name}`);
    toast('Added to tour — reference code generated');
    onClose();
  }

  if (!groupTours.length) {
    return (
      <>
        <ModalTitle>No group tours yet</ModalTitle>
        <p style={{ marginBottom: 16 }}>Create a group tour first from the Group Tours tab, then come back and add this lead to it.</p>
        <ModalFoot><button className="btn btn-primary" onClick={onClose}>Close</button></ModalFoot>
      </>
    );
  }

  return (
    <>
      <ModalTitle>Add to group tour — {lead.name}</ModalTitle>
      <Field label="Which tour">
        <select value={tourId} onChange={e => setTourId(e.target.value)}>
          {groupTours.map(t => <option key={t.id} value={t.id}>{t.name} ({t.tourCode})</option>)}
        </select>
      </Field>
      <div className="text-[11.5px] text-[var(--faint)] -mt-1 mb-3">This creates a traveler registration with a verification code — the lead moves to Converted, same as when a lead becomes a visa case.</div>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Register for this tour</button>
      </ModalFoot>
    </>
  );
}

function CountryNotesPanel({ onClose }: { onClose: () => void }) {
  const { countryNotes, setCountryNotes } = useAppData();
  const toast = useToast();
  const [country, setCountry] = useState<string>(DESTINATIONS[0]);
  const [note, setNote] = useState('');
  const [filterCountry, setFilterCountry] = useState<string | null>(null);

  function addNote() {
    if (!note.trim()) { toast('Enter a note'); return; }
    setCountryNotes(prev => [{ id: genId('cn'), country, note, createdAt: today() }, ...prev]);
    setNote('');
    toast('Note added');
  }
  function removeNote(id: string) {
    setCountryNotes(prev => prev.filter(n => n.id !== id));
  }

  const filtered = filterCountry ? countryNotes.filter(n => n.country === filterCountry) : countryNotes;

  return (
    <>
      <ModalTitle>Country updates</ModalTitle>
      <div className="text-[12.5px] text-[var(--muted)] mb-4">Keep track of visa fee changes, embassy holidays, or anything worth knowing before quoting a client — per country, visible to your whole team.</div>
      <div className="grid grid-cols-[140px_1fr] gap-3 mb-3">
        <Field label="Country">
          <select value={country} onChange={e => setCountry(e.target.value)}>{DESTINATIONS.map(d => <option key={d}>{d}</option>)}</select>
        </Field>
        <Field label="Update"><input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. UK visa fee increased to £115 from March" /></Field>
      </div>
      <button className="btn btn-sm mb-4" onClick={addNote}>+ Add update</button>

      <div className="flex flex-wrap gap-2 mb-3">
        <button className="btn btn-sm" style={filterCountry === null ? { background: 'var(--navy)', color: '#fff', borderColor: 'transparent' } : {}} onClick={() => setFilterCountry(null)}>All</button>
        {DESTINATIONS.filter(d => countryNotes.some(n => n.country === d)).map(d => (
          <button key={d} className="btn btn-sm" style={filterCountry === d ? { background: 'var(--navy)', color: '#fff', borderColor: 'transparent' } : {}} onClick={() => setFilterCountry(d)}>{d}</button>
        ))}
      </div>

      <div className="max-h-72 overflow-auto">
        {filtered.length ? filtered.map(n => (
          <div key={n.id} className="flex justify-between items-start gap-3 py-2.5 border-b last:border-0" style={{ borderColor: 'var(--line)' }}>
            <div>
              <span className="font-medium text-[13px]">{n.country}</span>
              <div className="text-[13px] mt-0.5">{n.note}</div>
              <div className="font-mono-ui text-[10.5px] text-[var(--faint)] mt-1">{fmtDate(n.createdAt)}</div>
            </div>
            <button className="btn btn-sm btn-ghost btn-danger" onClick={() => removeNote(n.id)}>Remove</button>
          </div>
        )) : <div className="text-[var(--muted)] py-4 text-[13px]">No updates logged yet.</div>}
      </div>

      <ModalFoot><button className="btn btn-primary" onClick={onClose}>Close</button></ModalFoot>
    </>
  );
}

const IMPORT_FIELDS: { key: string; label: string; required: boolean }[] = [
  { key: 'name', label: 'Full name', required: true },
  { key: 'phone', label: 'Phone number', required: true },
  { key: 'email', label: 'Email (optional)', required: false },
  { key: 'destination', label: 'Country / destination (optional)', required: false },
  { key: 'platform', label: 'Source / platform (optional)', required: false },
  { key: 'campaign', label: 'Campaign (optional)', required: false },
  { key: 'city', label: 'City (optional)', required: false },
  { key: 'createdTime', label: 'Date lead came in (optional — uses today if not mapped)', required: false },
];

function ImportLeadsForm({ onClose }: { onClose: () => void }) {
  const { leads, setLeads, campaigns, setCampaigns } = useAppData();
  const toast = useToast();
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [sinceDays, setSinceDays] = useState(0);
  const [result, setResult] = useState<{ imported: number; duplicates: number; incomplete: number; tooOld: number } | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const { headers: h, rows: r } = parseCsv(text);
      setHeaders(h);
      setRows(r);
      setMapping(guessColumnMapping(h));
    };
    reader.readAsText(file);
  }

  function colIndex(field: string) {
    const header = mapping[field];
    return header ? headers.indexOf(header) : -1;
  }

  function runImport() {
    if (colIndex('name') === -1 || colIndex('phone') === -1) { toast('Map at least Name and Phone before importing'); return; }
    const built = buildLeadsFromRows(headers, rows, {
      existing: leads, todayStr: today(), mapping,
      sinceDate: sinceDays ? new Date(Date.now() - sinceDays * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) : undefined,
    });
    if (built.error) { toast(built.error); return; }
    if (built.leads.length) {
      setLeads((prev: Lead[]) => [...prev, ...built.leads]);
      // Campaign names the portal hasn't seen yet become Running campaigns, ready for a budget.
      const fresh: Campaign[] = [];
      for (const l of built.leads) {
        const nm = (l.campaign || '').trim();
        if (!nm || [...campaigns, ...fresh].some(c => matchesCampaignName(c, nm))) continue;
        fresh.push({ id: genId('cp'), name: nm, platform: /insta/i.test(l.source) ? 'Instagram' : 'Facebook', spend: 0, startDate: l.createdAt, status: 'Running', spends: [], autoCreated: true });
      }
      if (fresh.length) setCampaigns((prev: Campaign[]) => [...prev, ...fresh]);
    }
    setResult({ imported: built.leads.length, duplicates: built.duplicates, incomplete: built.incomplete, tooOld: built.tooOld });
  }

  return (
    <>
      <ModalTitle>Import leads from CSV</ModalTitle>

      {!headers.length ? (
        <>
          <div className="text-[12.5px] text-[var(--muted)] mb-3">
            Upload a CSV export — from Facebook Lead Ads, Excel (save as CSV), or Google Sheets (File → Download → CSV). No need to reformat anything first; you'll match the columns on the next screen.
          </div>
          <input type="file" accept=".csv,text/csv" onChange={handleFile} />
        </>
      ) : (
        <>
          <div className="text-[12.5px] text-[var(--muted)] mb-3">
            <b>{fileName}</b> — found {rows.length} row{rows.length === 1 ? '' : 's'}. Columns were matched automatically where possible — check they're right, or change any that look wrong.
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {IMPORT_FIELDS.map(f => (
              <Field key={f.key} label={f.label}>
                <select value={mapping[f.key] || ''} onChange={e => setMapping(prev => ({ ...prev, [f.key]: e.target.value }))}>
                  <option value="">— not in this file —</option>
                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                </select>
              </Field>
            ))}
          </div>

          <Field label="Which leads to bring in">
            <select value={sinceDays} onChange={e => setSinceDays(Number(e.target.value))}>
              <option value={0}>All of them</option>
              <option value={7}>Only the last 7 days</option>
              <option value={14}>Only the last 14 days</option>
              <option value={30}>Only the last 30 days</option>
              <option value={60}>Only the last 60 days</option>
            </select>
          </Field>

          {rows.length > 0 && (
            <div className="mb-4">
              <div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)] mb-2">Preview — first 3 rows</div>
              <div className="card p-0 overflow-auto">
                <table>
                  <thead><tr><th>Name</th><th>Phone</th><th>Destination</th><th>Source</th></tr></thead>
                  <tbody>
                    {rows.slice(0, 3).map((row, i) => (
                      <tr key={i}>
                        <td>{colIndex('name') > -1 ? row[colIndex('name')] : '—'}</td>
                        <td className="font-mono-ui text-xs">{colIndex('phone') > -1 ? normalizeImportPhone(row[colIndex('phone')]) : '—'}</td>
                        <td>{colIndex('destination') > -1 ? normalizeCountry(row[colIndex('destination')]) : '—'}</td>
                        <td>{colIndex('platform') > -1 ? normalizePlatformSource(row[colIndex('platform')]) : 'Website'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result && (
            <div className="card mb-4" style={{ background: 'var(--green-50)' }}>
              <div className="text-[13px] font-medium" style={{ color: 'var(--green)' }}>
                Imported {result.imported} new lead{result.imported === 1 ? '' : 's'}.
                {result.duplicates > 0 && ` Skipped ${result.duplicates} — already existed (matching phone number).`}
                {result.incomplete > 0 && ` Skipped ${result.incomplete} — missing a name or phone number.`}
                {result.tooOld > 0 && ` Skipped ${result.tooOld} — older than the date range you chose.`}
              </div>
            </div>
          )}
        </>
      )}

      <ModalFoot>
        <button className="btn" onClick={onClose}>{result ? 'Close' : 'Cancel'}</button>
        {headers.length > 0 && !result && <button className="btn btn-primary" onClick={runImport}>Import {rows.length} row{rows.length === 1 ? '' : 's'}</button>}
      </ModalFoot>
    </>
  );
}

const LOST_REASONS = ['Went with a competitor', 'Budget / price too high', 'Not interested anymore', 'Not responding', 'Visa not suitable for their case', 'Other'];

function LostReasonForm({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { leads, setLeads } = useAppData();
  const lead = leads.find(l => l.id === leadId);
  const [reason, setReason] = useState(LOST_REASONS[0]);
  const [note, setNote] = useState('');

  function save() {
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, lostReason: note ? `${reason} — ${note}` : reason } : l));
    onClose();
  }

  if (!lead) return null;
  return (
    <>
      <ModalTitle>Why was this one lost? — {lead.name}</ModalTitle>
      <div className="text-[11.5px] text-[var(--faint)] -mt-1 mb-3">Optional, but this is the only way to actually see patterns in what's costing you deals.</div>
      <Field label="Reason">
        <select value={reason} onChange={e => setReason(e.target.value)}>
          {LOST_REASONS.map(r => <option key={r}>{r}</option>)}
        </select>
      </Field>
      <Field label="Any detail (optional)"><input value={note} onChange={e => setNote(e.target.value)} /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Skip</button>
        <button className="btn btn-primary" onClick={save}>Save reason</button>
      </ModalFoot>
    </>
  );
}

function EscalateForm({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { leads, setLeads, logActivity } = useAppData();
  const toast = useToast();
  const lead = leads.find(l => l.id === leadId);
  const [reason, setReason] = useState('');

  function save() {
    if (!reason.trim()) { toast('Explain what you need help with'); return; }
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, escalated: true, escalationReason: reason, escalationResolved: false } : l));
    logActivity(`${lead?.name} escalated to manager: ${reason}`);
    toast('Escalated — your manager will see this in their review queue');
    onClose();
  }

  if (!lead) return null;
  return (
    <>
      <ModalTitle>Escalate to manager — {lead.name}</ModalTitle>
      <div className="text-[11.5px] text-[var(--faint)] -mt-1 mb-3">This shows up in the Management team's review queue, the same place case approvals go.</div>
      <Field label="What do you need from them?"><textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Client is asking for a discount I can't approve" /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Escalate</button>
      </ModalFoot>
    </>
  );
}

function SendMaterialsForm({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { leads, marketingMaterials } = useAppData();
  const lead = leads.find(l => l.id === leadId);
  const [picked, setPicked] = useState<string>(marketingMaterials[0]?.id || '');
  if (!lead) return null;

  if (!marketingMaterials.length) {
    return (
      <>
        <ModalTitle>No materials uploaded yet</ModalTitle>
        <p style={{ marginBottom: 16 }}>Upload flyers or brochures from the Campaigns tab first, then come back here to send one to {lead.name}.</p>
        <ModalFoot><button className="btn btn-primary" onClick={onClose}>Close</button></ModalFoot>
      </>
    );
  }

  const material = marketingMaterials.find(m => m.id === picked);
  const materialLink = material && typeof window !== 'undefined' ? `${window.location.origin}/api/materials/${material.id}` : '';
  const message = `Hello ${lead.name}, this is GoGlobe Consultant — here's our ${lead.destination} information: ${materialLink}`;

  return (
    <>
      <ModalTitle>Send materials — {lead.name}</ModalTitle>
      <div className="text-[11.5px] text-[var(--faint)] mb-3">
        The link opens the PDF directly in their browser — no attaching needed on your end, just pick one and hit send.
      </div>
      <Field label="Which material">
        <select value={picked} onChange={e => setPicked(e.target.value)}>
          {marketingMaterials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </Field>
      <a className="btn btn-primary w-full text-center" style={{ textDecoration: 'none' }} target="_blank"
        href={waLink(lead.phone, message)}>
        Open WhatsApp with link ready to send
      </a>
      <ModalFoot><button className="btn" onClick={onClose}>Close</button></ModalFoot>
    </>
  );
}

type SheetOutcome = { label: string; rows: number; imported: number; duplicates: number; incomplete: number; tooOld: number; error?: string };

function SheetSyncForm({ onClose }: { onClose: () => void }) {
  const { sheetSyncUrl, setSheetSyncUrl, refresh } = useAppData();
  const toast = useToast();
  const [url, setUrl] = useState(sheetSyncUrl);
  const [sinceDays, setSinceDays] = useState(30);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<{ imported: number; duplicates: number; incomplete: number; tooOld: number; sheets: SheetOutcome[] } | { error: string; sheets?: SheetOutcome[] } | null>(null);

  function save() {
    setSheetSyncUrl(url.trim());
    toast('Links saved');
  }

  async function syncNow() {
    if (!url.trim()) { toast('Paste your sheet link first'); return; }
    if (url.trim() !== sheetSyncUrl.trim()) setSheetSyncUrl(url.trim());
    setSyncing(true);
    setResult(null);
    try {
      // Give the save a moment to reach the server before it reads the link.
      await new Promise(r => setTimeout(r, 400));
      const res = await fetch('/api/sync-sheet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sinceDays }) });
      const data = await res.json();
      if (!res.ok) setResult({ error: data.error || 'Something went wrong', sheets: data.sheets });
      else {
        setResult(data);
        // Bring the new leads onto this screen right away.
        await refresh(['leads']);
      }
    } catch {
      setResult({ error: 'Could not reach the server' });
    } finally {
      setSyncing(false);
    }
  }

  const outcomes = result?.sheets || [];

  return (
    <>
      <ModalTitle>Sync leads from Google Sheet</ModalTitle>
      <div className="text-[12.5px] text-[var(--muted)] mb-3 leading-relaxed">
        Paste the link of each lead sheet — <b>one link per line</b> (for example your UK ad sheet and your older Schengen sheet). Copy it from the address bar while the right tab is open. The sheet must be shared as <b>Share → General access → Anyone with the link → Viewer</b>. A &ldquo;Publish to web&rdquo; CSV link works too.
      </div>
      <div className="text-[12px] mb-3 leading-relaxed" style={{ color: '#8a5a12' }}>
        Tip: with several ad forms, use <b>Marketing → Lead Sources</b> instead — each form gets its own country, campaign and results, and the portal reads the sheets by itself. Pressing Sync below also brings in every lead source.
      </div>
      <Field label="Sheet links (one per line)">
        <textarea rows={3} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…" style={{ fontFamily: 'var(--font-plex-mono), monospace', fontSize: 12 }} />
      </Field>
      <div className="flex items-end gap-3 mb-4">
        <div style={{ flex: 1 }}>
          <Field label="Which leads to bring in">
            <select value={sinceDays} onChange={e => setSinceDays(Number(e.target.value))}>
              <option value={7}>Only the last 7 days</option>
              <option value={14}>Only the last 14 days</option>
              <option value={30}>Only the last 30 days</option>
              <option value={60}>Only the last 60 days</option>
              <option value={0}>Everything in the sheet</option>
            </select>
          </Field>
        </div>
        <button className="btn btn-sm mb-3" onClick={save}>Save links</button>
      </div>
      <div className="text-[11.5px] text-[var(--faint)] -mt-2 mb-4">Leads already in the portal are never added twice — they are matched by the Facebook lead id and by phone number — so you can sync as often as you like.</div>

      {result && 'error' in result && (
        <div className="card mb-4" style={{ background: 'var(--red-50)' }}>
          <div className="text-[13px]" style={{ color: 'var(--red)' }}>{result.error}</div>
        </div>
      )}
      {result && 'imported' in result && (
        <div className="card mb-4" style={{ background: 'var(--green-50)' }}>
          <div className="text-[13px] font-medium" style={{ color: 'var(--green)' }}>
            Added {result.imported} new lead{result.imported === 1 ? '' : 's'}.
            {result.duplicates > 0 && ` ${result.duplicates} already in the portal.`}
            {result.tooOld > 0 && ` ${result.tooOld} older than ${sinceDays} days skipped.`}
            {result.incomplete > 0 && ` ${result.incomplete} missing a name or phone.`}
          </div>
        </div>
      )}
      {outcomes.length > 1 || (outcomes.length === 1 && outcomes[0].error && !('error' in (result || {}))) ? (
        <div className="mb-4">
          {outcomes.map((o, i) => (
            <div key={i} className="text-[12.5px] py-1.5 border-b last:border-0" style={{ borderColor: 'var(--line)' }}>
              <b>{o.label}</b>{' — '}
              {o.error ? <span style={{ color: 'var(--red)' }}>{o.error}</span> : <span className="text-[var(--muted)]">{o.imported} added · {o.duplicates} already there{o.tooOld ? ` · ${o.tooOld} too old` : ''} · {o.rows} rows</span>}
            </div>
          ))}
        </div>
      ) : null}

      <ModalFoot>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn btn-primary" onClick={syncNow} disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>
      </ModalFoot>
    </>
  );
}

const FOLLOWUP_SLOTS = [1, 2, 3, 4, 5];

const DEFAULT_CADENCE: Record<number, number> = { 1: 2, 2: 3, 3: 3, 4: 3, 5: 5 };

function FollowUpTemplatesManager({ onClose }: { onClose: () => void }) {
  const { followUpTemplates, setFollowUpTemplates } = useAppData();
  const toast = useToast();
  const [drafts, setDrafts] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    for (const n of FOLLOWUP_SLOTS) {
      initial[n] = followUpTemplates.find(t => t.followUpNumber === n)?.message || '';
    }
    return initial;
  });
  const [cadence, setCadence] = useState<Record<number, number>>(() => {
    const initial: Record<number, number> = {};
    for (const n of FOLLOWUP_SLOTS) {
      initial[n] = followUpTemplates.find(t => t.followUpNumber === n)?.daysUntilNext ?? DEFAULT_CADENCE[n];
    }
    return initial;
  });

  function save() {
    const updated: FollowUpTemplate[] = FOLLOWUP_SLOTS.map(n => ({
      id: followUpTemplates.find(t => t.followUpNumber === n)?.id || genId('fut'),
      followUpNumber: n,
      message: (drafts[n] || '').trim(),
      daysUntilNext: cadence[n] ?? DEFAULT_CADENCE[n],
    }));
    setFollowUpTemplates(updated);
    toast('Follow-up messages saved');
    onClose();
  }

  return (
    <>
      <ModalTitle>Follow-up messages</ModalTitle>
      <div className="text-[12.5px] text-[var(--muted)] mb-4 leading-relaxed">
        Write the message for each stage of contact, once. The WhatsApp button on a lead automatically picks the right one based on how many times they've already been reached. Use <b>{'{name}'}</b> and <b>{'{destination}'}</b> anywhere you want those filled in automatically. Leave a message blank to use a simple generic one instead. The day count controls when the <b>next</b> follow-up gets suggested after this one is sent.
      </div>
      {FOLLOWUP_SLOTS.map(n => (
        <div key={n} className="grid gap-3 mb-1" style={{ gridTemplateColumns: '1fr 140px' }}>
          <Field label={`${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} follow-up message`}>
            <textarea rows={2} value={drafts[n]} onChange={e => setDrafts(prev => ({ ...prev, [n]: e.target.value }))}
              placeholder={n === 1 ? 'e.g. Hi {name}, thank you for your interest in {destination} — we would love to help you get there.' : 'e.g. Hi {name}, just checking in about your {destination} plans...'} />
          </Field>
          <Field label="Next follow-up in">
            <div className="flex items-center gap-1.5">
              <input type="number" min={1} value={cadence[n]} onChange={e => setCadence(prev => ({ ...prev, [n]: Number(e.target.value) || 1 }))} />
              <span className="text-[12.5px] text-[var(--muted)]">days</span>
            </div>
          </Field>
        </div>
      ))}
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save messages</button>
      </ModalFoot>
    </>
  );
}

function EngagementBroadcast({ leads, onClose }: { leads: Lead[]; onClose: () => void }) {
  const { setLeads } = useAppData();
  const [message, setMessage] = useState('');
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const current = leads[index];
  const done = started && index >= leads.length;

  function personalized(l: Lead) {
    return message.replace(/\{name\}/gi, l.name).replace(/\{destination\}/gi, l.destination);
  }
  function markSentAndNext() {
    setLeads(prev => prev.map(l => l.id === current.id
      ? { ...l, lastEngagementSent: today(), messages: [...l.messages, { date: today(), text: 'Engagement update sent', direction: 'Out' as const }] }
      : l));
    setIndex(i => i + 1);
  }
  function skip() { setIndex(i => i + 1); }

  if (!started) {
    return (
      <>
        <ModalTitle>Send an engagement update</ModalTitle>
        <div className="text-[12.5px] text-[var(--muted)] mb-3 leading-relaxed">
          A periodic touch to stay present in {leads.length} client{leads.length === 1 ? "'s" : "s'"} mind while they wait — your visa approval rate, a quick reassurance, a seasonal update. This is what keeps them choosing you over a competitor. Use <b>{'{name}'}</b> and <b>{'{destination}'}</b> to personalize automatically.
        </div>
        <Field label="Your message">
          <textarea rows={5} value={message} onChange={e => setMessage(e.target.value)}
            placeholder="e.g. Hi {name}, quick update from GoGlobe — our approval rate for {destination} applications this quarter is 94%. We're right here with you through the process. Any questions, just message us anytime." />
        </Field>
        <ModalFoot>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={() => { if (!message.trim()) return; setStarted(true); }} disabled={!message.trim()}>
            Start sending to {leads.length}
          </button>
        </ModalFoot>
      </>
    );
  }

  if (done) {
    return (
      <>
        <ModalTitle>All done</ModalTitle>
        <p style={{ marginBottom: 16 }}>You&apos;ve gone through all {leads.length} selected leads.</p>
        <ModalFoot><button className="btn btn-primary" onClick={onClose}>Close</button></ModalFoot>
      </>
    );
  }

  return (
    <>
      <div className="flex justify-between items-center mb-1">
        <ModalTitle>Sending engagement update</ModalTitle>
        <span className="text-[12.5px] text-[var(--muted)] font-mono-ui">{index + 1} of {leads.length}</span>
      </div>
      <div className="flex gap-1 mb-4">
        {leads.map((_, i) => (
          <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= index ? 'var(--navy)' : 'var(--line)' }} />
        ))}
      </div>
      <div className="card mb-4">
        <div className="font-display font-semibold text-lg">{current.name}</div>
        <div className="text-[var(--muted)] text-sm mt-1">{current.destination} · {current.phone}</div>
        <div className="text-sm mt-3 whitespace-pre-wrap">{personalized(current)}</div>
      </div>
      <a
        className="btn btn-primary w-full mb-3 text-center block"
        style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)' }}
        target="_blank"
        href={waLink(current.phone, personalized(current))}
      >
        Open WhatsApp for {current.name}
      </a>
      <ModalFoot>
        <button className="btn" onClick={skip}>Skip</button>
        <button className="btn btn-primary" onClick={markSentAndNext}>Mark sent &amp; next</button>
      </ModalFoot>
    </>
  );
}

function AgentPerformanceReport({ leads, team }: { leads: Lead[]; team: any[] }) {
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); });
  const [to, setTo] = useState(today());

  const agents = team.filter((t: any) => ['Sales', 'Management'].includes(t.department) && (!t.employmentStatus || t.employmentStatus === 'Active'));

  const stats = agents.map((agent: any) => {
    const agentLeads = leads.filter(l => l.assignedTo === agent.id && l.createdAt >= from && l.createdAt <= to);
    const converted = agentLeads.filter(l => l.stage === 'Converted').length;
    const taggedMsgs = agentLeads.flatMap(l => l.messages || []).filter(m => m.direction === 'Out' && m.date >= from && m.date <= to && (m.responded === 'Yes' || m.responded === 'No'));
    const responded = taggedMsgs.filter(m => m.responded === 'Yes').length;
    const responseRate = taggedMsgs.length ? Math.round((responded / taggedMsgs.length) * 100) : 0;
    return { name: agent.name.split(' ')[0], fullName: agent.name, handled: agentLeads.length, converted, responseRate, taggedCount: taggedMsgs.length };
  });

  const totalHandled = stats.reduce((s, a) => s + a.handled, 0);
  const totalConverted = stats.reduce((s, a) => s + a.converted, 0);

  return (
    <>
      <SectionHead title="Agent performance" count="how many leads each agent is handling, and how they're converting" />
      <div className="card mb-3.5">
        <div className="grid grid-cols-2 gap-3" style={{ maxWidth: 360 }}>
          <Field label="From"><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="To"><input type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5 mb-3.5 max-md:grid-cols-1">
        <div className="card"><div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">Leads handed over (this period)</div><div className="font-display text-[22px] font-semibold mt-1">{totalHandled}</div></div>
        <div className="card"><div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">Converted (this period)</div><div className="font-display text-[22px] font-semibold mt-1">{totalConverted}</div></div>
      </div>

      {stats.length > 0 && (
        <div className="card mb-3.5" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="name" tick={{ fontSize: 11.5 }} />
              <YAxis tick={{ fontSize: 11.5 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="handled" name="Leads handed over" fill="var(--navy)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="converted" name="Converted" fill="var(--green)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="card p-0 overflow-auto">
        <table>
          <thead><tr><th>Agent</th><th>Leads handed over</th><th>Converted</th><th>Response rate</th></tr></thead>
          <tbody>
            {stats.map(s => (
              <tr key={s.fullName}>
                <td className="font-medium">{s.fullName}</td>
                <td>{s.handled}</td>
                <td>{s.converted}</td>
                <td>{s.taggedCount > 0 ? `${s.responseRate}%` : '—'}</td>
              </tr>
            ))}
            {!stats.length && <tr><td colSpan={4} className="text-[var(--muted)] p-3.5">No sales staff to report on yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ScheduleVisitForm({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const { leads, team, setAppointments, logActivity } = useAppData();
  const toast = useToast();
  const lead = leads.find(l => l.id === leadId);
  const assignable = team.filter((t: any) => ['Sales', 'Management'].includes(t.department) && (!t.employmentStatus || t.employmentStatus === 'Active'));

  const [date, setDate] = useState(today());
  const [time, setTime] = useState('11:00');
  const [consultant, setConsultant] = useState(lead?.assignedTo || assignable[0]?.id || '');

  function save() {
    if (!lead) return;
    setAppointments((prev: any[]) => [...prev, {
      id: genId('ap'), clientName: lead.name, phone: lead.phone, leadId: lead.id, date, time, type: 'Free consultation', portal: '', consultant, status: 'Scheduled',
    }]);
    logActivity(`Visit scheduled for ${lead.name} — ${date}`);
    toast('Visit scheduled');
    onClose();
  }

  if (!lead) return null;
  return (
    <>
      <ModalTitle>Schedule a visit — {lead.name}</ModalTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Time"><input type="time" value={time} onChange={e => setTime(e.target.value)} /></Field>
      </div>
      <Field label="Consultant"><select value={consultant} onChange={e => setConsultant(e.target.value)}>{assignable.map((t: any) => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}</select></Field>
      <div className="text-[11.5px] text-[var(--faint)] -mt-1 mb-1">This creates a Free consultation appointment — find and manage it from Appointments afterward.</div>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Schedule visit</button>
      </ModalFoot>
    </>
  );
}
