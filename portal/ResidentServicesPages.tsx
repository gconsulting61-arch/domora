import {
  Bell,
  CheckCheck,
  Download,
  FileText,
  HelpCircle,
  KeyRound,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { auth } from '../services/firebase';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import {
  createEnhancedInvitation,
  DEFAULT_PERMISSIONS_BY_ROLE,
  fetchConversationMessages,
  markAllNotificationsRead,
  markConversationRead,
  markNotificationRead,
  sendConversationMessage,
  startConversation,
} from '../services/portalService';
import type { UserProfile } from '../types/domora';
import type {
  ChatMessage,
  Conversation,
  NotificationPrefs,
  PortalDocument,
  PortalNotification,
  UnitMembership,
} from '../types/portal';
import { usePortalTheme } from './PortalThemeContext';
import {
  DOCUMENT_CATEGORY_LABELS,
  formatFileSize,
  formatRelativePt,
  getInitials,
  MEMBERSHIP_ROLE_LABELS,
} from './portalUtils';

export function ResidentDocumentsPage({
  documents,
  activeMembership,
}: {
  documents: PortalDocument[];
  activeMembership: UnitMembership | null;
}) {
  const isOwner = !activeMembership || activeMembership.role === 'owner';
  const visible = documents.filter((d) => {
    if (d.visibility === 'admin_only') return false;
    if (d.visibility === 'owners_only' && !isOwner) return false;
    if (d.visibility === 'unit_specific' && d.unitLabel && d.unitLabel !== activeMembership?.unitLabel) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Documentos</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Regulamento interno, actas de assembleia, comunicados e declarações.
        </p>
      </div>
      <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Ainda não existem documentos disponíveis.</p>
          </div>
        ) : (
          visible.map((docItem) => (
            <div key={docItem.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold truncate">{docItem.title}</p>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60 truncate">
                  {DOCUMENT_CATEGORY_LABELS[docItem.category]} · {formatFileSize(docItem.fileSize)}
                </p>
              </div>
              <a
                href={docItem.fileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E2E6EC] dark:border-white/15 hover:border-[#C5A46D] shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[#C5A46D]" />
                Abrir
              </a>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

interface ResidentMessagesPageProps {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
  conversations: Conversation[];
  onRefresh: () => void;
}

export function ResidentMessagesPage({
  profile,
  condominiumId,
  activeMembership,
  conversations,
  onRefresh,
}: ResidentMessagesPageProps) {
  const [selected, setSelected] = useState<Conversation | null>(conversations[0] || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState('');
  const [firstMessage, setFirstMessage] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    const load = async () => {
      const list = await fetchConversationMessages(selected.id);
      if (alive) setMessages(list);
      if (selected.unreadByResident > 0) {
        await markConversationRead(selected.id, 'resident');
        onRefresh();
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [selected, onRefresh]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condominiumId || !subject.trim() || !firstMessage.trim()) return;
    try {
      const convId = await startConversation(profile, {
        companyId: profile.companyId,
        condominiumId,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        subject,
        firstMessage,
      });
      setSubject('');
      setFirstMessage('');
      setCreating(false);
      onRefresh();
      setSelected({
        id: convId,
        companyId: profile.companyId,
        condominiumId,
        residentUid: profile.uid,
        residentName: profile.displayName,
        unitLabel: activeMembership?.unitLabel || 'Unidade',
        subject,
        lastMessage: firstMessage,
        lastSenderRole: 'resident',
        unreadByAdmin: 1,
        unreadByResident: 0,
        status: 'open',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !text.trim()) return;
    try {
      await sendConversationMessage(profile, selected.id, 'resident', text);
      setText('');
      setMessages(await fetchConversationMessages(selected.id));
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Mensagens</h1>
          <p className="text-sm text-[#5C6A7D] dark:text-white/65">
            Canal privado direto com a administração e portaria.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nova conversa
        </button>
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

      {creating && (
        <form onSubmit={handleStart} className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-3">
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Assunto"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
          />
          <textarea
            rows={3}
            required
            value={firstMessage}
            onChange={(e) => setFirstMessage(e.target.value)}
            placeholder="Escreva a sua mensagem..."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
          />
          <button type="submit" className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]">
            Enviar mensagem
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
          {conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#5C6A7D] dark:text-white/60">
              Sem conversas iniciadas.
            </div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c)}
                className={`w-full p-4 text-left transition-colors ${
                  selected?.id === c.id ? 'bg-[#F6F1E7]/60 dark:bg-[#C5A46D]/15' : 'hover:bg-[#F4F5F7]/70 dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold truncate">{c.subject}</p>
                  {c.unreadByResident > 0 && (
                    <span className="text-[10px] font-bold text-[#C5A46D] font-mono">{c.unreadByResident}</span>
                  )}
                </div>
                <p className="text-xs text-[#5C6A7D] dark:text-white/55 truncate mt-0.5">{c.lastMessage}</p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 flex flex-col min-h-[360px]">
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-sm text-[#5C6A7D] dark:text-white/60 space-y-2">
              <MessageSquare className="w-7 h-7 text-[#C5A46D]" />
              <p>Seleccione uma conversa ou inicie um novo contacto.</p>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-[#E2E6EC] dark:border-white/10">
                <p className="text-sm font-semibold">{selected.subject}</p>
                <p className="text-xs text-[#5C6A7D] dark:text-white/55">{selected.unitLabel}</p>
              </div>
              <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[360px]">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[82%] p-3 rounded-2xl text-xs space-y-1 ${
                      m.senderRole === 'resident'
                        ? 'ml-auto bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
                        : 'bg-[#F4F5F7] dark:bg-[#1A283D]'
                    }`}
                  >
                    <p className="font-semibold opacity-80">{m.senderName}</p>
                    <p className="leading-relaxed">{m.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleSend} className="p-3.5 border-t border-[#E2E6EC] dark:border-white/10 flex gap-2">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Responder..."
                  className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
                  aria-label="Enviar"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ResidentNotificationsPage({
  notifications,
  onRefresh,
}: {
  notifications: PortalNotification[];
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notificações</h1>
          <p className="text-sm text-[#5C6A7D] dark:text-white/65">
            Alertas de quotas, pagamentos, visitantes, encomendas e pedidos.
          </p>
        </div>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={async () => {
              await markAllNotificationsRead(notifications);
              onRefresh();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#E2E6EC] dark:border-white/15"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#C5A46D]" />
            Marcar todas
          </button>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
        {notifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-7 h-7 text-[#C5A46D] mx-auto" />
            <p className="text-sm font-medium">Sem notificações de momento.</p>
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={async () => {
                if (!n.read) {
                  await markNotificationRead(n.id);
                  onRefresh();
                }
              }}
              className={`w-full p-4 text-left space-y-1 transition-colors ${
                n.read ? 'opacity-70' : 'bg-[#F6F1E7]/40 dark:bg-[#C5A46D]/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{n.title}</p>
                <span className="text-[11px] text-[#5C6A7D] dark:text-white/55 shrink-0">{formatRelativePt(n.createdAt)}</span>
              </div>
              <p className="text-xs text-[#26364B] dark:text-white/75">{n.body}</p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export function ResidentFamilyPage({
  profile,
  condominiumId,
  activeMembership,
}: {
  profile: UserProfile;
  condominiumId: string;
  activeMembership: UnitMembership | null;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const canInviteFamily = !activeMembership || activeMembership.role === 'owner' || activeMembership.role === 'tenant';

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condominiumId || !activeMembership) {
      setFeedback({ type: 'error', message: 'A sua unidade precisa estar vinculada antes de convidar familiares.' });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      await createEnhancedInvitation(profile, {
        companyId: profile.companyId,
        email,
        displayName: name,
        role: 'resident',
        condominiumId,
        unitType: activeMembership.unitType,
        unitId: activeMembership.unitId,
        unitLabel: activeMembership.unitLabel,
        permissions: DEFAULT_PERMISSIONS_BY_ROLE.family_member,
      });
      setName('');
      setEmail('');
      setFeedback({
        type: 'success',
        message: 'Convite individual emitido. O familiar deverá ativar conta em /morador/ativar-conta com o mesmo e-mail.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold">Agregado familiar</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Cada familiar tem conta individual — nunca partilhe a sua palavra-passe.
        </p>
      </div>

      {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />}

      {canInviteFamily ? (
        <form
          onSubmit={handleInvite}
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Users className="w-4 h-4 text-[#C5A46D]" />
            Convidar familiar autorizado
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome completo"
              className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@exemplo.ao"
              className="px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
            />
          </div>
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">
            Permissão padrão: reservas, visitantes QR e pedidos (sem acesso financeiro).
          </p>
          <button
            type="submit"
            disabled={sending}
            className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
          >
            {sending ? 'A emitir convite...' : 'Emitir convite individual'}
          </button>
        </form>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-6 text-sm text-[#5C6A7D]">
          Apenas o proprietário ou inquilino titular pode convidar novos familiares.
        </div>
      )}
    </div>
  );
}

interface ResidentProfilePageProps {
  profile: UserProfile;
  condominiumName: string;
  activeMembership: UnitMembership | null;
  prefs: NotificationPrefs;
  onUpdatePrefs: (patch: Partial<NotificationPrefs>) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function ResidentProfilePage({
  profile,
  condominiumName,
  activeMembership,
  prefs,
  onUpdatePrefs,
  onLogout,
}: ResidentProfilePageProps) {
  const { theme, toggleTheme } = usePortalTheme();
  const [newPassword, setNewPassword] = useState('');
  const [pwFeedback, setPwFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    if (newPassword.length < 6) {
      setPwFeedback({ type: 'error', message: 'A nova palavra-passe deve ter pelo menos 6 caracteres.' });
      return;
    }
    try {
      await updatePassword(auth.currentUser, newPassword);
      setNewPassword('');
      setPwFeedback({ type: 'success', message: 'Palavra-passe atualizada com segurança.' });
    } catch (err) {
      setPwFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6 max-w-xl">
      {/* Dark Mode Profile Header inspired by image_0342fe5f.png */}
      <div className="rounded-3xl bg-[#111C2C] text-white p-6 flex items-center gap-4 border border-white/10">
        <div className="w-16 h-16 rounded-full bg-[#C5A46D] text-[#111C2C] text-xl font-bold flex items-center justify-center shrink-0">
          {getInitials(profile.displayName || profile.email)}
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="text-lg font-semibold truncate flex items-center gap-1.5">
            {profile.displayName}
            <UserCheck className="w-4 h-4 text-[#C5A46D] shrink-0" />
          </p>
          <p className="text-xs text-white/70 truncate">{profile.email}</p>
          <p className="text-xs text-[#C5A46D]">
            {condominiumName} · {activeMembership?.unitLabel || 'Sem unidade'}
            {activeMembership ? ` · ${MEMBERSHIP_ROLE_LABELS[activeMembership.role]}` : ''}
          </p>
        </div>
      </div>

      {/* Preferences Group */}
      <section className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full p-4 flex items-center justify-between gap-3 text-left"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            {theme === 'dark' ? <Sun className="w-4 h-4 text-[#C5A46D]" /> : <Moon className="w-4 h-4 text-[#26364B]" />}
            Tema escuro
          </span>
          <span className={`w-10 h-6 rounded-full p-0.5 transition-colors ${theme === 'dark' ? 'bg-[#C5A46D]' : 'bg-[#E2E6EC]'}`}>
            <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${theme === 'dark' ? 'translate-x-4' : ''}`} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => void onUpdatePrefs({ pauseAll: !prefs.pauseAll })}
          className="w-full p-4 flex items-center justify-between gap-3 text-left"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Bell className="w-4 h-4 text-[#C5A46D]" />
            Pausar notificações
          </span>
          <span className={`w-10 h-6 rounded-full p-0.5 transition-colors ${prefs.pauseAll ? 'bg-[#C5A46D]' : 'bg-[#E2E6EC] dark:bg-white/20'}`}>
            <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${prefs.pauseAll ? 'translate-x-4' : ''}`} />
          </span>
        </button>

        <div className="p-4">
          <PWAInstallButton />
        </div>
      </section>

      {/* Password Update */}
      <form
        onSubmit={handlePasswordChange}
        className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-3"
      >
        <p className="text-sm font-semibold flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#C5A46D]" />
          Alterar palavra-passe
        </p>
        {pwFeedback && <FeedbackBanner type={pwFeedback.type} message={pwFeedback.message} onDismiss={() => setPwFeedback(null)} />}
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Nova palavra-passe (mín. 6 caracteres)"
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
        />
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
        >
          Atualizar palavra-passe
        </button>
      </form>

      <button
        type="button"
        onClick={() => void onLogout()}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-2xl border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
      >
        <LogOut className="w-4 h-4" />
        Terminar sessão
      </button>
    </div>
  );
}

export function ResidentHelpPage({ condominiumName }: { condominiumName: string }) {
  const faqs = [
    {
      q: 'Como funciona o pagamento de quotas?',
      a: 'Efectue a transferência ou Multicaixa Express e submeta o comprovativo em Finanças > Comprovativos. Após validação da administração, o recibo fica disponível para descarga em PDF.',
    },
    {
      q: 'Os convites com QR Code são seguros?',
      a: 'Sim. Cada passe QR contém apenas um token aleatório sem dados pessoais, pode ser configurado para uso único ou múltiplo e revogado a qualquer momento.',
    },
    {
      q: 'Como instalo o Portal no telemóvel?',
      a: 'Utilize o botão Instalar aplicação no perfil ou menu Mais Serviços. Em iPhone/Safari, toque em Partilhar e depois em Adicionar ao Ecrã Principal.',
    },
    {
      q: 'Como adiciono um familiar?',
      a: 'Em Mais Serviços > Agregado familiar, emita um convite com o e-mail individual da pessoa. Não partilhe a sua palavra-passe.',
    },
  ];

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold">Ajuda e suporte</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          Guia rápido para moradores do {condominiumName || 'condomínio'}.
        </p>
      </div>
      <div className="space-y-3">
        {faqs.map((item) => (
          <div key={item.q} className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 space-y-1.5">
            <p className="text-sm font-semibold flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#C5A46D] shrink-0" />
              {item.q}
            </p>
            <p className="text-xs text-[#5C6A7D] dark:text-white/70 leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-[#111C2C] text-white p-5 flex items-center gap-3">
        <ShieldCheck className="w-6 h-6 text-[#C5A46D] shrink-0" />
        <p className="text-xs text-white/80 leading-relaxed">
          Em caso de emergência de segurança no condomínio, contacte imediatamente a portaria ou utilize o canal de Mensagens.
        </p>
      </div>
    </div>
  );
}
