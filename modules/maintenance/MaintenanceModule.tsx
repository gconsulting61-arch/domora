import {
  CalendarSync,
  CheckCircle2,
  ClipboardList,
  Play,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createMaintenanceOrder,
  createPreventivePlan,
  deleteMaintenanceOrder,
  deletePreventivePlan,
  generateOrderFromPlan,
  togglePreventivePlanStatus,
  updateMaintenanceOrder,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Condominium,
  CurrencyCode,
  MaintenanceCategory,
  MaintenanceOrder,
  MaintenancePriority,
  MaintenanceStatus,
  Person,
  PreventiveFrequency,
  PreventivePlan,
  UserProfile,
} from '../../types/domora';
import {
  MAINTENANCE_CATEGORY_LABELS,
  MAINTENANCE_PRIORITY_LABELS,
  MAINTENANCE_STATUS_LABELS,
  PREVENTIVE_FREQUENCY_LABELS,
  formatMoney,
} from '../../utils/constants';

interface MaintenanceModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  people: Person[];
  orders: MaintenanceOrder[];
  plans: PreventivePlan[];
  onRefresh: () => Promise<void>;
}

type MaintenanceTab = 'orders' | 'plans';

const PRIORITY_STYLE: Record<MaintenancePriority, string> = {
  low: 'text-[#5C6A7D]',
  medium: 'text-[#26364B]',
  high: 'text-orange-700',
  urgent: 'text-red-700 font-semibold',
};

const ORDER_STATUS_STYLE: Record<MaintenanceStatus, string> = {
  open: 'text-[#8C6D2E]',
  assigned: 'text-[#26364B]',
  in_progress: 'text-blue-700',
  waiting_parts: 'text-orange-700',
  completed: 'text-emerald-700',
  cancelled: 'text-[#5C6A7D]',
};

export function MaintenanceModule({
  profile,
  condominiums,
  people,
  orders,
  plans,
  onRefresh,
}: MaintenanceModuleProps) {
  const canManageOps =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'admin_staff' ||
    profile.role === 'finance_director';

  const canDelete =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager';

  const [tab, setTab] = useState<MaintenanceTab>('orders');
  const [condoFilter, setCondoFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [orderOpen, setOrderOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [updateOrderTarget, setUpdateOrderTarget] = useState<MaintenanceOrder | null>(null);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<MaintenanceOrder | null>(null);
  const [deletePlanTarget, setDeletePlanTarget] = useState<PreventivePlan | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const technicians = useMemo(
    () => people.filter((p) => p.category === 'employee' || p.category === 'service_provider'),
    [people],
  );
  const condoMap = useMemo(() => new Map(condominiums.map((c) => [c.id, c])), [condominiums]);

  const [orderForm, setOrderForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    title: '',
    description: '',
    category: 'electrical' as MaintenanceCategory,
    priority: 'medium' as MaintenancePriority,
    location: '',
    assignedToName: '',
    scheduledDate: today,
    estimatedCost: '0',
    currency: 'AOA' as CurrencyCode,
  });

  const [planForm, setPlanForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    assetName: '',
    category: 'generator' as MaintenanceCategory,
    frequency: 'monthly' as PreventiveFrequency,
    nextDueDate: today,
    responsibleName: '',
    estimatedCost: '0',
    currency: 'AOA' as CurrencyCode,
    checklistNote: '',
  });

  const [editOrderForm, setEditOrderForm] = useState({
    status: 'in_progress' as MaintenanceStatus,
    assignedToName: '',
    actualCost: '0',
    resolutionNote: '',
  });

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (condoFilter !== 'all' && o.condominiumId !== condoFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.code.toLowerCase().includes(q) ||
        o.title.toLowerCase().includes(q) ||
        (o.location || '').toLowerCase().includes(q) ||
        (o.assignedToName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, condoFilter, statusFilter, search]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter((p) => {
      if (condoFilter !== 'all' && p.condominiumId !== condoFilter) return false;
      if (!q) return true;
      return (
        p.assetName.toLowerCase().includes(q) ||
        (p.responsibleName || '').toLowerCase().includes(q)
      );
    });
  }, [plans, condoFilter, search]);

  const kpis = useMemo(() => {
    const open = orders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled').length;
    const urgent = orders.filter((o) => o.priority === 'urgent' && o.status !== 'completed' && o.status !== 'cancelled').length;
    const completedCost = orders
      .filter((o) => o.status === 'completed' && o.currency === 'AOA')
      .reduce((s, o) => s + (o.actualCost || o.estimatedCost || 0), 0);
    const activePlans = plans.filter((p) => p.status === 'active').length;
    return { open, urgent, completedCost, activePlans };
  }, [orders, plans]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(orderForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createMaintenanceOrder(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        title: orderForm.title,
        description: orderForm.description,
        category: orderForm.category,
        priority: orderForm.priority,
        location: orderForm.location,
        assignedToName: orderForm.assignedToName,
        scheduledDate: orderForm.scheduledDate,
        estimatedCost: Number(orderForm.estimatedCost) || 0,
        currency: orderForm.currency,
      });
      setOrderOpen(false);
      setOrderForm({ ...orderForm, title: '', description: '', location: '', assignedToName: '', estimatedCost: '0' });
      await onRefresh();
      setFeedback({ type: 'success', message: 'Ordem de serviço emitida com sucesso.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateOrderTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateMaintenanceOrder(profile, updateOrderTarget, {
        status: editOrderForm.status,
        assignedToName: editOrderForm.assignedToName,
        actualCost: Number(editOrderForm.actualCost) || 0,
        resolutionNote: editOrderForm.resolutionNote,
      });
      setUpdateOrderTarget(null);
      await onRefresh();
      setFeedback({ type: 'success', message: 'Ordem de serviço atualizada.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(planForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createPreventivePlan(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        assetName: planForm.assetName,
        category: planForm.category,
        frequency: planForm.frequency,
        nextDueDate: planForm.nextDueDate,
        responsibleName: planForm.responsibleName,
        estimatedCost: Number(planForm.estimatedCost) || 0,
        currency: planForm.currency,
        checklistNote: planForm.checklistNote,
      });
      setPlanOpen(false);
      setPlanForm({ ...planForm, assetName: '', responsibleName: '', estimatedCost: '0', checklistNote: '' });
      await onRefresh();
      setFeedback({ type: 'success', message: 'Plano de manutenção preventiva criado.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateFromPlan = async (plan: PreventivePlan) => {
    setBusy(true);
    setFeedback(null);
    try {
      await generateOrderFromPlan(profile, plan);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Ordem preventiva gerada para "${plan.assetName}" e próxima data recalculada.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8C6D2E] uppercase tracking-[0.14em]">
            Fase 4 · Operações Técnicas
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C] mt-1">
            Manutenção e Planos Preventivos
          </h1>
          <p className="text-sm text-[#5C6A7D] mt-1">
            Gestão de ordens de trabalho corretivas, técnicos responsáveis e calendário preventivo de equipamentos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManageOps && (
            <button
              type="button"
              onClick={() => {
                setPlanForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
                setPlanOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111C2C] bg-white border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap shrink-0"
            >
              <CalendarSync className="w-4 h-4" />
              Novo plano preventivo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOrderForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
              setOrderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#111C2C] rounded-md hover:bg-[#26364B] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova ordem de serviço
          </button>
        </div>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Ordens em aberto</p>
          <p className="text-2xl font-semibold text-[#111C2C] mt-2 font-mono tabular-nums">{kpis.open}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Prioridade urgente</p>
          <p className="text-2xl font-semibold text-red-700 mt-2 font-mono tabular-nums">{kpis.urgent}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Custo concluído (AOA)</p>
          <p className="text-2xl font-semibold text-[#26364B] mt-2 font-mono tabular-nums">
            {formatMoney(kpis.completedCost, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Planos preventivos ativos</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">{kpis.activePlans}</p>
        </div>
      </div>

      {/* Tabs + Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E6EC]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'orders', label: `Ordens de Trabalho (${orders.length})` },
                { id: 'plans', label: `Planos Preventivos (${plans.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  tab === t.id
                    ? 'bg-[#111C2C] text-white'
                    : 'text-[#5C6A7D] hover:text-[#111C2C] hover:bg-[#F4F5F7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select value={condoFilter} onChange={(e) => setCondoFilter(e.target.value)} className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white">
              <option value="all">Todos os condomínios</option>
              {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {tab === 'orders' && (
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="all">Todos os estados</option>
                {Object.entries(MAINTENANCE_STATUS_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            )}
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar código, ativo ou técnico..."
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md w-56 focus:outline-none focus:border-[#26364B]"
            />
          </div>
        </div>

        {tab === 'orders' && (
          filteredOrders.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Wrench className="w-5 h-5" />}
                title="Sem ordens de serviço"
                description="Abra ordens de trabalho corretivas ou gere automaticamente a partir dos planos preventivos."
                actionLabel={condominiums.length > 0 ? 'Nova ordem de serviço' : undefined}
                onAction={() => setOrderOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Código · Data</th>
                    <th className="px-4 py-3 font-medium">Descrição · Local</th>
                    <th className="px-4 py-3 font-medium">Categoria · Técnico</th>
                    <th className="px-4 py-3 font-medium">Prioridade</th>
                    <th className="px-4 py-3 font-medium text-right">Custo est./real</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-[#F4F5F7]/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-[#111C2C]">{o.code}</p>
                        <p className="font-mono text-xs text-[#5C6A7D]">{o.scheduledDate || '—'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#111C2C]">{o.title}</p>
                        <p className="text-xs text-[#5C6A7D]">
                          {condoMap.get(o.condominiumId)?.name || '—'} · {o.location || 'Área comum'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#26364B]">{MAINTENANCE_CATEGORY_LABELS[o.category]}</p>
                        <p className="text-xs text-[#5C6A7D]">{o.assignedToName || 'Por atribuir'}</p>
                      </td>
                      <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${PRIORITY_STYLE[o.priority]}`}>
                        {MAINTENANCE_PRIORITY_LABELS[o.priority]}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right whitespace-nowrap text-[#111C2C]">
                        {formatMoney(o.actualCost && o.actualCost > 0 ? o.actualCost : o.estimatedCost || 0, o.currency)}
                      </td>
                      <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${ORDER_STATUS_STYLE[o.status]}`}>
                        {MAINTENANCE_STATUS_LABELS[o.status]}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setUpdateOrderTarget(o);
                              setEditOrderForm({
                                status: o.status,
                                assignedToName: o.assignedToName || '',
                                actualCost: String(o.actualCost || o.estimatedCost || 0),
                                resolutionNote: o.resolutionNote || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Gerir
                          </button>
                          {canDelete && (o.status === 'open' || o.status === 'cancelled') && (
                            <button
                              type="button"
                              onClick={() => setDeleteOrderTarget(o)}
                              aria-label="Eliminar ordem"
                              className="p-1.5 text-[#5C6A7D] hover:text-red-700 rounded"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'plans' && (
          filteredPlans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<ClipboardList className="w-5 h-5" />}
                title="Sem planos preventivos"
                description="Configure inspeções recorrentes para geradores, elevadores, piscinas, bombas de água e sistemas de segurança."
                actionLabel={canManageOps && condominiums.length > 0 ? 'Novo plano preventivo' : undefined}
                onAction={() => setPlanOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Equipamento / Ativo</th>
                    <th className="px-4 py-3 font-medium">Categoria · Periodicidade</th>
                    <th className="px-4 py-3 font-medium">Próxima execução</th>
                    <th className="px-4 py-3 font-medium">Responsável</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredPlans.map((p) => {
                    const isOverdue = p.status === 'active' && p.nextDueDate && p.nextDueDate < today;
                    return (
                      <tr key={p.id} className="hover:bg-[#F4F5F7]/60">
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#111C2C]">{p.assetName}</p>
                          <p className="text-xs text-[#5C6A7D]">{condoMap.get(p.condominiumId)?.name || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-[#26364B] whitespace-nowrap">
                          {MAINTENANCE_CATEGORY_LABELS[p.category]} · {PREVENTIVE_FREQUENCY_LABELS[p.frequency]}
                        </td>
                        <td className={`px-4 py-3 font-mono text-xs whitespace-nowrap ${isOverdue ? 'text-red-700 font-semibold' : 'text-[#5C6A7D]'}`}>
                          {p.nextDueDate}
                          {p.lastExecutedDate ? ` (últ.: ${p.lastExecutedDate})` : ''}
                        </td>
                        <td className="px-4 py-3 text-[#26364B]">{p.responsibleName || '—'}</td>
                        <td className={`px-4 py-3 text-xs font-medium ${p.status === 'active' ? 'text-emerald-700' : 'text-[#5C6A7D]'}`}>
                          {p.status === 'active' ? 'Ativo' : 'Pausado'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canManageOps && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleGenerateFromPlan(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#111C2C] border border-[#C5A46D] rounded hover:bg-[#F4F5F7]"
                                >
                                  <Play className="w-3 h-3 text-[#C5A46D]" />
                                  Gerar ordem
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void togglePreventivePlanStatus(profile, p).then(onRefresh)}
                                  className="px-2.5 py-1 text-xs font-medium text-[#5C6A7D] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7]"
                                >
                                  {p.status === 'active' ? 'Pausar' : 'Ativar'}
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeletePlanTarget(p)}
                                aria-label="Eliminar plano"
                                className="p-1.5 text-[#5C6A7D] hover:text-red-700 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Modal: Nova Ordem */}
      <Modal open={orderOpen} onClose={() => setOrderOpen(false)} title="Nova ordem de serviço" subtitle="Abra um pedido de intervenção técnica ou manutenção corretiva.">
        <form onSubmit={(e) => void handleCreateOrder(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select required value={orderForm.condominiumId} onChange={(e) => setOrderForm({ ...orderForm, condominiumId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="">Selecionar...</option>
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Título</span>
              <input type="text" required value={orderForm.title} onChange={(e) => setOrderForm({ ...orderForm, title: e.target.value })} placeholder="Ex.: Substituição de lâmpadas LED garagem P1" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Categoria</span>
              <select value={orderForm.category} onChange={(e) => setOrderForm({ ...orderForm, category: e.target.value as MaintenanceCategory })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(MAINTENANCE_CATEGORY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Prioridade</span>
              <select value={orderForm.priority} onChange={(e) => setOrderForm({ ...orderForm, priority: e.target.value as MaintenancePriority })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(MAINTENANCE_PRIORITY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Local / Equipamento</span>
              <input type="text" value={orderForm.location} onChange={(e) => setOrderForm({ ...orderForm, location: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Técnico / Prestador</span>
              <input type="text" list="domora-techs" value={orderForm.assignedToName} onChange={(e) => setOrderForm({ ...orderForm, assignedToName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <datalist id="domora-techs">
                {technicians.map((t) => <option key={t.id} value={t.fullName} />)}
              </datalist>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data prevista</span>
              <input type="date" value={orderForm.scheduledDate} onChange={(e) => setOrderForm({ ...orderForm, scheduledDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Custo estimado</span>
              <input type="number" min="0" step="any" value={orderForm.estimatedCost} onChange={(e) => setOrderForm({ ...orderForm, estimatedCost: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums" />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Descrição</span>
              <textarea rows={2} value={orderForm.description} onChange={(e) => setOrderForm({ ...orderForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOrderOpen(false)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A emitir...' : 'Emitir ordem'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: Gerir Ordem */}
      <Modal open={Boolean(updateOrderTarget)} onClose={() => setUpdateOrderTarget(null)} title="Atualizar ordem de serviço" subtitle={updateOrderTarget ? `${updateOrderTarget.code} · ${updateOrderTarget.title}` : undefined} maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleUpdateOrder(e)} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Estado</span>
            <select value={editOrderForm.status} onChange={(e) => setEditOrderForm({ ...editOrderForm, status: e.target.value as MaintenanceStatus })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
              {Object.entries(MAINTENANCE_STATUS_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Técnico / Prestador</span>
            <input type="text" list="domora-techs" value={editOrderForm.assignedToName} onChange={(e) => setEditOrderForm({ ...editOrderForm, assignedToName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Custo real ({updateOrderTarget?.currency || 'AOA'})</span>
            <input type="number" min="0" step="any" value={editOrderForm.actualCost} onChange={(e) => setEditOrderForm({ ...editOrderForm, actualCost: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Nota técnica / resolução</span>
            <textarea rows={3} value={editOrderForm.resolutionNote} onChange={(e) => setEditOrderForm({ ...editOrderForm, resolutionNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setUpdateOrderTarget(null)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A guardar...' : 'Guardar'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: Novo Plano Preventivo */}
      <Modal open={planOpen} onClose={() => setPlanOpen(false)} title="Novo plano de manutenção preventiva" subtitle="Agende inspeções periódicas e gere ordens automáticas com um clique.">
        <form onSubmit={(e) => void handleCreatePlan(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select required value={planForm.condominiumId} onChange={(e) => setPlanForm({ ...planForm, condominiumId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="">Selecionar...</option>
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Equipamento / Ativo</span>
              <input type="text" required value={planForm.assetName} onChange={(e) => setPlanForm({ ...planForm, assetName: e.target.value })} placeholder="Ex.: Elevador Torre A" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Categoria</span>
              <select value={planForm.category} onChange={(e) => setPlanForm({ ...planForm, category: e.target.value as MaintenanceCategory })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(MAINTENANCE_CATEGORY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Periodicidade</span>
              <select value={planForm.frequency} onChange={(e) => setPlanForm({ ...planForm, frequency: e.target.value as PreventiveFrequency })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(PREVENTIVE_FREQUENCY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Próxima execução</span>
              <input type="date" required value={planForm.nextDueDate} onChange={(e) => setPlanForm({ ...planForm, nextDueDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Responsável</span>
              <input type="text" list="domora-techs" value={planForm.responsibleName} onChange={(e) => setPlanForm({ ...planForm, responsibleName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Lista de verificação / Observações</span>
              <textarea rows={2} value={planForm.checklistNote} onChange={(e) => setPlanForm({ ...planForm, checklistNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setPlanOpen(false)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A guardar...' : 'Criar plano'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteOrderTarget)}
        title="Eliminar ordem de serviço"
        description={`Tem a certeza que deseja eliminar a ordem ${deleteOrderTarget?.code || ''}?`}
        busy={busy}
        onCancel={() => setDeleteOrderTarget(null)}
        onConfirm={() => {
          if (!deleteOrderTarget) return;
          setBusy(true);
          void deleteMaintenanceOrder(profile, deleteOrderTarget)
            .then(() => { setDeleteOrderTarget(null); return onRefresh(); })
            .catch((err) => setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) }))
            .finally(() => setBusy(false));
        }}
      />

      <ConfirmDialog
        open={Boolean(deletePlanTarget)}
        title="Eliminar plano preventivo"
        description={`Remover o plano preventivo de "${deletePlanTarget?.assetName || ''}"?`}
        busy={busy}
        onCancel={() => setDeletePlanTarget(null)}
        onConfirm={() => {
          if (!deletePlanTarget) return;
          setBusy(true);
          void deletePreventivePlan(profile, deletePlanTarget)
            .then(() => { setDeletePlanTarget(null); return onRefresh(); })
            .catch((err) => setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) }))
            .finally(() => setBusy(false));
        }}
      />
    </div>
  );
}
