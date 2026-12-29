import { Camera, CheckCircle2, Clock, Plus, Wrench } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { createResidentRequest } from '../services/domoraService';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import { uploadPortalFile } from '../services/portalService';
import type { ResidentRequest, UserProfile } from '../types/domora';
import type { UnitMembership } from '../types/portal';
import { RESIDENT_REQUEST_STATUS_LABELS, RESIDENT_REQUEST_TYPE_LABELS } from '../utils/constants';
import { PORTAL_REQUEST_CATEGORIES } from './portalUtils';

interface ResidentRequestsPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  requests: ResidentRequest[];
  onRefresh: () => void;
}

export function ResidentRequestsPage({
  profile,
  condominiumId,
  activeMembership,
  requests,
  onRefresh,
}: ResidentRequestsPageProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isNew = pathname.endsWith('/novo');
  const canCreate = activeMembership ? activeMembership.permissions.canCreateRequests : true;

  const [categoryKey, setCategoryKey] = useState(PORTAL_REQUEST_CATEGORIES[0].value);
  const [priority, setPriority] = useState<'Baixa' | 'Normal' | 'Alta' | 'Urgente'>('Normal');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const filteredRequests = useMemo(
    () =>
      requests
        .filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
        .sort((a, b) => {
          const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return tB - tA;
        }),
    [requests, statusFilter],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condominiumId || !subject.trim() || !description.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const cat = PORTAL_REQUEST_CATEGORIES.find((c) => c.value === categoryKey) || PORTAL_REQUEST_CATEGORIES[0];
      let photoLine = '';
      if (photoFile) {
        try {
          const up = await uploadPortalFile({
            companyId: profile.companyId,
            condominiumId,
            unitId: activeMembership?.unitId || 'general',
            folder: 'requests',
            file: photoFile,
            imagesOnly: true,
          });
          photoLine = `\nAnexo fotográfico: ${up.url}`;
        } catch {
          photoLine = `\n(Ficheiro local seleccionado: ${photoFile.name})`;
        }
      }

      await createResidentRequest(profile, {
        companyId: profile.companyId,
        condominiumId,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        requesterName: profile.displayName || profile.email,
        type: cat.type,
        subject: `[${cat.label}] ${subject.trim()}`,
        description: `Prioridade: ${priority}\n${description.trim()}${photoLine}`,
      });

      setSubject('');
      setDescription('');
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      setFeedback({ type: 'success', message: 'Pedido registado com sucesso e encaminhado à administração.' });
      onRefresh();
      navigate('/morador/pedidos');
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (isNew) {
    return (
      <div className="space-y-5 max-w-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Novo pedido</h1>
            <p className="text-sm text-[#5C6A7D] dark:text-white/65">
              Reporte uma avaria, reclamação ou pedido de manutenção.
            </p>
          </div>
          <Link to="/morador/pedidos" className="text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:underline">
            Cancelar
          </Link>
        </div>

        {feedback && (
          <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
        )}

        {!canCreate ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-6 text-sm text-[#5C6A7D]">
            O seu perfil nesta unidade não possui permissão para abrir pedidos.
          </div>
        ) : (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 sm:p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Categoria</label>
                <select
                  value={categoryKey}
                  onChange={(e) => setCategoryKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                >
                  {PORTAL_REQUEST_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Prioridade</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'Baixa' | 'Normal' | 'Alta' | 'Urgente')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                >
                  <option value="Baixa">Baixa</option>
                  <option value="Normal">Normal</option>
                  <option value="Alta">Alta</option>
                  <option value="Urgente">Urgente</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Título</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Lâmpada fundida no corredor do 3.º piso"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Descrição detalhada</label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva o problema, local exacto e melhor horário de contacto..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
              />
            </div>

            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] cursor-pointer hover:border-[#C5A46D]">
                <Camera className="w-4 h-4 text-[#C5A46D]" />
                <span>{photoFile ? photoFile.name : 'Anexar fotografia (opcional)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (photoPreview) URL.revokeObjectURL(photoPreview);
                    setPhotoFile(f);
                    setPhotoPreview(f ? URL.createObjectURL(f) : null);
                  }}
                />
              </label>
              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Pré-visualização"
                  className="max-h-48 rounded-xl border border-[#E2E6EC] dark:border-white/10 object-cover"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full px-5 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
            >
              {submitting ? 'A submeter...' : 'Enviar pedido'}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hero Banner inspired by image_d740e154.png */}
      <div className="rounded-3xl bg-[#111C2C] dark:bg-[#162336] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
        <div className="space-y-1.5">
          <p className="text-xs text-[#C5A46D] font-medium">Acompanhamento de ocorrências</p>
          <h1 className="text-2xl font-semibold">Pedidos e manutenção</h1>
          <p className="text-sm text-white/70">
            Abra ocorrências, envie fotos e acompanhe cada resposta da administração.
          </p>
        </div>
        {canCreate && (
          <Link
            to="/morador/pedidos/novo"
            className="inline-flex items-center justify-center gap-1.5 px-5 py-3 text-sm font-semibold rounded-xl bg-[#C5A46D] text-[#111C2C] shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo pedido
          </Link>
        )}
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { k: 'all', label: 'Todos' },
          { k: 'open', label: 'Recebidos' },
          { k: 'in_review', label: 'Em análise' },
          { k: 'resolved', label: 'Resolvidos' },
          { k: 'closed', label: 'Encerrados' },
        ].map((f) => (
          <button
            key={f.k}
            type="button"
            onClick={() => setStatusFilter(f.k)}
            className={`px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap ${
              statusFilter === f.k
                ? 'bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
                : 'bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 text-[#5C6A7D] dark:text-white/70'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredRequests.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center space-y-2">
            <Wrench className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem pedidos registados.</p>
            <p className="text-xs text-[#5C6A7D] dark:text-white/60">
              Utilize o botão acima para reportar qualquer necessidade da sua unidade ou espaço comum.
            </p>
          </div>
        ) : (
          filteredRequests.map((req) => (
            <div
              key={req.id}
              className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-mono text-[#5C6A7D] dark:text-white/55">
                    {req.code} · {RESIDENT_REQUEST_TYPE_LABELS[req.type]} · {req.unitLabel}
                  </p>
                  <h2 className="text-base font-semibold">{req.subject}</h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C5A46D] shrink-0">
                  {req.status === 'resolved' || req.status === 'closed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  {RESIDENT_REQUEST_STATUS_LABELS[req.status]}
                </span>
              </div>
              <p className="text-sm text-[#26364B] dark:text-white/80 whitespace-pre-line leading-relaxed">
                {req.description}
              </p>
              {req.responseNote && (
                <div className="p-3.5 rounded-xl bg-[#F4F5F7] dark:bg-[#1A283D] space-y-1">
                  <p className="text-[11px] font-semibold text-[#C5A46D]">Resposta da administração</p>
                  <p className="text-xs text-[#26364B] dark:text-white/85">{req.responseNote}</p>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
