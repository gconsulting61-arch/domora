import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChevronRight,
  FileText,
  Megaphone,
  MessageSquare,
  Package,
  QrCode,
  Search,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Announcement, Charge, Payment, Reservation, ResidentRequest, UserProfile } from '../types/domora';
import type { CommunityPost, Delivery, UnitMembership, VisitorPass } from '../types/portal';
import { formatKz, formatRelativePt, getInitials, getShortGreeting, MEMBERSHIP_ROLE_LABELS } from './portalUtils';

interface ResidentDashboardPageProps {
  profile: UserProfile;
  condominiumName: string;
  activeMembership: UnitMembership | null;
  charges: Charge[];
  payments: Payment[];
  requests: ResidentRequest[];
  reservations: Reservation[];
  visitorPasses: VisitorPass[];
  deliveries: Delivery[];
  announcements: Announcement[];
  communityPosts: CommunityPost[];
  unreadNotifications: number;
  unreadMessages: number;
  emailVerified: boolean;
  onResendVerification: () => Promise<void>;
}

const SHORTCUTS = [
  { to: '/morador/financas/comprovativos', label: 'Pagar Quota', icon: Wallet },
  { to: '/morador/visitantes/novo', label: 'Visitante QR', icon: QrCode },
  { to: '/morador/reservas', label: 'Reservar', icon: CalendarDays },
  { to: '/morador/encomendas', label: 'Encomendas', icon: Package },
  { to: '/morador/pedidos/novo', label: 'Novo Pedido', icon: Wrench },
  { to: '/morador/documentos', label: 'Documentos', icon: FileText },
];

export function ResidentDashboardPage({
  profile,
  condominiumName,
  activeMembership,
  charges,
  payments,
  requests,
  reservations,
  visitorPasses,
  deliveries,
  announcements,
  communityPosts,
  unreadNotifications,
  unreadMessages,
  emailVerified,
  onResendVerification,
}: ResidentDashboardPageProps) {
  const [search, setSearch] = useState('');
  const [verifySent, setVerifySent] = useState(false);

  const pendingBalance = useMemo(
    () =>
      charges
        .filter((c) => c.status !== 'paid' && c.status !== 'cancelled')
        .reduce((sum, c) => sum + Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0)), 0),
    [charges],
  );

  const totalPaid = useMemo(
    () => payments.filter((p) => p.status === 'confirmed').reduce((sum, p) => sum + (p.amount || 0), 0),
    [payments],
  );

  const nextCharge = useMemo(() => {
    const open = charges
      .filter((c) => c.status !== 'paid' && c.status !== 'cancelled')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return open[0] || null;
  }, [charges]);

  const openRequests = useMemo(
    () => requests.filter((r) => r.status === 'open' || r.status === 'in_review'),
    [requests],
  );

  const upcomingReservations = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return reservations.filter(
      (r) => r.reservationDate >= today && (r.status === 'pending' || r.status === 'approved'),
    );
  }, [reservations]);

  const expectedVisitors = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return visitorPasses.filter((v) => v.status === 'active' && v.validUntil >= today);
  }, [visitorPasses]);

  const pendingDeliveries = useMemo(
    () => deliveries.filter((d) => d.status === 'pending_pickup'),
    [deliveries],
  );

  const featuredAnnouncement = useMemo(() => {
    const officialPost = communityPosts.find((p) => p.pinned || p.isOfficial);
    if (officialPost) {
      return {
        title: officialPost.title || 'Comunicado da Administração',
        body: officialPost.content,
        time: formatRelativePt(officialPost.createdAt),
        to: '/morador/comunidade',
      };
    }
    const ann = announcements.find((a) => a.pinned) || announcements[0];
    if (ann) {
      return {
        title: ann.title,
        body: ann.content,
        time: ann.publishDate,
        to: '/morador/comunidade',
      };
    }
    return null;
  }, [communityPosts, announcements]);

  const filteredShortcuts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SHORTCUTS;
    return SHORTCUTS.filter((s) => s.label.toLowerCase().includes(q));
  }, [search]);

  const recentMovements = useMemo(() => {
    const items: { id: string; title: string; subtitle: string; amount?: string; to: string }[] = [];
    payments.slice(0, 3).forEach((p) => {
      items.push({
        id: `pay-${p.id}`,
        title: `Pagamento ${p.chargeRef || p.referenceCode}`,
        subtitle: p.paymentDate,
        amount: formatKz(p.amount, p.currency),
        to: '/morador/financas/pagamentos',
      });
    });
    requests.slice(0, 2).forEach((r) => {
      items.push({
        id: `req-${r.id}`,
        title: r.subject,
        subtitle: `${r.code} · Pedido`,
        to: '/morador/pedidos',
      });
    });
    return items.slice(0, 4);
  }, [payments, requests]);

  return (
    <div className="space-y-6">
      {/* Greeting Header (adapted from reference home) */}
      <section className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#111C2C] dark:bg-[#C5A46D] text-white dark:text-[#111C2C] text-base font-bold flex items-center justify-center shrink-0">
            {getInitials(profile.displayName || profile.email)}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">
              {getShortGreeting()}, {(profile.displayName || 'Morador').split(' ')[0]}
            </h1>
            <p className="text-xs sm:text-sm text-[#5C6A7D] dark:text-white/65 truncate">
              {condominiumName || 'Condomínio'} · {activeMembership?.unitLabel || 'Sem unidade'}
              {activeMembership ? ` · ${MEMBERSHIP_ROLE_LABELS[activeMembership.role]}` : ''}
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <Link
            to="/morador/mensagens"
            aria-label="Mensagens"
            className="relative w-10 h-10 rounded-full bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 flex items-center justify-center hover:border-[#C5A46D] transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            {unreadMessages > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#C5A46D] text-[#111C2C] text-[10px] font-bold flex items-center justify-center">
                {unreadMessages}
              </span>
            )}
          </Link>
          <Link
            to="/morador/notificacoes"
            aria-label="Notificações"
            className="relative w-10 h-10 rounded-full bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 flex items-center justify-center hover:border-[#C5A46D] transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#C5A46D] text-[#111C2C] text-[10px] font-bold flex items-center justify-center">
                {unreadNotifications}
              </span>
            )}
          </Link>
        </div>
      </section>

      {!emailVerified && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
            <p className="font-semibold">Confirme o seu e-mail para ativar todas as permissões</p>
            <p>Verifique a caixa de entrada de {profile.email}.</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onResendVerification();
              setVerifySent(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-600 text-white hover:bg-amber-700 shrink-0"
          >
            {verifySent ? 'E-mail reenviado' : 'Reenviar verificação'}
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#5C6A7D] dark:text-white/50 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pesquisar serviços, quotas ou pedidos..."
          className="w-full pl-11 pr-4 py-3 text-sm rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 focus:outline-none focus:border-[#C5A46D] placeholder:text-[#5C6A7D]/70 dark:placeholder:text-white/40"
        />
      </div>

      {/* 2 Highlight KPI Cards (DOMORA Gold & Navy) */}
      <section className="grid grid-cols-2 gap-3.5">
        <Link
          to="/morador/financas"
          className="group rounded-2xl bg-[#C5A46D] text-[#111C2C] p-4 sm:p-5 flex items-center justify-between gap-2 transition-transform active:scale-[0.99]"
        >
          <div className="min-w-0 space-y-1">
            <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums truncate">
              {activeMembership?.permissions.canViewFinance !== false ? formatKz(pendingBalance) : '—'}
            </p>
            <p className="text-xs font-medium text-[#111C2C]/80">Saldo pendente</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-[#111C2C] text-white flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
            <ChevronRight className="w-4 h-4" />
          </span>
        </Link>

        <Link
          to="/morador/pedidos"
          className="group rounded-2xl bg-[#111C2C] dark:bg-[#26364B] text-white p-4 sm:p-5 flex items-center justify-between gap-2 transition-transform active:scale-[0.99]"
        >
          <div className="min-w-0 space-y-1">
            <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums">
              {String(openRequests.length).padStart(2, '0')}
            </p>
            <p className="text-xs font-medium text-white/75">Pedidos em curso</p>
          </div>
          <span className="w-9 h-9 rounded-full bg-white/15 text-[#C5A46D] flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
            <ChevronRight className="w-4 h-4" />
          </span>
        </Link>
      </section>

      {/* Quick Action Row */}
      <section className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1">
        {filteredShortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 text-xs font-medium whitespace-nowrap hover:border-[#C5A46D] transition-colors shrink-0"
            >
              <Icon className="w-4 h-4 text-[#C5A46D]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </section>

      {/* Dark Announcements Featured Card */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Comunicados</h2>
          <Link to="/morador/comunidade" className="text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:text-[#111C2C] dark:hover:text-white">
            Ver todos
          </Link>
        </div>

        <div className="rounded-3xl bg-[#111C2C] dark:bg-[#162336] text-white p-5 sm:p-6 space-y-4 border border-white/10">
          {featuredAnnouncement ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-[#C5A46D] font-medium flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5" />
                    Aviso oficial
                  </p>
                  <h3 className="text-lg font-semibold leading-snug">{featuredAnnouncement.title}</h3>
                </div>
                <span className="text-[11px] text-white/55 shrink-0 font-mono">
                  {featuredAnnouncement.time}
                </span>
              </div>
              <p className="text-sm text-white/75 line-clamp-3 leading-relaxed">
                {featuredAnnouncement.body}
              </p>
              <Link
                to={featuredAnnouncement.to}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-white text-[#111C2C] hover:bg-[#F4F5F7] transition-colors"
              >
                Ler mais
                <ArrowRight className="w-4 h-4" />
              </Link>
            </>
          ) : (
            <div className="py-4 text-center space-y-2">
              <Megaphone className="w-6 h-6 text-[#C5A46D] mx-auto" />
              <p className="text-sm text-white/80">Sem comunicados publicados de momento.</p>
              <Link
                to="/morador/comunidade"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C5A46D] hover:underline"
              >
                Abrir comunidade
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Operational Status Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Link
          to="/morador/financas/quotas"
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1.5 hover:border-[#C5A46D] transition-colors"
        >
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Próxima quota</p>
          <p className="text-base font-semibold font-mono tabular-nums">
            {nextCharge && activeMembership?.permissions.canViewFinance !== false
              ? formatKz(nextCharge.amount - (nextCharge.paidAmount || 0), nextCharge.currency)
              : 'Em dia'}
          </p>
          <p className="text-[11px] text-[#5C6A7D] dark:text-white/50">
            {nextCharge ? `Vence ${nextCharge.dueDate}` : 'Sem pendências'}
          </p>
        </Link>

        <Link
          to="/morador/financas/pagamentos"
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1.5 hover:border-[#C5A46D] transition-colors"
        >
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Total pago</p>
          <p className="text-base font-semibold font-mono tabular-nums">
            {activeMembership?.permissions.canViewFinance !== false ? formatKz(totalPaid) : '—'}
          </p>
          <p className="text-[11px] text-[#5C6A7D] dark:text-white/50">
            {payments.filter((p) => p.status === 'confirmed').length} recibo(s)
          </p>
        </Link>

        <Link
          to="/morador/visitantes"
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1.5 hover:border-[#C5A46D] transition-colors"
        >
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Visitantes QR</p>
          <p className="text-base font-semibold font-mono tabular-nums">{expectedVisitors.length}</p>
          <p className="text-[11px] text-[#5C6A7D] dark:text-white/50">Ativos agora</p>
        </Link>

        <Link
          to="/morador/encomendas"
          className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1.5 hover:border-[#C5A46D] transition-colors"
        >
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Encomendas</p>
          <p className="text-base font-semibold font-mono tabular-nums">{pendingDeliveries.length}</p>
          <p className="text-[11px] text-[#5C6A7D] dark:text-white/50">
            {upcomingReservations.length} reserva(s) próxima(s)
          </p>
        </Link>
      </section>

      {/* Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Últimos movimentos</h2>
          <Link to="/morador/financas/pagamentos" className="text-xs font-medium text-[#5C6A7D] dark:text-white/65 hover:text-[#111C2C] dark:hover:text-white">
            Histórico
          </Link>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
          {recentMovements.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#5C6A7D] dark:text-white/60">
              Ainda não existem movimentos registados para a sua unidade.
            </div>
          ) : (
            recentMovements.map((item) => (
              <Link
                key={item.id}
                to={item.to}
                className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F4F5F7]/70 dark:hover:bg-white/5 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{item.title}</p>
                  <p className="text-xs text-[#5C6A7D] dark:text-white/55">{item.subtitle}</p>
                </div>
                {item.amount ? (
                  <span className="text-sm font-semibold font-mono tabular-nums shrink-0">
                    {item.amount}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#5C6A7D] shrink-0" />
                )}
              </Link>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
