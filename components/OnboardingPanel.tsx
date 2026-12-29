import { Building2, Layers, MailCheck } from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  acceptPendingInvitationForUser,
  createCompany,
  seedInitialPortfolio,
} from '../services/domoraService';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import type { DeploymentMode, SubscriptionPlan, UserProfile } from '../types/domora';
import { ANGOLA_PROVINCES, PLAN_DESCRIPTIONS, PLAN_LABELS } from '../utils/constants';
import { FeedbackBanner } from './ui/FeedbackBanner';

interface OnboardingPanelProps {
  profile: UserProfile;
  onComplete: () => Promise<void>;
}

export function OnboardingPanel({ profile, onComplete }: OnboardingPanelProps) {
  const { firebaseUser, resendVerificationEmail, refreshProfile } = useAuth();
  const [name, setName] = useState('');
  const [nif, setNif] = useState('');
  const [phone, setPhone] = useState('');
  const [province, setProvince] = useState('Luanda');
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>('cloud');
  const [plan, setPlan] = useState<SubscriptionPlan>('business');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleCheckInvite = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await refreshProfile();
      const linked = await acceptPendingInvitationForUser(profile);
      if (linked) {
        setInfo('Convite confirmado! A abrir o seu portal...');
        await onComplete();
      } else if (firebaseUser && !firebaseUser.emailVerified) {
        setError('Confirme primeiro o link enviado para o seu e-mail para ativar o convite.');
      } else {
        setInfo('Ainda não existe um convite pendente para este e-mail. Confirme com a administração do condomínio.');
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const ok = await resendVerificationEmail();
      if (ok) {
        setInfo(`Link de verificação reenviado para ${profile.email}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createCompany(
        profile,
        {
          name,
          nif,
          email: profile.email,
          phone,
          country: 'Angola',
          province,
          deploymentMode,
          plan,
          status: 'active',
        },
        true,
      );
      await onComplete();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      await seedInitialPortfolio(profile);
      await onComplete();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-8 space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium tracking-[0.14em] text-[#C5A46D]">
          Configuração Inicial
        </p>
        <h1 className="text-2xl lg:text-3xl font-semibold text-[#111C2C] tracking-tight">
          Configure a sua empresa na DOMORA
        </h1>
        <p className="text-sm text-[#5C6A7D] leading-relaxed">
          Para garantir isolamento multi-tenant, associe uma empresa administradora ou condomínio independente à sua conta antes de adicionar património.
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {info && <FeedbackBanner type="success" message={info} onDismiss={() => setInfo(null)} />}

      <div className="bg-white border border-[#C5A46D]/60 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-md bg-[#F6F1E7] text-[#8C6D2E] flex items-center justify-center shrink-0">
            <MailCheck className="w-4 h-4" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[#111C2C]">
              Foi convidado como morador, proprietário ou inquilino?
            </h2>
            <p className="text-xs text-[#5C6A7D] leading-relaxed">
              {firebaseUser && !firebaseUser.emailVerified
                ? `Verifique o seu e-mail (${profile.email}) para ativar automaticamente o convite do condomínio.`
                : `Verificamos convites pendentes para ${profile.email} assim que o acesso é validado.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {firebaseUser && !firebaseUser.emailVerified && (
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] whitespace-nowrap disabled:opacity-60"
            >
              Reenviar e-mail
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCheckInvite()}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] whitespace-nowrap disabled:opacity-60"
          >
            {busy ? 'A verificar...' : 'Verificar convite'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateCompany}
          className="lg:col-span-8 bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#E2E6EC]">
            <Building2 className="w-4 h-4 text-[#C5A46D]" />
            <h2 className="text-base font-semibold text-[#111C2C]">
              Registar empresa ou condomínio próprio
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="onb-name" className="block text-sm font-medium text-[#26364B]">
                Nome da empresa
              </label>
              <input
                id="onb-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Baía Gestão de Condomínios"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="onb-nif" className="block text-sm font-medium text-[#26364B]">
                NIF (opcional)
              </label>
              <input
                id="onb-nif"
                type="text"
                value={nif}
                onChange={(e) => setNif(e.target.value)}
                placeholder="5417000000"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="onb-phone" className="block text-sm font-medium text-[#26364B]">
                Telefone
              </label>
              <input
                id="onb-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+244 923 000 000"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="onb-province" className="block text-sm font-medium text-[#26364B]">
                Província
              </label>
              <select
                id="onb-province"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {ANGOLA_PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="onb-mode" className="block text-sm font-medium text-[#26364B]">
                Modalidade
              </label>
              <select
                id="onb-mode"
                value={deploymentMode}
                onChange={(e) => setDeploymentMode(e.target.value as DeploymentMode)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                <option value="cloud">DOMORA Cloud (SaaS)</option>
                <option value="private">DOMORA Private (Dedicado)</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="onb-plan" className="block text-sm font-medium text-[#26364B]">
                Plano inicial
              </label>
              <select
                id="onb-plan"
                value={plan}
                onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {(Object.keys(PLAN_LABELS) as SubscriptionPlan[]).map((k) => (
                  <option key={k} value={k}>
                    {PLAN_LABELS[k]} — {PLAN_DESCRIPTIONS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors disabled:opacity-60"
          >
            {busy ? 'A configurar...' : 'Criar empresa e abrir dashboard'}
          </button>
        </form>

        <div className="lg:col-span-4 bg-[#111C2C] text-white border border-[#26364B] rounded-lg p-6 space-y-4">
          <div className="w-9 h-9 rounded-md bg-white/10 text-[#C5A46D] flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold">Inicialização assistida</h3>
          <p className="text-sm text-white/75 leading-relaxed">
            Prefere explorar a estrutura completa com registos reais na base de dados? Crie instantaneamente uma administradora em Luanda com 2 condomínios, 1 edifício, 3 fracções e 2 vivendas.
          </p>
          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={busy}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#C5A46D] text-[#111C2C] rounded-md hover:bg-[#b39259] transition-colors disabled:opacity-60"
          >
            {busy ? 'A inicializar...' : 'Criar carteira de exemplo'}
          </button>
        </div>
      </div>
    </div>
  );
}
