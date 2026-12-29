import { CalendarDays, Clock, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import { createConcurrentSafeReservation } from '../services/portalService';
import type { CommonArea, Reservation, UserProfile } from '../types/domora';
import type { UnitMembership } from '../types/portal';
import { RESERVATION_STATUS_LABELS } from '../utils/constants';
import { formatKz, getNextDays } from './portalUtils';

interface ResidentBookingsPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  commonAreas: CommonArea[];
  reservations: Reservation[];
  onRefresh: () => void;
}

const SLOTS = [
  { label: '09:00 – 12:00', start: '09:00', end: '12:00' },
  { label: '12:00 – 15:00', start: '12:00', end: '15:00' },
  { label: '15:00 – 18:00', start: '15:00', end: '18:00' },
  { label: '18:00 – 22:00', start: '18:00', end: '22:00' },
];

export function ResidentBookingsPage({
  profile,
  condominiumId,
  activeMembership,
  commonAreas,
  reservations,
  onRefresh,
}: ResidentBookingsPageProps) {
  const canReserve = activeMembership ? activeMembership.permissions.canReserve : true;
  const availableAreas = useMemo(
    () => commonAreas.filter((a) => a.status === 'available'),
    [commonAreas],
  );
  const days = useMemo(() => getNextDays(7), []);

  const [mode, setMode] = useState<'new' | 'mine'>('new');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [selectedDate, setSelectedDate] = useState(days[0].iso);
  const [selectedSlot, setSelectedSlot] = useState(SLOTS[1]);
  const [guestsCount, setGuestsCount] = useState('10');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const area = availableAreas.find((a) => a.id === selectedAreaId) || availableAreas[0] || null;
  const feeEstimate = area ? area.hourlyRate * 3 : 0;

  const handleReserve = async () => {
    if (!area || !condominiumId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await createConcurrentSafeReservation(profile, {
        companyId: profile.companyId,
        condominiumId,
        areaId: area.id,
        areaName: area.name,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        residentName: profile.displayName || profile.email,
        reservationDate: selectedDate,
        startTime: selectedSlot.start,
        endTime: selectedSlot.end,
        guestsCount: Math.min(area.capacity, Math.max(1, Number(guestsCount) || 1)),
        feeAmount: feeEstimate,
        currency: area.currency,
        notes,
      });
      setNotes('');
      setFeedback({ type: 'success', message: 'Reserva solicitada com sucesso. Aguarda confirmação da administração.' });
      onRefresh();
      setMode('mine');
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Reservas de espaços</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Reserve salão de festas, churrasqueira, ginásio ou sala de reuniões.
        </p>
      </div>

      {/* Segmented Toggle inspired by image_c2dc02bf.png */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 max-w-sm">
        <button
          type="button"
          onClick={() => setMode('new')}
          className={`py-2.5 text-xs font-semibold rounded-xl transition-colors ${
            mode === 'new'
              ? 'bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
              : 'text-[#5C6A7D] dark:text-white/65'
          }`}
        >
          Nova reserva
        </button>
        <button
          type="button"
          onClick={() => setMode('mine')}
          className={`py-2.5 text-xs font-semibold rounded-xl transition-colors ${
            mode === 'mine'
              ? 'bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
              : 'text-[#5C6A7D] dark:text-white/65'
          }`}
        >
          Minhas reservas ({reservations.length})
        </button>
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

      {mode === 'new' ? (
        !canReserve ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-6 text-sm text-[#5C6A7D]">
            O seu perfil não possui permissão para reservar espaços comuns.
          </div>
        ) : availableAreas.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center space-y-2">
            <CalendarDays className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem espaços comuns configurados.</p>
            <p className="text-xs text-[#5C6A7D] dark:text-white/60">
              A administração ainda não disponibilizou espaços para reserva neste condomínio.
            </p>
          </div>
        ) : (
          <div className="rounded-3xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 sm:p-6 space-y-5">
            {/* Area Selection */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5C6A7D] dark:text-white/65">Espaço</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {availableAreas.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAreaId(a.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-colors ${
                      area?.id === a.id
                        ? 'border-[#C5A46D] bg-[#F6F1E7]/50 dark:bg-[#C5A46D]/15'
                        : 'border-[#E2E6EC] dark:border-white/10 bg-[#F4F5F7]/50 dark:bg-[#1A283D]/50'
                    }`}
                  >
                    <p className="text-sm font-semibold">{a.name}</p>
                    <p className="text-xs text-[#5C6A7D] dark:text-white/60 flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" /> {a.capacity}</span>
                      <span>·</span>
                      <span className="font-mono">{formatKz(a.hourlyRate, a.currency)}/h</span>
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Weekly Date Strip */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5C6A7D] dark:text-white/65">Data</p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {days.map((d) => (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setSelectedDate(d.iso)}
                    className={`min-w-[60px] py-2.5 px-2 rounded-2xl text-center border transition-colors shrink-0 ${
                      selectedDate === d.iso
                        ? 'bg-[#111C2C] text-white border-[#111C2C] dark:bg-[#C5A46D] dark:text-[#111C2C] dark:border-[#C5A46D]'
                        : 'bg-[#F4F5F7] dark:bg-[#1A283D] border-transparent text-[#26364B] dark:text-white/80'
                    }`}
                  >
                    <p className="text-[10px] uppercase opacity-75">{d.dayShort}</p>
                    <p className="text-base font-bold font-mono tabular-nums">{d.dayNum}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Time Slots */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5C6A7D] dark:text-white/65">Período horário</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SLOTS.map((slot) => (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold font-mono border transition-colors ${
                      selectedSlot.label === slot.label
                        ? 'bg-[#111C2C] text-white border-[#111C2C] dark:bg-[#C5A46D] dark:text-[#111C2C] dark:border-[#C5A46D]'
                        : 'bg-[#F4F5F7] dark:bg-[#1A283D] border-transparent'
                    }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">N.º previsto de convidados</label>
                <input
                  type="number"
                  min="1"
                  max={area?.capacity || 100}
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Notas (opcional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Aniversário familiar"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>
            </div>

            {area?.rulesNote && (
              <div className="p-3.5 rounded-xl bg-[#F4F5F7] dark:bg-[#1A283D] text-xs text-[#5C6A7D] dark:text-white/75">
                <strong className="text-[#111C2C] dark:text-white">Regras do espaço: </strong>
                {area.rulesNote}
              </div>
            )}

            <div className="pt-3 border-t border-[#E2E6EC] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60">Taxa estimada</p>
                <p className="text-lg font-bold font-mono tabular-nums">
                  {area ? formatKz(feeEstimate, area.currency) : '—'}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleReserve()}
                className="px-6 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
              >
                {submitting ? 'A reservar...' : 'Solicitar reserva'}
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {reservations.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-10 text-center text-sm text-[#5C6A7D] dark:text-white/60">
              Ainda não efetuou reservas.
            </div>
          ) : (
            reservations.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">{r.areaName}</p>
                  <p className="text-xs text-[#5C6A7D] dark:text-white/60 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {r.reservationDate} · {r.startTime}–{r.endTime} · {r.unitLabel}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#C5A46D]">
                  {RESERVATION_STATUS_LABELS[r.status]}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
