import type { Timestamp } from 'firebase/firestore';

export type DeploymentMode = 'cloud' | 'private';

export type SubscriptionPlan = 'starter' | 'professional' | 'business' | 'enterprise';

export type AccountStatus = 'active' | 'trial' | 'suspended';

export type UserRole =
  | 'super_admin'
  | 'company_admin'
  | 'condo_manager'
  | 'finance_director'
  | 'admin_staff'
  | 'doorman'
  | 'security'
  | 'owner'
  | 'tenant'
  | 'resident'
  | 'service_provider';

export type UserStatus = 'active' | 'invited' | 'suspended';

export type CondominiumType =
  | 'vertical'
  | 'horizontal'
  | 'gated_community'
  | 'urbanization'
  | 'housing_complex'
  | 'mixed'
  | 'commercial';

export type CondominiumStatus = 'active' | 'onboarding' | 'inactive';

export type OccupancyStatus = 'occupied' | 'vacant' | 'rented' | 'maintenance';

export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export interface Company {
  id: string;
  name: string;
  legalName?: string;
  nif?: string;
  email: string;
  phone?: string;
  country?: string;
  province?: string;
  address?: string;
  deploymentMode: DeploymentMode;
  plan: SubscriptionPlan;
  maxUnits: number;
  status: AccountStatus;
  ownerId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  companyId: string;
  role: UserRole;
  status: UserStatus;
  jobTitle?: string;
  acceptedInviteId?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Condominium {
  id: string;
  companyId: string;
  name: string;
  code: string;
  type: CondominiumType;
  address?: string;
  province: string;
  municipality: string;
  district?: string;
  neighborhood?: string;
  phone?: string;
  email?: string;
  managerName?: string;
  unitCount: number;
  startDate?: string;
  regulationNote?: string;
  status: CondominiumStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Building {
  id: string;
  companyId: string;
  condominiumId: string;
  name: string;
  code: string;
  blocksCount: number;
  floorsCount: number;
  plannedUnits: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Apartment {
  id: string;
  companyId: string;
  condominiumId: string;
  buildingId: string;
  block?: string;
  floor?: number;
  unitNumber: string;
  typology: string;
  areaSqm: number;
  bedrooms?: number;
  garageSpots?: number;
  hasStorage?: boolean;
  occupancyStatus: OccupancyStatus;
  ownerName?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Villa {
  id: string;
  companyId: string;
  condominiumId: string;
  zone: string;
  quadra?: string;
  street?: string;
  plotCode: string;
  villaNumber: string;
  landAreaSqm: number;
  builtAreaSqm: number;
  bedrooms?: number;
  bathrooms?: number;
  hasGarage?: boolean;
  hasPool?: boolean;
  hasGarden?: boolean;
  hasAnnex?: boolean;
  occupancyStatus: OccupancyStatus;
  ownerName?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Invitation {
  id: string;
  companyId: string;
  email: string;
  displayName: string;
  role: Exclude<UserRole, 'super_admin'>;
  status: InvitationStatus;
  invitedBy: string;
  condominiumId?: string;
  unitType?: UnitType;
  unitId?: string;
  unitLabel?: string;
  permissions?: {
    canViewFinance: boolean;
    canSubmitProof: boolean;
    canReserve: boolean;
    canInviteVisitors: boolean;
    canCreateRequests: boolean;
  };
  createdAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  companyId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export type PersonCategory =
  | 'owner'
  | 'tenant'
  | 'resident'
  | 'employee'
  | 'service_provider';

export type DocumentType = 'bi' | 'passport' | 'nif' | 'residence_card' | 'other';

export type UnitType = 'apartment' | 'villa';

export type RelationType = 'owner' | 'co_owner' | 'tenant' | 'resident';

export type LeaseStatus = 'active' | 'expiring' | 'ended' | 'terminated';

export type CurrencyCode = 'AOA' | 'USD' | 'EUR';

export interface Person {
  id: string;
  companyId: string;
  fullName: string;
  category: PersonCategory;
  documentType?: DocumentType;
  documentNumber?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  notes?: string;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UnitLink {
  id: string;
  companyId: string;
  condominiumId: string;
  unitType: UnitType;
  unitId: string;
  unitLabel: string;
  personId: string;
  personName: string;
  relationType: RelationType;
  ownershipPercent?: number;
  startDate: string;
  endDate?: string;
  status: 'active' | 'ended';
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Lease {
  id: string;
  companyId: string;
  condominiumId: string;
  unitType: UnitType;
  unitId: string;
  unitLabel: string;
  contractCode: string;
  ownerId?: string;
  ownerName?: string;
  tenantId: string;
  tenantName: string;
  startDate: string;
  endDate?: string;
  monthlyRent: number;
  depositAmount?: number;
  currency: CurrencyCode;
  paymentDay?: number;
  status: LeaseStatus;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ChargeType =
  | 'quota'
  | 'extraordinary'
  | 'fine'
  | 'service'
  | 'reservation'
  | 'other';

export type ChargeStatus = 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled';

export type PaymentMethod =
  | 'multicaixa_express'
  | 'bank_transfer'
  | 'payment_reference'
  | 'deposit'
  | 'in_person'
  | 'other';

export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'confirmed'
  | 'failed'
  | 'cancelled'
  | 'reversed';

export type ExpenseCategory =
  | 'water'
  | 'electricity'
  | 'security'
  | 'cleaning'
  | 'gardening'
  | 'maintenance'
  | 'fuel'
  | 'salaries'
  | 'internet'
  | 'insurance'
  | 'taxes'
  | 'other';

export type ExpenseStatus = 'pending' | 'paid' | 'cancelled';

export type TreasuryTxType = 'income' | 'expense' | 'reversal';

export interface BankAccount {
  id: string;
  companyId: string;
  condominiumId?: string;
  name: string;
  bankName?: string;
  accountNumber?: string;
  iban?: string;
  accountType: 'bank' | 'cash';
  currency: CurrencyCode;
  initialBalance: number;
  currentBalance: number;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Charge {
  id: string;
  companyId: string;
  condominiumId: string;
  unitType: UnitType;
  unitId: string;
  unitLabel: string;
  payerName?: string;
  payerUid?: string;
  referenceCode: string;
  chargeType: ChargeType;
  billingPeriod: string;
  description?: string;
  amount: number;
  paidAmount: number;
  discountAmount?: number;
  currency: CurrencyCode;
  dueDate: string;
  status: ChargeStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Payment {
  id: string;
  companyId: string;
  condominiumId: string;
  chargeId: string;
  chargeRef?: string;
  unitLabel?: string;
  payerName?: string;
  payerUid?: string;
  bankAccountId?: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethod;
  paymentDate: string;
  referenceCode: string;
  receiptNumber?: string;
  proofReference?: string;
  notes?: string;
  reversalReason?: string;
  status: PaymentStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Expense {
  id: string;
  companyId: string;
  condominiumId: string;
  category: ExpenseCategory;
  description: string;
  supplierName?: string;
  amount: number;
  currency: CurrencyCode;
  expenseDate: string;
  dueDate?: string;
  bankAccountId?: string;
  documentRef?: string;
  status: ExpenseStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TreasuryTransaction {
  id: string;
  companyId: string;
  condominiumId?: string;
  bankAccountId: string;
  bankAccountName?: string;
  txType: TreasuryTxType;
  category?: string;
  referenceCode?: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  txDate: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
}

export type VisitType =
  | 'guest'
  | 'service_provider'
  | 'delivery'
  | 'contractor'
  | 'official';

export type VisitStatus =
  | 'scheduled'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'blocked';

export type IncidentCategory =
  | 'access_breach'
  | 'noise'
  | 'parking'
  | 'suspicious_activity'
  | 'vandalism'
  | 'emergency'
  | 'other';

export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export type IncidentStatus = 'open' | 'investigating' | 'resolved' | 'closed';

export type MaintenanceCategory =
  | 'electrical'
  | 'plumbing'
  | 'elevator'
  | 'generator'
  | 'pool'
  | 'garden'
  | 'structure'
  | 'security_system'
  | 'cleaning'
  | 'other';

export type MaintenancePriority = 'low' | 'medium' | 'high' | 'urgent';

export type MaintenanceStatus =
  | 'open'
  | 'assigned'
  | 'in_progress'
  | 'waiting_parts'
  | 'completed'
  | 'cancelled';

export type PreventiveFrequency =
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual';

export interface Visitor {
  id: string;
  companyId: string;
  condominiumId: string;
  unitLabel: string;
  hostName?: string;
  visitorName: string;
  documentNumber?: string;
  phone?: string;
  vehiclePlate?: string;
  visitType: VisitType;
  expectedDate: string;
  checkInTime?: string;
  checkOutTime?: string;
  gateNote?: string;
  status: VisitStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Vehicle {
  id: string;
  companyId: string;
  condominiumId: string;
  unitLabel: string;
  ownerName?: string;
  plateNumber: string;
  brandModel: string;
  color?: string;
  parkingSpot?: string;
  tagCode?: string;
  status: 'active' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SecurityIncident {
  id: string;
  companyId: string;
  condominiumId: string;
  title: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  location?: string;
  incidentDate: string;
  description: string;
  reportedByName?: string;
  resolutionNote?: string;
  status: IncidentStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MaintenanceOrder {
  id: string;
  companyId: string;
  condominiumId: string;
  code: string;
  title: string;
  description?: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  location?: string;
  assignedToName?: string;
  scheduledDate?: string;
  completedDate?: string;
  estimatedCost?: number;
  actualCost?: number;
  currency: CurrencyCode;
  preventivePlanId?: string;
  resolutionNote?: string;
  status: MaintenanceStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PreventivePlan {
  id: string;
  companyId: string;
  condominiumId: string;
  assetName: string;
  category: MaintenanceCategory;
  frequency: PreventiveFrequency;
  nextDueDate: string;
  lastExecutedDate?: string;
  responsibleName?: string;
  estimatedCost?: number;
  currency: CurrencyCode;
  checklistNote?: string;
  status: 'active' | 'paused';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AnnouncementCategory =
  | 'notice'
  | 'assembly'
  | 'maintenance'
  | 'finance'
  | 'security'
  | 'event';

export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type ResidentRequestType =
  | 'complaint'
  | 'suggestion'
  | 'maintenance'
  | 'finance'
  | 'document'
  | 'other';

export type ResidentRequestStatus = 'open' | 'in_review' | 'resolved' | 'closed';

export interface Announcement {
  id: string;
  companyId: string;
  condominiumId: string;
  title: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  content: string;
  publishDate: string;
  expiresAt?: string;
  authorName?: string;
  pinned: boolean;
  status: 'published' | 'archived';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CommonArea {
  id: string;
  companyId: string;
  condominiumId: string;
  name: string;
  capacity: number;
  hourlyRate: number;
  currency: CurrencyCode;
  openHours?: string;
  rulesNote?: string;
  status: 'available' | 'maintenance' | 'inactive';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Reservation {
  id: string;
  companyId: string;
  condominiumId: string;
  areaId: string;
  areaName: string;
  unitLabel: string;
  residentName: string;
  reservationDate: string;
  startTime: string;
  endTime: string;
  guestsCount?: number;
  feeAmount: number;
  currency: CurrencyCode;
  notes?: string;
  status: ReservationStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ResidentRequest {
  id: string;
  companyId: string;
  condominiumId: string;
  code: string;
  unitLabel: string;
  requesterName: string;
  type: ResidentRequestType;
  subject: string;
  description: string;
  responseNote?: string;
  status: ResidentRequestStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Poll {
  id: string;
  companyId: string;
  condominiumId: string;
  title: string;
  description?: string;
  closingDate: string;
  options: string[];
  voteCounts: number[];
  voterIds: string[];
  status: 'open' | 'closed';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AppSection =
  | 'dashboard'
  | 'companies'
  | 'users'
  | 'condominiums'
  | 'buildings'
  | 'villas'
  | 'people'
  | 'leases'
  | 'finance'
  | 'payments'
  | 'treasury'
  | 'security'
  | 'maintenance'
  | 'communication'
  | 'portalAdmin'
  | 'analytics'
  | 'saas'
  | 'audit'
  | 'settings';
