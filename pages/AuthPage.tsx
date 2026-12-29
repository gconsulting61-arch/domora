import { ArrowLeft, Mail } from 'lucide-react';
import React, { useState } from 'react';
import { DomoraLogo } from '../components/DomoraLogo';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import { useAuth } from '../contexts/AuthContext';
import { BRAND_IMAGES } from '../utils/constants';

type AuthMode = 'login' | 'register' | 'reset';

interface AuthPageProps {
  initialMode?: AuthMode;
  onBack: () => void;
}

export function AuthPage({ initialMode = 'login', onBack }: AuthPageProps) {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, requestPasswordReset, authError, clearAuthError } =
    useAuth();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setNotice(null);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    clearAuthError();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else if (mode === 'register') {
        await registerWithEmail(name, email, password);
      } else {
        const ok = await requestPasswordReset(email);
        if (ok) {
          setNotice(
            'Se o e-mail estiver registado, enviaremos instruções para recuperação da palavra-passe.',
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setNotice(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#FFFFFF]">
      {/* Left Architectural Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative bg-[#111C2C] text-white flex-col justify-between p-12 overflow-hidden">
        <div className="absolute inset-0">
          <ImageWithFallback
            src={BRAND_IMAGES.hero}
            alt="Arquitetura residencial contemporânea em Luanda"
            className="w-full h-full object-cover opacity-50"
            fallbackLabel="DOMORA"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111C2C] via-[#111C2C]/65 to-[#111C2C]/45" />
        </div>

        <div className="relative">
          <DomoraLogo variant="light" />
        </div>

        <div className="relative space-y-4 max-w-md">
          <p className="text-xs font-medium tracking-[0.16em] text-[#C5A46D]">
            Consola de Governação Imobiliária
          </p>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">
            A inteligência por trás de cada espaço.
          </h2>
          <p className="text-sm text-white/75 leading-relaxed">
            Acesso protegido com isolamento multi-tenant, gestão hierárquica de condomínios, edifícios, fracções, vivendas e controlo de permissões.
          </p>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#5C6A7D] hover:text-[#111C2C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar ao início
          </button>
          <div className="lg:hidden">
            <DomoraLogo />
          </div>
        </div>

        <div className="w-full max-w-md mx-auto py-10 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
              {mode === 'login' && 'Iniciar sessão na DOMORA'}
              {mode === 'register' && 'Criar conta institucional'}
              {mode === 'reset' && 'Recuperar palavra-passe'}
            </h1>
            <p className="text-sm text-[#5C6A7D]">
              {mode === 'login' && 'Aceda à sua empresa administradora ou painel de gestão.'}
              {mode === 'register' && 'Registe o seu acesso para configurar a sua empresa.'}
              {mode === 'reset' && 'Indique o e-mail associado à sua conta para receber o link de reposição.'}
            </p>
          </div>

          {authError && <FeedbackBanner type="error" message={authError} onDismiss={clearAuthError} />}
          {notice && <FeedbackBanner type="success" message={notice} onDismiss={() => setNotice(null)} />}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#FFFFFF" d="M21.35 11.1H12v3.2h5.35c-.25 1.4-1.6 4.1-5.35 4.1-3.22 0-5.85-2.66-5.85-5.95s2.63-5.95 5.85-5.95c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.69 3.96 14.55 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.8 0-.59-.06-1.04-.15-1.1z" />
                </svg>
                Continuar com Google
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E2E6EC]" />
                <span className="shrink-0 mx-3 text-xs text-[#5C6A7D]">ou por e-mail</span>
                <div className="flex-grow border-t border-[#E2E6EC]" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-sm font-medium text-[#26364B]">
                  Nome completo
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Ana Paula Ferreira"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-sm font-medium text-[#26364B]">
                E-mail corporativo
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@empresa.ao"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              />
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="block text-sm font-medium text-[#26364B]">
                    Palavra-passe
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs text-[#26364B] hover:text-[#111C2C] underline underline-offset-2"
                    >
                      Recuperar acesso
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium border border-[#111C2C] text-[#111C2C] rounded-md hover:bg-[#F4F5F7] transition-colors disabled:opacity-60"
            >
              {mode === 'reset' && <Mail className="w-4 h-4" />}
              {submitting
                ? 'A validar...'
                : mode === 'login'
                  ? 'Entrar com e-mail'
                  : mode === 'register'
                    ? 'Criar conta'
                    : 'Enviar link de recuperação'}
            </button>
          </form>

          <div className="pt-2 text-sm text-[#5C6A7D] text-center">
            {mode === 'login' && (
              <>
                Ainda não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="text-[#111C2C] font-medium hover:underline underline-offset-2"
                >
                  Registar agora
                </button>
              </>
            )}
            {mode !== 'login' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-[#111C2C] font-medium hover:underline underline-offset-2"
              >
                Voltar ao início de sessão
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-[#5C6A7D] text-center">
          DOMORA — Intelligent Property Management
        </p>
      </div>
    </div>
  );
}
