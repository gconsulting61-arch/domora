import { Home, Plus, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createVilla,
  deleteVilla,
  updateVillaStatus,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Condominium,
  OccupancyStatus,
  UserProfile,
  Villa,
} from '../../types/domora';
import { OCCUPANCY_LABELS } from '../../utils/constants';

interface VillasModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  villas: Villa[];
  onRefresh: () => Promise<void>;
}

export function VillasModule({
  profile,
  condominiums,
  villas,
  onRefresh,
}: VillasModuleProps) {
  const canManage = ['super_admin', 'company_admin', 'condo_manager', 'admin_staff', 'finance_director'].includes(
    profile.role,
  );
  const [condoFilter, setCondoFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Villa | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const [form, setForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    zone: 'Zona Norte',
    quadra: 'Q1',
    street: '',
    plotCode: '',
    villaNumber: '',
    landAreaSqm: 500,
    builtAreaSqm: 320,
    bedrooms: 4,
    bathrooms: 4,
    hasGarage: true,
    hasPool: false,
    hasGarden: true,
    hasAnnex: false,
    occupancyStatus: 'vacant' as OccupancyStatus,
    ownerName: '',
  });

  const condoMap = useMemo(
    () => Object.fromEntries(condominiums.map((c) => [c.id, c])),
    [condominiums],
  );

  const filtered = useMemo(
    () => (condoFilter === 'all' ? villas : villas.filter((v) => v.condominiumId === condoFilter)),
    [villas, condoFilter],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap[form.condominiumId];
    if (!condo) return;
    setBusy(true);
    setFeedback(null);
    try {
      await createVilla(profile, {
        ...form,
        companyId: condo.companyId,
        condominiumId: condo.id,
      });
      setModalOpen(false);
      setFeedback({ type: 'success', message: 'Vivenda registada com sucesso.' });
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
            Vivendas e Residências
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Hierarquia horizontal: Condomínio › Zonas › Quadras › Ruas › Lotes › Vivendas.
          </p>
        </div>

        {canManage && condominiums.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setForm({
                condominiumId: condominiums[0]?.id || '',
                zone: 'Zona Norte',
                quadra: 'Q1',
                street: '',
                plotCode: '',
                villaNumber: '',
                landAreaSqm: 500,
                builtAreaSqm: 320,
                bedrooms: 4,
                bathrooms: 4,
                hasGarage: true,
                hasPool: false,
                hasGarden: true,
                hasAnnex: false,
                occupancyStatus: 'vacant',
                ownerName: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Nova vivenda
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

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Home className="w-5 h-5" />}
          title="Nenhuma vivenda registada"
          description={
            condominiums.length === 0
              ? 'Registe primeiro um condomínio horizontal ou residencial fechada.'
              : 'Adicione lotes e vivendas com áreas de terreno, áreas construídas e atributos.'
          }
          actionLabel={canManage && condominiums.length > 0 ? 'Nova vivenda' : undefined}
          onAction={canManage && condominiums.length > 0 ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Vivenda / Lote</th>
                  <th className="px-4 py-3.5">Localização</th>
                  <th className="px-4 py-3.5 text-right">Terreno / Constr.</th>
                  <th className="px-4 py-3.5">Atributos</th>
                  <th className="px-4 py-3.5">Proprietário</th>
                  <th className="px-4 py-3.5">Estado</th>
                  {canManage && <th className="px-6 py-3.5 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((v) => {
                  const extras = [
                    v.hasGarage ? 'Garagem' : null,
                    v.hasPool ? 'Piscina' : null,
                    v.hasGarden ? 'Jardim' : null,
                    v.hasAnnex ? 'Anexo' : null,
                  ].filter(Boolean);
                  return (
                    <tr key={v.id} className="hover:bg-[#F4F5F7]/50">
                      <td className="px-6 py-4">
                        <div className="font-mono font-medium text-[#111C2C]">{v.villaNumber}</div>
                        <div className="text-xs text-[#5C6A7D] font-mono">
                          {v.plotCode} · {condoMap[v.condominiumId]?.code || ''}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-[#26364B]">
                        <div>{v.zone}{v.quadra ? ` · ${v.quadra}` : ''}</div>
                        <div className="text-xs text-[#5C6A7D]">{v.street || '—'}</div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono tabular-nums text-[#111C2C]">
                        {v.landAreaSqm} / {v.builtAreaSqm} m²
                      </td>
                      <td className="px-4 py-4 text-xs text-[#5C6A7D]">
                        {extras.length > 0 ? extras.join(' · ') : '—'}
                      </td>
                      <td className="px-4 py-4 text-[#5C6A7D]">{v.ownerName || '—'}</td>
                      <td className="px-4 py-4">
                        {canManage ? (
                          <select
                            aria-label={`Estado da vivenda ${v.villaNumber}`}
                            value={v.occupancyStatus}
                            onChange={async (e) => {
                              try {
                                await updateVillaStatus(
                                  profile,
                                  v.id,
                                  v.companyId,
                                  e.target.value as OccupancyStatus,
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
                            {(Object.keys(OCCUPANCY_LABELS) as OccupancyStatus[]).map((s) => (
                              <option key={s} value={s}>{OCCUPANCY_LABELS[s]}</option>
                            ))}
                          </select>
                        ) : (
                          OCCUPANCY_LABELS[v.occupancyStatus]
                        )}
                      </td>
                      {canManage && (
                        <td className="px-6 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(v)}
                            aria-label={`Eliminar vivenda ${v.villaNumber}`}
                            className="p-1.5 text-red-700 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Registar vivenda"
        subtitle="Defina zona, quadra, rua, lote, dimensões e comodidades."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="vla-condo" className="block text-sm font-medium text-[#26364B]">
              Condomínio
            </label>
            <select
              id="vla-condo"
              required
              value={form.condominiumId}
              onChange={(e) => setForm({ ...form, condominiumId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              {condominiums.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="vla-zone" className="block text-sm font-medium text-[#26364B]">
                Zona
              </label>
              <input id="vla-zone" required value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-quadra" className="block text-sm font-medium text-[#26364B]">
                Quadra
              </label>
              <input id="vla-quadra" value={form.quadra} onChange={(e) => setForm({ ...form, quadra: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-street" className="block text-sm font-medium text-[#26364B]">
                Rua / Alameda
              </label>
              <input id="vla-street" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-plot" className="block text-sm font-medium text-[#26364B]">
                Lote
              </label>
              <input id="vla-plot" required value={form.plotCode} onChange={(e) => setForm({ ...form, plotCode: e.target.value.toUpperCase() })} placeholder="LT-12" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-num" className="block text-sm font-medium text-[#26364B]">
                Nº vivenda
              </label>
              <input id="vla-num" required value={form.villaNumber} onChange={(e) => setForm({ ...form, villaNumber: e.target.value.toUpperCase() })} placeholder="V-12" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-status" className="block text-sm font-medium text-[#26364B]">
                Ocupação
              </label>
              <select id="vla-status" value={form.occupancyStatus} onChange={(e) => setForm({ ...form, occupancyStatus: e.target.value as OccupancyStatus })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white">
                {(Object.keys(OCCUPANCY_LABELS) as OccupancyStatus[]).map((s) => (
                  <option key={s} value={s}>{OCCUPANCY_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-land" className="block text-sm font-medium text-[#26364B]">
                Área terreno (m²)
              </label>
              <input id="vla-land" type="number" min={0} value={form.landAreaSqm} onChange={(e) => setForm({ ...form, landAreaSqm: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-built" className="block text-sm font-medium text-[#26364B]">
                Área construída (m²)
              </label>
              <input id="vla-built" type="number" min={0} value={form.builtAreaSqm} onChange={(e) => setForm({ ...form, builtAreaSqm: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vla-owner" className="block text-sm font-medium text-[#26364B]">
                Proprietário
              </label>
              <input id="vla-owner" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-sm text-[#26364B] pt-1">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.hasGarage} onChange={(e) => setForm({ ...form, hasGarage: e.target.checked })} /> Garagem
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.hasPool} onChange={(e) => setForm({ ...form, hasPool: e.target.checked })} /> Piscina
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.hasGarden} onChange={(e) => setForm({ ...form, hasGarden: e.target.checked })} /> Jardim
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.hasAnnex} onChange={(e) => setForm({ ...form, hasAnnex: e.target.checked })} /> Anexo
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-[#E2E6EC] rounded-md">
              Cancelar
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md disabled:opacity-60">
              {busy ? 'A guardar...' : 'Registar vivenda'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar vivenda"
        description={`Pretende remover a vivenda "${deleteTarget?.villaNumber}"?`}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await deleteVilla(profile, deleteTarget.id, deleteTarget.companyId);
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
