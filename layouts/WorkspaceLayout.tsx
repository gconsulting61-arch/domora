import {
  BarChart3,
  Building,
  Building2,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  History,
  Home,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
  UsersRound,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { DomoraLogo } from '../components/DomoraLogo';
import type { AppSection, Company, UserProfile } from '../types/domora';
import { USER_ROLE_LABELS, getAllowedSectionsForRole } from '../utils/constants';

interface WorkspaceLayoutProps {
  profile: UserProfile;
  activeCompany: Company | null;
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Painel Executivo', icon: LayoutDashboard },
  { id: 'companies', label: 'Empresas', icon: Building },
  { id: 'users', label: 'Utilizadores e RBAC', icon: Users },
  { id: 'condominiums', label: 'Condomínios', icon: Building2 },
  { id: 'buildings', label: 'Edifícios e Fracções', icon: Layers },
  { id: 'villas', label: 'Vivendas e Lotes', icon: Home },
  { id: 'people', label: 'Pessoas e Ocupação', icon: UsersRound },
  { id: 'leases', label: 'Contratos', icon: FileText },
  { id: 'finance', label: 'Financeiro e Quotas', icon: Wallet },
  { id: 'payments', label: 'Pagamentos', icon: CreditCard },
  { id: 'treasury', label: 'Tesouraria', icon: Landmark },
  { id: 'security', label: 'Portaria e Segurança', icon: ShieldCheck },
  { id: 'maintenance', label: 'Manutenção', icon: Wrench },
  { id: 'communication', label: 'Comunicação e Assembleias', icon: Megaphone },
  { id: 'portalAdmin', label: 'Hub do Morador (Admin)', icon: Smartphone },
  { id: 'analytics', label: 'IA e Analytics', icon: BarChart3 },
  { id: 'saas', label: 'Subscrição e SaaS', icon: Crown },
  { id: 'audit', label: 'Auditoria', icon: History },
  { id: 'settings', label: 'Perfil e Segurança', icon: Settings },
];

export function WorkspaceLayout({
  profile,
  activeCompany,
  activeSection,
  onNavigate,
  onRefresh,
  refreshing,
  onLogout,
  children,
}: WorkspaceLayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const allowedSections = getAllowedSectionsForRole(profile.role);
  const visibleNavItems = NAV_ITEMS.filter((i) => allowedSections.includes(i.id));
  const currentNav = visibleNavItems.find((i) => i.id === activeSection) || visibleNavItems[0];

  const handleSelect = (id: AppSection) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#111C2C] text-white">
      <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
        <DomoraLogo variant="light" />
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Fechar menu"
          className="lg:hidden p-1.5 text-white/70 hover:text-white rounded"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {activeCompany && (
        <div className="px-6 py-4 border-b border-white/10 space-y-0.5">
          <p className="text-xs text-[#C5A46D] font-mono">
            {activeCompany.deploymentMode === 'private'
              ? 'DOMORA Private'
              : 'DOMORA Cloud'}
          </p>
          <p className="text-sm font-medium text-white truncate">{activeCompany.name}</p>
        </div>
      )}

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors text-left ${
                active
                  ? 'bg-[#26364B] text-white'
                  : 'text-white/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C5A46D]' : 'text-white/60'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="px-2 space-y-0.5">
          <p className="text-sm font-medium text-white truncate">{profile.displayName}</p>
          <p className="text-xs text-white/60 truncate">{USER_ROLE_LABELS[profile.role]}</p>
        </div>
        <Link
          to="/morador/dashboard"
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#C5A46D] hover:text-white border border-[#C5A46D]/30 rounded-md hover:bg-[#C5A46D]/10 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Abrir Portal do Morador
        </Link>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white/80 hover:text-white border border-white/15 rounded-md hover:bg-white/5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Terminar sessão
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F5F7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#111C2C]/60"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E6EC] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden p-2 -ml-2 text-[#26364B] hover:bg-[#F4F5F7] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#5C6A7D] hidden sm:inline">DOMORA</span>
              <span className="text-[#5C6A7D] hidden sm:inline">/</span>
              <span className="font-medium text-[#111C2C] truncate">
                {currentNav?.label || 'Consola'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
