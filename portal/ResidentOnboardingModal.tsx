import { ArrowRight, CheckCircle2, Home, PhoneCall, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { saveUserPreferences } from '../services/portalService';
import type { UserProfile } from '../types/domora';
import type { UnitMembership } from '../types/portal';

interface ResidentOnboardingModalProps {
  profile: UserProfile;
  condominiumName: string;
  activeMembership: UnitMembership | null;
  onDone: () => void;
}

export function ResidentOnboardingModal({
  profile,
  condominiumName,
  activeMembership,
  onDone,
}: ResidentOnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const handleFinish = async () => {
    setSaving(true);
    try {
      await saveUserPreferences(profile.uid, {
        onboardingCompleted: true,
        emergencyContactName: emergencyName.trim(),
        emergencyContactPhone: emergencyPhone.trim(),
      });
    } catch {
      // Allow resident to enter dashboard even if preference write is delayed
    } finally {
      setSaving(false);
      onDone();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/75 backdrop-blur-sm">
      <div className="w-full max-w-md bg-white dark:bg-[#111C2C] text-[#111C2C] dark:text-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-[#E2E6EC] dark:border-white/10 space-y-6">
        <div className="flex items-center gap-1.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full flex-1 transition-colors ${
                i <= step ? 'bg-[#C5A46D]' : 'bg-[#E2E6EC] dark:bg-white/15'
              }`}
            />
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-4 text-center py-2">
            <div className="w-14 h-14 rounded-2xl bg-[#F6F1E7] dark:bg-[#C5A46D]/20 text-[#111C2C] dark:text-[#C5A46D] flex items-center justify-center mx-auto">
              <Home className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold">Bem-vindo ao Portal DOMORA</h2>
              <p className="text-sm text-[#5C6A7D] dark:text-white/70">
                Olá, {profile.displayName}. A sua conta está pronta para acompanhar o{' '}
                <strong>{condominiumName || 'seu condomínio'}</strong>
                {activeMembership ? ` (${activeMembership.unitLabel})` : ''}.
              </p>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F4F5F7] dark:bg-white/10 flex items-center justify-center">
              <PhoneCall className="w-6 h-6 text-[#C5A46D]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Contacto de emergência</h2>
              <p className="text-xs text-[#5C6A7D] dark:text-white/65">
                Opcional. Usado apenas pela portaria ou administração em situações urgentes.
              </p>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Nome do contacto"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
              />
              <input
                type="tel"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="+244 9XX XXX XXX"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-1">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">Tudo pronto</h2>
              <p className="text-xs text-[#5C6A7D] dark:text-white/70">
                A partir daqui pode:
              </p>
            </div>
            <ul className="space-y-2 text-sm text-[#26364B] dark:text-white/85">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C5A46D] shrink-0" />
                Consultar quotas e submeter comprovativos
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C5A46D] shrink-0" />
                Gerar convites com QR Code para visitantes
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C5A46D] shrink-0" />
                Participar na comunidade e reservar espaços
              </li>
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15"
            >
              Voltar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleFinish()}
              className="text-xs text-[#5C6A7D] dark:text-white/60 hover:underline"
            >
              Saltar
            </button>
          )}

          {step < 2 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
            >
              Seguinte
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
            >
              {saving ? 'A guardar...' : 'Começar'}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
