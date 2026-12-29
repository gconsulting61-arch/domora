import {
  AlertTriangle,
  Car,
  CheckCircle2,
  DoorOpen,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createSecurityIncident,
  createVehicle,
  createVisitor,
  deleteVehicle,
  deleteVisitor,
  seedPhase4Examples,
  toggleVehicleStatus,
  updateSecurityIncident,
  updateVisitorStatus,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Apartment,
  Condominium,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  SecurityIncident,
  UserProfile,
  Vehicle,
  Villa,
  VisitStatus,
  VisitType,
  Visitor,
} from '../../types/domora';
import {
  INCIDENT_CATEGORY_LABELS,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUS_LABELS,
  VISIT_STATUS_LABELS,
  VISIT_TYPE_LABELS,
} from '../../utils/constants';

interface SecurityModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  visitors: Visitor[];
  vehicles: Vehicle[];
  incidents: SecurityIncident[];
  onRefresh: () => Promise<void>;
}

type SecurityTab = 'visitors' | 'vehicles' | 'incidents';

const VISIT_STATUS_STYLE: Record<VisitStatus, string> = {
  scheduled: 'text-[#8C6D2E]',
  checked_in: 'text-emerald-700',
  checked_out: 'text-[#5C6A7D]',
  cancelled: 'text-[#5C6A7D]',
  blocked: 'text-red-700',
};

const SEVERITY_STYLE: Record<IncidentSeverity, string> = {
  low: 'text-[#5C6A7D]',
  medium: 'text-[#8C6D2E]',
  high: 'text-orange-700',
  critical: 'text-red-700 font-semibold',
};

export function SecurityModule({
  profile,
  condominiums,
  apartments,
  villas,
  visitors,
  vehicles,
  incidents,
  onRefresh,
}: SecurityModuleProps) {
  const canManageSecurity =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'admin_staff' ||
    profile.role === 'doorman' ||
    profile.role === 'security';

  const canDelete =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager';

  const [tab, setTab] = useState<SecurityTab>('visitors');
  const [condoFilter, setCondoFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [visitorOpen, setVisitorOpen] = useState(false);
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<SecurityIncident | null>(null);
  const [resolveForm, setResolveForm] = useState({ status: 'resolved' as IncidentStatus, resolutionNote: '' });
  const [deleteVisitorTarget, setDeleteVisitorTarget] = useState<Visitor | null>(null);
  const [deleteVehicleTarget, setDeleteVehicleTarget] = useState<Vehicle | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const [visitorForm, setVisitorForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    unitLabel: '',
    hostName: '',
    visitorName: '',
    documentNumber: '',
    phone: '',
    vehiclePlate: '',
    visitType: 'guest' as VisitType,
    expectedDate: today,
    gateNote: '',
    checkInNow: false,
  });

  const [vehicleForm, setVehicleForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    unitLabel: '',
    ownerName: '',
    plateNumber: '',
    brandModel: '',
    color: '',
    parkingSpot: '',
    tagCode: '',
  });

  const [incidentForm, setIncidentForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    title: '',
    category: 'access_breach' as IncidentCategory,
    severity: 'medium' as IncidentSeverity,
    location: '',
    incidentDate: today,
    description: '',
  });

  const condoMap = useMemo(() => new Map(condominiums.map((c) => [c.id, c])), [condominiums]);

  const unitSuggestions = useMemo(() => {
    const labels: string[] = [];
    apartments.forEach((a) => labels.push(`Apto ${a.unitNumber}`));
    villas.forEach((v) => labels.push(`Vivenda ${v.villaNumber}`));
    return labels;
  }, [apartments, villas]);

  const filteredVisitors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visitors.filter((v) => {
      if (condoFilter !== 'all' && v.condominiumId !== condoFilter) return false;
      if (!q) return true;
      return (
        v.visitorName.toLowerCase().includes(q) ||
        v.unitLabel.toLowerCase().includes(q) ||
        (v.vehiclePlate || '').toLowerCase().includes(q) ||
        (v.documentNumber || '').toLowerCase().includes(q)
      );
    });
  }, [visitors, condoFilter, search]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (condoFilter !== 'all' && v.condominiumId !== condoFilter) return false;
      if (!q) return true;
      return (
        v.plateNumber.toLowerCase().includes(q) ||
        v.brandModel.toLowerCase().includes(q) ||
        v.unitLabel.toLowerCase().includes(q) ||
        (v.ownerName || '').toLowerCase().includes(q)
      );
    });
  }, [vehicles, condoFilter, search]);

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((i) => {
      if (condoFilter !== 'all' && i.condominiumId !== condoFilter) return false;
      if (!q) return true;
      return (
        i.title.toLowerCase().includes(q) ||
        (i.location || '').toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
      );
    });
  }, [incidents, condoFilter, search]);

  const kpis = useMemo(() => {
    const insideNow = visitors.filter((v) => v.status === 'checked_in').length;
    const scheduledToday = visitors.filter((v) => v.status === 'scheduled' && v.expectedDate === today).length;
    const activeVehicles = vehicles.filter((v) => v.status === 'active').length;
    const openIncidents = incidents.filter((i) => i.status === 'open' || i.status === 'investigating').length;
    return { insideNow, scheduledToday, activeVehicles, openIncidents };
  }, [visitors, vehicles, incidents, today]);

  const handleSeedExamples = async () => {
    const condo = condominiums[0];
    if (!condo) {
      setFeedback({ type: 'error', message: 'Crie primeiro um condomínio para inicializar dados operacionais.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await seedPhase4Examples(profile, condo, unitSuggestions[0] || 'Apto 801-A');
      await onRefresh();
      setFeedback({
        type: 'success',
        message: 'Dados operacionais iniciais de portaria, segurança e manutenção criados.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(visitorForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createVisitor(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        unitLabel: visitorForm.unitLabel,
        hostName: visitorForm.hostName,
        visitorName: visitorForm.visitorName,
        documentNumber: visitorForm.documentNumber,
        phone: visitorForm.phone,
        vehiclePlate: visitorForm.vehiclePlate,
        visitType: visitorForm.visitType,
        expectedDate: visitorForm.expectedDate,
        gateNote: visitorForm.gateNote,
        status: visitorForm.checkInNow ? 'checked_in' : 'scheduled',
      });
      setVisitorOpen(false);
      setVisitorForm({
        ...visitorForm,
        unitLabel: '',
        hostName: '',
        visitorName: '',
        documentNumber: '',
        phone: '',
        vehiclePlate: '',
        gateNote: '',
        checkInNow: false,
      });
      await onRefresh();
      setFeedback({
        type: 'success',
        message: visitorForm.checkInNow
          ? 'Entrada do visitante registada na portaria.'
          : 'Autorização de visitante agendada com sucesso.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleVisitorStatus = async (visitor: Visitor, status: VisitStatus) => {
    setBusy(true);
    setFeedback(null);
    try {
      await updateVisitorStatus(profile, visitor, status);
      await onRefresh();
      setFeedback({ type: 'success', message: `Estado atualizado para "${VISIT_STATUS_LABELS[status]}".` });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(vehicleForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createVehicle(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        unitLabel: vehicleForm.unitLabel,
        ownerName: vehicleForm.ownerName,
        plateNumber: vehicleForm.plateNumber,
        brandModel: vehicleForm.brandModel,
        color: vehicleForm.color,
        parkingSpot: vehicleForm.parkingSpot,
        tagCode: vehicleForm.tagCode,
      });
      setVehicleOpen(false);
      setVehicleForm({
        ...vehicleForm,
        unitLabel: '',
        ownerName: '',
        plateNumber: '',
        brandModel: '',
        color: '',
        parkingSpot: '',
        tagCode: '',
      });
      await onRefresh();
      setFeedback({ type: 'success', message: 'Viatura autorizada registada com sucesso.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(incidentForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createSecurityIncident(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        title: incidentForm.title,
        category: incidentForm.category,
        severity: incidentForm.severity,
        location: incidentForm.location,
        incidentDate: incidentForm.incidentDate,
        description: incidentForm.description,
      });
      setIncidentOpen(false);
      setIncidentForm({
        ...incidentForm,
        title: '',
        location: '',
        description: '',
      });
      await onRefresh();
      setFeedback({ type: 'success', message: 'Ocorrência de segurança registada no livro de turno.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateSecurityIncident(profile, resolveTarget, resolveForm);
      setResolveTarget(null);
      await onRefresh();
      setFeedback({ type: 'success', message: 'Ocorrência atualizada com registo de resolução.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!canManageSecurity) {
    return (
      <EmptyState
        icon={<ShieldAlert className="w-5 h-5" />}
        title="Acesso reservado à equipa de portaria e administração"
        description="A consulta de visitantes, matrículas e ocorrências de segurança é restrita aos perfis autorizados."
      />
    );
  }

  const isEmptyAll = visitors.length === 0 && vehicles.length === 0 && incidents.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8C6D2E] uppercase tracking-[0.14em]">
            Fase 4 · Operações de Portaria
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C] mt-1">
            Portaria e Segurança
          </h1>
          <p className="text-sm text-[#5C6A7D] mt-1">
            Controlo de entradas e saídas de visitantes, viaturas autorizadas e livro imutável de ocorrências.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEmptyAll && condominiums.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedExamples()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#26364B] bg-white border border-[#C5A46D] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#C5A46D]" />
              Carregar exemplo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setIncidentForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
              setIncidentOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111C2C] bg-white border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap shrink-0"
          >
            <AlertTriangle className="w-4 h-4" />
            Nova ocorrência
          </button>
          <button
            type="button"
            onClick={() => {
              setVehicleForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
              setVehicleOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111C2C] bg-white border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap shrink-0"
          >
            <Car className="w-4 h-4" />
            Registar viatura
          </button>
          <button
            type="button"
            onClick={() => {
              setVisitorForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
              setVisitorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#111C2C] rounded-md hover:bg-[#26364B] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Registar visitante
          </button>
        </div>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Visitantes no recinto</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">{kpis.insideNow}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Agendados para hoje</p>
          <p className="text-2xl font-semibold text-[#8C6D2E] mt-2 font-mono tabular-nums">{kpis.scheduledToday}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Viaturas autorizadas</p>
          <p className="text-2xl font-semibold text-[#111C2C] mt-2 font-mono tabular-nums">{kpis.activeVehicles}</p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Ocorrências abertas</p>
          <p className="text-2xl font-semibold text-red-700 mt-2 font-mono tabular-nums">{kpis.openIncidents}</p>
        </div>
      </div>

      {/* Tabs & Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E6EC]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'visitors', label: `Visitantes e Acessos (${visitors.length})` },
                { id: 'vehicles', label: `Viaturas (${vehicles.length})` },
                { id: 'incidents', label: `Ocorrências (${incidents.length})` },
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
            <select
              value={condoFilter}
              onChange={(e) => setCondoFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              <option value="all">Todos os condomínios</option>
              {condominiums.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar nome, matrícula ou unidade..."
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md w-60 focus:outline-none focus:border-[#26364B]"
            />
          </div>
        </div>

        {tab === 'visitors' && (
          filteredVisitors.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<DoorOpen className="w-5 h-5" />}
                title="Sem visitantes registados"
                description="Pré-autorize visitas, entregas e prestadores de serviço com controlo rápido de entrada e saída na portaria."
                actionLabel={condominiums.length > 0 ? 'Registar visitante' : undefined}
                onAction={() => setVisitorOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Visitante · Tipo</th>
                    <th className="px-4 py-3 font-medium">Unidade · Anfitrião</th>
                    <th className="px-4 py-3 font-medium">Documento / Matrícula</th>
                    <th className="px-4 py-3 font-medium">Data · Horário</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredVisitors.map((v) => (
                    <tr key={v.id} className="hover:bg-[#F4F5F7]/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#111C2C]">{v.visitorName}</p>
                        <p className="text-xs text-[#5C6A7D]">{VISIT_TYPE_LABELS[v.visitType]}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#111C2C]">{v.unitLabel}</p>
                        <p className="text-xs text-[#5C6A7D]">{v.hostName || '—'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#26364B]">
                        {v.documentNumber || '—'} {v.vehiclePlate ? `· ${v.vehiclePlate}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D] whitespace-nowrap">
                        {v.expectedDate}
                        {v.checkInTime ? ` · In ${v.checkInTime}` : ''}
                        {v.checkOutTime ? ` · Out ${v.checkOutTime}` : ''}
                      </td>
                      <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${VISIT_STATUS_STYLE[v.status]}`}>
                        {VISIT_STATUS_LABELS[v.status]}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {v.status === 'scheduled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleVisitorStatus(v, 'checked_in')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-50"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Entrada
                            </button>
                          )}
                          {v.status === 'checked_in' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleVisitorStatus(v, 'checked_out')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7]"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Saída
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteVisitorTarget(v)}
                              aria-label="Eliminar visitante"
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

        {tab === 'vehicles' && (
          filteredVehicles.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Car className="w-5 h-5" />}
                title="Sem viaturas registadas"
                description="Registe as viaturas dos moradores, lugares de estacionamento e códigos TAG de acesso."
                actionLabel={condominiums.length > 0 ? 'Registar viatura' : undefined}
                onAction={() => setVehicleOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Matrícula · TAG</th>
                    <th className="px-4 py-3 font-medium">Marca / Modelo · Cor</th>
                    <th className="px-4 py-3 font-medium">Unidade · Titular</th>
                    <th className="px-4 py-3 font-medium">Lugar</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredVehicles.map((veh) => (
                    <tr key={veh.id} className="hover:bg-[#F4F5F7]/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-semibold text-[#111C2C]">{veh.plateNumber}</p>
                        <p className="font-mono text-xs text-[#5C6A7D]">{veh.tagCode || 'Sem TAG'}</p>
                      </td>
                      <td className="px-4 py-3 text-[#26364B]">
                        {veh.brandModel} {veh.color ? `· ${veh.color}` : ''}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#111C2C]">{veh.unitLabel}</p>
                        <p className="text-xs text-[#5C6A7D]">{veh.ownerName || '—'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D]">
                        {veh.parkingSpot || '—'}
                      </td>
                      <td className={`px-4 py-3 text-xs font-medium ${veh.status === 'active' ? 'text-emerald-700' : 'text-[#5C6A7D]'}`}>
                        {veh.status === 'active' ? 'Autorizada' : 'Inativa'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleVehicleStatus(profile, veh).then(onRefresh)}
                            className="px-2.5 py-1 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded hover:bg-[#F4F5F7]"
                          >
                            {veh.status === 'active' ? 'Desativar' : 'Ativar'}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteVehicleTarget(veh)}
                              aria-label="Eliminar viatura"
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

        {tab === 'incidents' && (
          filteredIncidents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<ShieldCheck className="w-5 h-5" />}
                title="Sem ocorrências registadas"
                description="As ocorrências de turno são preservadas de forma imutável para auditoria e acompanhamento."
                actionLabel={condominiums.length > 0 ? 'Registar ocorrência' : undefined}
                onAction={() => setIncidentOpen(true)}
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E2E6EC]">
              {filteredIncidents.map((inc) => (
                <div key={inc.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 hover:bg-[#F4F5F7]/50">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-[#5C6A7D]">{inc.incidentDate}</span>
                      <span className="text-[#5C6A7D]">·</span>
                      <span className="text-[#26364B]">{INCIDENT_CATEGORY_LABELS[inc.category]}</span>
                      <span className="text-[#5C6A7D]">·</span>
                      <span className={SEVERITY_STYLE[inc.severity]}>
                        Severidade {INCIDENT_SEVERITY_LABELS[inc.severity]}
                      </span>
                      <span className="text-[#5C6A7D]">·</span>
                      <span className="font-medium text-[#111C2C]">{INCIDENT_STATUS_LABELS[inc.status]}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#111C2C]">{inc.title}</h3>
                    <p className="text-sm text-[#5C6A7D] leading-relaxed">{inc.description}</p>
                    <p className="text-xs text-[#5C6A7D]">
                      Local: {inc.location || '—'} · Reportado por: {inc.reportedByName || '—'}
                    </p>
                    {inc.resolutionNote && (
                      <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-1.5 mt-2">
                        Resolução: {inc.resolutionNote}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0">
                    {inc.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolveTarget(inc);
                          setResolveForm({ status: 'resolved', resolutionNote: inc.resolutionNote || '' });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111C2C] border border-[#E2E6EC] rounded-md hover:bg-white whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        Atualizar estado
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Modal: Visitante */}
      <Modal open={visitorOpen} onClose={() => setVisitorOpen(false)} title="Registar visitante ou prestador" subtitle="Pré-autorização ou entrada imediata na portaria.">
        <form onSubmit={(e) => void handleCreateVisitor(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select required value={visitorForm.condominiumId} onChange={(e) => setVisitorForm({ ...visitorForm, condominiumId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="">Selecionar...</option>
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Unidade de destino</span>
              <input type="text" required list="domora-units" value={visitorForm.unitLabel} onChange={(e) => setVisitorForm({ ...visitorForm, unitLabel: e.target.value })} placeholder="Ex.: Apto 801-A" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
              <datalist id="domora-units">
                {unitSuggestions.map((lbl) => <option key={lbl} value={lbl} />)}
              </datalist>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Nome completo do visitante</span>
              <input type="text" required value={visitorForm.visitorName} onChange={(e) => setVisitorForm({ ...visitorForm, visitorName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Tipo de visita</span>
              <select value={visitorForm.visitType} onChange={(e) => setVisitorForm({ ...visitorForm, visitType: e.target.value as VisitType })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(VISIT_TYPE_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data prevista</span>
              <input type="date" required value={visitorForm.expectedDate} onChange={(e) => setVisitorForm({ ...visitorForm, expectedDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">BI / Documento</span>
              <input type="text" value={visitorForm.documentNumber} onChange={(e) => setVisitorForm({ ...visitorForm, documentNumber: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Matrícula da viatura</span>
              <input type="text" value={visitorForm.vehiclePlate} onChange={(e) => setVisitorForm({ ...visitorForm, vehiclePlate: e.target.value })} placeholder="Ex.: LD-00-00-AA" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono uppercase" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Anfitrião / Responsável</span>
              <input type="text" value={visitorForm.hostName} onChange={(e) => setVisitorForm({ ...visitorForm, hostName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Telefone</span>
              <input type="text" value={visitorForm.phone} onChange={(e) => setVisitorForm({ ...visitorForm, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-[#111C2C] bg-[#F4F5F7] border border-[#E2E6EC] rounded-md px-3 py-2.5">
            <input type="checkbox" checked={visitorForm.checkInNow} onChange={(e) => setVisitorForm({ ...visitorForm, checkInNow: e.target.checked })} />
            Registar entrada imediata no recinto (hora atual)
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setVisitorOpen(false)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A guardar...' : 'Guardar visitante'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: Viatura */}
      <Modal open={vehicleOpen} onClose={() => setVehicleOpen(false)} title="Registar viatura autorizada" subtitle="Associe a matrícula ao lugar de garagem e código TAG.">
        <form onSubmit={(e) => void handleCreateVehicle(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select required value={vehicleForm.condominiumId} onChange={(e) => setVehicleForm({ ...vehicleForm, condominiumId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="">Selecionar...</option>
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Unidade</span>
              <input type="text" required list="domora-units" value={vehicleForm.unitLabel} onChange={(e) => setVehicleForm({ ...vehicleForm, unitLabel: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Matrícula</span>
              <input type="text" required value={vehicleForm.plateNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, plateNumber: e.target.value })} placeholder="LD-00-00-AA" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono uppercase" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Marca e modelo</span>
              <input type="text" required value={vehicleForm.brandModel} onChange={(e) => setVehicleForm({ ...vehicleForm, brandModel: e.target.value })} placeholder="Ex.: Toyota Hilux" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Cor</span>
              <input type="text" value={vehicleForm.color} onChange={(e) => setVehicleForm({ ...vehicleForm, color: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Lugar de garagem</span>
              <input type="text" value={vehicleForm.parkingSpot} onChange={(e) => setVehicleForm({ ...vehicleForm, parkingSpot: e.target.value })} placeholder="Ex.: P1-14" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Proprietário / Condutor</span>
              <input type="text" value={vehicleForm.ownerName} onChange={(e) => setVehicleForm({ ...vehicleForm, ownerName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Código TAG</span>
              <input type="text" value={vehicleForm.tagCode} onChange={(e) => setVehicleForm({ ...vehicleForm, tagCode: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono uppercase" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setVehicleOpen(false)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A guardar...' : 'Registar viatura'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: Ocorrência */}
      <Modal open={incidentOpen} onClose={() => setIncidentOpen(false)} title="Registar ocorrência de segurança" subtitle="O registo fica preservado de forma permanente para auditoria.">
        <form onSubmit={(e) => void handleCreateIncident(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select required value={incidentForm.condominiumId} onChange={(e) => setIncidentForm({ ...incidentForm, condominiumId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                <option value="">Selecionar...</option>
                {condominiums.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Título da ocorrência</span>
              <input type="text" required value={incidentForm.title} onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Categoria</span>
              <select value={incidentForm.category} onChange={(e) => setIncidentForm({ ...incidentForm, category: e.target.value as IncidentCategory })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(INCIDENT_CATEGORY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Severidade</span>
              <select value={incidentForm.severity} onChange={(e) => setIncidentForm({ ...incidentForm, severity: e.target.value as IncidentSeverity })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {Object.entries(INCIDENT_SEVERITY_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Local</span>
              <input type="text" value={incidentForm.location} onChange={(e) => setIncidentForm({ ...incidentForm, location: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data</span>
              <input type="date" required value={incidentForm.incidentDate} onChange={(e) => setIncidentForm({ ...incidentForm, incidentDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Descrição detalhada</span>
              <textarea required rows={3} minLength={5} value={incidentForm.description} onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setIncidentOpen(false)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A registar...' : 'Abrir ocorrência'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal: Atualizar Ocorrência */}
      <Modal open={Boolean(resolveTarget)} onClose={() => setResolveTarget(null)} title="Atualizar ocorrência" subtitle={resolveTarget?.title} maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleResolveIncident(e)} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Novo estado</span>
            <select value={resolveForm.status} onChange={(e) => setResolveForm({ ...resolveForm, status: e.target.value as IncidentStatus })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
              {Object.entries(INCIDENT_STATUS_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Nota de tratamento / resolução</span>
            <textarea rows={3} value={resolveForm.resolutionNote} onChange={(e) => setResolveForm({ ...resolveForm, resolutionNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setResolveTarget(null)} className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]">Cancelar</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60">{busy ? 'A guardar...' : 'Guardar atualização'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteVisitorTarget)}
        title="Eliminar registo de visitante"
        description={`Remover "${deleteVisitorTarget?.visitorName || ''}" do histórico de portaria?`}
        busy={busy}
        onCancel={() => setDeleteVisitorTarget(null)}
        onConfirm={() => {
          if (!deleteVisitorTarget) return;
          setBusy(true);
          void deleteVisitor(profile, deleteVisitorTarget)
            .then(() => { setDeleteVisitorTarget(null); return onRefresh(); })
            .catch((err) => setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) }))
            .finally(() => setBusy(false));
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteVehicleTarget)}
        title="Eliminar viatura"
        description={`Remover a matrícula ${deleteVehicleTarget?.plateNumber || ''} da lista de viaturas autorizadas?`}
        busy={busy}
        onCancel={() => setDeleteVehicleTarget(null)}
        onConfirm={() => {
          if (!deleteVehicleTarget) return;
          setBusy(true);
          void deleteVehicle(profile, deleteVehicleTarget)
            .then(() => { setDeleteVehicleTarget(null); return onRefresh(); })
            .catch((err) => setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) }))
            .finally(() => setBusy(false));
        }}
      />
    </div>
  );
}
