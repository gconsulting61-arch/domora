import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DomoraLogo } from '../components/DomoraLogo';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../services/firebase';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getUserPreferences,
  saveUserPreferences,
} from '../services/portalService';
import type {
  Announcement,
  Charge,
  CommonArea,
  Condominium,
  Payment,
  Reservation,
  ResidentRequest,
  Vehicle,
} from '../types/domora';
import type {
  CommunityPost,
  Conversation,
  Delivery,
  NotificationPrefs,
  PaymentProof,
  PortalDocument,
  PortalNotification,
  UnitMembership,
  VisitorPass,
} from '../types/portal';
import { PortalThemeProvider } from './PortalThemeContext';
import {
  ResidentActivatePage,
  ResidentLoginPage,
  ResidentResetPasswordPage,
} from './ResidentAuthPages';
import { ResidentBookingsPage } from './ResidentBookingsPage';
import { ResidentCommunityPage } from './ResidentCommunityPage';
import { ResidentDashboardPage } from './ResidentDashboardPage';
import { ResidentFinancePage } from './ResidentFinancePage';
import { ResidentOnboardingModal } from './ResidentOnboardingModal';
import { ResidentPortalLayout } from './ResidentPortalLayout';
import { ResidentRequestsPage } from './ResidentRequestsPage';
import {
  ResidentDeliveriesPage,
  ResidentVehiclesPage,
  ResidentVisitorsPage,
} from './ResidentSecurityPage';
import {
  ResidentDocumentsPage,
  ResidentFamilyPage,
  ResidentHelpPage,
  ResidentMessagesPage,
  ResidentNotificationsPage,
  ResidentProfilePage,
} from './ResidentServicesPages';

async function safeList<T>(
  q: ReturnType<typeof query>,
  label: string,
  errors: string[],
): Promise<T[]> {
  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
  } catch (err) {
    console.warn(`[Portal] Falha ao carregar ${label}:`, err);
    errors.push(label);
    return [];
  }
}

function ResidentAuthenticatedApp() {
  const { firebaseUser, profile, authReady, logout, resendVerificationEmail } = useAuth();

  const [memberships, setMemberships] = useState<UnitMembership[]>([]);
  const [selectedMembershipId, setSelectedMembershipId] = useState<string>('');
  const [condominiums, setCondominiums] = useState<Condominium[]>([]);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [proofs, setProofs] = useState<PaymentProof[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [requests, setRequests] = useState<ResidentRequest[]>([]);
  const [visitorPasses, setVisitorPasses] = useState<VisitorPass[]>([]);
  const [commonAreas, setCommonAreas] = useState<CommonArea[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [documents, setDocuments] = useState<PortalDocument[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPortalData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setLoadError(null);
    const failedSections: string[] = [];
    try {
      const [
        memList,
        chList,
        payList,
        prfList,
        vspList,
        dlvList,
        cnvList,
        userPrefs,
      ] = await Promise.all([
        safeList<UnitMembership>(
          query(collection(db, 'memberships'), where('userId', '==', profile.uid), limit(25)),
          'associações',
          failedSections,
        ),
        safeList<Charge>(
          query(collection(db, 'charges'), where('payerUid', '==', profile.uid), limit(250)),
          'quotas',
          failedSections,
        ),
        safeList<Payment>(
          query(collection(db, 'payments'), where('payerUid', '==', profile.uid), limit(250)),
          'pagamentos',
          failedSections,
        ),
        safeList<PaymentProof>(
          query(collection(db, 'payment_proofs'), where('submittedBy', '==', profile.uid), limit(150)),
          'comprovativos',
          failedSections,
        ),
        safeList<VisitorPass>(
          query(collection(db, 'visitor_passes'), where('residentUid', '==', profile.uid), limit(150)),
          'visitantes',
          failedSections,
        ),
        safeList<Delivery>(
          query(collection(db, 'deliveries'), where('recipientUid', '==', profile.uid), limit(150)),
          'encomendas',
          failedSections,
        ),
        safeList<Conversation>(
          query(collection(db, 'conversations'), where('residentUid', '==', profile.uid), limit(50)),
          'mensagens',
          failedSections,
        ),
        getUserPreferences(profile.uid),
      ]);

      setMemberships(memList.filter((m) => m.status === 'active'));
      setCharges(chList);
      setPayments(payList);
      setProofs(prfList);
      setVisitorPasses(vspList);
      setDeliveries(dlvList);
      setConversations(cnvList);
      setPrefs(userPrefs);
      setPrefsLoaded(true);

      const companyId = profile.companyId || memList[0]?.companyId || '';
      if (companyId) {
        const [
          condoList,
          postList,
          annList,
          reqList,
          areaList,
          resList,
          docList,
          vehList,
        ] = await Promise.all([
          safeList<Condominium>(
            query(collection(db, 'condominiums'), where('companyId', '==', companyId), limit(30)),
            'condomínios',
            failedSections,
          ),
          safeList<CommunityPost>(
            query(collection(db, 'community_posts'), where('companyId', '==', companyId), limit(150)),
            'comunidade',
            failedSections,
          ),
          safeList<Announcement>(
            query(collection(db, 'announcements'), where('companyId', '==', companyId), limit(60)),
            'comunicados',
            failedSections,
          ),
          safeList<ResidentRequest>(
            query(collection(db, 'resident_requests'), where('createdBy', '==', profile.uid), limit(150)),
            'pedidos',
            failedSections,
          ),
          safeList<CommonArea>(
            query(collection(db, 'common_areas'), where('companyId', '==', companyId), limit(40)),
            'espaços comuns',
            failedSections,
          ),
          safeList<Reservation>(
            query(collection(db, 'reservations'), where('companyId', '==', companyId), limit(150)),
            'reservas',
            failedSections,
          ),
          safeList<PortalDocument>(
            query(collection(db, 'documents'), where('companyId', '==', companyId), limit(150)),
            'documentos',
            failedSections,
          ),
          safeList<Vehicle>(
            query(collection(db, 'vehicles'), where('createdBy', '==', profile.uid), limit(50)),
            'veículos',
            failedSections,
          ),
        ]);

        setCondominiums(condoList);
        setCommunityPosts(postList);
        setAnnouncements(annList.filter((a) => a.status === 'published'));
        setRequests(reqList);
        setCommonAreas(areaList);
        setReservations(resList.filter((r) => r.createdBy === profile.uid));
        setDocuments(docList);
        setVehicles(vehList);
      }

      if (failedSections.length > 0) {
        setLoadError(
          `Não foi possível carregar alguns dados (${failedSections.join(', ')}). Verifique a sua ligação ou tente atualizar.`,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (authReady && profile) {
      void loadPortalData();
    }
  }, [authReady, profile, loadPortalData]);

  // Real-time notifications listener
  useEffect(() => {
    if (!profile) return;
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', profile.uid),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PortalNotification, 'id'>) }))
          .sort((a, b) => {
            const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
            const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
            return tB - tA;
          });
        setNotifications(list);
      },
      () => {
        // Ignore transient offline errors
      },
    );
    return unsub;
  }, [profile]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.id === selectedMembershipId) || memberships[0] || null,
    [memberships, selectedMembershipId],
  );

  const activeCondoId = activeMembership?.condominiumId || condominiums[0]?.id || '';
  const activeCondo = condominiums.find((c) => c.id === activeCondoId) || condominiums[0] || null;
  const activeCondoName = activeCondo?.name || activeMembership?.condominiumName || 'Condomínio DOMORA';

  // Scope condo-isolated feeds & docs strictly to active condominium when selected
  const scopedPosts = useMemo(
    () => (activeCondoId ? communityPosts.filter((p) => !p.condominiumId || p.condominiumId === activeCondoId) : communityPosts),
    [communityPosts, activeCondoId],
  );
  const scopedAnnouncements = useMemo(
    () => (activeCondoId ? announcements.filter((a) => !a.condominiumId || a.condominiumId === activeCondoId) : announcements),
    [announcements, activeCondoId],
  );
  const scopedAreas = useMemo(
    () => (activeCondoId ? commonAreas.filter((a) => a.condominiumId === activeCondoId) : commonAreas),
    [commonAreas, activeCondoId],
  );
  const scopedDocs = useMemo(
    () => (activeCondoId ? documents.filter((d) => !d.condominiumId || d.condominiumId === activeCondoId) : documents),
    [documents, activeCondoId],
  );
  const scopedCharges = useMemo(
    () => (activeMembership ? charges.filter((c) => c.unitId === activeMembership.unitId) : charges),
    [charges, activeMembership],
  );
  const scopedChargeIds = useMemo(
    () => new Set(scopedCharges.map((c) => c.id)),
    [scopedCharges],
  );
  const scopedPayments = useMemo(() => {
    if (!activeMembership) return payments;
    return payments.filter((p) => {
      if (p.chargeId && scopedChargeIds.has(p.chargeId)) return true;
      if (p.condominiumId && activeCondoId && p.condominiumId !== activeCondoId) return false;
      return Boolean(p.unitLabel && p.unitLabel === activeMembership.unitLabel);
    });
  }, [payments, activeMembership, scopedChargeIds, activeCondoId]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const unreadMessages = conversations.reduce((s, c) => s + (c.unreadByResident || 0), 0);

  const handleUpdatePrefs = async (patch: Partial<NotificationPrefs>) => {
    if (!profile) return;
    setPrefs((prev) => ({ ...prev, ...patch }));
    try {
      await saveUserPreferences(profile.uid, patch);
    } catch {
      // Non-blocking
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#111C2C] flex flex-col items-center justify-center gap-4 text-white">
        <DomoraLogo variant="light" />
        <p className="text-xs text-white/60">A carregar Portal do Morador...</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/morador/login" replace />;
  }

  if (profile.status === 'suspended') {
    return (
      <div className="min-h-screen bg-[#111C2C] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white text-[#111C2C] rounded-3xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="text-xl font-semibold">Conta temporariamente suspensa</h1>
          <p className="text-sm text-[#5C6A7D]">
            O seu acesso ao Portal do Morador foi suspenso pela administração. Contacte a gestão do condomínio para reactivação.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-3 rounded-xl bg-[#111C2C] text-white text-sm font-semibold"
          >
            Terminar sessão
          </button>
        </div>
      </div>
    );
  }

  const showOnboarding = prefsLoaded && !prefs.onboardingCompleted;

  return (
    <ResidentPortalLayout
      profile={profile}
      memberships={memberships}
      activeMembership={activeMembership}
      onSelectMembership={setSelectedMembershipId}
      condominiumName={activeCondoName}
      unreadNotifications={unreadNotifications}
      unreadMessages={unreadMessages}
      refreshing={loading}
      onRefresh={() => void loadPortalData()}
      onLogout={logout}
    >
      {loadError && (
        <div className="mb-4">
          <FeedbackBanner
            type="error"
            message={loadError}
            onDismiss={() => setLoadError(null)}
          />
        </div>
      )}

      {showOnboarding && (
        <ResidentOnboardingModal
          profile={profile}
          condominiumName={activeCondoName}
          activeMembership={activeMembership}
          onDone={() => setPrefs((p) => ({ ...p, onboardingCompleted: true }))}
        />
      )}

      <Routes>
        <Route
          index
          element={
            <ResidentDashboardPage
              profile={profile}
              condominiumName={activeCondoName}
              activeMembership={activeMembership}
              charges={scopedCharges}
              payments={scopedPayments}
              requests={requests}
              reservations={reservations}
              visitorPasses={visitorPasses}
              deliveries={deliveries}
              announcements={scopedAnnouncements}
              communityPosts={scopedPosts}
              unreadNotifications={unreadNotifications}
              unreadMessages={unreadMessages}
              emailVerified={firebaseUser.emailVerified}
              onResendVerification={async () => {
                await resendVerificationEmail();
              }}
            />
          }
        />
        <Route
          path="dashboard"
          element={
            <ResidentDashboardPage
              profile={profile}
              condominiumName={activeCondoName}
              activeMembership={activeMembership}
              charges={scopedCharges}
              payments={scopedPayments}
              requests={requests}
              reservations={reservations}
              visitorPasses={visitorPasses}
              deliveries={deliveries}
              announcements={scopedAnnouncements}
              communityPosts={scopedPosts}
              unreadNotifications={unreadNotifications}
              unreadMessages={unreadMessages}
              emailVerified={firebaseUser.emailVerified}
              onResendVerification={async () => {
                await resendVerificationEmail();
              }}
            />
          }
        />
        <Route
          path="financas/*"
          element={
            <ResidentFinancePage
              profile={profile}
              condominiumName={activeCondoName}
              activeMembership={activeMembership}
              charges={scopedCharges}
              payments={scopedPayments}
              proofs={proofs}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="comunidade/*"
          element={
            <ResidentCommunityPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              posts={scopedPosts}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="pedidos/*"
          element={
            <ResidentRequestsPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              requests={requests}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="visitantes/*"
          element={
            <ResidentVisitorsPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              visitorPasses={visitorPasses}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="reservas"
          element={
            <ResidentBookingsPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              commonAreas={scopedAreas}
              reservations={reservations}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="documentos"
          element={<ResidentDocumentsPage documents={scopedDocs} activeMembership={activeMembership} />}
        />
        <Route
          path="encomendas"
          element={<ResidentDeliveriesPage deliveries={deliveries} />}
        />
        <Route
          path="mensagens"
          element={
            <ResidentMessagesPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              conversations={conversations}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="notificacoes"
          element={
            <ResidentNotificationsPage
              notifications={notifications}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="familia"
          element={
            <ResidentFamilyPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
            />
          }
        />
        <Route
          path="veiculos"
          element={
            <ResidentVehiclesPage
              profile={profile}
              condominiumId={activeCondoId}
              activeMembership={activeMembership}
              vehicles={vehicles}
              onRefresh={() => void loadPortalData()}
            />
          }
        />
        <Route
          path="perfil"
          element={
            <ResidentProfilePage
              profile={profile}
              condominiumName={activeCondoName}
              activeMembership={activeMembership}
              prefs={prefs}
              onUpdatePrefs={handleUpdatePrefs}
              onLogout={logout}
            />
          }
        />
        <Route
          path="ajuda"
          element={<ResidentHelpPage condominiumName={activeCondoName} />}
        />
        <Route path="*" element={<Navigate to="/morador/dashboard" replace />} />
      </Routes>
    </ResidentPortalLayout>
  );
}

export function ResidentPortalRouter() {
  return (
    <PortalThemeProvider>
      <Routes>
        <Route path="login" element={<ResidentLoginPage />} />
        <Route path="ativar-conta" element={<ResidentActivatePage />} />
        <Route path="recuperar-password" element={<ResidentResetPasswordPage />} />
        <Route path="*" element={<ResidentAuthenticatedApp />} />
      </Routes>
    </PortalThemeProvider>
  );
}
