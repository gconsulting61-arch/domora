import { Building, Pencil, Plus, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import { createCompany, updateCompany } from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  AccountStatus,
  Company,
  DeploymentMode,
  SubscriptionPlan,
  UserProfile,
} from '../../types/domora';
import {
  ACCOUNT_STATUS_LABELS,
  ANGOLA_PROVINCES,
  DEPLOYMENT_LABELS,
  PLAN_DESCRIPTIONS,
  PLAN_LABELS,
} from '../../utils/constants';

interface CompaniesModuleProps {
  profile: UserProfile;
  companies: Company[];
  onRefresh: () => Promise<void>;
}

const emptyForm = {
  name: '',
  legalName: '',
  nif: '',
  email: '',
  phone: '',
  country: 'Angola',
  province: 'Luanda',
  address: '',
  deploymentMode: 'cloud' as DeploymentMode,
  plan: 'business' as SubscriptionPlan,
  status: 'active' as AccountStatus,
};

export function CompaniesModule({ profile, companies, onRefresh }: CompaniesModuleProps) {
  const isSuperAdmin = profile.role === 'super_admin';
  const canEdit = isSuperAdmin || profile.role === 'company_admin' || profile.role === 'condo_manager';

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.nif || '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.province || '').toLowerCase().includes(q),
    );
  }, [companies, search]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (company: Company) => {
    setEditing(company);
    setForm({
      name: company.name,
      legalName: company.legalName || '',
      nif: company.nif || '',
      email: company.email,
      phone: company.phone || '',
      country: company.country || 'Angola',
      province: company.province || 'Luanda',
      address: company.address || '',
      deploymentMode: company.deploymentMode,
      plan: company.plan,
      status: company.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (editing) {
        await updateCompany(profile, editing.id, form);
        setFeedback({ type: 'success', message: 'Empresa atualizada com sucesso.' });
      } else {
        await createCompany(profile, form, false);
        setFeedback({ type: 'success', message: 'Nova empresa registada na plataforma.' });
      }
      setModalOpen(false);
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
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">Empresas</h1>
          <p className="text-sm text-[#5C6A7D]">
            Gestão multi-tenant de empresas administradoras, planos e modalidades Cloud ou Private.
          </p>
        </div>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Nova empresa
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

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por nome, NIF ou e-mail..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building className="w-5 h-5" />}
          title="Nenhuma empresa encontrada"
          description="Ajuste a pesquisa ou registe uma nova organização para começar a gerir condomínios."
          actionLabel={isSuperAdmin ? 'Nova empresa' : undefined}
          onAction={isSuperAdmin ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Organização</th>
                  <th className="px-4 py-3.5">Modalidade</th>
                  <th className="px-4 py-3.5">Plano</th>
                  <th className="px-4 py-3.5 text-right">Limite</th>
                  <th className="px-4 py-3.5">Estado</th>
                  {canEdit && <th className="px-6 py-3.5 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((company) => (
                  <tr key={company.id} className="hover:bg-[#F4F5F7]/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-medium text-[#111C2C]">{company.name}</div>
                      <div className="text-xs text-[#5C6A7D] mt-0.5">
                        {company.email}
                        {company.nif ? ` · NIF ${company.nif}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">
                      {DEPLOYMENT_LABELS[company.deploymentMode]}
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">
                      {PLAN_LABELS[company.plan]}
                    </td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                      {company.maxUnits} unid.
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">
                      {ACCOUNT_STATUS_LABELS[company.status]}
                    </td>
                    {canEdit && (
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(company)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#26364B] hover:text-[#111C2C] px-2.5 py-1.5 border border-[#E2E6EC] rounded-md hover:bg-white transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar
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
        title={editing ? 'Editar empresa' : 'Registar nova empresa'}
        subtitle="Defina os dados institucionais, plano comercial e modalidade de infraestrutura."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="cmp-name" className="block text-sm font-medium text-[#26364B]">
                Nome comercial
              </label>
              <input
                id="cmp-name"
                type="text"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="cmp-legal" className="block text-sm font-medium text-[#26364B]">
                Denominação legal
              </label>
              <input
                id="cmp-legal"
                type="text"
                value={form.legalName}
                onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cmp-email" className="block text-sm font-medium text-[#26364B]">
                E-mail institucional
              </label>
              <input
                id="cmp-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cmp-nif" className="block text-sm font-medium text-[#26364B]">
                NIF
              </label>
              <input
                id="cmp-nif"
                type="text"
                value={form.nif}
                onChange={(e) => setForm({ ...form, nif: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cmp-phone" className="block text-sm font-medium text-[#26364B]">
                Telefone
              </label>
              <input
                id="cmp-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cmp-province" className="block text-sm font-medium text-[#26364B]">
                Província
              </label>
              <select
                id="cmp-province"
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {ANGOLA_PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="cmp-address" className="block text-sm font-medium text-[#26364B]">
                Morada da sede
              </label>
              <input
                id="cmp-address"
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            {isSuperAdmin && (
              <>
                <div className="space-y-1">
                  <label htmlFor="cmp-mode" className="block text-sm font-medium text-[#26364B]">
                    Modalidade
                  </label>
                  <select
                    id="cmp-mode"
                    value={form.deploymentMode}
                    onChange={(e) => setForm({ ...form, deploymentMode: e.target.value as DeploymentMode })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
                  >
                    <option value="cloud">DOMORA Cloud</option>
                    <option value="private">DOMORA Private</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="cmp-status" className="block text-sm font-medium text-[#26364B]">
                    Estado da conta
                  </label>
                  <select
                    id="cmp-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as AccountStatus })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
                  >
                    <option value="active">Ativa</option>
                    <option value="trial">Experimental</option>
                    <option value="suspended">Suspensa</option>
                  </select>
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="cmp-plan" className="block text-sm font-medium text-[#26364B]">
                    Plano
                  </label>
                  <select
                    id="cmp-plan"
                    value={form.plan}
                    onChange={(e) => setForm({ ...form, plan: e.target.value as SubscriptionPlan })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
                  >
                    {(Object.keys(PLAN_LABELS) as SubscriptionPlan[]).map((k) => (
                      <option key={k} value={k}>
                        {PLAN_LABELS[k]} — {PLAN_DESCRIPTIONS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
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
              {busy ? 'A guardar...' : editing ? 'Guardar alterações' : 'Registar empresa'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
