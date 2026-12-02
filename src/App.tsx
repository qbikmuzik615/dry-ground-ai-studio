import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppErrorBoundary, OfflineIndicator } from './components/PWAControls';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { ResidentHome } from './components/ResidentHome';
import { MeetingsView } from './components/MeetingsView';
import { AICompanionView } from './components/AICompanionView';
import { ResourcesView } from './components/ResourcesView';
import { CheckInView } from './components/CheckInView';
import { MilestonesView } from './components/MilestonesView';
import { IntakeDocumentsView } from './components/IntakeDocumentsView';
import { CommunityView } from './components/CommunityView';
import { ChoresView } from './components/ChoresView';
import { HouseView } from './components/HouseView';
import { RentPaymentsView } from './components/RentPaymentsView';
import { SupportRequestsView } from './components/SupportRequestsView';
import {
  StaffAuditView,
  StaffOverviewView,
  StaffReportsView,
  StaffRosterChoresView,
} from './components/StaffAdminViews';
import { SettingsView } from './components/SettingsView';
import { WorkspaceHubView } from './components/WorkspaceHubView';
import { StaffCurfewUaView } from './components/StaffCurfewUaView';

const MapsQuotaBanner: React.FC = () => {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  if (!quotaExceeded) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-[100] bg-amber-950 text-amber-50 border-b border-amber-700 px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-center gap-2 text-center"
    >
      <span>
        Google Maps Platform demo quota reached. To continue using live maps and places without
        limits, attach your own Google Cloud project API key.
      </span>
      <a
        href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
        target="_blank"
        rel="noopener noreferrer"
        className="underline font-semibold text-amber-200 hover:text-white"
      >
        Learn how to resolve quota errors →
      </a>
    </div>
  );
};

const AppContent: React.FC = () => {
  const { user, loadingAuth, activeView } = useApp();

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <div className="surface-card px-8 py-6 text-center space-y-2">
          <div className="font-serif-display text-2xl font-semibold text-[var(--accent-primary)]">
            Dry Ground Recovery
          </div>
          <p className="text-xs text-[var(--text-muted)]">Opening your workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const isStaff = user.role !== 'resident';
  const isAdmin = user.role === 'admin';

  const renderView = () => {
    switch (activeView) {
      case 'home':
        return isStaff ? <StaffOverviewView /> : <ResidentHome />;
      case 'meetings':
        return <MeetingsView />;
      case 'companion':
        return isStaff ? <StaffOverviewView /> : <AICompanionView />;
      case 'resources':
        return <ResourcesView />;
      case 'checkin':
        return isStaff ? <StaffOverviewView /> : <CheckInView />;
      case 'milestones':
        return isStaff ? <StaffOverviewView /> : <MilestonesView />;
      case 'intake':
        return <IntakeDocumentsView />;
      case 'community':
        return <CommunityView />;
      case 'chores':
        return isStaff ? <StaffRosterChoresView /> : <ChoresView />;
      case 'house':
        return <HouseView />;
      case 'rent':
        return <RentPaymentsView />;
      case 'support':
        return <SupportRequestsView />;
      case 'workspace':
        return <WorkspaceHubView />;
      case 'staff-overview':
        return isStaff ? <StaffOverviewView /> : <ResidentHome />;
      case 'staff-curfew-ua':
        return user.role === 'admin' || user.role === 'manager' ? (
          <StaffCurfewUaView />
        ) : isStaff ? (
          <StaffOverviewView />
        ) : (
          <ResidentHome />
        );
      case 'staff-roster':
        return isStaff ? <StaffRosterChoresView /> : <ResidentHome />;
      case 'staff-reports':
        return isStaff ? <StaffReportsView /> : <ResidentHome />;
      case 'staff-audit':
        return isAdmin ? <StaffAuditView /> : isStaff ? <StaffOverviewView /> : <ResidentHome />;
      case 'settings':
        return <SettingsView />;
      default:
        return isStaff ? <StaffOverviewView /> : <ResidentHome />;
    }
  };

  return <AppShell>{renderView()}</AppShell>;
};

export default function App() {
  return (
    <AppErrorBoundary>
      <MapsQuotaBanner />
      <AppProvider>
        <AppContent />
        <OfflineIndicator />
      </AppProvider>
    </AppErrorBoundary>
  );
}
