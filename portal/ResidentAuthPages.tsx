import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DomoraLogo } from '../components/DomoraLogo';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { useAuth } from '../contexts/AuthContext';

export function ResidentLoginPage() {
  const { loginWithEmail, loginWithGoogle, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await loginWithEmail(email, password);
    setSubmitting(false);
    if (ok) navigate('/morador/dashboard', { replace: true });
  };

  const handleGoogle = async () => {
    setSubmitting(true);
    const ok = await loginWithGoogle();
    setSubmitting(false);
    if (ok) navigate('/morador/dashboard', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#111C2C] text-white flex flex-col justify-between p-5 sm:p-8">
      <div className="flex items-center justify-between max-w-md w-full mx-auto">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white">
          <ArrowLeft className="w-3.5 h-3.5" />
          Início
        </Link>
        <PWAInstallButton compact />
      </div>

      <div className="max-w-md w-full mx-auto my-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="flex justify-center mb-3">
            <DomoraLogo variant="light" />
          </div>
          <p className="text-xs font-medium tracking-wide text-[#C5A46D]">
            Portal do Morador
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            Bem-vindo a casa
          </h1>
          <p className="text-sm text-white/70">
            Consulte quotas, submeta comprovativos, emita convites QR e acompanhe o seu condomínio.
          </p>
        </div>

        <div className="bg-white text-[#111C2C] rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
          {authError && (
            <FeedbackBanner type="error" message={authError} onDismiss={clearAuthError} />
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#26364B]">E-mail</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="morador@exemplo.ao"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-[#26364B]">Palavra-passe</label>
                <Link
                  to="/morador/recuperar-password"
                  className="text-xs text-[#26364B] hover:text-[#111C2C] underline underline-offset-2"
                >
                  Esqueceu?
                </Link>
              </div>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white hover:bg-[#26364B] transition-colors disabled:opacity-60"
            >
              {submitting ? 'A entrar...' : 'Entrar no portal'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <span className="h-px bg-[#E2E6EC] flex-1" />
            <span className="px-3 text-xs text-[#5C6A7D]">ou</span>
            <span className="h-px bg-[#E2E6EC] flex-1" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogle()}
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E2E6EC] text-[#111C2C] hover:bg-[#F4F5F7] transition-colors disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 text-[#C5A46D]" />
            Continuar com Google
          </button>

          <div className="pt-2 border-t border-[#E2E6EC] flex items-center justify-between text-xs text-[#5C6A7D]">
            <span>Recebeu um convite?</span>
            <Link
              to="/morador/ativar-conta"
              className="font-semibold text-[#111C2C] hover:underline underline-offset-2"
            >
              Ativar conta
            </Link>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-white/45">
        Acesso administrativo?{' '}
        <Link to="/" className="text-white/75 underline underline-offset-2 hover:text-white">
          Ir para a consola DOMORA
        </Link>
      </p>
    </div>
  );
}

export function ResidentActivatePage() {
  const { registerWithEmail, authError, clearAuthError } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (password.length < 6) {
      setLocalError('A palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setLocalError('As palavras-passe não coincidem.');
      return;
    }
    setSubmitting(true);
    const ok = await registerWithEmail(name, email, password);
    setSubmitting(false);
    if (ok) {
      setDone(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#111C2C] text-white flex flex-col justify-center p-5 sm:p-8">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <DomoraLogo variant="light" />
          </div>
          <h1 className="text-2xl font-semibold">Ativar conta de morador</h1>
          <p className="text-sm text-white/70">
            Utilize o mesmo e-mail convidado pela administração para vincular automaticamente a sua unidade.
          </p>
        </div>

        <div className="bg-white text-[#111C2C] rounded-2xl p-6 sm:p-7 shadow-2xl space-y-4">
          {done ? (
            <div className="text-center space-y-4 py-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold">Conta criada com sucesso</h2>
                <p className="text-sm text-[#5C6A7D]">
                  Enviámos um e-mail de verificação para <strong>{email}</strong>. Após confirmar o e-mail, o sistema associará automaticamente a sua fracção ou vivenda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/morador/dashboard', { replace: true })}
                className="w-full px-4 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white hover:bg-[#26364B]"
              >
                Abrir o portal
              </button>
            </div>
          ) : (
            <form onSubmit={handleActivate} className="space-y-4">
              {(localError || authError) && (
                <FeedbackBanner
                  type="error"
                  message={localError || authError || ''}
                  onDismiss={() => {
                    setLocalError(null);
                    clearAuthError();
                  }}
                />
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#26364B]">Nome completo</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Ana Paula Mendes"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#26364B]">E-mail convidado</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="morador@exemplo.ao"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#26364B]">Palavra-passe</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#26364B]">Confirmar palavra-passe</label>
                <input
                  type="password"
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repita a palavra-passe"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white hover:bg-[#26364B] disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? 'A ativar...' : 'Ativar a minha conta'}
              </button>

              <p className="text-center text-xs text-[#5C6A7D] pt-1">
                Já tem conta?{' '}
                <Link to="/morador/login" className="font-semibold text-[#111C2C] hover:underline">
                  Entrar
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function ResidentResetPasswordPage() {
  const { requestPasswordReset, authError, clearAuthError } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await requestPasswordReset(email);
    setSubmitting(false);
    if (ok) setSent(true);
  };

  return (
    <div className="min-h-screen bg-[#111C2C] text-white flex flex-col justify-center p-5 sm:p-8">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <DomoraLogo variant="light" />
          </div>
          <h1 className="text-2xl font-semibold">Recuperar palavra-passe</h1>
          <p className="text-sm text-white/70">
            Introduza o seu e-mail para receber uma ligação segura de redefinição.
          </p>
        </div>

        <div className="bg-white text-[#111C2C] rounded-2xl p-6 sm:p-7 shadow-2xl space-y-4">
          {sent ? (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-[#F6F1E7] text-[#111C2C] flex items-center justify-center mx-auto">
                <Mail className="w-6 h-6 text-[#C5A46D]" />
              </div>
              <p className="text-sm text-[#5C6A7D]">
                Enviámos instruções de recuperação para <strong>{email}</strong>. Verifique também a caixa de spam.
              </p>
              <Link
                to="/morador/login"
                className="block w-full px-4 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white text-center hover:bg-[#26364B]"
              >
                Voltar ao login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {authError && (
                <FeedbackBanner type="error" message={authError} onDismiss={clearAuthError} />
              )}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#26364B]">E-mail registado</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="morador@exemplo.ao"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] bg-[#F4F5F7] focus:bg-white focus:outline-none focus:border-[#C5A46D]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white hover:bg-[#26364B] disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {submitting ? 'A enviar...' : 'Enviar ligação'}
              </button>
              <p className="text-center text-xs text-[#5C6A7D]">
                <Link to="/morador/login" className="font-semibold text-[#111C2C] hover:underline">
                  Voltar ao login
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
