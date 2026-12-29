import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { DomoraLogo } from './components/DomoraLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingPanel } from './components/OnboardingPanel';
import { FeedbackBanner } from './components/ui/FeedbackBanner';
import { VercelAnalytics } from './components/VercelAnalytics';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WorkspaceLayout } from './layouts/WorkspaceLayout';
import { AnalyticsAIModule } from './modules/analytics/AnalyticsAIModule';
import { AuditModule } from './modules/audit/AuditModule';
import { BuildingsModule } from './modules/buildings/BuildingsModule';
import { CommunicationModule } from './modules/communication/CommunicationModule';
import { CompaniesModule } from './modules/companies/CompaniesModule';
import { CondominiumsModule } from './modules/condominiums/CondominiumsModule';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { FinanceModule } from './modules/finance/FinanceModule';
import { LeasesModule } from './modules/leases/LeasesModule';
import { MaintenanceModule } from './modules/maintenance/MaintenanceModule';
import { PaymentsModule } from './modules/payments/PaymentsModule';
import { PeopleModule } from './modules/people/PeopleModule';
import { PortalAdminHub } from './modules/portalAdmin/PortalAdminHub';
import { SaasCommercialModule } from './modules/saas/SaasCommercialModule';
import { SecurityModule } from './modules/security/SecurityModule';
import { SettingsModule } from './modules/settings/SettingsModule';
import { TreasuryModule } from './modules/treasury/TreasuryModule';
import { UsersModule } from './modules/users/UsersModule';
import { VillasModule } from './modules/villas/VillasModule';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';
import { ResidentPortalRouter } from './portal/ResidentPortalRouter';
import { fetchWorkspaceData, type WorkspaceData } from './services/domoraService';
import { getFriendlyErrorMessage } from './services/firestoreErrors';
import type { AppSection } from './types/domora';
import { getAllowedSectionsForRole, getDefaultSectionForRole, isResidentRole } from './utils/constants';

const EMPTY_DATA: WorkspaceData = {
  companies: [],
  users: [],
  condominiums: [],
  buildings: [],
  apartments: [],
  villas: [],
  people: [],
  unitLinks: [],
  leases: [],
  bankAccounts: [],
  charges: [],
  payments: [],
  expenses: [],
  treasuryTransactions: [],
  visitors: [],
  vehicles: [],
  securityIncidents: [],
  maintenanceOrders: [],
  preventivePlans: [],
  announcements: [],
  commonAreas: [],
  reservations: [],
  residentRequests: [],
  polls: [],
  invitations: [],
  auditLogs: [],
};

function DomoraShell() {
  const { firebaseUser, profile, authReady, logout, refreshProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [view, setView] = useState<'landing' | 'auth'>(() =>
    location.pathname === '/login' || location.pathname === '/registar' ? 'auth' : 'landing',
  );
  const [authMode, setAuthMode] = useState<'login' | 'register'>(() =>
    location.pathname === '/registar' ? 'register' : 'login',
  );
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    if (location.pathname === '/login') {
      setAuthMode('login');
      setView('auth');
    } else if (location.pathname === '/registar') {
      setAuthMode('register');
      setView('auth');
    } else if (location.pathname === '/') {
      setView('landing');
    }
  }, [location.pathname]);

  const loadWorkspace = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const next = await fetchWorkspaceData(profile);
      setData(next);
    } catch (err) {
      setDataError(getFriendlyErrorMessage(err));
    } finally {
      setLoadingData(false);
    }
  }, [profile]);

  useEffect(() => {
    if (authReady && profile) {
      void loadWorkspace();
    }
  }, [authReady, profile, loadWorkspace]);

  const residentOnly = Boolean(profile && isResidentRole(profile.role));
  const allowedSections = profile ? getAllowedSectionsForRole(profile.role) : [];

  useEffect(() => {
    if (!profile || residentOnly) return;
    if (!allowedSections.includes(activeSection)) {
      setActiveSection(getDefaultSectionForRole(profile.role));
    }
  }, [profile, residentOnly, activeSection, allowedSections]);

  const handleFullRefresh = useCallback(async () => {
    await refreshProfile();
    await loadWorkspace();
  }, [refreshProfile, loadWorkspace]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#111C2C] flex flex-col items-center justify-center gap-4 text-white">
        <DomoraLogo variant="light" />
        <p className="text-xs text-white/60 tracking-wide">A preparar ambiente seguro...</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    if (view === 'auth') {
      return (
        <AuthPage
          initialMode={authMode}
          onBack={() => {
            setView('landing');
            navigate('/');
          }}
        />
      );
    }
    return (
      <LandingPage
        onOpenAuth={(mode = 'login') => {
          setAuthMode(mode);
          setView('auth');
          navigate(mode === 'register' ? '/registar' : '/login');
        }}
      />
    );
  }

  if (residentOnly) {
    return <Navigate to="/morador/dashboard" replace />;
  }

  const needsOnboarding =
    !profile.companyId && profile.role !== 'super_admin' && data.companies.length === 0;
  const activeCompany =
    data.companies.find((c) => c.id === profile.companyId) || data.companies[0] || null;

  return (
    <WorkspaceLayout
      profile={profile}
      activeCompany={activeCompany}
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onRefresh={handleFullRefresh}
      refreshing={loadingData}
      onLogout={logout}
    >
      {dataError && (
        <div className="mb-6">
          <FeedbackBanner
            type="error"
            message={dataError}
            onDismiss={() => setDataError(null)}
          />
        </div>
      )}

      {needsOnboarding || (profile.role === 'super_admin' && data.companies.length === 0 && !loadingData && activeSection === 'dashboard') ? (
        <OnboardingPanel profile={profile} onComplete={handleFullRefresh} />
      ) : loadingData && data.companies.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div
              key={k}
              className="h-28 bg-white border border-[#E2E6EC] rounded-lg animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {allowedSections.includes('dashboard') && activeSection === 'dashboard' && (
            <DashboardModule
              profile={profile}
              data={data}
              onNavigate={setActiveSection}
            />
          )}
          {allowedSections.includes('companies') && activeSection === 'companies' && (
            <CompaniesModule
              profile={profile}
              companies={data.companies}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('users') && activeSection === 'users' && (
            <UsersModule
              profile={profile}
              companies={data.companies}
              users={data.users}
              invitations={data.invitations}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('condominiums') && activeSection === 'condominiums' && (
            <CondominiumsModule
              profile={profile}
              companies={data.companies}
              condominiums={data.condominiums}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('buildings') && activeSection === 'buildings' && (
            <BuildingsModule
              profile={profile}
              condominiums={data.condominiums}
              buildings={data.buildings}
              apartments={data.apartments}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('villas') && activeSection === 'villas' && (
            <VillasModule
              profile={profile}
              condominiums={data.condominiums}
              villas={data.villas}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('people') && activeSection === 'people' && (
            <PeopleModule
              profile={profile}
              companies={data.companies}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              people={data.people}
              unitLinks={data.unitLinks}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('leases') && activeSection === 'leases' && (
            <LeasesModule
              profile={profile}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              people={data.people}
              leases={data.leases}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('finance') && activeSection === 'finance' && (
            <FinanceModule
              profile={profile}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              bankAccounts={data.bankAccounts}
              charges={data.charges}
              payments={data.payments}
              expenses={data.expenses}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('payments') && activeSection === 'payments' && (
            <PaymentsModule
              profile={profile}
              charges={data.charges}
              payments={data.payments}
              bankAccounts={data.bankAccounts}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('treasury') && activeSection === 'treasury' && (
            <TreasuryModule
              profile={profile}
              companies={data.companies}
              condominiums={data.condominiums}
              bankAccounts={data.bankAccounts}
              expenses={data.expenses}
              transactions={data.treasuryTransactions}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('security') && activeSection === 'security' && (
            <SecurityModule
              profile={profile}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              visitors={data.visitors}
              vehicles={data.vehicles}
              incidents={data.securityIncidents}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('maintenance') && activeSection === 'maintenance' && (
            <MaintenanceModule
              profile={profile}
              condominiums={data.condominiums}
              people={data.people}
              orders={data.maintenanceOrders}
              plans={data.preventivePlans}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('communication') && activeSection === 'communication' && (
            <CommunicationModule
              profile={profile}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              announcements={data.announcements}
              polls={data.polls}
              residentRequests={data.residentRequests}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('portalAdmin') && activeSection === 'portalAdmin' && (
            <PortalAdminHub
              profile={profile}
              condominiums={data.condominiums}
              apartments={data.apartments}
              villas={data.villas}
              users={data.users}
              invitations={data.invitations}
              bankAccounts={data.bankAccounts}
              reservations={data.reservations}
              residentRequests={data.residentRequests}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('analytics') && activeSection === 'analytics' && (
            <AnalyticsAIModule profile={profile} data={data} />
          )}
          {allowedSections.includes('saas') && activeSection === 'saas' && (
            <SaasCommercialModule
              profile={profile}
              companies={data.companies}
              apartments={data.apartments}
              villas={data.villas}
              onRefresh={handleFullRefresh}
            />
          )}
          {allowedSections.includes('audit') && activeSection === 'audit' && (
            <AuditModule logs={data.auditLogs} />
          )}
          {activeSection === 'settings' && (
            <SettingsModule profile={profile} onRefresh={handleFullRefresh} />
          )}
        </>
      )}
    </WorkspaceLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <VercelAnalytics />
          <Routes>
            <Route path="/morador/*" element={<ResidentPortalRouter />} />
            <Route path="/*" element={<DomoraShell />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
