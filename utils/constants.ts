import type {
  AccountStatus,
  AppSection,
  CondominiumStatus,
  CondominiumType,
  DeploymentMode,
  OccupancyStatus,
  SubscriptionPlan,
  UserRole,
  UserStatus,
} from '../types/domora';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'projectocinquenta@gmail.com';

export const BRAND_IMAGES = {
  hero: '/src/assets/images/hero_condominium_luanda_1798508510196.jpg',
  vertical: '/src/assets/images/condo_vertical_tower_1798508511157.jpg',
  horizontal: '/src/assets/images/condo_horizontal_villas_1798508511525.jpg',
  commercial: '/src/assets/images/condo_commercial_hub_1798508511521.jpg',
};

export const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  starter: 'Starter',
  professional: 'Professional',
  business: 'Business',
  enterprise: 'Enterprise',
};

export const PLAN_LIMITS: Record<SubscriptionPlan, number> = {
  starter: 30,
  professional: 100,
  business: 300,
  enterprise: 2500,
};

export const PLAN_DESCRIPTIONS: Record<SubscriptionPlan, string> = {
  starter: 'Até 30 unidades · Condomínios independentes',
  professional: 'Até 100 unidades · Equipas em crescimento',
  business: 'Até 300 unidades · Gestoras multi-condomínio',
  enterprise: 'Mais de 300 unidades · Operação dedicada',
};

export const DEPLOYMENT_LABELS: Record<DeploymentMode, string> = {
  cloud: 'DOMORA Cloud (SaaS)',
  private: 'DOMORA Private (Dedicado)',
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Ativa',
  trial: 'Experimental',
  suspended: 'Suspensa',
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Administrador DOMORA',
  company_admin: 'Administrador da Empresa',
  condo_manager: 'Gestor do Condomínio',
  finance_director: 'Director Financeiro',
  admin_staff: 'Funcionário Administrativo',
  doorman: 'Porteiro',
  security: 'Segurança',
  owner: 'Proprietário',
  tenant: 'Inquilino',
  resident: 'Morador',
  service_provider: 'Prestador de Serviços',
};

export const ASSIGNABLE_ROLES: Exclude<UserRole, 'super_admin'>[] = [
  'company_admin',
  'condo_manager',
  'finance_director',
  'admin_staff',
  'doorman',
  'security',
  'owner',
  'tenant',
  'resident',
  'service_provider',
];

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Ativo',
  invited: 'Convidado',
  suspended: 'Suspenso',
};

export const CONDO_TYPE_LABELS: Record<CondominiumType, string> = {
  vertical: 'Condomínio Vertical',
  horizontal: 'Condomínio Horizontal',
  gated_community: 'Residencial Fechada',
  urbanization: 'Urbanização',
  housing_complex: 'Complexo Habitacional',
  mixed: 'Condomínio Misto',
  commercial: 'Edifício Comercial',
};

export const CONDO_STATUS_LABELS: Record<CondominiumStatus, string> = {
  active: 'Ativo',
  onboarding: 'Em implementação',
  inactive: 'Inativo',
};

export const OCCUPANCY_LABELS: Record<OccupancyStatus, string> = {
  occupied: 'Ocupada',
  vacant: 'Disponível',
  rented: 'Arrendada',
  maintenance: 'Em manutenção',
};

export const ANGOLA_PROVINCES = [
  'Luanda',
  'Benguela',
  'Huambo',
  'Huíla',
  'Cabinda',
  'Namibe',
  'Kuanza Sul',
  'Kuanza Norte',
  'Malanje',
  'Uíge',
  'Bié',
  'Lunda Norte',
  'Lunda Sul',
  'Moxico',
  'Cunene',
  'Zaire',
  'Bengo',
  'Cuando Cubango',
];

export const TYPOLOGIES = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5+', 'Duplex', 'Penthouse', 'Loja', 'Escritório'];

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function formatDatePt(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return new Intl.DateTimeFormat('pt-AO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(ts.toDate());
}

export function formatDateTimePt(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return new Intl.DateTimeFormat('pt-AO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

export function generateCleanId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : Math.random().toString(36).slice(2, 16);
  return `${prefix}_${random}`;
}

export const PERSON_CATEGORY_LABELS = {
  owner: 'Proprietário',
  tenant: 'Inquilino',
  resident: 'Morador',
  employee: 'Funcionário',
  service_provider: 'Prestador de Serviços',
} as const;

export const DOCUMENT_TYPE_LABELS = {
  bi: 'Bilhete de Identidade (BI)',
  passport: 'Passaporte',
  nif: 'NIF',
  residence_card: 'Cartão de Residência',
  other: 'Outro documento',
} as const;

export const RELATION_TYPE_LABELS = {
  owner: 'Proprietário',
  co_owner: 'Comproprietário',
  tenant: 'Inquilino',
  resident: 'Morador',
} as const;

export const LEASE_STATUS_LABELS = {
  active: 'Ativo',
  expiring: 'A expirar',
  ended: 'Encerrado',
  terminated: 'Rescindido',
} as const;

export function formatMoney(amount: number, currency: 'AOA' | 'USD' | 'EUR' = 'AOA'): string {
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export const CHARGE_TYPE_LABELS = {
  quota: 'Quota mensal',
  extraordinary: 'Quota extraordinária',
  fine: 'Multa / Penalidade',
  service: 'Serviço adicional',
  reservation: 'Reserva de espaço',
  other: 'Outra cobrança',
} as const;

export const CHARGE_STATUS_LABELS = {
  pending: 'Pendente',
  partial: 'Parcial',
  paid: 'Paga',
  overdue: 'Em atraso',
  cancelled: 'Cancelada',
} as const;

export const PAYMENT_METHOD_LABELS = {
  multicaixa_express: 'Multicaixa Express',
  bank_transfer: 'Transferência bancária',
  payment_reference: 'Referência de pagamento',
  deposit: 'Depósito bancário',
  in_person: 'Pagamento presencial',
  other: 'Outro método',
} as const;

export const PAYMENT_STATUS_LABELS = {
  pending: 'Pendente',
  processing: 'Em validação',
  confirmed: 'Confirmado',
  failed: 'Falhado',
  cancelled: 'Cancelado',
  reversed: 'Estornado',
} as const;

export const EXPENSE_CATEGORY_LABELS = {
  water: 'Água',
  electricity: 'Energia elétrica',
  security: 'Segurança',
  cleaning: 'Limpeza',
  gardening: 'Jardinagem',
  maintenance: 'Manutenção',
  fuel: 'Combustível / Gerador',
  salaries: 'Salários',
  internet: 'Internet / Telecom',
  insurance: 'Seguros',
  taxes: 'Impostos / Taxas',
  other: 'Outras despesas',
} as const;

export const EXPENSE_STATUS_LABELS = {
  pending: 'Pendente',
  paid: 'Paga',
  cancelled: 'Cancelada',
} as const;

export const TREASURY_TX_LABELS = {
  income: 'Entrada',
  expense: 'Saída',
  reversal: 'Estorno',
} as const;

export const VISIT_TYPE_LABELS = {
  guest: 'Visita social',
  service_provider: 'Prestador de serviço',
  delivery: 'Entrega / Encomenda',
  contractor: 'Empreiteiro / Obra',
  official: 'Autoridade / Oficial',
} as const;

export const VISIT_STATUS_LABELS = {
  scheduled: 'Agendado',
  checked_in: 'No recinto',
  checked_out: 'Saída registada',
  cancelled: 'Cancelado',
  blocked: 'Bloqueado',
} as const;

export const INCIDENT_CATEGORY_LABELS = {
  access_breach: 'Acesso não autorizado',
  noise: 'Perturbação / Ruído',
  parking: 'Estacionamento irregular',
  suspicious_activity: 'Actividade suspeita',
  vandalism: 'Dano / Vandalismo',
  emergency: 'Emergência',
  other: 'Outra ocorrência',
} as const;

export const INCIDENT_SEVERITY_LABELS = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  critical: 'Crítica',
} as const;

export const INCIDENT_STATUS_LABELS = {
  open: 'Aberta',
  investigating: 'Em análise',
  resolved: 'Resolvida',
  closed: 'Encerrada',
} as const;

export const MAINTENANCE_CATEGORY_LABELS = {
  electrical: 'Elétrica',
  plumbing: 'Canalização / Água',
  elevator: 'Elevadores',
  generator: 'Gerador / Energia',
  pool: 'Piscina',
  garden: 'Jardinagem',
  structure: 'Estrutura / Civil',
  security_system: 'CFTV / Controlo de acessos',
  cleaning: 'Limpeza técnica',
  other: 'Outros serviços',
} as const;

export const MAINTENANCE_PRIORITY_LABELS = {
  low: 'Baixa',
  medium: 'Normal',
  high: 'Alta',
  urgent: 'Urgente',
} as const;

export const MAINTENANCE_STATUS_LABELS = {
  open: 'Aberta',
  assigned: 'Atribuída',
  in_progress: 'Em execução',
  waiting_parts: 'Aguarda peças',
  completed: 'Concluída',
  cancelled: 'Cancelada',
} as const;

export const PREVENTIVE_FREQUENCY_LABELS = {
  weekly: 'Semanal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
} as const;

export const ANNOUNCEMENT_CATEGORY_LABELS = {
  notice: 'Aviso geral',
  assembly: 'Convocatória de assembleia',
  maintenance: 'Manutenção programada',
  finance: 'Financeiro / Quotas',
  security: 'Segurança',
  event: 'Evento / Comunidade',
} as const;

export const ANNOUNCEMENT_PRIORITY_LABELS = {
  normal: 'Normal',
  important: 'Importante',
  urgent: 'Urgente',
} as const;

export const RESERVATION_STATUS_LABELS = {
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Recusada',
  cancelled: 'Cancelada',
} as const;

export const RESIDENT_REQUEST_TYPE_LABELS = {
  complaint: 'Reclamação',
  suggestion: 'Sugestão',
  maintenance: 'Pedido de manutenção',
  finance: 'Dúvida financeira',
  document: 'Declaração / Documento',
  other: 'Outro assunto',
} as const;

export const RESIDENT_REQUEST_STATUS_LABELS = {
  open: 'Aberto',
  in_review: 'Em análise',
  resolved: 'Resolvido',
  closed: 'Encerrado',
} as const;

export const PHASE_ROADMAP = [
  { phase: 'Fase 1', title: 'Fundação e Património Base', status: 'Concluída' },
  { phase: 'Fase 2', title: 'Pessoas, Contratos e Histórico', status: 'Concluída' },
  { phase: 'Fase 3', title: 'Gestão Financeira e Tesouraria', status: 'Concluída' },
  { phase: 'Fase 4', title: 'Segurança, Visitantes e Manutenção', status: 'Concluída' },
  { phase: 'Fase 5', title: 'Portal do Morador e Comunicação', status: 'Concluída' },
  { phase: 'Fase 6', title: 'Inteligência Artificial e Analytics', status: 'Concluída' },
  { phase: 'Fase 7', title: 'Comercialização SaaS e Private', status: 'Concluída' },
];

export const RESIDENT_ROLES = ['resident', 'owner', 'tenant'] as const;

export function isResidentRole(role: string): boolean {
  return (RESIDENT_ROLES as readonly string[]).includes(role);
}

const ALL_ADMIN_SECTIONS: AppSection[] = [
  'dashboard',
  'companies',
  'users',
  'condominiums',
  'buildings',
  'villas',
  'people',
  'leases',
  'finance',
  'payments',
  'treasury',
  'security',
  'maintenance',
  'communication',
  'portalAdmin',
  'analytics',
  'saas',
  'audit',
  'settings',
];

export function getAllowedSectionsForRole(role: UserRole): AppSection[] {
  switch (role) {
    case 'super_admin':
    case 'company_admin':
      return ALL_ADMIN_SECTIONS;
    case 'condo_manager':
      return ALL_ADMIN_SECTIONS.filter((s) => s !== 'companies');
    case 'finance_director':
      return [
        'dashboard',
        'condominiums',
        'buildings',
        'villas',
        'people',
        'leases',
        'finance',
        'payments',
        'treasury',
        'portalAdmin',
        'analytics',
        'settings',
      ];
    case 'admin_staff':
      return [
        'dashboard',
        'condominiums',
        'buildings',
        'villas',
        'people',
        'leases',
        'finance',
        'payments',
        'security',
        'maintenance',
        'communication',
        'portalAdmin',
        'settings',
      ];
    case 'doorman':
    case 'security':
      return ['security', 'maintenance', 'portalAdmin', 'settings'];
    case 'service_provider':
      return ['maintenance', 'settings'];
    default:
      return ['settings'];
  }
}

export function getDefaultSectionForRole(role: UserRole): AppSection {
  return getAllowedSectionsForRole(role)[0] || 'dashboard';
}

