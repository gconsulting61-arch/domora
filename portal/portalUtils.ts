import type {
  CommunityCategory,
  DeliveryStatus,
  DocumentCategory,
  PaymentProofStatus,
  ResidentMembershipRole,
  VisitorPassStatus,
} from '../types/portal';

export const MEMBERSHIP_ROLE_LABELS: Record<ResidentMembershipRole, string> = {
  owner: 'Proprietário',
  tenant: 'Inquilino',
  family_member: 'Familiar autorizado',
};

export const PROOF_STATUS_LABELS: Record<PaymentProofStatus, string> = {
  pending: 'Pendente de validação',
  in_review: 'Em análise',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  cancelled: 'Cancelado',
};

export const PROOF_STATUS_COLORS: Record<PaymentProofStatus, string> = {
  pending: 'text-amber-700 dark:text-amber-300',
  in_review: 'text-sky-700 dark:text-sky-300',
  approved: 'text-emerald-700 dark:text-emerald-300',
  rejected: 'text-rose-700 dark:text-rose-300',
  cancelled: 'text-[#5C6A7D] dark:text-slate-400',
};

export const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
  general: 'Geral',
  notices: 'Avisos',
  events: 'Eventos',
  security: 'Segurança',
  maintenance: 'Manutenção',
  suggestions: 'Sugestões',
};

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  regulation: 'Regulamento',
  announcement: 'Comunicado',
  minutes: 'Acta de Assembleia',
  financial: 'Financeiro',
  contract: 'Contrato',
  declaration: 'Declaração',
  unit: 'Documento da Unidade',
  other: 'Outro',
};

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending_pickup: 'Aguarda levantamento',
  delivered: 'Entregue',
  returned: 'Devolvida',
};

export const VISITOR_PASS_STATUS_LABELS: Record<VisitorPassStatus, string> = {
  active: 'Ativo',
  used: 'Utilizado',
  expired: 'Expirado',
  revoked: 'Revogado',
};

export const ANGOLA_BANKS = [
  'BAI — Banco Angolano de Investimentos',
  'BFA — Banco de Fomento Angola',
  'BIC — Banco BIC',
  'Standard Bank Angola',
  'Millennium Atlântico',
  'Banco Sol',
  'Banco Económico',
  'BPC — Banco de Poupança e Crédito',
  'Multicaixa Express',
  'Outro banco',
];

export const PORTAL_REQUEST_CATEGORIES = [
  { value: 'electrical', label: 'Electricidade', type: 'maintenance' as const },
  { value: 'plumbing', label: 'Canalização', type: 'maintenance' as const },
  { value: 'cleaning', label: 'Limpeza', type: 'maintenance' as const },
  { value: 'elevator', label: 'Elevadores', type: 'maintenance' as const },
  { value: 'security', label: 'Segurança', type: 'complaint' as const },
  { value: 'infrastructure', label: 'Infra-estruturas', type: 'maintenance' as const },
  { value: 'common_areas', label: 'Espaços comuns', type: 'maintenance' as const },
  { value: 'noise', label: 'Ruído', type: 'complaint' as const },
  { value: 'other', label: 'Outros', type: 'other' as const },
];

export function formatKz(amount: number, currency: 'AOA' | 'USD' | 'EUR' = 'AOA'): string {
  const num = Number(amount) || 0;
  if (currency === 'AOA') {
    return `${new Intl.NumberFormat('pt-AO', { maximumFractionDigits: 0 }).format(num)} Kz`;
  }
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatRelativePt(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Agora';
  const date = ts.toDate();
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Agora mesmo';
  if (diffSec < 3600) return `Há ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Há ${Math.floor(diffSec / 3600)} h`;
  if (diffSec < 604800) return `Há ${Math.floor(diffSec / 86400)} d`;
  return new Intl.DateTimeFormat('pt-AO', { day: '2-digit', month: 'short' }).format(date);
}

export function getInitials(name?: string): string {
  if (!name) return 'DM';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getShortGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 19) return 'Boa tarde';
  return 'Boa noite';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getNextDays(count = 7): { iso: string; dayShort: string; dayNum: string; monthShort: string }[] {
  const result = [];
  const today = new Date();
  for (let i = 0; i < count; i += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    result.push({
      iso: d.toISOString().slice(0, 10),
      dayShort: new Intl.DateTimeFormat('pt-AO', { weekday: 'short' }).format(d).replace('.', ''),
      dayNum: String(d.getDate()).padStart(2, '0'),
      monthShort: new Intl.DateTimeFormat('pt-AO', { month: 'short' }).format(d).replace('.', ''),
    });
  }
  return result;
}
