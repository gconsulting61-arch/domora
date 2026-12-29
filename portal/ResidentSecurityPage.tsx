import { Car, Package, Plus, QrCode, ShieldCheck, X, XCircle } from 'lucide-react';
import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { createVehicle } from '../services/domoraService';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import { createVisitorPass, revokeVisitorPass } from '../services/portalService';
import type { UserProfile, Vehicle } from '../types/domora';
import type { Delivery, UnitMembership, VisitorPass, VisitorPassUsage } from '../types/portal';
import { DELIVERY_STATUS_LABELS, VISITOR_PASS_STATUS_LABELS } from './portalUtils';

interface ResidentVisitorsPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  visitorPasses: VisitorPass[];
  onRefresh: () => void;
}

export function ResidentVisitorsPage({
  profile,
  condominiumId,
  activeMembership,
  visitorPasses,
  onRefresh,
}: ResidentVisitorsPageProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isNew = pathname.endsWith('/novo');
  const canInvite = activeMembership ? activeMembership.permissions.canInviteVisitors : true;

  const [visitorName, setVisitorName] = useState('');
  const [documentHint, setDocumentHint] = useState('');
  const [purpose, setPurpose] = useState('Visita familiar');
  const [validDate, setValidDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(() => new Date().toISOString().slice(0, 10));
  const [usageType, setUsageType] = useState<VisitorPassUsage>('single');
  const [maxUses, setMaxUses] = useState('5');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [qrModal, setQrModal] = useState<{ pass: VisitorPass; dataUrl: string } | null>(null);

  const openQrModal = async (pass: VisitorPass) => {
    try {
      const dataUrl = await QRCode.toDataURL(pass.token, {
        width: 260,
        margin: 2,
        color: { dark: '#111C2C', light: '#FFFFFF' },
      });
      setQrModal({ pass, dataUrl });
    } catch {
      setFeedback({ type: 'error', message: 'Não foi possível gerar a imagem QR Code.' });
    }
  };

  useEffect(() => {
    // Cleanup handled on modal close
  }, [qrModal]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condominiumId || !visitorName.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await createVisitorPass(profile, {
        companyId: profile.companyId,
        condominiumId,
        unitId: activeMembership?.unitId,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        visitorName,
        documentHint,
        purpose,
        validDate,
        validUntil: validUntil < validDate ? validDate : validUntil,
        usageType,
        maxUses: Number(maxUses) || 5,
      });
      setVisitorName('');
      setDocumentHint('');
      onRefresh();
      navigate('/morador/visitantes');
      const dataUrl = await QRCode.toDataURL(res.token, {
        width: 260,
        margin: 2,
        color: { dark: '#111C2C', light: '#FFFFFF' },
      });
      setQrModal({
        pass: {
          id: res.id,
          companyId: profile.companyId,
          condominiumId,
          unitLabel: activeMembership?.unitLabel || 'Unidade',
          residentUid: profile.uid,
          residentName: profile.displayName,
          visitorName,
          purpose,
          validDate,
          validUntil: validUntil < validDate ? validDate : validUntil,
          usageType,
          maxUses: usageType === 'single' ? 1 : Number(maxUses) || 5,
          usedCount: 0,
          token: res.token,
          status: 'active',
        },
        dataUrl,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (isNew) {
    return (
      <div className="space-y-5 max-w-xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Novo convite QR</h1>
            <p className="text-sm text-[#5C6A7D] dark:text-white/65">
              O código QR contém apenas um token seguro sem expor dados pessoais.
            </p>
          </div>
          <Link to="/morador/visitantes" className="text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:underline">
            Cancelar
          </Link>
        </div>

        {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

        {!canInvite ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-6 text-sm text-[#5C6A7D]">
            O seu perfil nesta unidade não possui permissão para autorizar visitantes.
          </div>
        ) : (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1">
              <label className="text-xs font-medium">Nome do visitante</label>
              <input
                type="text"
                required
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Ex: Carlos Alberto"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium">Finalidade</label>
                <input
                  type="text"
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Visita familiar, serviço..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Referência BI/Doc (opcional)</label>
                <input
                  type="text"
                  value={documentHint}
                  onChange={(e) => setDocumentHint(e.target.value)}
                  placeholder="Últimos 4 dígitos"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Válido de</label>
                <input
                  type="date"
                  required
                  value={validDate}
                  onChange={(e) => setValidDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Válido até</label>
                <input
                  type="date"
                  required
                  min={validDate}
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium">Tipo de utilização</label>
                <select
                  value={usageType}
                  onChange={(e) => setUsageType(e.target.value as VisitorPassUsage)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                >
                  <option value="single">Utilização única</option>
                  <option value="multiple">Múltiplas entradas</option>
                </select>
              </div>
              {usageType === 'multiple' && (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Limite de entradas</label>
                  <input
                    type="number"
                    min="2"
                    max="50"
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] font-mono"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
            >
              <QrCode className="w-4 h-4" />
              {submitting ? 'A gerar passe...' : 'Gerar autorização QR'}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Visitantes e QR Code</h1>
          <p className="text-sm text-[#5C6A7D] dark:text-white/65">
            Emita acessos rápidos validados diretamente na portaria.
          </p>
        </div>
        {canInvite && (
          <Link
            to="/morador/visitantes/novo"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo passe
          </Link>
        )}
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

      <div className="space-y-3">
        {visitorPasses.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center space-y-2">
            <QrCode className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem autorizações de visita.</p>
            <p className="text-xs text-[#5C6A7D] dark:text-white/60">
              Crie um convite com QR Code para agilizar a entrada dos seus convidados.
            </p>
          </div>
        ) : (
          visitorPasses.map((pass) => (
            <div
              key={pass.id}
              className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold">{pass.visitorName}</p>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                  {pass.purpose} · {pass.validDate} até {pass.validUntil} · {pass.usedCount}/{pass.maxUses} uso(s)
                </p>
                <p className="text-xs font-mono text-[#C5A46D]">
                  {VISITOR_PASS_STATUS_LABELS[pass.status]} · {pass.token}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pass.status === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void openQrModal(pass)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Ver QR
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await revokeVisitorPass(profile, pass);
                        setFeedback({ type: 'success', message: 'Autorização cancelada.' });
                        onRefresh();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-xl border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Revogar
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/75 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white text-[#111C2C] rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C5A46D]">
                <ShieldCheck className="w-4 h-4" />
                Passe de Portaria
              </span>
              <button type="button" onClick={() => setQrModal(null)} className="p-1.5 rounded-full bg-[#F4F5F7]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={qrModal.dataUrl} alt="Código QR de acesso" className="w-56 h-56 mx-auto rounded-xl border border-[#E2E6EC]" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">{qrModal.pass.visitorName}</p>
              <p className="text-xs text-[#5C6A7D]">{qrModal.pass.unitLabel} · Válido até {qrModal.pass.validUntil}</p>
              <p className="text-xs font-mono font-semibold text-[#111C2C] bg-[#F4F5F7] rounded-lg py-1.5 px-3 inline-block mt-1">
                {qrModal.pass.token}
              </p>
            </div>
            <a
              href={qrModal.dataUrl}
              download={`passe-${qrModal.pass.token}.png`}
              className="block w-full py-2.5 text-sm font-semibold rounded-xl bg-[#111C2C] text-white"
            >
              Guardar imagem QR
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function ResidentDeliveriesPage({ deliveries }: { deliveries: Delivery[] }) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Encomendas</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Correspondências e entregas recebidas na portaria para a sua unidade.
        </p>
      </div>

      <div className="space-y-3">
        {deliveries.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center space-y-2">
            <Package className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem encomendas registadas.</p>
          </div>
        ) : (
          deliveries.map((d) => (
            <div
              key={d.id}
              className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">{d.description}</p>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                  {d.carrier} · {d.unitLabel}
                  {d.trackingCode ? ` · Tracking: ${d.trackingCode}` : ''}
                </p>
              </div>
              <span className={`text-xs font-semibold shrink-0 ${d.status === 'pending_pickup' ? 'text-[#C5A46D]' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {DELIVERY_STATUS_LABELS[d.status]}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

interface ResidentVehiclesPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  vehicles: Vehicle[];
  onRefresh: () => void;
}

export function ResidentVehiclesPage({
  profile,
  condominiumId,
  activeMembership,
  vehicles,
  onRefresh,
}: ResidentVehiclesPageProps) {
  const [plate, setPlate] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [color, setColor] = useState('');
  const [parkingSpot, setParkingSpot] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condominiumId || !plate.trim() || !brandModel.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await createVehicle(profile, {
        companyId: profile.companyId,
        condominiumId,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        ownerName: profile.displayName,
        plateNumber: plate.toUpperCase(),
        brandModel,
        color,
        parkingSpot,
      });
      setPlate('');
      setBrandModel('');
      setColor('');
      setParkingSpot('');
      setFeedback({ type: 'success', message: 'Veículo registado com sucesso.' });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Veículos</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Viaturas autorizadas para a sua fracção ou vivenda.
        </p>
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold">Registar viatura</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            placeholder="Matrícula (ex: LD-45-22-AB)"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] font-mono uppercase"
          />
          <input
            type="text"
            required
            value={brandModel}
            onChange={(e) => setBrandModel(e.target.value)}
            placeholder="Marca e modelo"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
          />
          <input
            type="text"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="Cor"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
          />
          <input
            type="text"
            value={parkingSpot}
            onChange={(e) => setParkingSpot(e.target.value)}
            placeholder="Lugar de garagem"
            className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
        >
          {saving ? 'A guardar...' : 'Adicionar veículo'}
        </button>
      </form>

      <div className="space-y-3">
        {vehicles.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-8 text-center space-y-2">
            <Car className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm text-[#5C6A7D] dark:text-white/60">Nenhum veículo registado para esta unidade.</p>
          </div>
        ) : (
          vehicles.map((v) => (
            <div
              key={v.id}
              className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold font-mono">{v.plateNumber}</p>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                  {v.brandModel}{v.color ? ` · ${v.color}` : ''}{v.parkingSpot ? ` · Lugar ${v.parkingSpot}` : ''}
                </p>
              </div>
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                {v.status === 'active' ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
