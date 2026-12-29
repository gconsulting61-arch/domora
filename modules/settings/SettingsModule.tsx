import React, { useState } from 'react';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../contexts/AuthContext';
import { updateUserProfile } from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type { UserProfile } from '../../types/domora';
import { USER_ROLE_LABELS } from '../../utils/constants';

interface SettingsModuleProps {
  profile: UserProfile;
  onRefresh: () => Promise<void>;
}

export function SettingsModule({ profile, onRefresh }: SettingsModuleProps) {
  const { requestPasswordReset } = useAuth();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [phone, setPhone] = useState(profile.phone || '');
  const [jobTitle, setJobTitle] = useState(profile.jobTitle || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await updateUserProfile(
        profile,
        profile.uid,
        { displayName, phone, jobTitle },
        profile.companyId,
      );
      await onRefresh();
      setFeedback({ type: 'success', message: 'Perfil atualizado com sucesso.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const ok = await requestPasswordReset(profile.email);
      if (ok) {
        setFeedback({
          type: 'success',
          message: `Enviámos um pedido de alteração de palavra-passe para ${profile.email}.`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
          Perfil e Segurança
        </h1>
        <p className="text-sm text-[#5C6A7D]">
          Atualize os seus dados pessoais e credenciais de acesso à plataforma DOMORA.
        </p>
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4"
      >
        <div className="pb-3 border-b border-[#E2E6EC] space-y-0.5">
          <p className="text-sm font-medium text-[#111C2C]">{profile.email}</p>
          <p className="text-xs text-[#5C6A7D]">{USER_ROLE_LABELS[profile.role]}</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="st-name" className="block text-sm font-medium text-[#26364B]">
            Nome completo
          </label>
          <input
            id="st-name"
            type="text"
            required
            minLength={2}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="st-phone" className="block text-sm font-medium text-[#26364B]">
              Telefone
            </label>
            <input
              id="st-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+244 923 000 000"
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="st-job" className="block text-sm font-medium text-[#26364B]">
              Cargo / Função
            </label>
            <input
              id="st-job"
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E2E6EC]">
          <button
            type="button"
            onClick={handleReset}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
          >
            Enviar redefinição de palavra-passe
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
          >
            {busy ? 'A guardar...' : 'Guardar perfil'}
          </button>
        </div>
      </form>
    </div>
  );
}
