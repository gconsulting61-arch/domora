import { Building2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createCondominium,
  deleteCondominium,
  updateCondominium,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Company,
  Condominium,
  CondominiumStatus,
  CondominiumType,
  UserProfile,
} from '../../types/domora';
import {
  ANGOLA_PROVINCES,
  CONDO_STATUS_LABELS,
  CONDO_TYPE_LABELS,
} from '../../utils/constants';

interface CondominiumsModuleProps {
  profile: UserProfile;
  companies: Company[];
  condominiums: Condominium[];
  onRefresh: () => Promise<void>;
}

const initialForm = {
  name: '',
  code: '',
  type: 'vertical' as CondominiumType,
  address: '',
  province: 'Luanda',
  municipality: 'Belas',
  district: '',
  neighborhood: '',
  phone: '',
  email: '',
  managerName: '',
  unitCount: 0,
  startDate: '',
  regulationNote: '',
  status: 'active' as CondominiumStatus,
  companyId: '',
};

export function CondominiumsModule({
  profile,
  companies,
  condominiums,
  onRefresh,
}: CondominiumsModuleProps) {
  const canCreate = ['super_admin', 'company_admin', 'condo_manager', 'admin_staff', 'finance_director'].includes(
    profile.role,
  );
  const canDelete = ['super_admin', 'company_admin', 'condo_manager'].includes(profile.role);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Condominium | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Condominium | null>(null);
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return condominiums.filter((c) => {
      const matchesType = typeFilter === 'all' || c.type === typeFilter;
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.municipality.toLowerCase().includes(q) ||
        c.province.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [condominiums, search, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...initialForm,
      companyId: profile.companyId || companies[0]?.id || '',
      managerName: profile.displayName,
    });
    setModalOpen(true);
  };

  const openEdit = (c: Condominium) => {
    setEditing(c);
    setForm({
      name: c.name,
      code: c.code,
      type: c.type,
      address: c.address || '',
      province: c.province,
      municipality: c.municipality,
      district: c.district || '',
      neighborhood: c.neighborhood || '',
      phone: c.phone || '',
      email: c.email || '',
      managerName: c.managerName || '',
      unitCount: c.unitCount,
      startDate: c.startDate || '',
      regulationNote: c.regulationNote || '',
      status: c.status,
      companyId: c.companyId,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCompany = form.companyId || profile.companyId || companies[0]?.id;
    if (!targetCompany) {
      setFeedback({ type: 'error', message: 'Nenhuma empresa disponível para associar o condomínio.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (editing) {
        await updateCondominium(profile, editing.id, editing.companyId, form);
        setFeedback({ type: 'success', message: 'Condomínio atualizado com sucesso.' });
      } else {
        await createCondominium(profile, { ...form, companyId: targetCompany });
        setFeedback({ type: 'success', message: 'Condomínio criado com sucesso.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteCondominium(profile, deleteTarget.id, deleteTarget.companyId, deleteTarget.name);
      setDeleteTarget(null);
      setFeedback({ type: 'success', message: 'Condomínio eliminado.' });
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
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">Condomínios</h1>
          <p className="text-sm text-[#5C6A7D]">
            Registo central de condomínios verticais, horizontais, residenciais fechadas e edifícios comerciais.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Novo condomínio
          </button>
        )}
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
            placeholder="Pesquisar por nome, código ou município..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
          />
        </div>
        <select
          aria-label="Filtrar por tipologia"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
        >
          <option value="all">Todas as tipologias</option>
          {(Object.keys(CONDO_TYPE_LABELS) as CondominiumType[]).map((t) => (
            <option key={t} value={t}>
              {CONDO_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 className="w-5 h-5" />}
          title="Nenhum condomínio registado"
          description="Adicione o primeiro condomínio da sua carteira para estruturar edifícios, fracções e vivendas."
          actionLabel={canCreate ? 'Novo condomínio' : undefined}
          onAction={canCreate ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Condomínio</th>
                  <th className="px-4 py-3.5">Tipologia</th>
                  <th className="px-4 py-3.5">Localização</th>
                  <th className="px-4 py-3.5 text-right">Unidades</th>
                  <th className="px-4 py-3.5">Estado</th>
                  {canCreate && <th className="px-6 py-3.5 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((condo) => (
                  <tr key={condo.id} className="hover:bg-[#F4F5F7]/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-medium text-[#111C2C]">{condo.name}</div>
                      <div className="text-xs text-[#5C6A7D] font-mono mt-0.5">
                        {condo.code}
                        {condo.managerName ? ` · ${condo.managerName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">{CONDO_TYPE_LABELS[condo.type]}</td>
                    <td className="px-4 py-4 text-[#5C6A7D]">
                      {condo.municipality}, {condo.province}
                    </td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                      {condo.unitCount}
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">
                      {CONDO_STATUS_LABELS[condo.status]}
                    </td>
                    {canCreate && (
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(condo)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#26364B] hover:text-[#111C2C] px-2.5 py-1.5 border border-[#E2E6EC] rounded-md"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Editar
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(condo)}
                              aria-label={`Eliminar ${condo.name}`}
                              className="p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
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
        title={editing ? 'Editar condomínio' : 'Novo condomínio'}
        subtitle="Preencha os dados cadastrais e de localização do empreendimento."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="cnd-name" className="block text-sm font-medium text-[#26364B]">
                Nome do condomínio
              </label>
              <input
                id="cnd-name"
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex.: Condomínio Miramar Residence"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-code" className="block text-sm font-medium text-[#26364B]">
                Código interno
              </label>
              <input
                id="cnd-code"
                type="text"
                required
                minLength={2}
                maxLength={30}
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="MIR-01"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-type" className="block text-sm font-medium text-[#26364B]">
                Tipo
              </label>
              <select
                id="cnd-type"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as CondominiumType })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {(Object.keys(CONDO_TYPE_LABELS) as CondominiumType[]).map((t) => (
                  <option key={t} value={t}>{CONDO_TYPE_LABELS[t]}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-province" className="block text-sm font-medium text-[#26364B]">
                Província
              </label>
              <select
                id="cnd-province"
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {ANGOLA_PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-municipality" className="block text-sm font-medium text-[#26364B]">
                Município
              </label>
              <input
                id="cnd-municipality"
                type="text"
                required
                value={form.municipality}
                onChange={(e) => setForm({ ...form, municipality: e.target.value })}
                placeholder="Ex.: Belas"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-district" className="block text-sm font-medium text-[#26364B]">
                Distrito / Bairro
              </label>
              <input
                id="cnd-district"
                type="text"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                placeholder="Ex.: Talatona"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-units" className="block text-sm font-medium text-[#26364B]">
                Nº previsto de unidades
              </label>
              <input
                id="cnd-units"
                type="number"
                min={0}
                max={50000}
                value={form.unitCount}
                onChange={(e) => setForm({ ...form, unitCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-manager" className="block text-sm font-medium text-[#26364B]">
                Administrador responsável
              </label>
              <input
                id="cnd-manager"
                type="text"
                value={form.managerName}
                onChange={(e) => setForm({ ...form, managerName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-status" className="block text-sm font-medium text-[#26364B]">
                Estado
              </label>
              <select
                id="cnd-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as CondominiumStatus })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                <option value="active">Ativo</option>
                <option value="onboarding">Em implementação</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-phone" className="block text-sm font-medium text-[#26364B]">
                Telefone
              </label>
              <input
                id="cnd-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+244 923 000 000"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cnd-email" className="block text-sm font-medium text-[#26364B]">
                E-mail do condomínio
              </label>
              <input
                id="cnd-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="cnd-note" className="block text-sm font-medium text-[#26364B]">
                Notas / Regulamento
              </label>
              <textarea
                id="cnd-note"
                rows={2}
                value={form.regulationNote}
                onChange={(e) => setForm({ ...form, regulationNote: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : editing ? 'Guardar alterações' : 'Criar condomínio'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar condomínio"
        description={`Tem a certeza de que pretende eliminar "${deleteTarget?.name}"? Esta ação ficará registada na auditoria.`}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
