'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAppData } from '@/lib/AppDataContext';
import { ToastProvider } from '@/components/ui/Toast';
import { LoginGate } from '@/components/shell/LoginGate';
import { Shell } from '@/components/shell/Shell';
import { Dashboard } from '@/components/modules/Dashboard';
import { Leads } from '@/components/modules/Leads';
import { Campaigns } from '@/components/modules/Campaigns';
import { LeadSources } from '@/components/modules/LeadSources';
import { AdsManager } from '@/components/modules/AdsManager';
import { Cases } from '@/components/modules/Cases';
import { Appointments } from '@/components/modules/Appointments';
import { Pricing } from '@/components/modules/Pricing';
import { HR } from '@/components/modules/HR';
import { PerfWatch } from '@/components/modules/PerfWatch';
import { Attendance } from '@/components/modules/Attendance';
import { FinanceFrame, BooksAndBanks, MonthlyReport, FINANCE_TABS } from '@/components/modules/FinanceFrame';
import { Payouts } from '@/components/modules/Payouts';
import { SalesCoach } from '@/components/modules/SalesCoach';
import { Payroll } from '@/components/modules/Payroll';
import { SubTabs } from '@/components/shell/SubTabs';
import { BillingCenter } from '@/components/modules/BillingCenter';
import { Complaints } from '@/components/modules/Complaints';
import { Announcements } from '@/components/modules/Announcements';
import { ClientDocuments, StaffLetters } from '@/components/modules/Documents';
import { Testimonials } from '@/components/modules/Testimonials';
import { BrandReviews } from '@/components/modules/BrandReviews';
import { VisaFollowUps } from '@/components/modules/VisaFollowUps';
import { ReferralAgents } from '@/components/modules/ReferralAgents';
import { GroupTours } from '@/components/modules/GroupTours';
import { MyPortal } from '@/components/modules/MyPortal';
import { QualityControl } from '@/components/modules/QualityControl';
import { TeamMessages } from '@/components/modules/TeamMessages';
import { DailyReport } from '@/components/modules/DailyReport';
import { ModuleHub } from '@/components/shell/ModuleHub';
import { GroupDashboard } from '@/components/shell/GroupDashboard';
import { NAV_GROUPS, ALL_TAB_IDS, isGroupHub } from '@/lib/navGroups';
import type { Lead } from '@/lib/types';

function PortalApp() {
  const { loading, connectionError, session, team } = useAppData();
  const [tab, setTab] = useState('hub');
  const pathname = usePathname() || '/';
  const door = pathname.startsWith('/education') ? 'education' : 'visit';   // which project's sign-in this address opens
  const [prefillLead, setPrefillLead] = useState<Lead | null>(null);
  // Any screen has its own address (/?tab=payroll), so it can be opened in a second or third browser tab and worked on side by side.
  useEffect(() => {
    try { const t = new URLSearchParams(window.location.search).get('tab'); if (t && ALL_TAB_IDS.includes(t)) setTab(t); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { window.history.replaceState(null, '', tab === 'hub' ? window.location.pathname : `?tab=${tab}`); } catch { /* ignore */ }
  }, [tab]);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-[var(--muted)]">Loading…</div>;
  }
  if (connectionError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5">
        <div className="card max-w-md text-center">
          <b className="block font-display text-[15px] mb-2">Can&apos;t reach the server</b>
          <div className="text-[var(--muted)] text-sm">{connectionError}</div>
        </div>
      </div>
    );
  }
  // /education always opens the Education door — someone still signed in to the other project there signs in again to switch.
  if (!session || (door === 'education' && (session.project || 'visit') !== 'education')) return <LoginGate door={door} />;

  const myTeamRecord = session.type === 'employee' ? team.find(t => t.id === session.staffId) : null;
  const isAdminEmployee = !!myTeamRecord?.isAdmin;

  if (session.type === 'employee' && !isAdminEmployee) {
    return (
      <Shell currentTab="myportal" onTabChange={() => {}}>
        <MyPortal />
      </Shell>
    );
  }

  function goToCasesWithLead(lead: Lead) {
    setPrefillLead(lead);
    setTab('cases');
  }

  return (
    <Shell
      currentTab={tab}
      onTabChange={setTab}
      topAction={tab !== 'cases' ? undefined : undefined}
    >
      {tab === 'hub' && <ModuleHub onOpen={id => setTab(id)} />}
      {isGroupHub(tab) && (
        <GroupDashboard
          group={NAV_GROUPS.find(g => g.id === tab)!}
          onOpenTile={id => setTab(id)}
          onBack={() => setTab('hub')}
        />
      )}
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'leads' && <Leads onConvert={goToCasesWithLead} />}
      {tab === 'leadsources' && <LeadSources />}
      {tab === 'coach' && <SalesCoach admin />}
      {(tab === 'campaigns' || tab === 'adsmanager') && (
        <SubTabs current={tab} go={setTab} items={[['campaigns', 'Campaigns'], ['adsmanager', 'Ads Manager (live from Meta)']]}>
          {tab === 'campaigns' ? <Campaigns /> : <AdsManager />}
        </SubTabs>
      )}
      {tab === 'cases' && <Cases prefillFromLead={prefillLead} clearPrefill={() => setPrefillLead(null)} />}
      {tab === 'appointments' && <Appointments />}
      {tab === 'pricing' && <Pricing />}
      {tab === 'hr' && <HR />}
      {tab === 'perfwatch' && <PerfWatch />}
      {tab === 'attendance' && <Attendance />}
      {FINANCE_TABS.includes(tab) && (
        <FinanceFrame tab={tab} go={setTab}>
          {(tab === 'money' || tab === 'payouts') && <Payouts />}
          {tab === 'billing' && <BillingCenter />}
          {(tab === 'profit' || tab === 'closing') && <MonthlyReport view={tab} go={setTab} />}
          {(tab === 'accounts' || tab === 'reports') && <BooksAndBanks start={tab === 'reports' ? 'banks' : 'daybook'} go={setTab} />}
        </FinanceFrame>
      )}
      {tab === 'payroll' && <Payroll start="run" />}
      {tab === 'commission' && <Payroll start="commission" />}
      {tab === 'rewards' && <Payroll start="wins" />}
      {tab === 'appraisal' && <Payroll start="appraisal" />}
      {tab === 'staffloans' && <Payroll start="loans" />}
      {tab === 'complaints' && <Complaints />}
      {tab === 'announcements' && <Announcements />}
      {tab === 'clientdocs' && <ClientDocuments />}
      {tab === 'letters' && <StaffLetters />}
      {(tab === 'brand' || tab === 'testimonials') && (
        <SubTabs current={tab} go={setTab} items={[['brand', 'Reviews & referrals'], ['testimonials', 'Success stories']]}>
          {tab === 'brand' ? <BrandReviews /> : <Testimonials />}
        </SubTabs>
      )}
      {tab === 'visafollowups' && <VisaFollowUps />}
      {tab === 'referralagents' && <ReferralAgents />}
      {tab === 'grouptours' && <GroupTours />}
      {tab === 'qc' && <QualityControl />}
      {tab === 'messages' && <TeamMessages />}
      {tab === 'dailyreport' && <DailyReport />}
    </Shell>
  );
}

export default function Home() {
  return (
    <ToastProvider>
      <PortalApp />
    </ToastProvider>
  );
}
