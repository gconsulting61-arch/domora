import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  MessageSquare,
  Package,
  Pin,
  QrCode,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  Wrench,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import {
  updateReservationStatus,
  updateResidentRequest,
} from '../../services/domoraService';
import { db } from '../../services/firebase';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import {
  approvePaymentProofAtomic,
  createCommunityPost,
  createEnhancedInvitation,
  createNotification,
  createPortalDocument,
  createResidentMembership,
  DEFAULT_PERMISSIONS_BY_ROLE,
  deleteCommunityPost,
  deletePortalDocument,
  fetchConversationMessages,
  markConversationRead,
  moderateCommunityPost,
  registerDelivery,
  rejectPaymentProof,
  sendConversationMessage,
  updateDeliveryStatus,
  updateMembershipStatus,
  uploadPortalFile,
  validateAndLogVisitorToken,
} from '../../services/portalService';
import type {
  Apartment,
  BankAccount,
  Condominium,
  Invitation,
  Reservation,
  ResidentRequest,
  UserProfile,
  Villa,
} from '../../types/domora';
import type {
  AccessLog,
  ChatMessage,
  CommunityCategory,
  CommunityPost,
  Conversation,
  Delivery,
  DocumentCategory,
  PaymentProof,
  PortalDocument,
  ResidentMembershipRole,
  UnitMembership,
  VisitorPass,
} from '../../types/portal';
import {
  COMMUNITY_CATEGORY_LABELS,
  DELIVERY_STATUS_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  formatKz,
  MEMBERSHIP_ROLE_LABELS,
  PROOF_STATUS_LABELS,
} from '../../portal/portalUtils';
import {
  RESERVATION_STATUS_LABELS,
  RESIDENT_REQUEST_STATUS_LABELS,
} from '../../utils/constants';

interface PortalAdminHubProps {
  profile: UserProfile;
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  users: UserProfile[];
  invitations: Invitation[];
  bankAccounts: BankAccount[];
  reservations: Reservation[];
  residentRequests: ResidentRequest[];
  onRefresh: () => Promise<void>;
}

type HubSection =
  | 'overview'
  | 'invites'
  | 'memberships'
  | 'proofs'
  | 'community'
  | 'requests'
  | 'visitors'
  | 'reservations'
  | 'documents'
  | 'deliveries'
  | 'messages'
  | 'notifications'
  | 'settings';

const HUB_SECTIONS: { id: HubSection; label: string }[] = [
  { id: 'overview', label: 'Visão geral' },
  { id: 'invites', label: 'Moradores e convites' },
  { id: 'memberships', label: 'Unidades e associações' },
  { id: 'proofs', label: 'Validação de pagamentos' },
  { id: 'community', label: 'Gestão da comunidade' },
  { id: 'requests', label: 'Pedidos e reclamações' },
  { id: 'visitors', label: 'Visitantes e QR Code' },
  { id: 'reservations', label: 'Reservas' },
  { id: 'documents', label: 'Documentos' },
  { id: 'deliveries', label: 'Encomendas' },
  { id: 'messages', label: 'Mensagens' },
  { id: 'notifications', label: 'Notificações' },
  { id: 'settings', label: 'Configurações e permissões' },
];

export function PortalAdminHub({
  profile,
  condominiums,
  apartments,
  villas,
  users,
  invitations,
  bankAccounts,
  reservations,
  residentRequests,
  onRefresh,
}: PortalAdminHubProps) {
  const companyId = profile.companyId || condominiums[0]?.companyId || '';
  const [section, setSection] = useState<HubSection>('overview');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Portal collections
  const [memberships, setMemberships] = useState<UnitMembership[]>([]);
  const [proofs, setProofs] = useState<PaymentProof[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [visitorPasses, setVisitorPasses] = useState<VisitorPass[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [documents, setDocuments] = useState<PortalDocument[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);

  const loadHub = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const fetchList = async <T,>(col: string): Promise<T[]> => {
        try {
          const snap = await getDocs(query(collection(db, col), where('companyId', '==', companyId), limit(150)));
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
        } catch {
          return [];
        }
      };
      const [m, p, c, v, a, d, dlv, cnv] = await Promise.all([
        fetchList<UnitMembership>('memberships'),
        fetchList<PaymentProof>('payment_proofs'),
        fetchList<CommunityPost>('community_posts'),
        fetchList<VisitorPass>('visitor_passes'),
        fetchList<AccessLog>('access_logs'),
        fetchList<PortalDocument>('documents'),
        fetchList<Delivery>('deliveries'),
        fetchList<Conversation>('conversations'),
      ]);
      setMemberships(m);
      setProofs(p);
      setPosts(c);
      setVisitorPasses(v);
      setAccessLogs(a);
      setDocuments(d);
      setDeliveries(dlv);
      setConversations(cnv);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const unitOptions = useMemo(() => {
    const apts = apartments.map((a) => ({
      id: a.id,
      condominiumId: a.condominiumId,
      type: 'apartment' as const,
      label: `Apt ${a.unitNumber}${a.block ? ` (Bloco ${a.block})` : ''}`,
    }));
    const vls = villas.map((v) => ({
      id: v.id,
      condominiumId: v.condominiumId,
      type: 'villa' as const,
      label: `Vivenda ${v.villaNumber} (${v.plotCode})`,
    }));
    return [...apts, ...vls];
  }, [apartments, villas]);

  // Forms state
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<'owner' | 'tenant' | 'resident'>('owner');
  const [invCondoId, setInvCondoId] = useState(condominiums[0]?.id || '');
  const [invUnitId, setInvUnitId] = useState('');

  const [memUserId, setMemUserId] = useState('');
  const [memUnitId, setMemUnitId] = useState('');
  const [memRole, setMemRole] = useState<ResidentMembershipRole>('owner');

  const [selectedBankId, setSelectedBankId] = useState(bankAccounts[0]?.id || '');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCat, setPostCat] = useState<CommunityCategory>('notices');
  const [postCondoId, setPostCondoId] = useState(condominiums[0]?.id || '');
  const [postPin, setPostPin] = useState(true);
  const [postDisableComments, setPostDisableComments] = useState(false);

  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<DocumentCategory>('regulation');
  const [docCondoId, setDocCondoId] = useState(condominiums[0]?.id || '');
  const [docVisibility, setDocVisibility] = useState<PortalDocument['visibility']>('all_residents');
  const [docFile, setDocFile] = useState<File | null>(null);

  const [dlvCondoId, setDlvCondoId] = useState(condominiums[0]?.id || '');
  const [dlvUnitLabel, setDlvUnitLabel] = useState('');
  const [dlvRecipientUid, setDlvRecipientUid] = useState('');
  const [dlvRecipientName, setDlvRecipientName] = useState('');
  const [dlvCarrier, setDlvCarrier] = useState('');
  const [dlvDesc, setDlvDesc] = useState('');

  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [convMessages, setConvMessages] = useState<ChatMessage[]>([]);
  const [replyText, setReplyText] = useState('');

  const [ntfRecipient, setNtfRecipient] = useState('');
  const [ntfTitle, setNtfTitle] = useState('');
  const [ntfBody, setNtfBody] = useState('');

  const [reqReply, setReqReply] = useState<Record<string, string>>({});

  const portalUrl = `${window.location.origin}/morador/login`;

  const handleOpenConv = async (c: Conversation) => {
    setActiveConv(c);
    const msgs = await fetchConversationMessages(c.id);
    setConvMessages(msgs);
    if (c.unreadByAdmin > 0) {
      await markConversationRead(c.id, 'admin');
      void loadHub();
    }
  };

  const pendingProofsCount = proofs.filter((p) => p.status === 'pending' || p.status === 'in_review').length;
  const openRequestsCount = residentRequests.filter((r) => r.status === 'open' || r.status === 'in_review').length;
  const pendingDeliveriesCount = deliveries.filter((d) => d.status === 'pending_pickup').length;
  const unreadMessagesCount = conversations.reduce((s, c) => s + (c.unreadByAdmin || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#C5A46D] tracking-wide">Hub Administrativo</p>
          <h1 className="text-2xl font-semibold text-[#111C2C]">Portal do Morador</h1>
          <p className="text-sm text-[#5C6A7D]">
            Gira convites, validações de pagamento, comunidade, acessos QR, reservas, encomendas e mensagens.
          </p>
        </div>
        <a
          href="/morador/login"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white hover:bg-[#26364B] shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#C5A46D]" />
          Abrir /morador
        </a>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* Horizontal Scrollable Section Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#E2E6EC]">
        {HUB_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`px-3 py-2 text-xs font-medium rounded-t-md whitespace-nowrap transition-colors border-b-2 ${
              section === s.id
                ? 'border-[#C5A46D] text-[#111C2C] bg-white'
                : 'border-transparent text-[#5C6A7D] hover:text-[#111C2C]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {loading && (
        <p className="text-xs text-[#5C6A7D]">A sincronizar dados do portal...</p>
      )}

      {/* 1. OVERVIEW */}
      {section === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button type="button" onClick={() => setSection('memberships')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Unidades vinculadas</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{memberships.length}</p>
          </button>
          <button type="button" onClick={() => setSection('proofs')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Comprovativos pendentes</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-600">{pendingProofsCount}</p>
          </button>
          <button type="button" onClick={() => setSection('requests')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Pedidos abertos</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{openRequestsCount}</p>
          </button>
          <button type="button" onClick={() => setSection('deliveries')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Encomendas na portaria</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{pendingDeliveriesCount}</p>
          </button>
          <button type="button" onClick={() => setSection('visitors')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Passes QR emitidos</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{visitorPasses.length}</p>
          </button>
          <button type="button" onClick={() => setSection('community')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Publicações comunidade</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{posts.length}</p>
          </button>
          <button type="button" onClick={() => setSection('messages')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Mensagens não lidas</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{unreadMessagesCount}</p>
          </button>
          <button type="button" onClick={() => setSection('documents')} className="bg-white border border-[#E2E6EC] rounded-lg p-5 text-left hover:border-[#C5A46D]">
            <p className="text-xs text-[#5C6A7D]">Documentos publicados</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{documents.length}</p>
          </button>
        </div>
      )}

      {/* 2. INVITES */}
      {section === 'invites' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setFeedback(null);
              try {
                const unit = unitOptions.find((u) => u.id === invUnitId);
                await createEnhancedInvitation(profile, {
                  companyId,
                  email: invEmail,
                  displayName: invName,
                  role: invRole,
                  condominiumId: unit?.condominiumId || invCondoId || condominiums[0]?.id,
                  unitType: unit?.type,
                  unitId: unit?.id,
                  unitLabel: unit?.label,
                  permissions:
                    invRole === 'resident'
                      ? DEFAULT_PERMISSIONS_BY_ROLE.family_member
                      : DEFAULT_PERMISSIONS_BY_ROLE[invRole],
                });
                setInvName('');
                setInvEmail('');
                setFeedback({
                  type: 'success',
                  message: `Convite criado. O morador deverá ativar a conta em ${portalUrl.replace('/login', '/ativar-conta')}.`,
                });
                await onRefresh();
              } catch (err) {
                setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
              }
            }}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-[#111C2C]">Emitir convite de morador com vinculação automática</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input required value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Nome completo" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <input type="email" required value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="E-mail do morador" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <select value={invRole} onChange={(e) => setInvRole(e.target.value as 'owner' | 'tenant' | 'resident')} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="owner">Proprietário</option>
                <option value="tenant">Inquilino</option>
                <option value="resident">Familiar autorizado</option>
              </select>
              <select value={invCondoId} onChange={(e) => setInvCondoId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={invUnitId} onChange={(e) => setInvUnitId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="">Unidade (opcional)</option>
                {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">
              Criar convite
            </button>
          </form>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {invitations.length === 0 ? (
              <p className="p-6 text-sm text-[#5C6A7D] text-center">Sem convites registados.</p>
            ) : (
              invitations.map((inv) => (
                <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-semibold">{inv.displayName} ({inv.email})</p>
                    <p className="text-xs text-[#5C6A7D]">
                      {inv.role}{inv.unitLabel ? ` · ${inv.unitLabel}` : ''} · Estado: {inv.status}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. MEMBERSHIPS */}
      {section === 'memberships' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const u = users.find((x) => x.uid === memUserId);
              const unit = unitOptions.find((x) => x.id === memUnitId);
              if (!u || !unit) {
                setFeedback({ type: 'error', message: 'Selecione utilizador e unidade.' });
                return;
              }
              try {
                const condo = condominiums.find((c) => c.id === unit.condominiumId);
                await createResidentMembership(profile, {
                  companyId,
                  condominiumId: unit.condominiumId,
                  condominiumName: condo?.name,
                  unitType: unit.type,
                  unitId: unit.id,
                  unitLabel: unit.label,
                  userId: u.uid,
                  userEmail: u.email,
                  userName: u.displayName,
                  role: memRole,
                  permissions: DEFAULT_PERMISSIONS_BY_ROLE[memRole],
                });
                setFeedback({ type: 'success', message: 'Morador associado à unidade com sucesso.' });
                void loadHub();
              } catch (err) {
                setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
              }
            }}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold">Associar conta existente a unidade</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={memUserId} onChange={(e) => setMemUserId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="">Selecionar utilizador</option>
                {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName} ({u.email})</option>)}
              </select>
              <select value={memUnitId} onChange={(e) => setMemUnitId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="">Selecionar unidade</option>
                {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
              <select value={memRole} onChange={(e) => setMemRole(e.target.value as ResidentMembershipRole)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="owner">Proprietário</option>
                <option value="tenant">Inquilino</option>
                <option value="family_member">Familiar autorizado</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">
              Criar associação
            </button>
          </form>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {memberships.length === 0 ? (
              <p className="p-6 text-sm text-[#5C6A7D] text-center">Nenhuma associação ativa.</p>
            ) : (
              memberships.map((m) => (
                <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-semibold">{m.userName} · {m.unitLabel}</p>
                    <p className="text-xs text-[#5C6A7D]">
                      {MEMBERSHIP_ROLE_LABELS[m.role]} · {m.userEmail} · Estado: {m.status}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateMembershipStatus(profile, m, m.status === 'active' ? 'suspended' : 'active');
                        void loadHub();
                      }}
                      className="px-3 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                    >
                      {m.status === 'active' ? 'Suspender' : 'Reactivar'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 4. PAYMENT PROOFS ATOMIC VALIDATION */}
      {section === 'proofs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 bg-white border border-[#E2E6EC] rounded-lg p-4">
            <p className="text-xs text-[#5C6A7D]">Conta bancária para liquidação atómica:</p>
            <select value={selectedBankId} onChange={(e) => setSelectedBankId(e.target.value)} className="px-3 py-1.5 text-xs border border-[#E2E6EC] rounded-md">
              {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.currency})</option>)}
            </select>
          </div>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {proofs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6A7D]">
                <Wallet className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />
                Nenhum comprovativo submetido pelos moradores.
              </div>
            ) : (
              proofs.map((prf) => (
                <div key={prf.id} className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {prf.unitLabel} — {prf.chargeRef} · {formatKz(prf.amount, prf.currency)}
                      </p>
                      <p className="text-xs text-[#5C6A7D]">
                        {prf.submittedByName} · {prf.bankName} · Ref: {prf.transferReference} · {prf.operationDate}
                      </p>
                      <p className="text-xs font-medium text-[#C5A46D]">
                        Estado: {PROOF_STATUS_LABELS[prf.status]}
                        {prf.receiptNumber ? ` · Recibo ${prf.receiptNumber}` : ''}
                      </p>
                    </div>
                    {prf.fileUrl && (
                      <a href={prf.fileUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#111C2C] underline">
                        Ver anexo
                      </a>
                    )}
                  </div>

                  {(prf.status === 'pending' || prf.status === 'in_review') && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={rejectReasons[prf.id] || ''}
                        onChange={(e) => setRejectReasons((prev) => ({ ...prev, [prf.id]: e.target.value }))}
                        placeholder="Motivo (em caso de rejeição) ou nota de validação..."
                        className="flex-1 px-3 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const account = bankAccounts.find((b) => b.id === selectedBankId) || bankAccounts[0];
                          if (!account) {
                            setFeedback({ type: 'error', message: 'Crie primeiro uma conta bancária em Tesouraria.' });
                            return;
                          }
                          try {
                            const rec = await approvePaymentProofAtomic(
                              profile,
                              prf,
                              account,
                              prf.transferReference,
                              rejectReasons[prf.id],
                            );
                            setFeedback({ type: 'success', message: `Pagamento aprovado com sucesso! Recibo ${rec} emitido.` });
                            await loadHub();
                            await onRefresh();
                          } catch (err) {
                            setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprovar e emitir recibo
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const reason = (rejectReasons[prf.id] || '').trim() || 'Comprovativo ilegível ou divergente.';
                          try {
                            await rejectPaymentProof(profile, prf, reason);
                            setFeedback({ type: 'success', message: 'Comprovativo rejeitado e morador notificado.' });
                            await loadHub();
                          } catch (err) {
                            setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 text-white"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Rejeitar
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 5. COMMUNITY MODERATION */}
      {section === 'community' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await createCommunityPost(profile, {
                  companyId,
                  condominiumId: postCondoId || condominiums[0]?.id || '',
                  category: postCat,
                  title: postTitle,
                  content: postContent,
                  isOfficial: true,
                  pinned: postPin,
                  commentsDisabled: postDisableComments,
                });
                setPostTitle('');
                setPostContent('');
                setFeedback({ type: 'success', message: 'Comunicado oficial publicado no feed da comunidade.' });
                await loadHub();
              } catch (err) {
                setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
              }
            }}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold">Publicar comunicado oficial na comunidade</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={postCondoId} onChange={(e) => setPostCondoId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={postCat} onChange={(e) => setPostCat(e.target.value as CommunityCategory)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {(Object.keys(COMMUNITY_CATEGORY_LABELS) as CommunityCategory[]).map((k) => (
                  <option key={k} value={k}>{COMMUNITY_CATEGORY_LABELS[k]}</option>
                ))}
              </select>
              <input value={postTitle} onChange={(e) => setPostTitle(e.target.value)} required placeholder="Título do comunicado" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
            <textarea rows={3} required value={postContent} onChange={(e) => setPostContent(e.target.value)} placeholder="Texto do comunicado..." className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={postPin} onChange={(e) => setPostPin(e.target.checked)} /> Fixar no topo</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={postDisableComments} onChange={(e) => setPostDisableComments(e.target.checked)} /> Desactivar comentários</label>
              <button type="submit" className="ml-auto px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">Publicar oficial</button>
            </div>
          </form>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {posts.length === 0 ? (
              <p className="p-6 text-sm text-[#5C6A7D] text-center">Sem publicações.</p>
            ) : (
              posts.map((p) => (
                <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {p.title || '(Sem título)'} · {p.authorName}
                    </p>
                    <p className="text-xs text-[#5C6A7D] line-clamp-2">{p.content}</p>
                    {(p.reportedBy || []).length > 0 && (
                      <p className="text-xs font-semibold text-rose-600">
                        Denúncias: {p.reportedBy.length}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await moderateCommunityPost(profile, p, { pinned: !p.pinned });
                        await loadHub();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                    >
                      <Pin className="w-3 h-3" /> {p.pinned ? 'Desafixar' : 'Fixar'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCommunityPost(p.id);
                        await loadHub();
                      }}
                      className="p-1.5 text-rose-600 border border-rose-200 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 6. REQUESTS */}
      {section === 'requests' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
          {residentRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C6A7D]">
              <Wrench className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />
              Sem pedidos de moradores.
            </div>
          ) : (
            residentRequests.map((req) => (
              <div key={req.id} className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{req.code} — {req.subject}</p>
                    <p className="text-xs text-[#5C6A7D]">{req.requesterName} · {req.unitLabel}</p>
                  </div>
                  <span className="text-xs font-semibold text-[#C5A46D]">{RESIDENT_REQUEST_STATUS_LABELS[req.status]}</span>
                </div>
                <p className="text-xs text-[#26364B] whitespace-pre-line">{req.description}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={reqReply[req.id] ?? req.responseNote ?? ''}
                    onChange={(e) => setReqReply((p) => ({ ...p, [req.id]: e.target.value }))}
                    placeholder="Escreva a resposta administrativa..."
                    className="flex-1 px-3 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                  />
                  {(['in_review', 'resolved', 'closed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        await updateResidentRequest(profile, req, {
                          status: st,
                          responseNote: reqReply[req.id] || req.responseNote,
                        });
                        await createNotification({
                          companyId,
                          condominiumId: req.condominiumId,
                          recipientUid: req.createdBy,
                          type: 'request',
                          title: `Pedido ${req.code} atualizado`,
                          body: `Estado: ${RESIDENT_REQUEST_STATUS_LABELS[st]}`,
                          link: '/morador/pedidos',
                        });
                        setFeedback({ type: 'success', message: `Pedido ${req.code} atualizado.` });
                        await onRefresh();
                      }}
                      className="px-3 py-1.5 text-xs font-medium border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
                    >
                      {RESIDENT_REQUEST_STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 7. VISITORS + QR CODE GATEHOUSE VALIDATOR */}
      {section === 'visitors' && (
        <div className="space-y-5">
          <div className="bg-[#111C2C] text-white rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#C5A46D]" />
              <h2 className="text-sm font-semibold">Validador de QR Code da Portaria</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Introduza ou digitalize o token (ex: DMR-A1B2C3...)"
                className="flex-1 px-3.5 py-2.5 text-sm rounded-md bg-white/10 border border-white/20 text-white placeholder:text-white/50 font-mono uppercase"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await validateAndLogVisitorToken(profile, companyId, qrInput, 'entry');
                  setQrResult(res);
                  void loadHub();
                }}
                className="px-4 py-2.5 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C]"
              >
                Validar Entrada
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await validateAndLogVisitorToken(profile, companyId, qrInput, 'exit');
                  setQrResult(res);
                  void loadHub();
                }}
                className="px-4 py-2.5 text-xs font-semibold rounded-md bg-white/15 text-white"
              >
                Registar Saída
              </button>
            </div>
            {qrResult && (
              <p className={`text-xs font-semibold ${qrResult.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                {qrResult.message}
              </p>
            )}
          </div>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            <div className="p-3 px-4 text-xs font-semibold text-[#5C6A7D]">Registo de acessos recentes ({accessLogs.length})</div>
            {accessLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="p-3 px-4 flex items-center justify-between text-xs">
                <span><strong>{log.visitorName}</strong> · {log.unitLabel} — {log.note}</span>
                <span className="font-mono uppercase">{log.action}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. RESERVATIONS */}
      {section === 'reservations' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
          {reservations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C6A7D]">
              <CalendarDays className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />
              Sem reservas registadas.
            </div>
          ) : (
            reservations.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-semibold">{r.areaName} — {r.unitLabel} ({r.residentName})</p>
                  <p className="text-xs text-[#5C6A7D]">{r.reservationDate} · {r.startTime}–{r.endTime} · {RESERVATION_STATUS_LABELS[r.status]}</p>
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateReservationStatus(profile, r, 'approved');
                        await createNotification({
                          companyId,
                          condominiumId: r.condominiumId,
                          recipientUid: r.createdBy,
                          type: 'booking',
                          title: 'Reserva aprovada',
                          body: `${r.areaName} confirmado para ${r.reservationDate} (${r.startTime}-${r.endTime}).`,
                          link: '/morador/reservas',
                        });
                        await onRefresh();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white"
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateReservationStatus(profile, r, 'rejected');
                        await onRefresh();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 text-white"
                    >
                      Recusar
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 9. DOCUMENTS */}
      {section === 'documents' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!docFile || !docTitle.trim()) return;
              try {
                const up = await uploadPortalFile({
                  companyId,
                  condominiumId: docCondoId || condominiums[0]?.id || '',
                  folder: 'documents',
                  file: docFile,
                });
                await createPortalDocument(profile, {
                  companyId,
                  condominiumId: docCondoId || condominiums[0]?.id || '',
                  title: docTitle,
                  category: docCategory,
                  visibility: docVisibility,
                  fileUrl: up.url,
                  fileName: up.fileName,
                  fileSize: up.size,
                  mimeType: up.mimeType,
                });
                setDocTitle('');
                setDocFile(null);
                setFeedback({ type: 'success', message: 'Documento publicado no Portal do Morador.' });
                await loadHub();
              } catch (err) {
                setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
              }
            }}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold">Publicar documento oficial</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Título" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <select value={docCondoId} onChange={(e) => setDocCondoId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={docCategory} onChange={(e) => setDocCategory(e.target.value as DocumentCategory)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map((k) => (
                  <option key={k} value={k}>{DOCUMENT_CATEGORY_LABELS[k]}</option>
                ))}
              </select>
              <select value={docVisibility} onChange={(e) => setDocVisibility(e.target.value as PortalDocument['visibility'])} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                <option value="all_residents">Todos os moradores</option>
                <option value="owners_only">Apenas proprietários</option>
                <option value="admin_only">Apenas administração</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="text-xs" />
              <button type="submit" className="ml-auto px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">Publicar ficheiro</button>
            </div>
          </form>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {documents.map((d) => (
              <div key={d.id} className="p-4 flex items-center justify-between text-sm">
                <div>
                  <p className="font-semibold">{d.title}</p>
                  <p className="text-xs text-[#5C6A7D]">{DOCUMENT_CATEGORY_LABELS[d.category]} · {d.fileName}</p>
                </div>
                <div className="flex items-center gap-2">
                  <a href={d.fileUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold underline"><FileText className="w-4 h-4 inline mr-1" />Abrir</a>
                  <button type="button" onClick={async () => { await deletePortalDocument(d.id); await loadHub(); }} className="p-1.5 text-rose-600"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10. DELIVERIES */}
      {section === 'deliveries' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await registerDelivery(profile, {
                  companyId,
                  condominiumId: dlvCondoId || condominiums[0]?.id || '',
                  unitLabel: dlvUnitLabel,
                  recipientUid: dlvRecipientUid || undefined,
                  recipientName: dlvRecipientName,
                  carrier: dlvCarrier,
                  description: dlvDesc,
                });
                setDlvUnitLabel('');
                setDlvRecipientName('');
                setDlvCarrier('');
                setDlvDesc('');
                setFeedback({ type: 'success', message: 'Encomenda registada e morador notificado.' });
                await loadHub();
              } catch (err) {
                setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
              }
            }}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold">Registar encomenda na portaria</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select value={dlvCondoId} onChange={(e) => setDlvCondoId(e.target.value)} className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input required value={dlvUnitLabel} onChange={(e) => setDlvUnitLabel(e.target.value)} placeholder="Unidade (ex: Apt 302)" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <select
                value={dlvRecipientUid}
                onChange={(e) => {
                  const uid = e.target.value;
                  setDlvRecipientUid(uid);
                  const found = users.find((u) => u.uid === uid);
                  if (found) setDlvRecipientName(found.displayName);
                }}
                className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              >
                <option value="">Destinatário (conta)</option>
                {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName}</option>)}
              </select>
              <input required value={dlvCarrier} onChange={(e) => setDlvCarrier(e.target.value)} placeholder="Transportadora (DHL, Correios...)" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <input required value={dlvDesc} onChange={(e) => setDlvDesc(e.target.value)} placeholder="Descrição da encomenda" className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">Registar entrada</button>
          </form>

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {deliveries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6A7D]"><Package className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />Sem encomendas.</div>
            ) : (
              deliveries.map((d) => (
                <div key={d.id} className="p-4 flex items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-semibold">{d.description} — {d.unitLabel}</p>
                    <p className="text-xs text-[#5C6A7D]">{d.carrier} · {d.recipientName} · {DELIVERY_STATUS_LABELS[d.status]}</p>
                  </div>
                  {d.status === 'pending_pickup' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDeliveryStatus(d, 'delivered', d.recipientName);
                        await loadHub();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white"
                    >
                      Confirmar entrega
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 11. MESSAGES */}
      {section === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {conversations.length === 0 ? (
              <p className="p-6 text-xs text-[#5C6A7D] text-center">Sem conversas.</p>
            ) : (
              conversations.map((c) => (
                <button key={c.id} type="button" onClick={() => void handleOpenConv(c)} className={`w-full p-4 text-left ${activeConv?.id === c.id ? 'bg-[#F6F1E7]' : ''}`}>
                  <p className="text-sm font-semibold truncate">{c.residentName} · {c.unitLabel}</p>
                  <p className="text-xs text-[#5C6A7D] truncate">{c.subject}</p>
                </button>
              ))
            )}
          </div>
          <div className="lg:col-span-8 bg-white border border-[#E2E6EC] rounded-lg flex flex-col min-h-[340px]">
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center text-sm text-[#5C6A7D]">
                <MessageSquare className="w-6 h-6 text-[#C5A46D] mb-2" />
                Seleccione uma conversa para responder.
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-[#E2E6EC] text-sm font-semibold">{activeConv.subject} — {activeConv.residentName}</div>
                <div className="flex-1 p-4 space-y-2 max-h-[300px] overflow-y-auto">
                  {convMessages.map((m) => (
                    <div key={m.id} className={`max-w-[80%] p-3 rounded-lg text-xs ${m.senderRole === 'admin' ? 'ml-auto bg-[#111C2C] text-white' : 'bg-[#F4F5F7]'}`}>
                      <p className="font-semibold opacity-75">{m.senderName}</p>
                      <p>{m.text}</p>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!replyText.trim()) return;
                    await sendConversationMessage(
                      profile,
                      activeConv.id,
                      'admin',
                      replyText,
                      undefined,
                      {
                        companyId,
                        condominiumId: activeConv.condominiumId,
                        recipientUid: activeConv.residentUid,
                      },
                    );
                    setReplyText('');
                    setConvMessages(await fetchConversationMessages(activeConv.id));
                  }}
                  className="p-3 border-t border-[#E2E6EC] flex gap-2"
                >
                  <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Responder ao morador..." className="flex-1 px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                  <button type="submit" className="px-4 py-2 rounded-md bg-[#111C2C] text-white"><Send className="w-4 h-4" /></button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* 12. NOTIFICATIONS */}
      {section === 'notifications' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ntfRecipient || !ntfTitle || !ntfBody) return;
            await createNotification({
              companyId,
              recipientUid: ntfRecipient,
              type: 'announcement',
              title: ntfTitle,
              body: ntfBody,
              link: '/morador/notificacoes',
            });
            setNtfTitle('');
            setNtfBody('');
            setFeedback({ type: 'success', message: 'Notificação enviada ao morador.' });
          }}
          className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Bell className="w-4 h-4 text-[#C5A46D]" />
            Enviar notificação direta
          </div>
          <select required value={ntfRecipient} onChange={(e) => setNtfRecipient(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md">
            <option value="">Selecionar morador...</option>
            {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName} ({u.email})</option>)}
          </select>
          <input required value={ntfTitle} onChange={(e) => setNtfTitle(e.target.value)} placeholder="Título da notificação" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
          <textarea rows={3} required value={ntfBody} onChange={(e) => setNtfBody(e.target.value)} placeholder="Mensagem..." className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
          <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">Enviar alerta</button>
        </form>
      )}

      {/* 13. SETTINGS & PERMISSIONS */}
      {section === 'settings' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#C5A46D]" />
            <h2 className="text-base font-semibold">Ligação dedicada do Portal do Morador</h2>
          </div>
          <p className="text-sm text-[#5C6A7D]">
            Partilhe este endereço com os seus moradores para acederem diretamente à experiência PWA mobile-first sem menus administrativos:
          </p>
          <div className="flex items-center gap-2">
            <input readOnly value={portalUrl} className="flex-1 px-3 py-2 text-sm font-mono bg-[#F4F5F7] border border-[#E2E6EC] rounded-md" />
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(portalUrl);
                setFeedback({ type: 'success', message: 'Endereço copiado!' });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar
            </button>
          </div>
          <div className="pt-3 border-t border-[#E2E6EC] text-xs text-[#5C6A7D] space-y-1.5">
            <p className="font-semibold text-[#111C2C] flex items-center gap-1.5"><Users className="w-4 h-4 text-[#C5A46D]" /> Perfis disponíveis:</p>
            <p>• <strong>Proprietário / Inquilino:</strong> consulta financeira, comprovativos, reservas, visitantes QR, pedidos, comunidade e convite a familiares.</p>
            <p>• <strong>Familiar autorizado:</strong> reservas, visitantes QR, pedidos e comunidade (sem dados financeiros por defeito).</p>
          </div>
        </div>
      )}
    </div>
  );
}
