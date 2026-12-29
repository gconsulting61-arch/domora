import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type {
  Company,
  CurrencyCode,
  DeploymentMode,
  SubscriptionPlan,
  UserProfile,
} from '../types/domora';
import { generateCleanId, sanitizeText } from '../utils/constants';
import { logAuditEvent, updateCompany } from './domoraService';
import { db } from './firebase';

export type SubscriptionBillingCycle = 'monthly' | 'annual';
export type SubscriptionInvoiceStatus = 'pending' | 'paid' | 'overdue' | 'cancelled';
export type PlanRequestStatus = 'pending' | 'approved' | 'rejected';
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'won' | 'archived';

export interface SubscriptionInvoice {
  id: string;
  companyId: string;
  companyName: string;
  invoiceNumber: string;
  plan: SubscriptionPlan;
  deploymentMode: DeploymentMode;
  billingCycle: SubscriptionBillingCycle;
  periodLabel: string;
  amount: number;
  currency: CurrencyCode;
  dueDate: string;
  status: SubscriptionInvoiceStatus;
  paymentRef?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PlanChangeRequest {
  id: string;
  companyId: string;
  companyName: string;
  requesterUid: string;
  requesterEmail: string;
  currentPlan: SubscriptionPlan;
  requestedPlan: SubscriptionPlan;
  requestedMode: DeploymentMode;
  estimatedUnits: number;
  notes?: string;
  status: PlanRequestStatus;
  adminNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CommercialLead {
  id: string;
  fullName: string;
  companyName: string;
  email: string;
  phone?: string;
  province?: string;
  estimatedUnits: number;
  interestedPlan: SubscriptionPlan;
  deploymentMode: DeploymentMode;
  message?: string;
  status: LeadStatus;
  createdAt?: Timestamp | null;
}

export const SAAS_MONTHLY_PRICE: Record<CurrencyCode, Record<SubscriptionPlan, number>> = {
  AOA: {
    starter: 35000,
    professional: 85000,
    business: 185000,
    enterprise: 420000,
  },
  USD: {
    starter: 39,
    professional: 95,
    business: 210,
    enterprise: 490,
  },
  EUR: {
    starter: 36,
    professional: 89,
    business: 195,
    enterprise: 450,
  },
};

export function getPlanPrice(
  plan: SubscriptionPlan,
  currency: CurrencyCode,
  cycle: SubscriptionBillingCycle,
): number {
  const monthly = SAAS_MONTHLY_PRICE[currency][plan];
  return cycle === 'annual' ? Math.round(monthly * 12 * 0.8) : monthly;
}

export const SAAS_FEATURES: Record<SubscriptionPlan, string[]> = {
  starter: [
    'Até 30 unidades habitacionais',
    'Gestão de edifícios ou vivendas',
    'Portal do Morador (PWA)',
    'Quotas, recibos e auditoria base',
  ],
  professional: [
    'Até 100 unidades em múltiplos condomínios',
    'RBAC completo por função',
    'Validação de comprovativos e Tesouraria',
    'Convites QR Code e encomendas',
  ],
  business: [
    'Até 300 unidades com multi-tenant rigoroso',
    'Comunidade privada e reservas online',
    'Módulo IA e Analytics executivos',
    'Suporte prioritário em Angola',
  ],
  enterprise: [
    'Mais de 300 unidades (escala personalizada)',
    'Opção DOMORA Cloud ou Private dedicada',
    'Onboarding assistido e formação de equipa',
    'Políticas dedicadas de segurança e backups',
  ],
};

export const INVOICE_STATUS_LABELS: Record<SubscriptionInvoiceStatus, string> = {
  pending: 'Pendente',
  paid: 'Paga',
  overdue: 'Em atraso',
  cancelled: 'Cancelada',
};

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'Novo pedido',
  contacted: 'Contactado',
  qualified: 'Qualificado',
  won: 'Convertido',
  archived: 'Arquivado',
};

export const REQUEST_STATUS_LABELS: Record<PlanRequestStatus, string> = {
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Recusado',
};

export async function fetchSubscriptionInvoices(
  profile: UserProfile,
  companyId?: string,
): Promise<SubscriptionInvoice[]> {
  const q =
    profile.role === 'super_admin'
      ? query(collection(db, 'subscription_invoices'), limit(300))
      : query(
          collection(db, 'subscription_invoices'),
          where('companyId', '==', companyId || profile.companyId),
          limit(200),
        );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<SubscriptionInvoice, 'id'>) }))
    .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
}

export async function createSubscriptionInvoice(
  actor: UserProfile,
  company: Company,
  payload: {
    billingCycle: SubscriptionBillingCycle;
    periodLabel: string;
    currency: CurrencyCode;
    dueDate: string;
    amount?: number;
    notes?: string;
  },
): Promise<string> {
  const id = generateCleanId('sinv');
  const invoiceNumber = `FAT-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  const amount =
    payload.amount && payload.amount > 0
      ? payload.amount
      : getPlanPrice(company.plan, payload.currency, payload.billingCycle);

  await setDoc(doc(db, 'subscription_invoices', id), {
    companyId: company.id,
    companyName: company.name,
    invoiceNumber,
    plan: company.plan,
    deploymentMode: company.deploymentMode,
    billingCycle: payload.billingCycle,
    periodLabel: sanitizeText(payload.periodLabel, 80),
    amount,
    currency: payload.currency,
    dueDate: payload.dueDate,
    status: 'pending',
    notes: sanitizeText(payload.notes || '', 400),
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logAuditEvent({
    companyId: company.id,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'saas.fatura_emitida',
    entityType: 'subscription_invoice',
    entityId: id,
    summary: `Fatura ${invoiceNumber} emitida para ${company.name} (${amount} ${payload.currency}).`,
  });
  return id;
}

export async function updateSubscriptionInvoiceStatus(
  actor: UserProfile,
  invoice: SubscriptionInvoice,
  status: SubscriptionInvoiceStatus,
  paymentRef?: string,
): Promise<void> {
  await updateDoc(doc(db, 'subscription_invoices', invoice.id), {
    status,
    ...(paymentRef ? { paymentRef: sanitizeText(paymentRef, 80) } : {}),
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: invoice.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'saas.fatura_atualizada',
    entityType: 'subscription_invoice',
    entityId: invoice.id,
    summary: `Fatura ${invoice.invoiceNumber} atualizada para ${status}.`,
  });
}

export async function fetchPlanRequests(
  profile: UserProfile,
  companyId?: string,
): Promise<PlanChangeRequest[]> {
  const q =
    profile.role === 'super_admin'
      ? query(collection(db, 'plan_requests'), limit(200))
      : query(
          collection(db, 'plan_requests'),
          where('companyId', '==', companyId || profile.companyId),
          limit(100),
        );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<PlanChangeRequest, 'id'>) }))
    .sort((a, b) => {
      const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return tB - tA;
    });
}

export async function createPlanChangeRequest(
  actor: UserProfile,
  company: Company,
  payload: {
    requestedPlan: SubscriptionPlan;
    requestedMode: DeploymentMode;
    estimatedUnits: number;
    notes?: string;
  },
): Promise<string> {
  const id = generateCleanId('plr');
  await setDoc(doc(db, 'plan_requests', id), {
    companyId: company.id,
    companyName: company.name,
    requesterUid: actor.uid,
    requesterEmail: actor.email,
    currentPlan: company.plan,
    requestedPlan: payload.requestedPlan,
    requestedMode: payload.requestedMode,
    estimatedUnits: Math.max(1, payload.estimatedUnits),
    notes: sanitizeText(payload.notes || '', 500),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function resolvePlanRequest(
  actor: UserProfile,
  reqItem: PlanChangeRequest,
  approve: boolean,
  adminNote?: string,
): Promise<void> {
  await updateDoc(doc(db, 'plan_requests', reqItem.id), {
    status: approve ? 'approved' : 'rejected',
    adminNote: sanitizeText(adminNote || '', 300),
    updatedAt: serverTimestamp(),
  });

  if (approve) {
    await updateCompany(actor, reqItem.companyId, {
      plan: reqItem.requestedPlan,
      deploymentMode: reqItem.requestedMode,
      status: 'active',
    });
  }
}

export async function submitCommercialLead(payload: {
  fullName: string;
  companyName: string;
  email: string;
  phone?: string;
  province?: string;
  estimatedUnits: number;
  interestedPlan: SubscriptionPlan;
  deploymentMode: DeploymentMode;
  message?: string;
}): Promise<string> {
  const id = generateCleanId('led');
  await setDoc(doc(db, 'commercial_leads', id), {
    fullName: sanitizeText(payload.fullName, 140),
    companyName: sanitizeText(payload.companyName, 160),
    email: sanitizeText(payload.email.toLowerCase(), 160),
    phone: sanitizeText(payload.phone || '', 40),
    province: sanitizeText(payload.province || 'Luanda', 80),
    estimatedUnits: Math.max(1, Number(payload.estimatedUnits) || 10),
    interestedPlan: payload.interestedPlan,
    deploymentMode: payload.deploymentMode,
    message: sanitizeText(payload.message || '', 800),
    status: 'new',
    createdAt: serverTimestamp(),
  });
  return id;
}

export async function fetchCommercialLeads(): Promise<CommercialLead[]> {
  const snap = await getDocs(query(collection(db, 'commercial_leads'), limit(250)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<CommercialLead, 'id'>) }))
    .sort((a, b) => {
      const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
      const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
      return tB - tA;
    });
}

export async function updateCommercialLeadStatus(leadId: string, status: LeadStatus): Promise<void> {
  await updateDoc(doc(db, 'commercial_leads', leadId), { status });
}
