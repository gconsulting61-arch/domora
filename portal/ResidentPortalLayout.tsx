import {
  Bell,
  Building2,
  CalendarDays,
  Car,
  ChevronDown,
  FileText,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Moon,
  Package,
  QrCode,
  RefreshCw,
  Sun,
  User,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DomoraLogo } from '../components/DomoraLogo';
import { OfflineIndicator } from '../components/pwa/OfflineIndicator';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import type { UserProfile } from '../types/domora';
import type { UnitMembership } from '../types/portal';
import { usePortalTheme } from './PortalThemeContext';
import { getInitials, MEMBERSHIP_ROLE_LABELS } from './portalUtils';

interface ResidentPortalLayoutProps {
  profile: UserProfile;
  memberships: UnitMembership[];
  activeMembership: UnitMembership | null;
  onSelectMembership: (membershipId: string) => void;
  condominiumName: string;
  unreadNotifications: number;
  unreadMessages: number;
  refreshing: boolean;
  onRefresh: () => void;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}

const PRIMARY_TABS = [
  { to: '/morador/dashboard', label: 'Início', icon: Home, match: ['/morador', '/morador/dashboard'] },
  { to: '/morador/financas', label: 'Finanças', icon: Wallet, match: ['/morador/financas'] },
  { to: '/morador/comunidade', label: 'Comunidade', icon: Users, match: ['/morador/comunidade'] },
  { to: '/morador/pedidos', label: 'Pedidos', icon: Wrench, match: ['/morador/pedidos'] },
  { to: '/morador/perfil', label: 'Perfil', icon: User, match: ['/morador/perfil'] },
];

const SECONDARY_LINKS = [
  { to: '/morador/visitantes', label: 'Visitantes e QR Code', icon: QrCode },
  { to: '/morador/reservas', label: 'Reservas de espaços', icon: CalendarDays },
  { to: '/morador/encomendas', label: 'Encomendas', icon: Package },
  { to: '/morador/documentos', label: 'Documentos', icon: FileText },
  { to: '/morador/mensagens', label: 'Mensagens', icon: MessageSquare },
  { to: '/morador/notificacoes', label: 'Notificações', icon: Bell },
  { to: '/morador/familia', label: 'Agregado familiar', icon: Users },
  { to: '/morador/veiculos', label: 'Veículos', icon: Car },
  { to: '/morador/ajuda', label: 'Ajuda e suporte', icon: HelpCircle },
];

export function ResidentPortalLayout({
  profile,
  memberships,
  activeMembership,
  onSelectMembership,
  condominiumName,
  unreadNotifications,
  unreadMessages,
  refreshing,
  onRefresh,
  onLogout,
  children,
}: ResidentPortalLayoutProps) {
  const { pathname } = useLocation();
  const { theme, toggleTheme } = usePortalTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (target: string, matches?: string[]) => {
    if (matches) {
      return matches.some((m) =>
        m === '/morador' ? pathname === '/morador' || pathname === '/morador/' : pathname.startsWith(m),
      );
    }
    return pathname.startsWith(target);
  };

  const unitLabel = activeMembership?.unitLabel || 'Sem unidade vinculada';
  const roleLabel = activeMembership
    ? MEMBERSHIP_ROLE_LABELS[activeMembership.role]
    : 'Morador';

  const unitSelector = memberships.length > 1 ? (
    <div className="relative">
      <select
        value={activeMembership?.id || ''}
        onChange={(e) => onSelectMembership(e.target.value)}
        aria-label="Seleccionar unidade"
        className="appearance-none w-full bg-[#1A283D] lg:bg-white/10 text-white text-xs font-medium pl-3 pr-8 py-2 rounded-lg border border-white/15 focus:outline-none focus:border-[#C5A46D]"
      >
        {memberships.map((m) => (
          <option key={m.id} value={m.id} className="text-[#111C2C]">
            {m.unitLabel} — {m.condominiumName || condominiumName}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-white/70 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
    </div>
  ) : (
    <div className="flex items-center gap-2 text-xs text-white/80">
      <Building2 className="w-3.5 h-3.5 text-[#C5A46D] shrink-0" />
      <span className="truncate">{unitLabel}</span>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F5F7] dark:bg-[#0C1522] text-[#111C2C] dark:text-white transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-0 h-screen bg-[#111C2C] text-white border-r border-white/10 no-print">
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
          <Link to="/morador/dashboard" className="flex items-center gap-2">
            <DomoraLogo variant="light" />
          </Link>
        </div>

        <div className="px-5 py-4 border-b border-white/10 space-y-2.5">
          <p className="text-[11px] font-medium text-[#C5A46D] tracking-wide">
            Portal do Morador
          </p>
          <p className="text-sm font-semibold text-white truncate">{condominiumName || 'Condomínio'}</p>
          {unitSelector}
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-white/45">Principal</p>
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.to, tab.match);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#26364B] text-white'
                    : 'text-white/70 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C5A46D]' : 'text-white/55'}`} />
                <span className="truncate">{tab.label}</span>
              </Link>
            );
          })}

          <p className="px-3 pt-5 pb-1.5 text-[11px] font-medium text-white/45">Serviços</p>
          {SECONDARY_LINKS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to);
            const badgeCount =
              item.to === '/morador/notificacoes'
                ? unreadNotifications
                : item.to === '/morador/mensagens'
                  ? unreadMessages
                  : 0;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                  active
                    ? 'bg-[#26364B] text-white font-medium'
                    : 'text-white/70 hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C5A46D]' : 'text-white/55'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-[#C5A46D]">
                    {badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center gap-2 text-xs text-white/75 hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#C5A46D]" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span>
            </button>
            <PWAInstallButton compact />
          </div>
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="w-8 h-8 rounded-full bg-[#C5A46D] text-[#111C2C] text-xs font-bold flex items-center justify-center shrink-0">
              {getInitials(profile.displayName || profile.email)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{profile.displayName}</p>
              <p className="text-[11px] text-white/55 truncate">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white/80 hover:text-white border border-white/15 rounded-lg hover:bg-white/5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Terminar sessão
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineIndicator />

        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-[#111C2C]/95 backdrop-blur-sm border-b border-[#E2E6EC] dark:border-white/10 flex items-center justify-between gap-3 no-print">
          <Link to="/morador/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#111C2C] dark:bg-[#C5A46D] text-white dark:text-[#111C2C] text-xs font-bold flex items-center justify-center shrink-0">
              {getInitials(profile.displayName || profile.email)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#111C2C] dark:text-white truncate leading-tight">
                {condominiumName || 'DOMORA'}
              </p>
              <p className="text-[11px] text-[#5C6A7D] dark:text-white/60 truncate leading-tight">
                {unitLabel}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1 shrink-0">
            <Link
              to="/morador/mensagens"
              aria-label="Mensagens"
              className="relative p-2 rounded-full text-[#26364B] dark:text-white/80 hover:bg-[#F4F5F7] dark:hover:bg-white/10"
            >
              <MessageSquare className="w-4 h-4" />
              {unreadMessages > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C5A46D]" />
              )}
            </Link>
            <Link
              to="/morador/notificacoes"
              aria-label="Notificações"
              className="relative p-2 rounded-full text-[#26364B] dark:text-white/80 hover:bg-[#F4F5F7] dark:hover:bg-white/10"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#C5A46D]" />
              )}
            </Link>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Mais serviços"
              className="p-2 rounded-full text-[#26364B] dark:text-white/80 hover:bg-[#F4F5F7] dark:hover:bg-white/10"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Desktop Subtle Action Strip */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 px-8 bg-[#F4F5F7]/90 dark:bg-[#0C1522]/90 backdrop-blur-sm border-b border-[#E2E6EC] dark:border-white/10 items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-2 text-xs text-[#5C6A7D] dark:text-white/60 min-w-0">
            <span className="font-medium text-[#111C2C] dark:text-white truncate">{condominiumName}</span>
            <span>·</span>
            <span className="truncate">{unitLabel}</span>
            <span>·</span>
            <span>{roleLabel}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#26364B] dark:text-white/85 border border-[#E2E6EC] dark:border-white/15 bg-white dark:bg-[#111C2C] rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#1A283D] transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <Link
              to="/morador/notificacoes"
              className="relative p-2 rounded-lg border border-[#E2E6EC] dark:border-white/15 bg-white dark:bg-[#111C2C] text-[#26364B] dark:text-white/85 hover:bg-[#F4F5F7] dark:hover:bg-[#1A283D]"
              aria-label="Notificações"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C5A46D] text-[#111C2C] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-28 lg:pb-10 max-w-5xl w-full mx-auto">
          {children}
        </main>

        {/* Floating Mobile Bottom Navigation (5 items) */}
        <nav
          aria-label="Navegação principal do morador"
          className="lg:hidden fixed bottom-3 left-3 right-3 z-40 max-w-md mx-auto bg-[#111C2C]/95 dark:bg-[#162336]/95 backdrop-blur-md text-white rounded-2xl shadow-xl border border-white/10 px-2 py-1.5 flex items-center justify-around no-print"
        >
          {PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.to, tab.match);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1.5 px-2 rounded-xl transition-colors ${
                  active ? 'text-[#C5A46D]' : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-tight">{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Mobile "Mais Serviços" Drawer */}
        {moreOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex items-end justify-center no-print">
            <div
              className="fixed inset-0 bg-[#111C2C]/65 backdrop-blur-xs"
              onClick={() => setMoreOpen(false)}
            />
            <div className="relative z-10 w-full max-w-lg bg-white dark:bg-[#111C2C] text-[#111C2C] dark:text-white rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto shadow-2xl border-t border-[#E2E6EC] dark:border-white/10 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Mais serviços</h2>
                  <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                    {condominiumName} · {unitLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Fechar menu"
                  className="p-2 rounded-full bg-[#F4F5F7] dark:bg-white/10 text-[#26364B] dark:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {memberships.length > 1 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#5C6A7D] dark:text-white/60">
                    Mudar de unidade
                  </label>
                  <select
                    value={activeMembership?.id || ''}
                    onChange={(e) => {
                      onSelectMembership(e.target.value);
                      setMoreOpen(false);
                    }}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] text-[#111C2C] dark:text-white"
                  >
                    {memberships.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.unitLabel} — {m.condominiumName || condominiumName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {SECONDARY_LINKS.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMoreOpen(false)}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-[#111C2C] text-white border-[#111C2C] dark:bg-[#C5A46D] dark:text-[#111C2C] dark:border-[#C5A46D]'
                          : 'bg-[#F4F5F7] dark:bg-[#1A283D] border-[#E2E6EC] dark:border-white/10 text-[#111C2C] dark:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0 text-[#C5A46D]" />
                      <span className="text-xs font-medium leading-tight">{item.label}</span>
                    </Link>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E2E6EC] dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-[#C5A46D]" /> : <Moon className="w-4 h-4" />}
                    {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRefresh();
                      setMoreOpen(false);
                    }}
                    className="flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    Atualizar
                  </button>
                </div>
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void onLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-500/10"
                >
                  <LogOut className="w-4 h-4" />
                  Terminar sessão
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
