import { FileText, Plus, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createLease,
  deleteLease,
  updateLeaseStatus,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Apartment,
  Condominium,
  CurrencyCode,
  Lease,
  LeaseStatus,
  Person,
  UnitType,
  UserProfile,
  Villa,
} from '../../types/domora';
import { LEASE_STATUS_LABELS, formatMoney } from '../../utils/constants';

interface LeasesModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  people: Person[];
  leases: Lease[];
  onRefresh: () => Promise<void>;
}

interface UnitOpt {
  key: string;
  unitType: UnitType;
  unitId: string;
  condominiumId: string;
  companyId: string;
  label: string;
}

export function LeasesModule({
  profile,
  condominiums,
  apartments,
  villas,
  people,
  leases,
  onRefresh,
}: LeasesModuleProps) {
  const canManage = [
    'super_admin',
    'company_admin',
    'condo_manager',
    'admin_staff',
    'finance_director',
  ].includes(profile.role);
  const canDelete = ['super_admin', 'company_admin', 'condo_manager'].includes(profile.role);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Lease | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const condoMap = useMemo(
    () => Object.fromEntries(condominiums.map((c) => [c.id, c])),
    [condominiums],
  );

  const unitOptions = useMemo<UnitOpt[]>(
    () => [
      ...apartments.map((a) => ({
        key: `apartment:${a.id}`,
        unitType: 'apartment' as UnitType,
        unitId: a.id,
        condominiumId: a.condominiumId,
        companyId: a.companyId,
        label: `Apto ${a.unitNumber} · ${condoMap[a.condominiumId]?.code || ''}`,
      })),
      ...villas.map((v) => ({
        key: `villa:${v.id}`,
        unitType: 'villa' as UnitType,
        unitId: v.id,
        condominiumId: v.condominiumId,
        companyId: v.companyId,
        label: `Vivenda ${v.villaNumber} · ${condoMap[v.condominiumId]?.code || ''}`,
      })),
    ],
    [apartments, villas, condoMap],
  );

  const [form, setForm] = useState({
    unitKey: '',
    contractCode: '',
    ownerId: '',
    tenantId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    monthlyRent: 0,
    depositAmount: 0,
    currency: 'AOA' as CurrencyCode,
    paymentDay: 5,
    status: 'active' as LeaseStatus,
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leases.filter((l) => {
      const matchesStatus = statusFilter === 'all' || l.status === statusFilter;
      const matchesQuery =
        !q ||
        l.contractCode.toLowerCase().includes(q) ||
        l.unitLabel.toLowerCase().includes(q) ||
        l.tenantName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [leases, search, statusFilter]);

  const activeLeases = leases.filter((l) => l.status === 'active');
  const activeAOARent = activeLeases
    .filter((l) => l.currency === 'AOA')
    .reduce((acc, l) => acc + (Number(l.monthlyRent) || 0), 0);

  const openCreate = () => {
    setForm({
      unitKey: unitOptions[0]?.key || '',
      contractCode: `CTR-${new Date().getFullYear()}-${String(leases.length + 1).padStart(3, '0')}`,
      ownerId: people.find((p) => p.category === 'owner')?.id || '',
      tenantId: people.find((p) => p.category === 'tenant')?.id || people[0]?.id || '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
      monthlyRent: 650000,
      depositAmount: 1300000,
      currency: 'AOA',
      paymentDay: 5,
      status: 'active',
      notes: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const unit = unitOptions.find((u) => u.key === form.unitKey);
    const tenant = people.find((p) => p.id === form.tenantId);
    const owner = people.find((p) => p.id === form.ownerId);
    if (!unit || !tenant) {
      setFeedback({ type: 'error', message: 'Selecione uma unidade e um inquilino válidos.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createLease(profile, {
        companyId: unit.companyId,
        condominiumId: unit.condominiumId,
        unitType: unit.unitType,
        unitId: unit.unitId,
        unitLabel: unit.label,
        contractCode: form.contractCode,
        ownerId: owner?.id || '',
        ownerName: owner?.fullName || '',
        tenantId: tenant.id,
        tenantName: tenant.fullName,
        startDate: form.startDate,
        endDate: form.endDate,
        monthlyRent: form.monthlyRent,
        depositAmount: form.depositAmount,
        currency: form.currency,
        paymentDay: form.paymentDay,
        status: form.status,
        notes: form.notes,
      });
      setModalOpen(false);
      setFeedback({
        type: 'success',
        message: 'Contrato de arrendamento registado e estado da unidade sincronizado.',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
            Contratos de Arrendamento
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Gestão contratual entre proprietários, inquilinos e unidades com acompanhamento de vigência.
          </p>
        </div>

        {canManage && people.length > 0 && unitOptions.length > 0 && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Novo contrato
          </button>
        )}
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <span className="text-xs text-[#5C6A7D]">Contratos ativos</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#111C2C] mt-1">
            {activeLeases.length}
          </div>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <span className="text-xs text-[#5C6A7D]">Total registado</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#111C2C] mt-1">
            {leases.length}
          </div>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <span className="text-xs text-[#5C6A7D]">Renda mensal contratada (AOA)</span>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#111C2C] mt-1">
            {formatMoney(activeAOARent, 'AOA')}
          </div>
        </div>
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar código, unidade ou inquilino..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
          />
        </div>
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
        >
          <option value="all">Todos os estados</option>
          {(Object.keys(LEASE_STATUS_LABELS) as LeaseStatus[]).map((s) => (
            <option key={s} value={s}>{LEASE_STATUS_LABELS[s]}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="Sem contratos registados"
          description={
            people.length === 0 || unitOptions.length === 0
              ? 'Adicione primeiro pessoas no diretório e pelo menos uma fracção ou vivenda.'
              : 'Crie o primeiro contrato de arrendamento para acompanhar rendas, cauções e datas de renovação.'
          }
          actionLabel={
            canManage && people.length > 0 && unitOptions.length > 0 ? 'Novo contrato' : undefined
          }
          onAction={
            canManage && people.length > 0 && unitOptions.length > 0 ? openCreate : undefined
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Código / Unidade</th>
                  <th className="px-4 py-3.5">Inquilino / Senhorio</th>
                  <th className="px-4 py-3.5">Vigência</th>
                  <th className="px-4 py-3.5 text-right">Renda Mensal</th>
                  <th className="px-4 py-3.5">Estado</th>
                  {canDelete && <th className="px-6 py-3.5 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((lease) => (
                  <tr key={lease.id} className="hover:bg-[#F4F5F7]/50">
                    <td className="px-6 py-4">
                      <div className="font-mono font-medium text-[#111C2C]">
                        {lease.contractCode}
                      </div>
                      <div className="text-xs text-[#5C6A7D]">{lease.unitLabel}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-[#111C2C]">{lease.tenantName}</div>
                      <div className="text-xs text-[#5C6A7D]">
                        {lease.ownerName ? `Prop.: ${lease.ownerName}` : '—'}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-xs font-mono tabular-nums text-[#5C6A7D]">
                      {lease.startDate} → {lease.endDate || 'Sem termo'}
                    </td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                      {formatMoney(lease.monthlyRent, lease.currency)}
                    </td>
                    <td className="px-4 py-4">
                      {canManage ? (
                        <select
                          aria-label={`Estado do contrato ${lease.contractCode}`}
                          value={lease.status}
                          onChange={async (e) => {
                            try {
                              await updateLeaseStatus(
                                profile,
                                lease,
                                e.target.value as LeaseStatus,
                              );
                              await onRefresh();
                            } catch (err) {
                              setFeedback({
                                type: 'error',
                                message: getFriendlyErrorMessage(err),
                              });
                            }
                          }}
                          className="px-2 py-1 text-xs border border-[#E2E6EC] rounded bg-white text-[#111C2C]"
                        >
                          {(Object.keys(LEASE_STATUS_LABELS) as LeaseStatus[]).map((s) => (
                            <option key={s} value={s}>{LEASE_STATUS_LABELS[s]}</option>
                          ))}
                        </select>
                      ) : (
                        LEASE_STATUS_LABELS[lease.status]
                      )}
                    </td>
                    {canDelete && (
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(lease)}
                          aria-label={`Eliminar contrato ${lease.contractCode}`}
                          className="p-1.5 text-red-700 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Novo contrato de arrendamento"
        subtitle="Ao ativar o contrato, o estado da unidade é automaticamente atualizado para Arrendada."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="lse-code" className="block text-sm font-medium text-[#26364B]">
                Código do contrato
              </label>
              <input
                id="lse-code"
                required
                value={form.contractCode}
                onChange={(e) =>
                  setForm({ ...form, contractCode: e.target.value.toUpperCase() })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-unit" className="block text-sm font-medium text-[#26364B]">
                Unidade
              </label>
              <select
                id="lse-unit"
                required
                value={form.unitKey}
                onChange={(e) => setForm({ ...form, unitKey: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {unitOptions.map((u) => (
                  <option key={u.key} value={u.key}>{u.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-owner" className="block text-sm font-medium text-[#26364B]">
                Proprietário / Senhorio
              </label>
              <select
                id="lse-owner"
                value={form.ownerId}
                onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar (opcional)</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.fullName}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-tenant" className="block text-sm font-medium text-[#26364B]">
                Inquilino
              </label>
              <select
                id="lse-tenant"
                required
                value={form.tenantId}
                onChange={(e) => setForm({ ...form, tenantId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.fullName}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-start" className="block text-sm font-medium text-[#26364B]">
                Data de início
              </label>
              <input
                id="lse-start"
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-end" className="block text-sm font-medium text-[#26364B]">
                Data de término (opcional)
              </label>
              <input
                id="lse-end"
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-rent" className="block text-sm font-medium text-[#26364B]">
                Renda mensal
              </label>
              <input
                id="lse-rent"
                type="number"
                min={0}
                required
                value={form.monthlyRent}
                onChange={(e) => setForm({ ...form, monthlyRent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-curr" className="block text-sm font-medium text-[#26364B]">
                Moeda
              </label>
              <select
                id="lse-curr"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="AOA">AOA (Kwanza)</option>
                <option value="USD">USD (Dólar)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-dep" className="block text-sm font-medium text-[#26364B]">
                Caução
              </label>
              <input
                id="lse-dep"
                type="number"
                min={0}
                value={form.depositAmount}
                onChange={(e) => setForm({ ...form, depositAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="lse-day" className="block text-sm font-medium text-[#26364B]">
                Dia de vencimento
              </label>
              <input
                id="lse-day"
                type="number"
                min={1}
                max={31}
                value={form.paymentDay}
                onChange={(e) => setForm({ ...form, paymentDay: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="lse-notes" className="block text-sm font-medium text-[#26364B]">
              Condições / Notas contratuais
            </label>
            <textarea
              id="lse-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-[#E2E6EC] rounded-md">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md disabled:opacity-60">
              {busy ? 'A guardar...' : 'Registar contrato'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar contrato"
        description={`Pretende eliminar o contrato "${deleteTarget?.contractCode}"?`}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await deleteLease(profile, deleteTarget);
            setDeleteTarget(null);
            await onRefresh();
          } catch (err) {
            setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
