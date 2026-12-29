import {
  ArrowLeftRight,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UsersRound,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createPerson,
  createUnitLink,
  deletePerson,
  endUnitLink,
  seedPhase2Examples,
  transferUnitOwnership,
  updatePerson,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Apartment,
  Company,
  Condominium,
  DocumentType,
  Person,
  PersonCategory,
  RelationType,
  UnitLink,
  UnitType,
  UserProfile,
  Villa,
} from '../../types/domora';
import {
  DOCUMENT_TYPE_LABELS,
  PERSON_CATEGORY_LABELS,
  RELATION_TYPE_LABELS,
} from '../../utils/constants';

interface PeopleModuleProps {
  profile: UserProfile;
  companies: Company[];
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  people: Person[];
  unitLinks: UnitLink[];
  onRefresh: () => Promise<void>;
}

interface UnitOption {
  key: string;
  unitType: UnitType;
  unitId: string;
  condominiumId: string;
  companyId: string;
  label: string;
}

const emptyPersonForm = {
  fullName: '',
  category: 'owner' as PersonCategory,
  documentType: 'bi' as DocumentType,
  documentNumber: '',
  phone: '',
  whatsapp: '',
  email: '',
  address: '',
  emergencyName: '',
  emergencyPhone: '',
  notes: '',
  status: 'active' as 'active' | 'inactive',
};

export function PeopleModule({
  profile,
  companies,
  condominiums,
  apartments,
  villas,
  people,
  unitLinks,
  onRefresh,
}: PeopleModuleProps) {
  const canManage = [
    'super_admin',
    'company_admin',
    'condo_manager',
    'admin_staff',
    'finance_director',
  ].includes(profile.role);
  const canDelete = ['super_admin', 'company_admin', 'condo_manager'].includes(profile.role);

  const [tab, setTab] = useState<'directory' | 'links' | 'history'>('directory');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [personModal, setPersonModal] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [personForm, setPersonForm] = useState(emptyPersonForm);
  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);

  const [linkModal, setLinkModal] = useState(false);
  const [linkForm, setLinkForm] = useState({
    personId: '',
    unitKey: '',
    relationType: 'resident' as RelationType,
    ownershipPercent: 100,
    startDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [transferModal, setTransferModal] = useState(false);
  const [transferForm, setTransferForm] = useState({
    unitKey: '',
    newOwnerId: '',
    transferDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const condoMap = useMemo(
    () => Object.fromEntries(condominiums.map((c) => [c.id, c])),
    [condominiums],
  );

  const unitOptions = useMemo<UnitOption[]>(() => {
    const aptOpts: UnitOption[] = apartments.map((a) => ({
      key: `apartment:${a.id}`,
      unitType: 'apartment',
      unitId: a.id,
      condominiumId: a.condominiumId,
      companyId: a.companyId,
      label: `Apto ${a.unitNumber} · ${condoMap[a.condominiumId]?.code || ''}`,
    }));
    const villaOpts: UnitOption[] = villas.map((v) => ({
      key: `villa:${v.id}`,
      unitType: 'villa',
      unitId: v.id,
      condominiumId: v.condominiumId,
      companyId: v.companyId,
      label: `Vivenda ${v.villaNumber} (${v.plotCode}) · ${condoMap[v.condominiumId]?.code || ''}`,
    }));
    return [...aptOpts, ...villaOpts];
  }, [apartments, villas, condoMap]);

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
      const matchesQuery =
        !q ||
        p.fullName.toLowerCase().includes(q) ||
        (p.documentNumber || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.email || '').toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [people, search, categoryFilter]);

  const activeLinks = useMemo(
    () => unitLinks.filter((l) => l.status === 'active'),
    [unitLinks],
  );
  const endedLinks = useMemo(
    () => unitLinks.filter((l) => l.status === 'ended'),
    [unitLinks],
  );

  const targetCompanyId = profile.companyId || companies[0]?.id || '';

  const openCreatePerson = () => {
    setEditingPerson(null);
    setPersonForm(emptyPersonForm);
    setPersonModal(true);
  };

  const openEditPerson = (p: Person) => {
    setEditingPerson(p);
    setPersonForm({
      fullName: p.fullName,
      category: p.category,
      documentType: p.documentType || 'bi',
      documentNumber: p.documentNumber || '',
      phone: p.phone || '',
      whatsapp: p.whatsapp || '',
      email: p.email || '',
      address: p.address || '',
      emergencyName: p.emergencyName || '',
      emergencyPhone: p.emergencyPhone || '',
      notes: p.notes || '',
      status: p.status,
    });
    setPersonModal(true);
  };

  const openLinkModal = (preselectedPersonId?: string) => {
    setLinkForm({
      personId: preselectedPersonId || people[0]?.id || '',
      unitKey: unitOptions[0]?.key || '',
      relationType: 'resident',
      ownershipPercent: 100,
      startDate: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setLinkModal(true);
  };

  const openTransferModal = () => {
    setTransferForm({
      unitKey: unitOptions[0]?.key || '',
      newOwnerId: people[0]?.id || '',
      transferDate: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setTransferModal(true);
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompanyId) {
      setFeedback({ type: 'error', message: 'Nenhuma empresa ativa encontrada.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (editingPerson) {
        await updatePerson(profile, editingPerson.id, editingPerson.companyId, personForm);
        setFeedback({ type: 'success', message: 'Ficha atualizada com sucesso.' });
      } else {
        await createPerson(profile, { ...personForm, companyId: targetCompanyId });
        setFeedback({ type: 'success', message: 'Pessoa registada no diretório.' });
      }
      setPersonModal(false);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const person = people.find((p) => p.id === linkForm.personId);
    const unit = unitOptions.find((u) => u.key === linkForm.unitKey);
    if (!person || !unit) {
      setFeedback({ type: 'error', message: 'Selecione uma pessoa e uma unidade válidas.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createUnitLink(profile, {
        companyId: unit.companyId,
        condominiumId: unit.condominiumId,
        unitType: unit.unitType,
        unitId: unit.unitId,
        unitLabel: unit.label,
        personId: person.id,
        personName: person.fullName,
        relationType: linkForm.relationType,
        ownershipPercent:
          linkForm.relationType === 'owner' || linkForm.relationType === 'co_owner'
            ? linkForm.ownershipPercent
            : undefined,
        startDate: linkForm.startDate,
        notes: linkForm.notes,
      });
      setLinkModal(false);
      setFeedback({ type: 'success', message: 'Vínculo de ocupação registado.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    const unit = unitOptions.find((u) => u.key === transferForm.unitKey);
    const newOwner = people.find((p) => p.id === transferForm.newOwnerId);
    if (!unit || !newOwner) {
      setFeedback({ type: 'error', message: 'Selecione a unidade e o novo proprietário.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const previousLinks = unitLinks.filter(
        (l) => l.unitId === unit.unitId && l.unitType === unit.unitType,
      );
      await transferUnitOwnership(profile, {
        companyId: unit.companyId,
        condominiumId: unit.condominiumId,
        unitType: unit.unitType,
        unitId: unit.unitId,
        unitLabel: unit.label,
        previousLinks,
        newOwnerId: newOwner.id,
        newOwnerName: newOwner.fullName,
        transferDate: transferForm.transferDate,
        notes: transferForm.notes,
      });
      setTransferModal(false);
      setFeedback({
        type: 'success',
        message: `Titularidade transferida para ${newOwner.fullName} com histórico preservado.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSeedExamples = async () => {
    if (!targetCompanyId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await seedPhase2Examples(profile, targetCompanyId, apartments[0], villas[0]);
      setFeedback({
        type: 'success',
        message: 'Registos iniciais da Fase 2 adicionados ao diretório.',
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
            Pessoas e Ocupação
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Diretório de proprietários, inquilinos, moradores, funcionários e prestadores, com vínculos múltiplos e histórico.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2.5">
            {people.length > 0 && unitOptions.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={openTransferModal}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border border-[#E2E6EC] bg-white text-[#26364B] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  Transferir titularidade
                </button>
                <button
                  type="button"
                  onClick={() => openLinkModal()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border border-[#111C2C] text-[#111C2C] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap"
                >
                  <Link2 className="w-4 h-4" />
                  Associar a unidade
                </button>
              </>
            )}
            <button
              type="button"
              onClick={openCreatePerson}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Nova pessoa
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#E8EBEF] rounded-md">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'directory' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Diretório ({people.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('links')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'links' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Vínculos ativos ({activeLinks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'history' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Histórico ({endedLinks.length})
        </button>
      </div>

      {tab === 'directory' && (
        <>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar nome, documento, telefone..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              />
            </div>
            <select
              aria-label="Filtrar por categoria"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
            >
              <option value="all">Todas as categorias</option>
              {(Object.keys(PERSON_CATEGORY_LABELS) as PersonCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {PERSON_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          {filteredPeople.length === 0 ? (
            <EmptyState
              icon={<UsersRound className="w-5 h-5" />}
              title="Nenhuma pessoa registada"
              description="Cadastre proprietários, inquilinos, moradores, funcionários e prestadores de serviços para os associar às suas fracções e vivendas."
              actionLabel={canManage ? (people.length === 0 ? 'Carregar exemplos iniciais' : 'Nova pessoa') : undefined}
              onAction={
                canManage
                  ? people.length === 0
                    ? handleSeedExamples
                    : openCreatePerson
                  : undefined
              }
            />
          ) : (
            <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                      <th className="px-6 py-3.5">Nome</th>
                      <th className="px-4 py-3.5">Categoria</th>
                      <th className="px-4 py-3.5">Identificação</th>
                      <th className="px-4 py-3.5">Contactos</th>
                      <th className="px-4 py-3.5 text-right">Unidades ativas</th>
                      {canManage && <th className="px-6 py-3.5 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E6EC]">
                    {filteredPeople.map((p) => {
                      const linkedCount = activeLinks.filter((l) => l.personId === p.id).length;
                      return (
                        <tr key={p.id} className="hover:bg-[#F4F5F7]/50">
                          <td className="px-6 py-4">
                            <div className="font-medium text-[#111C2C]">{p.fullName}</div>
                            <div className="text-xs text-[#5C6A7D]">
                              {p.status === 'active' ? 'Ativo' : 'Inativo'}
                              {p.emergencyName ? ` · Emergência: ${p.emergencyName}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-4 text-[#26364B]">
                            {PERSON_CATEGORY_LABELS[p.category]}
                          </td>
                          <td className="px-4 py-4 text-xs font-mono text-[#5C6A7D]">
                            {p.documentNumber
                              ? `${(p.documentType || 'bi').toUpperCase()} · ${p.documentNumber}`
                              : '—'}
                          </td>
                          <td className="px-4 py-4 text-xs text-[#26364B]">
                            <div>{p.phone || '—'}</div>
                            <div className="text-[#5C6A7D]">{p.email || ''}</div>
                          </td>
                          <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                            {linkedCount}
                          </td>
                          {canManage && (
                            <td className="px-6 py-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {unitOptions.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openLinkModal(p.id)}
                                    title="Associar a unidade"
                                    className="p-1.5 text-[#26364B] hover:bg-[#F4F5F7] border border-[#E2E6EC] rounded-md"
                                  >
                                    <Link2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditPerson(p)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[#26364B] hover:text-[#111C2C] px-2.5 py-1.5 border border-[#E2E6EC] rounded-md"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Editar
                                </button>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(p)}
                                    aria-label={`Eliminar ${p.fullName}`}
                                    className="p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {(tab === 'links' || tab === 'history') && (() => {
        const list = tab === 'links' ? activeLinks : endedLinks;
        if (list.length === 0) {
          return (
            <EmptyState
              icon={<UserCheck className="w-5 h-5" />}
              title={
                tab === 'links'
                  ? 'Sem vínculos ativos registados'
                  : 'Histórico de ocupação vazio'
              }
              description={
                tab === 'links'
                  ? 'Associe proprietários, comproprietários, inquilinos ou moradores a apartamentos e vivendas.'
                  : 'Quando um vínculo é encerrado ou uma titularidade transferida, o registo permanece preservado aqui.'
              }
              actionLabel={
                tab === 'links' && canManage && people.length > 0 && unitOptions.length > 0
                  ? 'Associar a unidade'
                  : undefined
              }
              onAction={
                tab === 'links' && canManage && people.length > 0 && unitOptions.length > 0
                  ? () => openLinkModal()
                  : undefined
              }
            />
          );
        }
        return (
          <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                    <th className="px-6 py-3.5">Unidade</th>
                    <th className="px-4 py-3.5">Pessoa</th>
                    <th className="px-4 py-3.5">Vínculo</th>
                    <th className="px-4 py-3.5">Período</th>
                    <th className="px-4 py-3.5">Notas</th>
                    {tab === 'links' && canManage && (
                      <th className="px-6 py-3.5 text-right">Ação</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {list.map((lnk) => (
                    <tr key={lnk.id} className="hover:bg-[#F4F5F7]/50">
                      <td className="px-6 py-3.5 font-medium text-[#111C2C]">{lnk.unitLabel}</td>
                      <td className="px-4 py-3.5 text-[#26364B]">{lnk.personName}</td>
                      <td className="px-4 py-3.5 text-[#26364B]">
                        {RELATION_TYPE_LABELS[lnk.relationType]}
                        {typeof lnk.ownershipPercent === 'number'
                          ? ` (${lnk.ownershipPercent}%)`
                          : ''}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono tabular-nums text-[#5C6A7D]">
                        {lnk.startDate} → {lnk.endDate || 'Presente'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#5C6A7D]">{lnk.notes || '—'}</td>
                      {tab === 'links' && canManage && (
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await endUnitLink(
                                  profile,
                                  lnk,
                                  new Date().toISOString().slice(0, 10),
                                );
                                setFeedback({
                                  type: 'success',
                                  message: 'Vínculo encerrado e movido para o histórico.',
                                });
                                await onRefresh();
                              } catch (err) {
                                setFeedback({
                                  type: 'error',
                                  message: getFriendlyErrorMessage(err),
                                });
                              }
                            }}
                            className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] px-2.5 py-1.5 border border-[#E2E6EC] rounded-md"
                          >
                            Encerrar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Person Create/Edit Modal */}
      <Modal
        open={personModal}
        onClose={() => setPersonModal(false)}
        title={editingPerson ? 'Editar pessoa' : 'Registar pessoa'}
        subtitle="Os dados pessoais ficam protegidos e restritos à empresa."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSavePerson} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="per-name" className="block text-sm font-medium text-[#26364B]">
                Nome completo
              </label>
              <input
                id="per-name"
                required
                minLength={2}
                value={personForm.fullName}
                onChange={(e) => setPersonForm({ ...personForm, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="per-cat" className="block text-sm font-medium text-[#26364B]">
                Categoria principal
              </label>
              <select
                id="per-cat"
                value={personForm.category}
                onChange={(e) =>
                  setPersonForm({ ...personForm, category: e.target.value as PersonCategory })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {(Object.keys(PERSON_CATEGORY_LABELS) as PersonCategory[]).map((k) => (
                  <option key={k} value={k}>{PERSON_CATEGORY_LABELS[k]}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="per-status" className="block text-sm font-medium text-[#26364B]">
                Estado
              </label>
              <select
                id="per-status"
                value={personForm.status}
                onChange={(e) =>
                  setPersonForm({ ...personForm, status: e.target.value as 'active' | 'inactive' })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="per-doctype" className="block text-sm font-medium text-[#26364B]">
                Tipo de identificação
              </label>
              <select
                id="per-doctype"
                value={personForm.documentType}
                onChange={(e) =>
                  setPersonForm({ ...personForm, documentType: e.target.value as DocumentType })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {(Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[]).map((k) => (
                  <option key={k} value={k}>{DOCUMENT_TYPE_LABELS[k]}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="per-docnum" className="block text-sm font-medium text-[#26364B]">
                Nº do documento
              </label>
              <input
                id="per-docnum"
                value={personForm.documentNumber}
                onChange={(e) => setPersonForm({ ...personForm, documentNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="per-phone" className="block text-sm font-medium text-[#26364B]">
                Telefone
              </label>
              <input
                id="per-phone"
                value={personForm.phone}
                onChange={(e) => setPersonForm({ ...personForm, phone: e.target.value })}
                placeholder="+244 923 000 000"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="per-wa" className="block text-sm font-medium text-[#26364B]">
                WhatsApp
              </label>
              <input
                id="per-wa"
                value={personForm.whatsapp}
                onChange={(e) => setPersonForm({ ...personForm, whatsapp: e.target.value })}
                placeholder="+244 923 000 000"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="per-email" className="block text-sm font-medium text-[#26364B]">
                E-mail
              </label>
              <input
                id="per-email"
                type="email"
                value={personForm.email}
                onChange={(e) => setPersonForm({ ...personForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="per-addr" className="block text-sm font-medium text-[#26364B]">
                Morada
              </label>
              <input
                id="per-addr"
                value={personForm.address}
                onChange={(e) => setPersonForm({ ...personForm, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="per-emname" className="block text-sm font-medium text-[#26364B]">
                Contacto de emergência
              </label>
              <input
                id="per-emname"
                value={personForm.emergencyName}
                onChange={(e) => setPersonForm({ ...personForm, emergencyName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="per-emphone" className="block text-sm font-medium text-[#26364B]">
                Telefone de emergência
              </label>
              <input
                id="per-emphone"
                value={personForm.emergencyPhone}
                onChange={(e) => setPersonForm({ ...personForm, emergencyPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setPersonModal(false)}
              className="px-4 py-2 text-sm border border-[#E2E6EC] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md disabled:opacity-60"
            >
              {busy ? 'A guardar...' : editingPerson ? 'Guardar alterações' : 'Registar pessoa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Link Person to Unit Modal */}
      <Modal
        open={linkModal}
        onClose={() => setLinkModal(false)}
        title="Associar pessoa a unidade"
        subtitle="Uma unidade pode ter vários moradores e proprietários; uma pessoa pode estar ligada a várias unidades."
      >
        <form onSubmit={handleCreateLink} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="lnk-person" className="block text-sm font-medium text-[#26364B]">
              Pessoa
            </label>
            <select
              id="lnk-person"
              required
              value={linkForm.personId}
              onChange={(e) => setLinkForm({ ...linkForm, personId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({PERSON_CATEGORY_LABELS[p.category]})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="lnk-unit" className="block text-sm font-medium text-[#26364B]">
              Unidade (Apartamento ou Vivenda)
            </label>
            <select
              id="lnk-unit"
              required
              value={linkForm.unitKey}
              onChange={(e) => setLinkForm({ ...linkForm, unitKey: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {unitOptions.map((u) => (
                <option key={u.key} value={u.key}>{u.label}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="lnk-rel" className="block text-sm font-medium text-[#26364B]">
                Tipo de vínculo
              </label>
              <select
                id="lnk-rel"
                value={linkForm.relationType}
                onChange={(e) =>
                  setLinkForm({ ...linkForm, relationType: e.target.value as RelationType })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {(Object.keys(RELATION_TYPE_LABELS) as RelationType[]).map((k) => (
                  <option key={k} value={k}>{RELATION_TYPE_LABELS[k]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="lnk-start" className="block text-sm font-medium text-[#26364B]">
                Data de entrada
              </label>
              <input
                id="lnk-start"
                type="date"
                required
                value={linkForm.startDate}
                onChange={(e) => setLinkForm({ ...linkForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>
          </div>
          {(linkForm.relationType === 'owner' || linkForm.relationType === 'co_owner') && (
            <div className="space-y-1">
              <label htmlFor="lnk-pct" className="block text-sm font-medium text-[#26364B]">
                Percentagem de quota-parte (%)
              </label>
              <input
                id="lnk-pct"
                type="number"
                min={1}
                max={100}
                value={linkForm.ownershipPercent}
                onChange={(e) =>
                  setLinkForm({ ...linkForm, ownershipPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </div>
          )}
          <div className="space-y-1">
            <label htmlFor="lnk-notes" className="block text-sm font-medium text-[#26364B]">
              Notas
            </label>
            <input
              id="lnk-notes"
              value={linkForm.notes}
              onChange={(e) => setLinkForm({ ...linkForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button type="button" onClick={() => setLinkModal(false)} className="px-4 py-2 text-sm border border-[#E2E6EC] rounded-md">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md disabled:opacity-60">
              {busy ? 'A associar...' : 'Guardar vínculo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Ownership Modal */}
      <Modal
        open={transferModal}
        onClose={() => setTransferModal(false)}
        title="Transferir titularidade de unidade"
        subtitle="Encerra automaticamente o registo do proprietário anterior preservando o histórico."
      >
        <form onSubmit={handleTransferOwnership} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="tr-unit" className="block text-sm font-medium text-[#26364B]">
              Unidade
            </label>
            <select
              id="tr-unit"
              required
              value={transferForm.unitKey}
              onChange={(e) => setTransferForm({ ...transferForm, unitKey: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {unitOptions.map((u) => (
                <option key={u.key} value={u.key}>{u.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="tr-owner" className="block text-sm font-medium text-[#26364B]">
              Novo proprietário
            </label>
            <select
              id="tr-owner"
              required
              value={transferForm.newOwnerId}
              onChange={(e) => setTransferForm({ ...transferForm, newOwnerId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.fullName}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="tr-date" className="block text-sm font-medium text-[#26364B]">
              Data da escritura / transmissão
            </label>
            <input
              id="tr-date"
              type="date"
              required
              value={transferForm.transferDate}
              onChange={(e) => setTransferForm({ ...transferForm, transferDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="tr-notes" className="block text-sm font-medium text-[#26364B]">
              Referência documental / notas
            </label>
            <input
              id="tr-notes"
              value={transferForm.notes}
              onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
              placeholder="Ex.: Escritura de compra e venda nº 204/2026"
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button type="button" onClick={() => setTransferModal(false)} className="px-4 py-2 text-sm border border-[#E2E6EC] rounded-md">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md disabled:opacity-60">
              {busy ? 'A transferir...' : 'Confirmar transferência'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover ficha do diretório"
        description={`Pretende remover "${deleteTarget?.fullName}" do diretório da empresa?`}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await deletePerson(
              profile,
              deleteTarget.id,
              deleteTarget.companyId,
              deleteTarget.fullName,
            );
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
