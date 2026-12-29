import { Building2, Layers, Plus, Search, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createApartment,
  createBuilding,
  deleteApartment,
  deleteBuilding,
  updateApartmentStatus,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Apartment,
  Building,
  Condominium,
  OccupancyStatus,
  UserProfile,
} from '../../types/domora';
import { OCCUPANCY_LABELS } from '../../utils/constants';

interface BuildingsModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  buildings: Building[];
  apartments: Apartment[];
  onRefresh: () => Promise<void>;
}

const initialBuildingForm = {
  condominiumId: '',
  name: '',
  code: '',
  blocksCount: 1,
  floorsCount: 1,
  plannedUnits: 0,
};

const initialApartmentForm = {
  condominiumId: '',
  buildingId: '',
  block: 'A',
  floor: 0,
  unitNumber: '',
  typology: 'T3',
  areaSqm: 120,
  bedrooms: 3,
  garageSpots: 1,
  hasStorage: false,
  occupancyStatus: 'vacant' as OccupancyStatus,
  ownerName: '',
};

export function BuildingsModule({
  profile,
  condominiums,
  buildings,
  apartments,
  onRefresh,
}: BuildingsModuleProps) {
  const canManage = ['super_admin', 'company_admin', 'condo_manager', 'admin_staff', 'finance_director'].includes(
    profile.role,
  );

  const [condoFilter, setCondoFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [buildingModalOpen, setBuildingModalOpen] = useState(false);
  const [apartmentModalOpen, setApartmentModalOpen] = useState(false);
  const [deleteBuildingTarget, setDeleteBuildingTarget] = useState<Building | null>(null);
  const [deleteApartmentTarget, setDeleteApartmentTarget] = useState<Apartment | null>(null);
  const [buildingForm, setBuildingForm] = useState(initialBuildingForm);
  const [apartmentForm, setApartmentForm] = useState(initialApartmentForm);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const condoMap = useMemo(
    () => Object.fromEntries(condominiums.map((c) => [c.id, c])),
    [condominiums],
  );
  const buildingMap = useMemo(
    () => Object.fromEntries(buildings.map((b) => [b.id, b])),
    [buildings],
  );

  const apartmentsByBuilding = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const apt of apartments) {
      counts[apt.buildingId] = (counts[apt.buildingId] || 0) + 1;
    }
    return counts;
  }, [apartments]);

  const filteredBuildings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return buildings.filter((b) => {
      const matchesCondo = condoFilter === 'all' || b.condominiumId === condoFilter;
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        (condoMap[b.condominiumId]?.name.toLowerCase().includes(q) ?? false);
      return matchesCondo && matchesQuery;
    });
  }, [buildings, condoFilter, search, condoMap]);

  const filteredApartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const visibleBuildingIds = new Set(filteredBuildings.map((b) => b.id));
    return apartments.filter((apt) => {
      if (!visibleBuildingIds.has(apt.buildingId)) return false;
      if (!q) return true;
      return (
        apt.unitNumber.toLowerCase().includes(q) ||
        apt.typology.toLowerCase().includes(q) ||
        (apt.ownerName || '').toLowerCase().includes(q) ||
        (buildingMap[apt.buildingId]?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [apartments, filteredBuildings, buildingMap, search]);

  const occupiedCount = useMemo(
    () =>
      filteredApartments.filter(
        (a) => a.occupancyStatus === 'occupied' || a.occupancyStatus === 'rented',
      ).length,
    [filteredApartments],
  );

  const apartmentFormBuildings = useMemo(
    () => buildings.filter((b) => b.condominiumId === apartmentForm.condominiumId),
    [buildings, apartmentForm.condominiumId],
  );

  const openCreateBuilding = () => {
    setBuildingForm({
      ...initialBuildingForm,
      condominiumId:
        condoFilter !== 'all' ? condoFilter : condominiums[0]?.id || '',
    });
    setBuildingModalOpen(true);
  };

  const openCreateApartment = () => {
    const condoId = condoFilter !== 'all' ? condoFilter : buildings[0]?.condominiumId || condominiums[0]?.id || '';
    const firstBuilding = buildings.find((b) => b.condominiumId === condoId);
    setApartmentForm({
      ...initialApartmentForm,
      condominiumId: condoId,
      buildingId: firstBuilding?.id || '',
    });
    setApartmentModalOpen(true);
  };

  const handleCreateBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap[buildingForm.condominiumId];
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido para o edifício.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createBuilding(profile, {
        ...buildingForm,
        companyId: condo.companyId,
        condominiumId: condo.id,
      });
      setBuildingModalOpen(false);
      setFeedback({ type: 'success', message: 'Edifício registado com sucesso.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateApartment = async (e: React.FormEvent) => {
    e.preventDefault();
    const building = buildingMap[apartmentForm.buildingId];
    if (!building) {
      setFeedback({ type: 'error', message: 'Selecione um edifício válido para a fracção.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createApartment(profile, {
        ...apartmentForm,
        companyId: building.companyId,
        condominiumId: building.condominiumId,
        buildingId: building.id,
      });
      setApartmentModalOpen(false);
      setFeedback({ type: 'success', message: 'Fracção registada com sucesso.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBuilding = async () => {
    if (!deleteBuildingTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteBuilding(
        profile,
        deleteBuildingTarget.id,
        deleteBuildingTarget.companyId,
        deleteBuildingTarget.name,
      );
      setDeleteBuildingTarget(null);
      setFeedback({ type: 'success', message: 'Edifício eliminado.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteApartment = async () => {
    if (!deleteApartmentTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deleteApartment(profile, deleteApartmentTarget.id, deleteApartmentTarget.companyId);
      setDeleteApartmentTarget(null);
      setFeedback({ type: 'success', message: 'Fracção eliminada.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (apt: Apartment, status: OccupancyStatus) => {
    setFeedback(null);
    try {
      await updateApartmentStatus(profile, apt.id, apt.companyId, status);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">Edifícios e Fracções</h1>
          <p className="text-sm text-[#5C6A7D]">
            Hierarquia vertical: Condomínio › Edifícios › Blocos e pisos › Fracções e apartamentos.
          </p>
        </div>

        {canManage && condominiums.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={openCreateBuilding}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Novo edifício
            </button>
            {buildings.length > 0 && (
              <button
                type="button"
                onClick={openCreateApartment}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-[#E2E6EC] bg-white text-[#26364B] rounded-md hover:bg-[#F4F5F7] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Nova fracção
              </button>
            )}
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

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar edifício, fracção, tipologia ou proprietário..."
            aria-label="Pesquisar edifícios e fracções"
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
          />
        </div>
        <select
          aria-label="Filtrar por condomínio"
          value={condoFilter}
          onChange={(e) => setCondoFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none min-w-[220px]"
        >
          <option value="all">Todos os condomínios</option>
          {condominiums.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      <section className="space-y-3" aria-labelledby="buildings-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="buildings-heading" className="text-base font-semibold text-[#111C2C]">
            Edifícios
          </h2>
          <span className="text-xs text-[#5C6A7D] font-mono tabular-nums">
            {filteredBuildings.length} {filteredBuildings.length === 1 ? 'edifício' : 'edifícios'}
          </span>
        </div>

        {filteredBuildings.length === 0 ? (
          <EmptyState
            icon={<Building2 className="w-5 h-5" />}
            title="Nenhum edifício registado"
            description={
              condominiums.length === 0
                ? 'Registe primeiro um condomínio para estruturar edifícios e fracções.'
                : 'Adicione blocos e pisos para organizar as fracções do condomínio.'
            }
            actionLabel={canManage && condominiums.length > 0 ? 'Novo edifício' : undefined}
            onAction={canManage && condominiums.length > 0 ? openCreateBuilding : undefined}
          />
        ) : (
          <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                    <th className="px-6 py-3.5">Edifício</th>
                    <th className="px-4 py-3.5">Condomínio</th>
                    <th className="px-4 py-3.5 text-right">Blocos / Pisos</th>
                    <th className="px-4 py-3.5 text-right">Fracções</th>
                    {canManage && <th className="px-6 py-3.5 text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredBuildings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F4F5F7]/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-medium text-[#111C2C]">{b.name}</div>
                        <div className="text-xs text-[#5C6A7D] font-mono mt-0.5">{b.code}</div>
                      </td>
                      <td className="px-4 py-4 text-[#5C6A7D]">
                        {condoMap[b.condominiumId]?.name || '—'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                        {b.blocksCount} / {b.floorsCount}
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                        {apartmentsByBuilding[b.id] || 0}
                        <span className="text-[#5C6A7D]"> / {b.plannedUnits}</span>
                      </td>
                      {canManage && (
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteBuildingTarget(b)}
                            aria-label={`Eliminar edifício ${b.name}`}
                            className="p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-md"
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
      </section>

      <section className="space-y-3" aria-labelledby="apartments-heading">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="apartments-heading" className="text-base font-semibold text-[#111C2C]">
            Fracções
          </h2>
          <span className="text-xs text-[#5C6A7D] font-mono tabular-nums">
            {filteredApartments.length}{' '}
            {filteredApartments.length === 1 ? 'fracção' : 'fracções'} · {occupiedCount} ocupadas
          </span>
        </div>

        {filteredApartments.length === 0 ? (
          <EmptyState
            icon={<Layers className="w-5 h-5" />}
            title="Nenhuma fracção registada"
            description={
              buildings.length === 0
                ? 'Registe primeiro um edifício para adicionar fracções.'
                : 'Adicione apartamentos com tipologia, área, lugar de garagem e estado de ocupação.'
            }
            actionLabel={canManage && buildings.length > 0 ? 'Nova fracção' : undefined}
            onAction={canManage && buildings.length > 0 ? openCreateApartment : undefined}
          />
        ) : (
          <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                    <th className="px-6 py-3.5">Fracção</th>
                    <th className="px-4 py-3.5">Edifício</th>
                    <th className="px-4 py-3.5">Tipologia</th>
                    <th className="px-4 py-3.5 text-right">Área</th>
                    <th className="px-4 py-3.5">Proprietário</th>
                    <th className="px-4 py-3.5">Estado</th>
                    {canManage && <th className="px-6 py-3.5 text-right">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredApartments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-[#F4F5F7]/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-mono font-medium text-[#111C2C]">{apt.unitNumber}</div>
                        <div className="text-xs text-[#5C6A7D] font-mono mt-0.5">
                          Bloco {apt.block || 'A'}
                          {typeof apt.floor === 'number' ? ` · Piso ${apt.floor}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-[#5C6A7D]">
                        {buildingMap[apt.buildingId]?.name || '—'}
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-[#26364B]">{apt.typology}</div>
                        <div className="text-xs text-[#5C6A7D]">
                          {[
                            apt.bedrooms ? `${apt.bedrooms} quartos` : null,
                            apt.garageSpots ? `${apt.garageSpots} garagens` : null,
                            apt.hasStorage ? 'Arrecadação' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                        {apt.areaSqm} m²
                      </td>
                      <td className="px-4 py-4 text-[#5C6A7D]">{apt.ownerName || '—'}</td>
                      <td className="px-4 py-4">
                        {canManage ? (
                          <select
                            aria-label={`Estado de ocupação da fracção ${apt.unitNumber}`}
                            value={apt.occupancyStatus}
                            onChange={(e) => handleStatusChange(apt, e.target.value as OccupancyStatus)}
                            className="px-2 py-1 text-xs border border-[#E2E6EC] rounded bg-white text-[#111C2C]"
                          >
                            {(Object.keys(OCCUPANCY_LABELS) as OccupancyStatus[]).map((s) => (
                              <option key={s} value={s}>{OCCUPANCY_LABELS[s]}</option>
                            ))}
                          </select>
                        ) : (
                          OCCUPANCY_LABELS[apt.occupancyStatus]
                        )}
                      </td>
                      {canManage && (
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteApartmentTarget(apt)}
                            aria-label={`Eliminar fracção ${apt.unitNumber}`}
                            className="p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-md"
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
      </section>

      <Modal
        open={buildingModalOpen}
        onClose={() => setBuildingModalOpen(false)}
        title="Novo edifício"
        subtitle="Defina o edifício, os blocos, pisos e o número previsto de fracções."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateBuilding} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="bld-condo" className="block text-sm font-medium text-[#26364B]">
                Condomínio
              </label>
              <select
                id="bld-condo"
                required
                value={buildingForm.condominiumId}
                onChange={(e) => setBuildingForm({ ...buildingForm, condominiumId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                <option value="" disabled>Selecione o condomínio</option>
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="bld-name" className="block text-sm font-medium text-[#26364B]">
                Nome do edifício
              </label>
              <input
                id="bld-name"
                type="text"
                required
                minLength={2}
                value={buildingForm.name}
                onChange={(e) => setBuildingForm({ ...buildingForm, name: e.target.value })}
                placeholder="Ex.: Torre A"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bld-code" className="block text-sm font-medium text-[#26364B]">
                Código interno
              </label>
              <input
                id="bld-code"
                type="text"
                required
                minLength={2}
                maxLength={30}
                value={buildingForm.code}
                onChange={(e) => setBuildingForm({ ...buildingForm, code: e.target.value.toUpperCase() })}
                placeholder="TORRE-A"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bld-blocks" className="block text-sm font-medium text-[#26364B]">
                Número de blocos
              </label>
              <input
                id="bld-blocks"
                type="number"
                min={1}
                max={200}
                required
                value={buildingForm.blocksCount}
                onChange={(e) => setBuildingForm({ ...buildingForm, blocksCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bld-floors" className="block text-sm font-medium text-[#26364B]">
                Número de pisos
              </label>
              <input
                id="bld-floors"
                type="number"
                min={1}
                max={200}
                required
                value={buildingForm.floorsCount}
                onChange={(e) => setBuildingForm({ ...buildingForm, floorsCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bld-units" className="block text-sm font-medium text-[#26364B]">
                Fracções previstas
              </label>
              <input
                id="bld-units"
                type="number"
                min={0}
                max={50000}
                value={buildingForm.plannedUnits}
                onChange={(e) => setBuildingForm({ ...buildingForm, plannedUnits: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setBuildingModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : 'Criar edifício'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={apartmentModalOpen}
        onClose={() => setApartmentModalOpen(false)}
        title="Nova fracção"
        subtitle="Registe a fracção com tipologia, área e estado de ocupação."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateApartment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="apt-condo" className="block text-sm font-medium text-[#26364B]">
                Condomínio
              </label>
              <select
                id="apt-condo"
                required
                value={apartmentForm.condominiumId}
                onChange={(e) => {
                  const condoId = e.target.value;
                  const firstBuilding = buildings.find((b) => b.condominiumId === condoId);
                  setApartmentForm({
                    ...apartmentForm,
                    condominiumId: condoId,
                    buildingId: firstBuilding?.id || '',
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                <option value="" disabled>Selecione o condomínio</option>
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-building" className="block text-sm font-medium text-[#26364B]">
                Edifício
              </label>
              <select
                id="apt-building"
                required
                value={apartmentForm.buildingId}
                onChange={(e) => setApartmentForm({ ...apartmentForm, buildingId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                <option value="" disabled>Selecione o edifício</option>
                {apartmentFormBuildings.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-unit" className="block text-sm font-medium text-[#26364B]">
                Número da fracção
              </label>
              <input
                id="apt-unit"
                type="text"
                required
                maxLength={30}
                value={apartmentForm.unitNumber}
                onChange={(e) => setApartmentForm({ ...apartmentForm, unitNumber: e.target.value.toUpperCase() })}
                placeholder="Ex.: 3A"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-typology" className="block text-sm font-medium text-[#26364B]">
                Tipologia
              </label>
              <input
                id="apt-typology"
                type="text"
                required
                maxLength={20}
                value={apartmentForm.typology}
                onChange={(e) => setApartmentForm({ ...apartmentForm, typology: e.target.value.toUpperCase() })}
                placeholder="T3"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-block" className="block text-sm font-medium text-[#26364B]">
                Bloco
              </label>
              <input
                id="apt-block"
                type="text"
                maxLength={30}
                value={apartmentForm.block}
                onChange={(e) => setApartmentForm({ ...apartmentForm, block: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-floor" className="block text-sm font-medium text-[#26364B]">
                Piso
              </label>
              <input
                id="apt-floor"
                type="number"
                min={0}
                max={200}
                value={apartmentForm.floor}
                onChange={(e) => setApartmentForm({ ...apartmentForm, floor: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-area" className="block text-sm font-medium text-[#26364B]">
                Área (m²)
              </label>
              <input
                id="apt-area"
                type="number"
                min={0}
                max={100000}
                value={apartmentForm.areaSqm}
                onChange={(e) => setApartmentForm({ ...apartmentForm, areaSqm: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-bedrooms" className="block text-sm font-medium text-[#26364B]">
                Quartos
              </label>
              <input
                id="apt-bedrooms"
                type="number"
                min={0}
                max={50}
                value={apartmentForm.bedrooms}
                onChange={(e) => setApartmentForm({ ...apartmentForm, bedrooms: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-garage" className="block text-sm font-medium text-[#26364B]">
                Lugares de garagem
              </label>
              <input
                id="apt-garage"
                type="number"
                min={0}
                max={50}
                value={apartmentForm.garageSpots}
                onChange={(e) => setApartmentForm({ ...apartmentForm, garageSpots: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-status" className="block text-sm font-medium text-[#26364B]">
                Estado de ocupação
              </label>
              <select
                id="apt-status"
                value={apartmentForm.occupancyStatus}
                onChange={(e) =>
                  setApartmentForm({ ...apartmentForm, occupancyStatus: e.target.value as OccupancyStatus })
                }
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {(Object.keys(OCCUPANCY_LABELS) as OccupancyStatus[]).map((s) => (
                  <option key={s} value={s}>{OCCUPANCY_LABELS[s]}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="apt-owner" className="block text-sm font-medium text-[#26364B]">
                Proprietário (opcional)
              </label>
              <input
                id="apt-owner"
                type="text"
                maxLength={120}
                value={apartmentForm.ownerName}
                onChange={(e) => setApartmentForm({ ...apartmentForm, ownerName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
              />
            </div>

            <label className="sm:col-span-2 inline-flex items-center gap-2 text-sm text-[#26364B]">
              <input
                type="checkbox"
                checked={apartmentForm.hasStorage}
                onChange={(e) => setApartmentForm({ ...apartmentForm, hasStorage: e.target.checked })}
                className="w-4 h-4 accent-[#111C2C]"
              />
              Inclui arrecadação
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setApartmentModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : 'Criar fracção'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteBuildingTarget)}
        title="Eliminar edifício"
        description={`Tem a certeza de que pretende eliminar "${deleteBuildingTarget?.name}"? Esta ação ficará registada na auditoria.`}
        busy={busy}
        onCancel={() => setDeleteBuildingTarget(null)}
        onConfirm={handleDeleteBuilding}
      />

      <ConfirmDialog
        open={Boolean(deleteApartmentTarget)}
        title="Eliminar fracção"
        description={`Tem a certeza de que pretende eliminar a fracção "${deleteApartmentTarget?.unitNumber}"? Esta ação ficará registada na auditoria.`}
        busy={busy}
        onCancel={() => setDeleteApartmentTarget(null)}
        onConfirm={handleDeleteApartment}
      />
    </div>
  );
}
