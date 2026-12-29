import {
  Archive,
  CheckCircle2,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Trash2,
  Vote,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  closePoll,
  createAnnouncement,
  createPoll,
  deleteAnnouncement,
  deletePoll,
  seedPhase5Examples,
  updateAnnouncement,
  updateResidentRequest,
  voteOnPoll,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Announcement,
  AnnouncementCategory,
  AnnouncementPriority,
  Apartment,
  Condominium,
  Poll,
  ResidentRequest,
  ResidentRequestStatus,
  UserProfile,
  Villa,
} from '../../types/domora';
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  ANNOUNCEMENT_PRIORITY_LABELS,
  RESIDENT_REQUEST_STATUS_LABELS,
  RESIDENT_REQUEST_TYPE_LABELS,
  formatDateTimePt,
} from '../../utils/constants';

interface CommunicationModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  announcements: Announcement[];
  polls: Poll[];
  residentRequests: ResidentRequest[];
  onRefresh: () => Promise<void>;
}

type CommTab = 'announcements' | 'polls' | 'requests';

export function CommunicationModule({
  profile,
  condominiums,
  apartments,
  villas,
  announcements,
  polls,
  residentRequests,
  onRefresh,
}: CommunicationModuleProps) {
  const [activeTab, setActiveTab] = useState<CommTab>('announcements');
  const [selectedCondoId, setSelectedCondoId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'published' | 'archived' | 'all'>('published');
  const [requestFilter, setRequestFilter] = useState<'all' | ResidentRequestStatus>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Announcement modal
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annForm, setAnnForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    title: '',
    category: 'notice' as AnnouncementCategory,
    priority: 'normal' as AnnouncementPriority,
    publishDate: new Date().toISOString().slice(0, 10),
    expiresAt: '',
    content: '',
    pinned: false,
  });

  // Poll modal
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollForm, setPollForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    title: '',
    description: '',
    closingDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    options: ['Aprovar proposta', 'Rejeitar proposta'],
  });

  // Selected vote option per poll
  const [selectedVoteOption, setSelectedVoteOption] = useState<Record<string, number>>({});

  // Request response modal
  const [activeRequest, setActiveRequest] = useState<ResidentRequest | null>(null);
  const [reqResponseForm, setReqResponseForm] = useState<{
    status: ResidentRequestStatus;
    responseNote: string;
  }>({ status: 'in_review', responseNote: '' });

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'announcement'; item: Announcement }
    | { kind: 'poll'; item: Poll }
    | null
  >(null);

  const canManageOps = ['super_admin', 'company_admin', 'condo_manager', 'admin_staff', 'finance_director'].includes(
    profile.role,
  );
  const canManageCompany = ['super_admin', 'company_admin', 'condo_manager'].includes(profile.role);

  const condoMap = useMemo(() => new Map(condominiums.map((c) => [c.id, c])), [condominiums]);

  const filteredAnnouncements = useMemo(
    () =>
      announcements.filter((a) => {
        if (selectedCondoId !== 'all' && a.condominiumId !== selectedCondoId) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        return true;
      }),
    [announcements, selectedCondoId, statusFilter],
  );

  const filteredPolls = useMemo(
    () => polls.filter((p) => selectedCondoId === 'all' || p.condominiumId === selectedCondoId),
    [polls, selectedCondoId],
  );

  const filteredRequests = useMemo(
    () =>
      residentRequests.filter((r) => {
        if (selectedCondoId !== 'all' && r.condominiumId !== selectedCondoId) return false;
        if (requestFilter !== 'all' && r.status !== requestFilter) return false;
        return true;
      }),
    [residentRequests, selectedCondoId, requestFilter],
  );

  const publishedCount = announcements.filter(
    (a) => a.status === 'published' && (selectedCondoId === 'all' || a.condominiumId === selectedCondoId),
  ).length;
  const openPollsCount = filteredPolls.filter((p) => p.status === 'open').length;
  const openRequestsCount = residentRequests.filter(
    (r) =>
      (r.status === 'open' || r.status === 'in_review') &&
      (selectedCondoId === 'all' || r.condominiumId === selectedCondoId),
  ).length;
  const totalVotesCast = filteredPolls.reduce(
    (sum, p) => sum + (p.voteCounts || []).reduce((a, b) => a + (Number(b) || 0), 0),
    0,
  );

  const openCreateAnnouncement = () => {
    setEditingAnn(null);
    setAnnForm({
      condominiumId: selectedCondoId !== 'all' ? selectedCondoId : condominiums[0]?.id || '',
      title: '',
      category: 'notice',
      priority: 'normal',
      publishDate: new Date().toISOString().slice(0, 10),
      expiresAt: '',
      content: '',
      pinned: false,
    });
    setAnnModalOpen(true);
  };

  const openEditAnnouncement = (ann: Announcement) => {
    setEditingAnn(ann);
    setAnnForm({
      condominiumId: ann.condominiumId,
      title: ann.title,
      category: ann.category,
      priority: ann.priority,
      publishDate: ann.publishDate,
      expiresAt: ann.expiresAt || '',
      content: ann.content,
      pinned: ann.pinned,
    });
    setAnnModalOpen(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(annForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    if (annForm.title.trim().length < 2 || annForm.content.trim().length < 5) {
      setFeedback({ type: 'error', message: 'Preencha o título e o conteúdo (mín. 5 caracteres).' });
      return;
    }
    setBusy(true);
    try {
      if (editingAnn) {
        await updateAnnouncement(profile, editingAnn, {
          title: annForm.title,
          category: annForm.category,
          priority: annForm.priority,
          content: annForm.content,
          expiresAt: annForm.expiresAt,
          pinned: annForm.pinned,
        });
        setFeedback({ type: 'success', message: 'Comunicado atualizado com sucesso.' });
      } else {
        await createAnnouncement(profile, {
          companyId: condo.companyId,
          condominiumId: condo.id,
          title: annForm.title,
          category: annForm.category,
          priority: annForm.priority,
          content: annForm.content,
          publishDate: annForm.publishDate,
          expiresAt: annForm.expiresAt,
          pinned: annForm.pinned,
        });
        setFeedback({ type: 'success', message: 'Comunicado publicado com sucesso.' });
      }
      setAnnModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePin = async (ann: Announcement) => {
    setBusy(true);
    try {
      await updateAnnouncement(profile, ann, { pinned: !ann.pinned });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchive = async (ann: Announcement) => {
    setBusy(true);
    try {
      await updateAnnouncement(profile, ann, {
        status: ann.status === 'published' ? 'archived' : 'published',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(pollForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    const cleanOptions = pollForm.options.map((o) => o.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setFeedback({ type: 'error', message: 'Defina pelo menos duas opções de voto.' });
      return;
    }
    setBusy(true);
    try {
      await createPoll(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        title: pollForm.title,
        description: pollForm.description,
        closingDate: pollForm.closingDate,
        options: cleanOptions,
      });
      setPollModalOpen(false);
      setFeedback({ type: 'success', message: 'Votação criada e aberta para participação.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleVote = async (poll: Poll) => {
    const choice = selectedVoteOption[poll.id];
    if (choice === undefined) {
      setFeedback({ type: 'error', message: 'Selecione uma opção antes de registar o voto.' });
      return;
    }
    setBusy(true);
    try {
      await voteOnPoll(profile, poll.id, choice);
      setFeedback({ type: 'success', message: 'Voto registado com sucesso.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleClosePoll = async (poll: Poll) => {
    setBusy(true);
    try {
      await closePoll(profile, poll);
      setFeedback({ type: 'success', message: 'Votação encerrada.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRequestResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequest) return;
    setBusy(true);
    try {
      await updateResidentRequest(profile, activeRequest, {
        status: reqResponseForm.status,
        responseNote: reqResponseForm.responseNote,
      });
      setActiveRequest(null);
      setFeedback({ type: 'success', message: 'Pedido atualizado com sucesso.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (deleteTarget.kind === 'announcement') {
        await deleteAnnouncement(profile, deleteTarget.item);
        setFeedback({ type: 'success', message: 'Comunicado eliminado.' });
      } else {
        await deletePoll(profile, deleteTarget.item);
        setFeedback({ type: 'success', message: 'Votação eliminada.' });
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleLoadExamples = async () => {
    const condo = selectedCondoId !== 'all' ? condoMap.get(selectedCondoId) : condominiums[0];
    if (!condo) {
      setFeedback({ type: 'error', message: 'Crie primeiro um condomínio antes de carregar exemplos.' });
      return;
    }
    const firstApt = apartments.find((a) => a.condominiumId === condo.id);
    const firstVilla = villas.find((v) => v.condominiumId === condo.id);
    const unitLabel = firstApt ? `Apto ${firstApt.unitNumber}` : firstVilla ? `Vivenda ${firstVilla.villaNumber}` : 'Apto 801-A';

    setBusy(true);
    try {
      await seedPhase5Examples(profile, condo, unitLabel);
      setFeedback({
        type: 'success',
        message: 'Exemplos de comunicação, espaços comuns, reserva, pedido e votação carregados.',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const isEmptyAll = announcements.length === 0 && polls.length === 0 && residentRequests.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
            Comunicação e Assembleias
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            {canManageOps
              ? 'Comunicados oficiais, votações eletrónicas com voto único e gestão de pedidos dos moradores.'
              : 'Comunicados oficiais, votações eletrónicas com voto único e acompanhamento dos seus pedidos.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedCondoId}
            onChange={(e) => setSelectedCondoId(e.target.value)}
            aria-label="Filtrar por condomínio"
            className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C] outline-none"
          >
            <option value="all">Todos os condomínios</option>
            {condominiums.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {isEmptyAll && canManageOps && condominiums.length > 0 && (
            <button
              type="button"
              onClick={() => void handleLoadExamples()}
              disabled={busy}
              className="px-3.5 py-2 text-sm font-medium text-[#26364B] border border-[#C5A46D] bg-[#F6F1E7] rounded-md hover:bg-[#EDE4D3] transition-colors whitespace-nowrap disabled:opacity-60"
            >
              Carregar exemplo
            </button>
          )}

          {activeTab === 'announcements' && canManageOps && (
            <button
              type="button"
              onClick={openCreateAnnouncement}
              disabled={condominiums.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Novo comunicado
            </button>
          )}

          {activeTab === 'polls' && canManageCompany && (
            <button
              type="button"
              onClick={() => {
                setPollForm({
                  condominiumId: selectedCondoId !== 'all' ? selectedCondoId : condominiums[0]?.id || '',
                  title: '',
                  description: '',
                  closingDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                  options: ['Aprovar proposta', 'Rejeitar proposta'],
                });
                setPollModalOpen(true);
              }}
              disabled={condominiums.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Nova votação
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <span className="text-xs font-medium text-[#5C6A7D]">Avisos publicados</span>
          <p className="text-2xl font-semibold text-[#111C2C] font-mono tabular-nums">{publishedCount}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <span className="text-xs font-medium text-[#5C6A7D]">Votações abertas</span>
          <p className="text-2xl font-semibold text-[#8C6D2E] font-mono tabular-nums">{openPollsCount}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <span className="text-xs font-medium text-[#5C6A7D]">Pedidos em aberto</span>
          <p className="text-2xl font-semibold text-[#26364B] font-mono tabular-nums">{openRequestsCount}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
          <span className="text-xs font-medium text-[#5C6A7D]">Votos registados</span>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">{totalVotesCast}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#E2E6EC] flex items-center gap-6 overflow-x-auto">
        {[
          { id: 'announcements' as const, label: 'Comunicados', icon: Megaphone },
          { id: 'polls' as const, label: 'Votações e Assembleias', icon: Vote },
          { id: 'requests' as const, label: 'Pedidos dos Moradores', icon: MessageSquare },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#C5A46D] text-[#111C2C]'
                  : 'border-transparent text-[#5C6A7D] hover:text-[#111C2C]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Announcements */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'published' | 'archived' | 'all')}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C] outline-none"
            >
              <option value="published">Publicados</option>
              <option value="archived">Arquivados</option>
              <option value="all">Todos os estados</option>
            </select>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="w-5 h-5" />}
              title="Sem comunicados nesta vista"
              description="Publique avisos oficiais, convocatórias de assembleia ou alertas de manutenção para manter os moradores informados."
              actionLabel={canManageOps && condominiums.length > 0 ? 'Publicar comunicado' : undefined}
              onAction={canManageOps && condominiums.length > 0 ? openCreateAnnouncement : undefined}
            />
          ) : (
            <div className="space-y-3">
              {filteredAnnouncements.map((ann) => {
                const condo = condoMap.get(ann.condominiumId);
                return (
                  <article
                    key={ann.id}
                    className={`bg-white border rounded-lg p-5 space-y-3 ${
                      ann.pinned ? 'border-[#C5A46D]' : 'border-[#E2E6EC]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6A7D]">
                          {ann.pinned && (
                            <span className="inline-flex items-center gap-1 font-medium text-[#8C6D2E]">
                              <Pin className="w-3.5 h-3.5" />
                              Fixado
                            </span>
                          )}
                          {ann.pinned && <span>·</span>}
                          <span>{ANNOUNCEMENT_CATEGORY_LABELS[ann.category]}</span>
                          <span>·</span>
                          <span
                            className={
                              ann.priority === 'urgent'
                                ? 'text-red-700 font-medium'
                                : ann.priority === 'important'
                                  ? 'text-[#8C6D2E] font-medium'
                                  : ''
                            }
                          >
                            {ANNOUNCEMENT_PRIORITY_LABELS[ann.priority]}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{ann.publishDate}</span>
                          {condo && (
                            <>
                              <span>·</span>
                              <span>{condo.name}</span>
                            </>
                          )}
                          {ann.status === 'archived' && (
                            <>
                              <span>·</span>
                              <span className="text-[#5C6A7D] font-medium">Arquivado</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-[#111C2C]">{ann.title}</h3>
                      </div>

                      {canManageOps && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(ann)}
                            disabled={busy}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7] whitespace-nowrap"
                          >
                            {ann.pinned ? 'Desafixar' : 'Fixar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleArchive(ann)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7] whitespace-nowrap"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            {ann.status === 'published' ? 'Arquivar' : 'Republicar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditAnnouncement(ann)}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7] whitespace-nowrap"
                          >
                            Editar
                          </button>
                          {canManageCompany && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'announcement', item: ann })}
                              aria-label="Eliminar comunicado"
                              className="p-1.5 text-red-700 border border-[#E2E6EC] rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-[#26364B] leading-relaxed whitespace-pre-line">
                      {ann.content}
                    </p>
                    <p className="text-xs text-[#5C6A7D]">
                      Publicado por {ann.authorName || 'Administração'}
                      {ann.expiresAt ? ` · Válido até ${ann.expiresAt}` : ''}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Polls */}
      {activeTab === 'polls' && (
        <div className="space-y-4">
          {filteredPolls.length === 0 ? (
            <EmptyState
              icon={<Vote className="w-5 h-5" />}
              title="Sem votações ou consultas ativas"
              description="Crie votações rápidas para assembleias e decisões do condomínio com garantia de voto único por utilizador."
              actionLabel={canManageCompany && condominiums.length > 0 ? 'Criar votação' : undefined}
              onAction={
                canManageCompany && condominiums.length > 0
                  ? () => setPollModalOpen(true)
                  : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredPolls.map((poll) => {
                const condo = condoMap.get(poll.condominiumId);
                const hasVoted = (poll.voterIds || []).includes(profile.uid);
                const totalVotes = (poll.voteCounts || []).reduce((a, b) => a + (Number(b) || 0), 0);
                const isOpen = poll.status === 'open';
                const chosenIdx = selectedVoteOption[poll.id];

                return (
                  <div
                    key={poll.id}
                    className="bg-white border border-[#E2E6EC] rounded-lg p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-xs text-[#5C6A7D]">
                            <span className={isOpen ? 'text-emerald-700 font-medium' : 'text-[#5C6A7D] font-medium'}>
                              {isOpen ? 'Aberta' : 'Encerrada'}
                            </span>
                            {' · '}
                            <span className="font-mono tabular-nums">Encerra {poll.closingDate}</span>
                            {condo && ` · ${condo.name}`}
                          </div>
                          <h3 className="text-base font-semibold text-[#111C2C]">{poll.title}</h3>
                        </div>
                        {canManageCompany && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'poll', item: poll })}
                            aria-label="Eliminar votação"
                            className="p-1.5 text-red-700 border border-[#E2E6EC] rounded hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {poll.description && (
                        <p className="text-sm text-[#5C6A7D] leading-relaxed">{poll.description}</p>
                      )}

                      <div className="space-y-2.5 pt-1">
                        {poll.options.map((opt, idx) => {
                          const count = Number(poll.voteCounts?.[idx]) || 0;
                          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                          const canSelect = isOpen && !hasVoted;

                          return (
                            <div key={`${poll.id}-${idx}`} className="space-y-1">
                              <label
                                className={`flex items-center justify-between gap-2 text-sm ${
                                  canSelect ? 'cursor-pointer' : ''
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  {canSelect && (
                                    <input
                                      type="radio"
                                      name={`poll-${poll.id}`}
                                      checked={chosenIdx === idx}
                                      onChange={() =>
                                        setSelectedVoteOption((prev) => ({ ...prev, [poll.id]: idx }))
                                      }
                                      className="accent-[#111C2C]"
                                    />
                                  )}
                                  <span className="text-[#111C2C] truncate">{opt}</span>
                                </span>
                                <span className="text-xs font-mono tabular-nums text-[#5C6A7D] shrink-0">
                                  {count} ({pct}%)
                                </span>
                              </label>
                              <div className="h-2 w-full bg-[#F4F5F7] rounded overflow-hidden">
                                <div
                                  className="h-full bg-[#111C2C] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-mono tabular-nums text-[#5C6A7D]">
                        {totalVotes} voto(s) registado(s)
                        {hasVoted ? ' · Já votou' : ''}
                      </span>

                      <div className="flex items-center gap-2">
                        {isOpen && !hasVoted && (
                          <button
                            type="button"
                            onClick={() => void handleVote(poll)}
                            disabled={busy || chosenIdx === undefined}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Registar voto
                          </button>
                        )}
                        {isOpen && canManageCompany && (
                          <button
                            type="button"
                            onClick={() => void handleClosePoll(poll)}
                            disabled={busy}
                            className="px-3 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap"
                          >
                            Encerrar
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Resident Requests */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select
              value={requestFilter}
              onChange={(e) => setRequestFilter(e.target.value as 'all' | ResidentRequestStatus)}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C] outline-none"
            >
              <option value="all">Todos os estados</option>
              <option value="open">Abertos</option>
              <option value="in_review">Em análise</option>
              <option value="resolved">Resolvidos</option>
              <option value="closed">Encerrados</option>
            </select>
            <span className="text-xs text-[#5C6A7D]">
              Histórico permanente — pedidos submetidos não podem ser eliminados.
            </span>
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="w-5 h-5" />}
              title="Sem pedidos de moradores"
              description="Reclamações, sugestões e solicitações enviadas através do Portal do Morador serão listadas aqui para acompanhamento."
            />
          ) : (
            <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                      <th className="px-5 py-3">Código / Assunto</th>
                      <th className="px-4 py-3">Morador / Unidade</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Estado</th>
                      {canManageOps && <th className="px-5 py-3 text-right">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6EC]">
                    {filteredRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-[#F4F5F7]/40 align-top">
                        <td className="px-5 py-3.5 max-w-md">
                          <div className="text-xs font-mono text-[#5C6A7D]">
                            {req.code} · {formatDateTimePt(req.createdAt)}
                          </div>
                          <div className="font-medium text-[#111C2C] mt-0.5">{req.subject}</div>
                          <p className="text-xs text-[#5C6A7D] mt-1 line-clamp-2">{req.description}</p>
                          {req.responseNote && (
                            <p className="text-xs text-[#26364B] bg-[#F4F5F7] rounded px-2.5 py-1.5 mt-2">
                              Resposta: {req.responseNote}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-[#26364B] whitespace-nowrap">
                          <div>{req.requesterName}</div>
                          <div className="text-xs text-[#5C6A7D]">{req.unitLabel}</div>
                        </td>
                        <td className="px-4 py-3.5 text-[#26364B] whitespace-nowrap">
                          {RESIDENT_REQUEST_TYPE_LABELS[req.type]}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              req.status === 'resolved' || req.status === 'closed'
                                ? 'text-emerald-700'
                                : req.status === 'in_review'
                                  ? 'text-[#8C6D2E]'
                                  : 'text-[#111C2C]'
                            }`}
                          >
                            {RESIDENT_REQUEST_STATUS_LABELS[req.status]}
                          </span>
                        </td>
                        {canManageOps && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRequest(req);
                                setReqResponseForm({
                                  status: req.status === 'open' ? 'in_review' : req.status,
                                  responseNote: req.responseNote || '',
                                });
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7]"
                            >
                              Responder
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Create/Edit Announcement */}
      <Modal
        open={annModalOpen}
        onClose={() => setAnnModalOpen(false)}
        title={editingAnn ? 'Editar comunicado' : 'Novo comunicado oficial'}
      >
        <form onSubmit={(e) => void handleSaveAnnouncement(e)} className="space-y-4">
          {!editingAnn && (
            <div>
              <label className="block text-xs font-medium text-[#26364B] mb-1">Condomínio</label>
              <select
                value={annForm.condominiumId}
                onChange={(e) => setAnnForm({ ...annForm, condominiumId: e.target.value })}
                required
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Título</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              placeholder="Ex: Convocatória para Assembleia Geral"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#26364B] mb-1">Categoria</label>
              <select
                value={annForm.category}
                onChange={(e) =>
                  setAnnForm({ ...annForm, category: e.target.value as AnnouncementCategory })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {Object.entries(ANNOUNCEMENT_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#26364B] mb-1">Prioridade</label>
              <select
                value={annForm.priority}
                onChange={(e) =>
                  setAnnForm({ ...annForm, priority: e.target.value as AnnouncementPriority })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {Object.entries(ANNOUNCEMENT_PRIORITY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!editingAnn && (
              <div>
                <label className="block text-xs font-medium text-[#26364B] mb-1">Data de publicação</label>
                <input
                  type="date"
                  value={annForm.publishDate}
                  onChange={(e) => setAnnForm({ ...annForm, publishDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#26364B] mb-1">Válido até (opcional)</label>
              <input
                type="date"
                value={annForm.expiresAt}
                onChange={(e) => setAnnForm({ ...annForm, expiresAt: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Conteúdo</label>
            <textarea
              required
              minLength={5}
              maxLength={2000}
              rows={4}
              value={annForm.content}
              onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              placeholder="Redija a mensagem oficial para os condóminos..."
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-[#26364B] cursor-pointer">
            <input
              type="checkbox"
              checked={annForm.pinned}
              onChange={(e) => setAnnForm({ ...annForm, pinned: e.target.checked })}
              className="accent-[#111C2C]"
            />
            Fixar comunicado no topo do mural
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAnnModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : editingAnn ? 'Guardar alterações' : 'Publicar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create Poll */}
      <Modal
        open={pollModalOpen}
        onClose={() => setPollModalOpen(false)}
        title="Nova votação / consulta"
        subtitle="Cada utilizador autenticado só pode votar uma vez."
      >
        <form onSubmit={(e) => void handleSavePoll(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Condomínio</label>
            <select
              value={pollForm.condominiumId}
              onChange={(e) => setPollForm({ ...pollForm, condominiumId: e.target.value })}
              required
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {condominiums.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Título da deliberação</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={pollForm.title}
              onChange={(e) => setPollForm({ ...pollForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Descrição (opcional)</label>
            <textarea
              rows={2}
              maxLength={800}
              value={pollForm.description}
              onChange={(e) => setPollForm({ ...pollForm, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Data de encerramento</label>
            <input
              type="date"
              required
              value={pollForm.closingDate}
              onChange={(e) => setPollForm({ ...pollForm, closingDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#26364B]">Opções de voto (2 a 6)</label>
              {pollForm.options.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollForm({ ...pollForm, options: [...pollForm.options, ''] })}
                  className="text-xs font-medium text-[#26364B] hover:text-[#111C2C]"
                >
                  + Adicionar opção
                </button>
              )}
            </div>
            {pollForm.options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={opt}
                  onChange={(e) => {
                    const next = [...pollForm.options];
                    next[idx] = e.target.value;
                    setPollForm({ ...pollForm, options: next });
                  }}
                  placeholder={`Opção ${idx + 1}`}
                  className="flex-1 px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
                />
                {pollForm.options.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPollForm({
                        ...pollForm,
                        options: pollForm.options.filter((_, i) => i !== idx),
                      })
                    }
                    className="p-2 text-red-700 hover:bg-red-50 rounded"
                    aria-label="Remover opção"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPollModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A criar...' : 'Abrir votação'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Respond to Resident Request */}
      <Modal
        open={Boolean(activeRequest)}
        onClose={() => setActiveRequest(null)}
        title={activeRequest ? `Responder pedido ${activeRequest.code}` : 'Responder pedido'}
        subtitle={activeRequest?.subject}
      >
        <form onSubmit={(e) => void handleSaveRequestResponse(e)} className="space-y-4">
          {activeRequest && (
            <p className="text-sm text-[#5C6A7D] bg-[#F4F5F7] rounded-md p-3 leading-relaxed">
              {activeRequest.description}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Novo estado</label>
            <select
              value={reqResponseForm.status}
              onChange={(e) =>
                setReqResponseForm({
                  ...reqResponseForm,
                  status: e.target.value as ResidentRequestStatus,
                })
              }
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {Object.entries(RESIDENT_REQUEST_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#26364B] mb-1">Resposta da administração</label>
            <textarea
              rows={4}
              maxLength={800}
              value={reqResponseForm.responseNote}
              onChange={(e) =>
                setReqResponseForm({ ...reqResponseForm, responseNote: e.target.value })
              }
              placeholder="Descreva a resposta ou providências tomadas..."
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setActiveRequest(null)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : 'Guardar resposta'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'announcement' ? 'Eliminar comunicado?' : 'Eliminar votação?'
        }
        description="Esta operação remove permanentemente o registo selecionado."
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
