import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import type {
  AccountStatus,
  Announcement,
  AnnouncementCategory,
  AnnouncementPriority,
  Apartment,
  AuditLog,
  BankAccount,
  Building,
  Charge,
  ChargeStatus,
  ChargeType,
  CommonArea,
  Company,
  Condominium,
  CondominiumStatus,
  CondominiumType,
  CurrencyCode,
  DeploymentMode,
  DocumentType,
  Expense,
  ExpenseCategory,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  Invitation,
  Lease,
  LeaseStatus,
  MaintenanceCategory,
  MaintenanceOrder,
  MaintenancePriority,
  MaintenanceStatus,
  OccupancyStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Person,
  PersonCategory,
  Poll,
  PreventiveFrequency,
  PreventivePlan,
  RelationType,
  Reservation,
  ReservationStatus,
  ResidentRequest,
  ResidentRequestStatus,
  ResidentRequestType,
  SecurityIncident,
  SubscriptionPlan,
  TreasuryTransaction,
  UnitLink,
  UnitType,
  UserProfile,
  UserRole,
  UserStatus,
  Vehicle,
  Villa,
  VisitStatus,
  VisitType,
  Visitor,
} from '../types/domora';
import {
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  PLAN_LIMITS,
  generateCleanId,
  sanitizeText,
} from '../utils/constants';
import { db } from './firebase';
import { OperationType, handleFirestoreError } from './firestoreErrors';

export interface WorkspaceData {
  companies: Company[];
  users: UserProfile[];
  condominiums: Condominium[];
  buildings: Building[];
  apartments: Apartment[];
  villas: Villa[];
  people: Person[];
  unitLinks: UnitLink[];
  leases: Lease[];
  bankAccounts: BankAccount[];
  charges: Charge[];
  payments: Payment[];
  expenses: Expense[];
  treasuryTransactions: TreasuryTransaction[];
  visitors: Visitor[];
  vehicles: Vehicle[];
  securityIncidents: SecurityIncident[];
  maintenanceOrders: MaintenanceOrder[];
  preventivePlans: PreventivePlan[];
  announcements: Announcement[];
  commonAreas: CommonArea[];
  reservations: Reservation[];
  residentRequests: ResidentRequest[];
  polls: Poll[];
  invitations: Invitation[];
  auditLogs: AuditLog[];
}

export async function logAuditEvent(params: {
  companyId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  if (!params.companyId) return;
  const logId = generateCleanId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      companyId: params.companyId,
      actorId: params.actorId,
      actorEmail: sanitizeText(params.actorEmail, 160),
      action: sanitizeText(params.action, 80),
      entityType: sanitizeText(params.entityType, 50),
      entityId: sanitizeText(params.entityId, 128),
      summary: sanitizeText(params.summary, 260),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging failure should not break primary operation
  }
}

export async function acceptPendingInvitationForUser(
  profile: UserProfile,
): Promise<UserProfile | null> {
  const normalizedEmail = (profile.email || '').trim().toLowerCase();
  if (!normalizedEmail || profile.companyId || profile.role === 'super_admin') {
    return null;
  }

  try {
    const q = query(
      collection(db, 'invitations'),
      where('email', '==', normalizedEmail),
      where('status', '==', 'pending'),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const inviteDoc = snap.docs[0];
    const invite = inviteDoc.data() as Omit<Invitation, 'id'>;
    if (!invite.companyId || !invite.role) return null;

    const userRef = doc(db, 'users', profile.uid);
    // Step 1: Link user profile first while invitation status is still 'pending'
    await updateDoc(userRef, {
      companyId: invite.companyId,
      role: invite.role,
      acceptedInviteId: inviteDoc.id,
      updatedAt: serverTimestamp(),
    });

    // Step 2: Mark invitation accepted
    try {
      await updateDoc(doc(db, 'invitations', inviteDoc.id), {
        status: 'accepted',
      });
    } catch {
      // Non-blocking if invitation was already closed concurrently
    }

    // Step 3: Auto-create unit membership if invitation specifies a unit
    if (invite.condominiumId && invite.unitId && invite.unitLabel) {
      try {
        const memRole =
          invite.role === 'owner'
            ? 'owner'
            : invite.role === 'tenant'
              ? 'tenant'
              : 'family_member';
        const defaultPerms =
          memRole === 'family_member'
            ? {
                canViewFinance: false,
                canSubmitProof: false,
                canReserve: true,
                canInviteVisitors: true,
                canCreateRequests: true,
              }
            : {
                canViewFinance: true,
                canSubmitProof: true,
                canReserve: true,
                canInviteVisitors: true,
                canCreateRequests: true,
              };
        const memId = `mem_${inviteDoc.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`;
        await setDoc(doc(db, 'memberships', memId), {
          companyId: invite.companyId,
          condominiumId: invite.condominiumId,
          unitType: invite.unitType || 'apartment',
          unitId: invite.unitId,
          unitLabel: sanitizeText(invite.unitLabel, 80),
          userId: profile.uid,
          userEmail: normalizedEmail,
          userName: sanitizeText(profile.displayName || invite.displayName || normalizedEmail, 140),
          role: memRole,
          permissions: invite.permissions || defaultPerms,
          status: 'active',
          createdBy: invite.invitedBy || profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking if membership already exists or unit metadata is partial
      }
    }

    await logAuditEvent({
      companyId: invite.companyId,
      actorId: profile.uid,
      actorEmail: profile.email,
      action: 'utilizador.convite_aceite',
      entityType: 'invitation',
      entityId: inviteDoc.id,
      summary: `${profile.displayName || profile.email} aceitou automaticamente o convite como ${invite.role}.`,
    });

    const refreshed = await getDoc(userRef);
    return refreshed.exists() ? (refreshed.data() as UserProfile) : null;
  } catch {
    // Non-blocking during login; user can still retry or complete onboarding
    return null;
  }
}

export async function ensureUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (user.emailVerified && !existing.companyId && existing.role !== 'super_admin') {
        const linked = await acceptPendingInvitationForUser(existing);
        if (linked) return linked;
      }
      return existing;
    }

    const isBootstrapAdmin =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL;

    const newProfile = {
      uid: user.uid,
      email: sanitizeText((user.email || 'utilizador@domora.app').toLowerCase(), 160),
      displayName: sanitizeText(user.displayName || user.email?.split('@')[0] || 'Utilizador', 120),
      companyId: '',
      role: (isBootstrapAdmin ? 'super_admin' : 'company_admin') as UserRole,
      status: 'active' as UserStatus,
      jobTitle: isBootstrapAdmin ? 'Administrador de Plataforma' : 'Gestor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfile);
    const created = await getDoc(ref);
    const profile = created.data() as UserProfile;

    if (user.emailVerified && !isBootstrapAdmin) {
      const linked = await acceptPendingInvitationForUser(profile);
      if (linked) return linked;
    }

    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchWorkspaceData(profile: UserProfile): Promise<WorkspaceData> {
  const isSuperAdmin = profile.role === 'super_admin';
  const companyId = profile.companyId;
  const canListUsersAndAudit =
    isSuperAdmin || profile.role === 'company_admin' || profile.role === 'condo_manager';
  const canManageOps =
    canListUsersAndAudit ||
    profile.role === 'admin_staff' ||
    profile.role === 'finance_director';
  const canManageFinance =
    isSuperAdmin ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'finance_director';
  const canManageSecurity =
    isSuperAdmin ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'admin_staff' ||
    profile.role === 'doorman' ||
    profile.role === 'security';
  const canManageMaintenance =
    canManageOps ||
    profile.role === 'service_provider' ||
    profile.role === 'doorman' ||
    profile.role === 'security';

  if (!isSuperAdmin && !companyId) {
    return {
      companies: [],
      users: [profile],
      condominiums: [],
      buildings: [],
      apartments: [],
      villas: [],
      people: [],
      unitLinks: [],
      leases: [],
      bankAccounts: [],
      charges: [],
      payments: [],
      expenses: [],
      treasuryTransactions: [],
      visitors: [],
      vehicles: [],
      securityIncidents: [],
      maintenanceOrders: [],
      preventivePlans: [],
      announcements: [],
      commonAreas: [],
      reservations: [],
      residentRequests: [],
      polls: [],
      invitations: [],
      auditLogs: [],
    };
  }

  let companies: Company[] = [];
  try {
    if (isSuperAdmin) {
      const snap = await getDocs(query(collection(db, 'companies'), limit(50)));
      companies = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Company, 'id'>) }));
    } else if (companyId) {
      const snap = await getDoc(doc(db, 'companies', companyId));
      if (snap.exists()) {
        companies = [{ id: snap.id, ...(snap.data() as Omit<Company, 'id'>) }];
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companies');
  }

  const PAGE_SIZE = 500;
  const MAX_DOCS_PER_COLLECTION = 5000;

  const fetchPaged = async <T>(name: string, maxDocs = MAX_DOCS_PER_COLLECTION): Promise<T[]> => {
    const results: T[] = [];
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    while (results.length < maxDocs) {
      const batchLimit = Math.min(PAGE_SIZE, maxDocs - results.length);
      const constraints = isSuperAdmin
        ? [limit(batchLimit)]
        : [where('companyId', '==', companyId), limit(batchLimit)];
      const q: Query<DocumentData> = lastDoc
        ? query(collection(db, name), ...constraints, startAfter(lastDoc))
        : query(collection(db, name), ...constraints);
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      for (const d of snap.docs) {
        results.push({ id: d.id, ...d.data() } as T);
      }
      if (snap.docs.length < batchLimit) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }
    return results;
  };

  const safeList = async <T>(name: string, enabled = true, maxDocs = MAX_DOCS_PER_COLLECTION): Promise<T[]> => {
    if (!enabled) return [];
    try {
      return await fetchPaged<T>(name, maxDocs);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, name);
    }
  };

  const [
    users,
    condominiums,
    buildings,
    apartments,
    villas,
    people,
    unitLinks,
    leases,
    bankAccounts,
    charges,
    payments,
    expenses,
    treasuryTransactions,
    visitors,
    vehicles,
    securityIncidents,
    maintenanceOrders,
    preventivePlans,
    announcements,
    commonAreas,
    reservations,
    residentRequests,
    polls,
    invitations,
    auditLogs,
  ] = await Promise.all([
    canListUsersAndAudit
      ? safeList<UserProfile>('users')
      : Promise.resolve([profile]),
    safeList<Condominium>('condominiums'),
    safeList<Building>('buildings'),
    safeList<Apartment>('apartments'),
    safeList<Villa>('villas'),
    safeList<Person>('people', canManageOps),
    safeList<UnitLink>('unit_links'),
    safeList<Lease>('leases', canManageOps),
    safeList<BankAccount>('bank_accounts', canManageFinance),
    safeList<Charge>('charges', canManageOps),
    safeList<Payment>('payments', canManageOps),
    safeList<Expense>('expenses', canManageOps),
    safeList<TreasuryTransaction>('treasury_transactions', canManageFinance),
    safeList<Visitor>('visitors', canManageSecurity),
    safeList<Vehicle>('vehicles', canManageSecurity),
    safeList<SecurityIncident>('security_incidents', canManageSecurity),
    safeList<MaintenanceOrder>('maintenance_orders', canManageMaintenance),
    safeList<PreventivePlan>('preventive_plans', canManageMaintenance),
    safeList<Announcement>('announcements'),
    safeList<CommonArea>('common_areas'),
    safeList<Reservation>('reservations'),
    (async (): Promise<ResidentRequest[]> => {
      try {
        const results: ResidentRequest[] = [];
        let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
        while (results.length < 2000) {
          const base = isSuperAdmin
            ? [limit(PAGE_SIZE)]
            : canManageOps
              ? [where('companyId', '==', companyId), limit(PAGE_SIZE)]
              : [where('createdBy', '==', profile.uid), limit(PAGE_SIZE)];
          const reqQuery: Query<DocumentData> = lastDoc
            ? query(collection(db, 'resident_requests'), ...base, startAfter(lastDoc))
            : query(collection(db, 'resident_requests'), ...base);
          const snap: QuerySnapshot<DocumentData> = await getDocs(reqQuery);
          for (const d of snap.docs) {
            results.push({ id: d.id, ...d.data() } as ResidentRequest);
          }
          if (snap.docs.length < PAGE_SIZE) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }
        return results;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'resident_requests');
      }
    })(),
    safeList<Poll>('polls', true, 500),
    safeList<Invitation>('invitations', canListUsersAndAudit, 1000),
    safeList<AuditLog>('audit_logs', canListUsersAndAudit, 1000),
  ]);

  auditLogs.sort((a, b) => {
    const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return tB - tA;
  });

  treasuryTransactions.sort((a, b) => {
    const dCmp = (b.txDate || '').localeCompare(a.txDate || '');
    if (dCmp !== 0) return dCmp;
    const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return tB - tA;
  });

  charges.sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));
  payments.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
  expenses.sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || ''));
  visitors.sort((a, b) => (b.expectedDate || '').localeCompare(a.expectedDate || ''));
  securityIncidents.sort((a, b) => (b.incidentDate || '').localeCompare(a.incidentDate || ''));
  maintenanceOrders.sort((a, b) => (b.scheduledDate || '').localeCompare(a.scheduledDate || ''));
  announcements.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.publishDate || '').localeCompare(a.publishDate || '');
  });
  commonAreas.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  reservations.sort((a, b) => {
    const dCmp = (b.reservationDate || '').localeCompare(a.reservationDate || '');
    if (dCmp !== 0) return dCmp;
    return (b.startTime || '').localeCompare(a.startTime || '');
  });
  residentRequests.sort((a, b) => {
    const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    if (tB !== tA) return tB - tA;
    return (b.code || '').localeCompare(a.code || '');
  });
  polls.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    return (a.closingDate || '').localeCompare(b.closingDate || '');
  });
  preventivePlans.sort((a, b) => (a.nextDueDate || '').localeCompare(b.nextDueDate || ''));

  return {
    companies,
    users,
    condominiums,
    buildings,
    apartments,
    villas,
    people,
    unitLinks,
    leases,
    bankAccounts,
    charges,
    payments,
    expenses,
    treasuryTransactions,
    visitors,
    vehicles,
    securityIncidents,
    maintenanceOrders,
    preventivePlans,
    announcements,
    commonAreas,
    reservations,
    residentRequests,
    polls,
    invitations,
    auditLogs,
  };
}

export async function createCompany(
  profile: UserProfile,
  input: {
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
    status: AccountStatus;
  },
  linkToCurrentUser = false,
): Promise<string> {
  const companyId = generateCleanId('cmp');
  const maxUnits = PLAN_LIMITS[input.plan];
  try {
    await setDoc(doc(db, 'companies', companyId), {
      name: sanitizeText(input.name, 140),
      legalName: sanitizeText(input.legalName || '', 180),
      nif: sanitizeText(input.nif || '', 40),
      email: sanitizeText(input.email, 160),
      phone: sanitizeText(input.phone || '', 40),
      country: sanitizeText(input.country || 'Angola', 60),
      province: sanitizeText(input.province || 'Luanda', 80),
      address: sanitizeText(input.address || '', 240),
      deploymentMode: input.deploymentMode,
      plan: input.plan,
      maxUnits,
      status: input.status,
      ownerId: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (linkToCurrentUser || !profile.companyId) {
      await updateDoc(doc(db, 'users', profile.uid), {
        companyId,
        role: profile.role === 'super_admin' ? 'super_admin' : 'company_admin',
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditEvent({
      companyId,
      actorId: profile.uid,
      actorEmail: profile.email,
      action: 'empresa.criada',
      entityType: 'company',
      entityId: companyId,
      summary: `Empresa "${sanitizeText(input.name, 80)}" registada (${input.deploymentMode.toUpperCase()}).`,
    });

    return companyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companies/${companyId}`);
  }
}

export async function updateCompany(
  profile: UserProfile,
  companyId: string,
  input: Partial<{
    name: string;
    legalName: string;
    nif: string;
    email: string;
    phone: string;
    country: string;
    province: string;
    address: string;
    deploymentMode: DeploymentMode;
    plan: SubscriptionPlan;
    status: AccountStatus;
  }>,
): Promise<void> {
  const isSuperAdmin = profile.role === 'super_admin';
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (input.name !== undefined) payload.name = sanitizeText(input.name, 140);
  if (input.legalName !== undefined) payload.legalName = sanitizeText(input.legalName, 180);
  if (input.nif !== undefined) payload.nif = sanitizeText(input.nif, 40);
  if (input.email !== undefined) payload.email = sanitizeText(input.email, 160);
  if (input.phone !== undefined) payload.phone = sanitizeText(input.phone, 40);
  if (input.country !== undefined) payload.country = sanitizeText(input.country, 60);
  if (input.province !== undefined) payload.province = sanitizeText(input.province, 80);
  if (input.address !== undefined) payload.address = sanitizeText(input.address, 240);
  if (isSuperAdmin) {
    if (input.deploymentMode !== undefined) payload.deploymentMode = input.deploymentMode;
    if (input.plan !== undefined) {
      payload.plan = input.plan;
      payload.maxUnits = PLAN_LIMITS[input.plan];
    }
    if (input.status !== undefined) payload.status = input.status;
  }

  try {
    await updateDoc(doc(db, 'companies', companyId), payload);
    await logAuditEvent({
      companyId,
      actorId: profile.uid,
      actorEmail: profile.email,
      action: 'empresa.atualizada',
      entityType: 'company',
      entityId: companyId,
      summary: `Dados institucionais da empresa atualizados.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `companies/${companyId}`);
  }
}

export async function updateUserProfile(
  actor: UserProfile,
  targetUid: string,
  input: {
    displayName: string;
    phone?: string;
    jobTitle?: string;
    role?: UserRole;
    status?: UserStatus;
  },
  companyId: string,
): Promise<void> {
  const isSelf = actor.uid === targetUid;
  const isPrivileged =
    actor.role === 'super_admin' || actor.role === 'company_admin' || actor.role === 'condo_manager';
  const payload: Record<string, unknown> = {
    displayName: sanitizeText(input.displayName, 120),
    phone: sanitizeText(input.phone || '', 40),
    jobTitle: sanitizeText(input.jobTitle || '', 100),
    updatedAt: serverTimestamp(),
  };

  if (isPrivileged && !isSelf) {
    if (input.role && input.role !== 'super_admin') payload.role = input.role;
    if (input.status) payload.status = input.status;
  } else if (actor.role === 'super_admin' && input.role && input.status) {
    payload.role = input.role;
    payload.status = input.status;
  }

  try {
    await updateDoc(doc(db, 'users', targetUid), payload);
    if (companyId) {
      await logAuditEvent({
        companyId,
        actorId: actor.uid,
        actorEmail: actor.email,
        action: 'utilizador.atualizado',
        entityType: 'user',
        entityId: targetUid,
        summary: `Perfil de "${sanitizeText(input.displayName, 80)}" atualizado.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function createInvitation(
  actor: UserProfile,
  input: {
    companyId: string;
    email: string;
    displayName: string;
    role: Exclude<UserRole, 'super_admin'>;
  },
): Promise<string> {
  const inviteId = generateCleanId('inv');
  try {
    await setDoc(doc(db, 'invitations', inviteId), {
      companyId: input.companyId,
      email: sanitizeText(input.email.toLowerCase(), 160),
      displayName: sanitizeText(input.displayName, 120),
      role: input.role,
      status: 'pending',
      invitedBy: actor.uid,
      createdAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'utilizador.convidado',
      entityType: 'invitation',
      entityId: inviteId,
      summary: `Convite emitido para ${sanitizeText(input.email, 100)} (${input.role}).`,
    });
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invitations/${inviteId}`);
  }
}

export async function revokeInvitation(
  actor: UserProfile,
  inviteId: string,
  companyId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invitations', inviteId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'convite.revogado',
      entityType: 'invitation',
      entityId: inviteId,
      summary: 'Convite de acesso removido.',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `invitations/${inviteId}`);
  }
}

export async function createCondominium(
  actor: UserProfile,
  input: {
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
  },
): Promise<string> {
  const condoId = generateCleanId('cnd');
  try {
    await setDoc(doc(db, 'condominiums', condoId), {
      companyId: input.companyId,
      name: sanitizeText(input.name, 140),
      code: sanitizeText(input.code.toUpperCase(), 30),
      type: input.type,
      address: sanitizeText(input.address || '', 240),
      province: sanitizeText(input.province, 80),
      municipality: sanitizeText(input.municipality, 80),
      district: sanitizeText(input.district || '', 80),
      neighborhood: sanitizeText(input.neighborhood || '', 80),
      phone: sanitizeText(input.phone || '', 40),
      email: sanitizeText(input.email || '', 160),
      managerName: sanitizeText(input.managerName || '', 120),
      unitCount: Math.max(0, Number(input.unitCount) || 0),
      startDate: sanitizeText(input.startDate || '', 20),
      regulationNote: sanitizeText(input.regulationNote || '', 1000),
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'condominio.criado',
      entityType: 'condominium',
      entityId: condoId,
      summary: `Condomínio "${sanitizeText(input.name, 80)}" (${sanitizeText(input.code.toUpperCase(), 20)}) adicionado.`,
    });
    return condoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `condominiums/${condoId}`);
  }
}

export async function updateCondominium(
  actor: UserProfile,
  condoId: string,
  companyId: string,
  input: {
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
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'condominiums', condoId), {
      name: sanitizeText(input.name, 140),
      code: sanitizeText(input.code.toUpperCase(), 30),
      type: input.type,
      address: sanitizeText(input.address || '', 240),
      province: sanitizeText(input.province, 80),
      municipality: sanitizeText(input.municipality, 80),
      district: sanitizeText(input.district || '', 80),
      neighborhood: sanitizeText(input.neighborhood || '', 80),
      phone: sanitizeText(input.phone || '', 40),
      email: sanitizeText(input.email || '', 160),
      managerName: sanitizeText(input.managerName || '', 120),
      unitCount: Math.max(0, Number(input.unitCount) || 0),
      startDate: sanitizeText(input.startDate || '', 20),
      regulationNote: sanitizeText(input.regulationNote || '', 1000),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'condominio.atualizado',
      entityType: 'condominium',
      entityId: condoId,
      summary: `Condomínio "${sanitizeText(input.name, 80)}" atualizado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `condominiums/${condoId}`);
  }
}

export async function deleteCondominium(
  actor: UserProfile,
  condoId: string,
  companyId: string,
  name: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'condominiums', condoId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'condominio.removido',
      entityType: 'condominium',
      entityId: condoId,
      summary: `Condomínio "${sanitizeText(name, 80)}" eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `condominiums/${condoId}`);
  }
}

export async function createBuilding(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    name: string;
    code: string;
    blocksCount: number;
    floorsCount: number;
    plannedUnits: number;
  },
): Promise<string> {
  const buildingId = generateCleanId('bld');
  try {
    await setDoc(doc(db, 'buildings', buildingId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      name: sanitizeText(input.name, 120),
      code: sanitizeText(input.code.toUpperCase(), 30),
      blocksCount: Math.max(1, Number(input.blocksCount) || 1),
      floorsCount: Math.max(1, Number(input.floorsCount) || 1),
      plannedUnits: Math.max(0, Number(input.plannedUnits) || 0),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'edificio.criado',
      entityType: 'building',
      entityId: buildingId,
      summary: `Edifício "${sanitizeText(input.name, 80)}" criado.`,
    });
    return buildingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `buildings/${buildingId}`);
  }
}

export async function deleteBuilding(
  actor: UserProfile,
  buildingId: string,
  companyId: string,
  name: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'buildings', buildingId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'edificio.removido',
      entityType: 'building',
      entityId: buildingId,
      summary: `Edifício "${sanitizeText(name, 80)}" eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `buildings/${buildingId}`);
  }
}

export async function createApartment(
  actor: UserProfile,
  input: {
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
  },
): Promise<string> {
  const apartmentId = generateCleanId('apt');
  try {
    await setDoc(doc(db, 'apartments', apartmentId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      buildingId: input.buildingId,
      block: sanitizeText(input.block || 'A', 30),
      floor: Number(input.floor) || 0,
      unitNumber: sanitizeText(input.unitNumber.toUpperCase(), 30),
      typology: sanitizeText(input.typology, 20),
      areaSqm: Math.max(0, Number(input.areaSqm) || 0),
      bedrooms: Math.max(0, Number(input.bedrooms) || 0),
      garageSpots: Math.max(0, Number(input.garageSpots) || 0),
      hasStorage: Boolean(input.hasStorage),
      occupancyStatus: input.occupancyStatus,
      ownerName: sanitizeText(input.ownerName || '', 120),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'apartamento.criado',
      entityType: 'apartment',
      entityId: apartmentId,
      summary: `Fracção ${sanitizeText(input.unitNumber.toUpperCase(), 20)} (${input.typology}) registada.`,
    });
    return apartmentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `apartments/${apartmentId}`);
  }
}

export async function updateApartmentStatus(
  actor: UserProfile,
  apartmentId: string,
  companyId: string,
  occupancyStatus: OccupancyStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'apartments', apartmentId), {
      occupancyStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'apartamento.estado',
      entityType: 'apartment',
      entityId: apartmentId,
      summary: `Estado de ocupação da fracção atualizado para ${occupancyStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `apartments/${apartmentId}`);
  }
}

export async function deleteApartment(
  actor: UserProfile,
  apartmentId: string,
  companyId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'apartments', apartmentId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'apartamento.removido',
      entityType: 'apartment',
      entityId: apartmentId,
      summary: `Fracção removida do registo.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `apartments/${apartmentId}`);
  }
}

export async function createVilla(
  actor: UserProfile,
  input: {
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
  },
): Promise<string> {
  const villaId = generateCleanId('vla');
  try {
    await setDoc(doc(db, 'villas', villaId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      zone: sanitizeText(input.zone, 60),
      quadra: sanitizeText(input.quadra || '', 30),
      street: sanitizeText(input.street || '', 100),
      plotCode: sanitizeText(input.plotCode.toUpperCase(), 40),
      villaNumber: sanitizeText(input.villaNumber.toUpperCase(), 30),
      landAreaSqm: Math.max(0, Number(input.landAreaSqm) || 0),
      builtAreaSqm: Math.max(0, Number(input.builtAreaSqm) || 0),
      bedrooms: Math.max(0, Number(input.bedrooms) || 0),
      bathrooms: Math.max(0, Number(input.bathrooms) || 0),
      hasGarage: Boolean(input.hasGarage),
      hasPool: Boolean(input.hasPool),
      hasGarden: Boolean(input.hasGarden),
      hasAnnex: Boolean(input.hasAnnex),
      occupancyStatus: input.occupancyStatus,
      ownerName: sanitizeText(input.ownerName || '', 120),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'vivenda.criada',
      entityType: 'villa',
      entityId: villaId,
      summary: `Vivenda ${sanitizeText(input.villaNumber.toUpperCase(), 20)} (${sanitizeText(input.plotCode.toUpperCase(), 20)}) registada.`,
    });
    return villaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `villas/${villaId}`);
  }
}

export async function updateVillaStatus(
  actor: UserProfile,
  villaId: string,
  companyId: string,
  occupancyStatus: OccupancyStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'villas', villaId), {
      occupancyStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'vivenda.estado',
      entityType: 'villa',
      entityId: villaId,
      summary: `Estado de ocupação da vivenda atualizado para ${occupancyStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `villas/${villaId}`);
  }
}

export async function deleteVilla(
  actor: UserProfile,
  villaId: string,
  companyId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'villas', villaId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'vivenda.removida',
      entityType: 'villa',
      entityId: villaId,
      summary: `Vivenda removida do registo.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `villas/${villaId}`);
  }
}

/**
 * Explicit user-triggered initial workspace setup with <= 10 persisted Firestore records.
 * Never runs automatically on mount or empty snapshots.
 */
export async function seedInitialPortfolio(profile: UserProfile): Promise<string> {
  const companyId = profile.companyId || generateCleanId('cmp');
  const condoVerticalId = generateCleanId('cnd');
  const condoHorizontalId = generateCleanId('cnd');
  const buildingId = generateCleanId('bld');
  const apt1 = generateCleanId('apt');
  const apt2 = generateCleanId('apt');
  const apt3 = generateCleanId('apt');
  const villa1 = generateCleanId('vla');
  const villa2 = generateCleanId('vla');
  const auditId = generateCleanId('aud');

  try {
    if (!profile.companyId) {
      await setDoc(doc(db, 'companies', companyId), {
        name: 'Atlântico Gestão Imobiliária',
        legalName: 'Atlântico Gestão Imobiliária e Serviços, Lda.',
        nif: '5417209384',
        email: profile.email,
        phone: '+244 923 400 100',
        country: 'Angola',
        province: 'Luanda',
        address: 'Via AL16, Distrito Urbano da Samba, Talatona',
        deploymentMode: 'cloud',
        plan: 'business',
        maxUnits: PLAN_LIMITS.business,
        status: 'active',
        ownerId: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', profile.uid), {
        companyId,
        role: profile.role === 'super_admin' ? 'super_admin' : 'company_admin',
        updatedAt: serverTimestamp(),
      });
    }

    const condoBatch = writeBatch(db);
    condoBatch.set(doc(db, 'condominiums', condoVerticalId), {
      companyId,
      name: 'Torres da Baía de Talatona',
      code: 'TBT-01',
      type: 'vertical',
      address: 'Avenida de Talatona, Parcela 4',
      province: 'Luanda',
      municipality: 'Belas',
      district: 'Talatona',
      neighborhood: 'Luanda Sul',
      phone: '+244 923 510 200',
      email: 'adm.talatona@atlanticogestao.ao',
      managerName: profile.displayName,
      unitCount: 96,
      startDate: '2025-03-01',
      regulationNote: 'Regulamento interno aprovado em assembleia ordinária.',
      status: 'active',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    condoBatch.set(doc(db, 'condominiums', condoHorizontalId), {
      companyId,
      name: 'Residencial Jardins do Morro Bento',
      code: 'JMB-02',
      type: 'horizontal',
      address: 'Rua das Acácias, Sector B',
      province: 'Luanda',
      municipality: 'Belas',
      district: 'Morro Bento',
      neighborhood: 'Futungo de Belas',
      phone: '+244 924 612 300',
      email: 'adm.jardins@atlanticogestao.ao',
      managerName: profile.displayName,
      unitCount: 42,
      startDate: '2025-06-15',
      regulationNote: 'Normas de arquitetura e áreas comuns ativas.',
      status: 'active',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await condoBatch.commit();

    await setDoc(doc(db, 'buildings', buildingId), {
      companyId,
      condominiumId: condoVerticalId,
      name: 'Torre Atlântico A',
      code: 'TA-A',
      blocksCount: 2,
      floorsCount: 16,
      plannedUnits: 64,
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const unitsBatch = writeBatch(db);
    unitsBatch.set(doc(db, 'apartments', apt1), {
      companyId,
      condominiumId: condoVerticalId,
      buildingId,
      block: 'A',
      floor: 8,
      unitNumber: '801-A',
      typology: 'T3',
      areaSqm: 168,
      bedrooms: 3,
      garageSpots: 2,
      hasStorage: true,
      occupancyStatus: 'occupied',
      ownerName: 'Carlos Alberto Mendes',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    unitsBatch.set(doc(db, 'apartments', apt2), {
      companyId,
      condominiumId: condoVerticalId,
      buildingId,
      block: 'A',
      floor: 11,
      unitNumber: '1102-A',
      typology: 'T4',
      areaSqm: 224,
      bedrooms: 4,
      garageSpots: 2,
      hasStorage: true,
      occupancyStatus: 'rented',
      ownerName: 'Helena Sofia Ferreira',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    unitsBatch.set(doc(db, 'apartments', apt3), {
      companyId,
      condominiumId: condoVerticalId,
      buildingId,
      block: 'B',
      floor: 4,
      unitNumber: '403-B',
      typology: 'T2',
      areaSqm: 112,
      bedrooms: 2,
      garageSpots: 1,
      hasStorage: false,
      occupancyStatus: 'vacant',
      ownerName: 'Imobiliária Kwanza Capital',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    unitsBatch.set(doc(db, 'villas', villa1), {
      companyId,
      condominiumId: condoHorizontalId,
      zone: 'Zona Norte',
      quadra: 'Q2',
      street: 'Rua dos Imbondeiros',
      plotCode: 'LT-14',
      villaNumber: 'V-14',
      landAreaSqm: 620,
      builtAreaSqm: 380,
      bedrooms: 4,
      bathrooms: 5,
      hasGarage: true,
      hasPool: true,
      hasGarden: true,
      hasAnnex: true,
      occupancyStatus: 'occupied',
      ownerName: 'Dr. António José Costa',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    unitsBatch.set(doc(db, 'villas', villa2), {
      companyId,
      condominiumId: condoHorizontalId,
      zone: 'Zona Sul',
      quadra: 'Q5',
      street: 'Alameda da Costa',
      plotCode: 'LT-27',
      villaNumber: 'V-27',
      landAreaSqm: 540,
      builtAreaSqm: 310,
      bedrooms: 4,
      bathrooms: 4,
      hasGarage: true,
      hasPool: false,
      hasGarden: true,
      hasAnnex: false,
      occupancyStatus: 'maintenance',
      ownerName: 'Mariana Lopes Tavares',
      createdBy: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    unitsBatch.set(doc(db, 'audit_logs', auditId), {
      companyId,
      actorId: profile.uid,
      actorEmail: profile.email,
      action: 'carteira.inicializada',
      entityType: 'company',
      entityId: companyId,
      summary: 'Portfólio inicial criado com 2 condomínios, 1 edifício, 3 fracções e 2 vivendas.',
      createdAt: serverTimestamp(),
    });

    await unitsBatch.commit();
    return companyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_initial_portfolio');
  }
}

// ============================================================
// PHASE 2 — PESSOAS, VÍNCULOS DE OCUPAÇÃO E CONTRATOS
// ============================================================

export async function createPerson(
  actor: UserProfile,
  input: {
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
  },
): Promise<string> {
  const personId = generateCleanId('per');
  try {
    await setDoc(doc(db, 'people', personId), {
      companyId: input.companyId,
      fullName: sanitizeText(input.fullName, 140),
      category: input.category,
      documentType: input.documentType || 'bi',
      documentNumber: sanitizeText(input.documentNumber || '', 50),
      phone: sanitizeText(input.phone || '', 40),
      whatsapp: sanitizeText(input.whatsapp || '', 40),
      email: sanitizeText(input.email || '', 160),
      address: sanitizeText(input.address || '', 240),
      emergencyName: sanitizeText(input.emergencyName || '', 120),
      emergencyPhone: sanitizeText(input.emergencyPhone || '', 40),
      notes: sanitizeText(input.notes || '', 600),
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'pessoa.criada',
      entityType: 'person',
      entityId: personId,
      summary: `Registo de "${sanitizeText(input.fullName, 80)}" (${input.category}) adicionado.`,
    });
    return personId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `people/${personId}`);
  }
}

export async function updatePerson(
  actor: UserProfile,
  personId: string,
  companyId: string,
  input: {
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
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'people', personId), {
      fullName: sanitizeText(input.fullName, 140),
      category: input.category,
      documentType: input.documentType || 'bi',
      documentNumber: sanitizeText(input.documentNumber || '', 50),
      phone: sanitizeText(input.phone || '', 40),
      whatsapp: sanitizeText(input.whatsapp || '', 40),
      email: sanitizeText(input.email || '', 160),
      address: sanitizeText(input.address || '', 240),
      emergencyName: sanitizeText(input.emergencyName || '', 120),
      emergencyPhone: sanitizeText(input.emergencyPhone || '', 40),
      notes: sanitizeText(input.notes || '', 600),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'pessoa.atualizada',
      entityType: 'person',
      entityId: personId,
      summary: `Ficha de "${sanitizeText(input.fullName, 80)}" atualizada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `people/${personId}`);
  }
}

export async function deletePerson(
  actor: UserProfile,
  personId: string,
  companyId: string,
  fullName: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'people', personId));
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'pessoa.removida',
      entityType: 'person',
      entityId: personId,
      summary: `Ficha de "${sanitizeText(fullName, 80)}" removida.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `people/${personId}`);
  }
}

export async function createUnitLink(
  actor: UserProfile,
  input: {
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
    notes?: string;
  },
): Promise<string> {
  const linkId = generateCleanId('lnk');
  try {
    const payload: Record<string, unknown> = {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      unitType: input.unitType,
      unitId: input.unitId,
      unitLabel: sanitizeText(input.unitLabel, 80),
      personId: input.personId,
      personName: sanitizeText(input.personName, 140),
      relationType: input.relationType,
      startDate: sanitizeText(input.startDate, 20),
      endDate: sanitizeText(input.endDate || '', 20),
      status: 'active',
      notes: sanitizeText(input.notes || '', 400),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (
      (input.relationType === 'owner' || input.relationType === 'co_owner') &&
      typeof input.ownershipPercent === 'number'
    ) {
      payload.ownershipPercent = Math.min(100, Math.max(0, input.ownershipPercent));
    }

    await setDoc(doc(db, 'unit_links', linkId), payload);

    // Sync unit's display ownerName if assigning primary owner
    if (input.relationType === 'owner') {
      const colName = input.unitType === 'apartment' ? 'apartments' : 'villas';
      await updateDoc(doc(db, colName, input.unitId), {
        ownerName: sanitizeText(input.personName, 120),
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'vinculo.criado',
      entityType: 'unit_link',
      entityId: linkId,
      summary: `${sanitizeText(input.personName, 60)} associado(a) à unidade ${sanitizeText(input.unitLabel, 40)} como ${input.relationType}.`,
    });
    return linkId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `unit_links/${linkId}`);
  }
}

export async function endUnitLink(
  actor: UserProfile,
  link: UnitLink,
  endDate: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'unit_links', link.id), {
      status: 'ended',
      endDate: sanitizeText(endDate, 20),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: link.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'vinculo.encerrado',
      entityType: 'unit_link',
      entityId: link.id,
      summary: `Vínculo de ${sanitizeText(link.personName, 60)} com ${sanitizeText(link.unitLabel, 40)} encerrado em ${endDate}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `unit_links/${link.id}`);
  }
}

/**
 * Atomic ownership transfer: closes previous active primary owner link(s) on the unit
 * and opens a new active owner link, updating the unit's displayed ownerName.
 */
export async function transferUnitOwnership(
  actor: UserProfile,
  params: {
    companyId: string;
    condominiumId: string;
    unitType: UnitType;
    unitId: string;
    unitLabel: string;
    previousLinks: UnitLink[];
    newOwnerId: string;
    newOwnerName: string;
    transferDate: string;
    notes?: string;
  },
): Promise<void> {
  const newLinkId = generateCleanId('lnk');
  try {
    const batch = writeBatch(db);
    params.previousLinks
      .filter((l) => l.status === 'active' && l.relationType === 'owner')
      .forEach((l) => {
        batch.update(doc(db, 'unit_links', l.id), {
          status: 'ended',
          endDate: sanitizeText(params.transferDate, 20),
          updatedAt: serverTimestamp(),
        });
      });

    batch.set(doc(db, 'unit_links', newLinkId), {
      companyId: params.companyId,
      condominiumId: params.condominiumId,
      unitType: params.unitType,
      unitId: params.unitId,
      unitLabel: sanitizeText(params.unitLabel, 80),
      personId: params.newOwnerId,
      personName: sanitizeText(params.newOwnerName, 140),
      relationType: 'owner',
      ownershipPercent: 100,
      startDate: sanitizeText(params.transferDate, 20),
      endDate: '',
      status: 'active',
      notes: sanitizeText(params.notes || 'Transferência de titularidade registada.', 400),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const colName = params.unitType === 'apartment' ? 'apartments' : 'villas';
    batch.update(doc(db, colName, params.unitId), {
      ownerName: sanitizeText(params.newOwnerName, 120),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    await logAuditEvent({
      companyId: params.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'propriedade.transferida',
      entityType: params.unitType,
      entityId: params.unitId,
      summary: `Titularidade da unidade ${sanitizeText(params.unitLabel, 40)} transferida para ${sanitizeText(params.newOwnerName, 80)}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `unit_links/transfer_${params.unitId}`);
  }
}

export async function createLease(
  actor: UserProfile,
  input: {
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
  },
): Promise<string> {
  const leaseId = generateCleanId('lse');
  try {
    await setDoc(doc(db, 'leases', leaseId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      unitType: input.unitType,
      unitId: input.unitId,
      unitLabel: sanitizeText(input.unitLabel, 80),
      contractCode: sanitizeText(input.contractCode.toUpperCase(), 40),
      ownerId: input.ownerId || '',
      ownerName: sanitizeText(input.ownerName || '', 140),
      tenantId: input.tenantId,
      tenantName: sanitizeText(input.tenantName, 140),
      startDate: sanitizeText(input.startDate, 20),
      endDate: sanitizeText(input.endDate || '', 20),
      monthlyRent: Math.max(0, Number(input.monthlyRent) || 0),
      depositAmount: Math.max(0, Number(input.depositAmount) || 0),
      currency: input.currency,
      paymentDay: Math.min(31, Math.max(1, Number(input.paymentDay) || 5)),
      status: input.status,
      notes: sanitizeText(input.notes || '', 600),
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.status === 'active') {
      const colName = input.unitType === 'apartment' ? 'apartments' : 'villas';
      await updateDoc(doc(db, colName, input.unitId), {
        occupancyStatus: 'rented',
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'contrato.criado',
      entityType: 'lease',
      entityId: leaseId,
      summary: `Contrato ${sanitizeText(input.contractCode.toUpperCase(), 30)} registado para ${sanitizeText(input.unitLabel, 40)} (${sanitizeText(input.tenantName, 60)}).`,
    });
    return leaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `leases/${leaseId}`);
  }
}

export async function updateLeaseStatus(
  actor: UserProfile,
  lease: Lease,
  status: LeaseStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'leases', lease.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: lease.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'contrato.estado',
      entityType: 'lease',
      entityId: lease.id,
      summary: `Estado do contrato ${lease.contractCode} alterado para ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `leases/${lease.id}`);
  }
}

export async function deleteLease(
  actor: UserProfile,
  lease: Lease,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leases', lease.id));
    await logAuditEvent({
      companyId: lease.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'contrato.removido',
      entityType: 'lease',
      entityId: lease.id,
      summary: `Contrato ${lease.contractCode} eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `leases/${lease.id}`);
  }
}

/**
 * Explicit user-triggered sample setup for Phase 2 (<= 5 records).
 */
export async function seedPhase2Examples(
  actor: UserProfile,
  companyId: string,
  firstApartment?: Apartment,
  firstVilla?: Villa,
): Promise<void> {
  const ownerId = generateCleanId('per');
  const tenantId = generateCleanId('per');
  const employeeId = generateCleanId('per');
  const batch = writeBatch(db);

  batch.set(doc(db, 'people', ownerId), {
    companyId,
    fullName: 'Carlos Alberto Mendes',
    category: 'owner',
    documentType: 'bi',
    documentNumber: '004819203LA041',
    phone: '+244 923 411 220',
    whatsapp: '+244 923 411 220',
    email: 'carlos.mendes@exemplo.ao',
    address: 'Luanda, Talatona',
    emergencyName: 'Marta Mendes',
    emergencyPhone: '+244 924 100 550',
    notes: 'Proprietário residente com contacto preferencial via WhatsApp.',
    status: 'active',
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'people', tenantId), {
    companyId,
    fullName: 'Helena Sofia Ferreira',
    category: 'tenant',
    documentType: 'nif',
    documentNumber: '5418821049',
    phone: '+244 925 330 140',
    whatsapp: '+244 925 330 140',
    email: 'helena.ferreira@exemplo.ao',
    address: 'Luanda, Belas',
    emergencyName: 'Pedro Ferreira',
    emergencyPhone: '+244 923 778 900',
    notes: 'Inquilina corporativa com contrato anual.',
    status: 'active',
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'people', employeeId), {
    companyId,
    fullName: 'Joaquim Manuel Domingos',
    category: 'employee',
    documentType: 'bi',
    documentNumber: '003198744LA029',
    phone: '+244 926 551 098',
    whatsapp: '+244 926 551 098',
    email: 'joaquim.domingos@exemplo.ao',
    address: 'Luanda, Kilamba Kiaxi',
    emergencyName: 'Rosa Domingos',
    emergencyPhone: '+244 923 662 411',
    notes: 'Chefe de manutenção e apoio técnico.',
    status: 'active',
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();

    if (firstApartment) {
      await createUnitLink(actor, {
        companyId,
        condominiumId: firstApartment.condominiumId,
        unitType: 'apartment',
        unitId: firstApartment.id,
        unitLabel: `Apto ${firstApartment.unitNumber}`,
        personId: ownerId,
        personName: 'Carlos Alberto Mendes',
        relationType: 'owner',
        ownershipPercent: 100,
        startDate: '2025-03-01',
        notes: 'Titular registado na inicialização da Fase 2.',
      });

      await createLease(actor, {
        companyId,
        condominiumId: firstApartment.condominiumId,
        unitType: 'apartment',
        unitId: firstApartment.id,
        unitLabel: `Apto ${firstApartment.unitNumber}`,
        contractCode: `CTR-${firstApartment.unitNumber}`,
        ownerId,
        ownerName: 'Carlos Alberto Mendes',
        tenantId,
        tenantName: 'Helena Sofia Ferreira',
        startDate: '2025-09-01',
        endDate: '2026-08-31',
        monthlyRent: 850000,
        depositAmount: 1700000,
        currency: 'AOA',
        paymentDay: 5,
        status: 'active',
        notes: 'Contrato de arrendamento anual com renovação automática.',
      });
    } else if (firstVilla) {
      await createUnitLink(actor, {
        companyId,
        condominiumId: firstVilla.condominiumId,
        unitType: 'villa',
        unitId: firstVilla.id,
        unitLabel: `Vivenda ${firstVilla.villaNumber}`,
        personId: ownerId,
        personName: 'Carlos Alberto Mendes',
        relationType: 'owner',
        ownershipPercent: 100,
        startDate: '2025-06-15',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_phase2_examples');
  }
}

// ============================================================
// PHASE 3 — GESTÃO FINANCEIRA, QUOTAS, PAGAMENTOS E TESOURARIA
// ============================================================

function computeChargeStatus(
  amount: number,
  paidAmount: number,
  discountAmount: number,
  dueDate: string,
): ChargeStatus {
  const netDue = Math.max(0, amount - discountAmount);
  if (paidAmount >= netDue && netDue > 0) return 'paid';
  if (paidAmount > 0) return 'partial';
  const today = new Date().toISOString().slice(0, 10);
  if (dueDate && dueDate < today) return 'overdue';
  return 'pending';
}

export async function createBankAccount(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId?: string;
    name: string;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    accountType: 'bank' | 'cash';
    currency: CurrencyCode;
    initialBalance: number;
    status: 'active' | 'inactive';
  },
): Promise<string> {
  const accountId = generateCleanId('bnk');
  const balance = Number(input.initialBalance) || 0;
  try {
    await setDoc(doc(db, 'bank_accounts', accountId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId || '',
      name: sanitizeText(input.name, 120),
      bankName: sanitizeText(input.bankName || '', 120),
      accountNumber: sanitizeText(input.accountNumber || '', 60),
      iban: sanitizeText(input.iban || '', 60),
      accountType: input.accountType,
      currency: input.currency,
      initialBalance: balance,
      currentBalance: balance,
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'tesouraria.conta_criada',
      entityType: 'bank_account',
      entityId: accountId,
      summary: `Conta "${sanitizeText(input.name, 80)}" (${input.currency}) adicionada à tesouraria.`,
    });
    return accountId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `bank_accounts/${accountId}`);
  }
}

export async function updateBankAccount(
  actor: UserProfile,
  accountId: string,
  companyId: string,
  input: {
    name: string;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    status: 'active' | 'inactive';
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'bank_accounts', accountId), {
      name: sanitizeText(input.name, 120),
      bankName: sanitizeText(input.bankName || '', 120),
      accountNumber: sanitizeText(input.accountNumber || '', 60),
      iban: sanitizeText(input.iban || '', 60),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'tesouraria.conta_atualizada',
      entityType: 'bank_account',
      entityId: accountId,
      summary: `Dados da conta "${sanitizeText(input.name, 80)}" atualizados.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bank_accounts/${accountId}`);
  }
}

export async function createCharge(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    unitType: UnitType;
    unitId: string;
    unitLabel: string;
    payerName?: string;
    referenceCode?: string;
    chargeType: ChargeType;
    billingPeriod: string;
    description?: string;
    amount: number;
    discountAmount?: number;
    currency: CurrencyCode;
    dueDate: string;
  },
): Promise<string> {
  const chargeId = generateCleanId('chg');
  const amount = Math.max(0, Number(input.amount) || 0);
  const discount = Math.max(0, Number(input.discountAmount) || 0);
  const referenceCode =
    sanitizeText(input.referenceCode || '', 50) ||
    `QT-${input.billingPeriod.replace('-', '')}-${chargeId.slice(-4).toUpperCase()}`;
  const status = computeChargeStatus(amount, 0, discount, input.dueDate);

  try {
    await setDoc(doc(db, 'charges', chargeId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      unitType: input.unitType,
      unitId: input.unitId,
      unitLabel: sanitizeText(input.unitLabel, 80),
      payerName: sanitizeText(input.payerName || '', 140),
      referenceCode,
      chargeType: input.chargeType,
      billingPeriod: sanitizeText(input.billingPeriod, 12),
      description: sanitizeText(input.description || '', 240),
      amount,
      paidAmount: 0,
      discountAmount: discount,
      currency: input.currency,
      dueDate: sanitizeText(input.dueDate, 20),
      status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'cobranca.emitida',
      entityType: 'charge',
      entityId: chargeId,
      summary: `Cobrança ${referenceCode} emitida para ${sanitizeText(input.unitLabel, 40)} (${amount} ${input.currency}).`,
    });
    return chargeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `charges/${chargeId}`);
  }
}

export async function deleteCharge(
  actor: UserProfile,
  charge: Charge,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'charges', charge.id));
    await logAuditEvent({
      companyId: charge.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'cobranca.removida',
      entityType: 'charge',
      entityId: charge.id,
      summary: `Cobrança ${charge.referenceCode} eliminada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `charges/${charge.id}`);
  }
}

/**
 * Generates monthly quota charges automatically for all apartments and villas
 * of a condominium, skipping units that already have a quota in the same period.
 */
export async function generateMonthlyQuotas(
  actor: UserProfile,
  params: {
    condominium: Condominium;
    apartments: Apartment[];
    villas: Villa[];
    existingCharges: Charge[];
    billingPeriod: string;
    dueDate: string;
    mode: 'fixed' | 'per_sqm';
    baseValue: number;
    currency: CurrencyCode;
    description?: string;
  },
): Promise<{ created: number; skipped: number }> {
  const { condominium, billingPeriod, dueDate, mode, baseValue, currency } = params;
  const existingKeys = new Set(
    params.existingCharges
      .filter(
        (c) =>
          c.condominiumId === condominium.id &&
          c.chargeType === 'quota' &&
          c.billingPeriod === billingPeriod &&
          c.status !== 'cancelled',
      )
      .map((c) => `${c.unitType}:${c.unitId}`),
  );

  const targets: {
    unitType: UnitType;
    unitId: string;
    unitLabel: string;
    payerName: string;
    area: number;
  }[] = [
    ...params.apartments
      .filter((a) => a.condominiumId === condominium.id)
      .map((a) => ({
        unitType: 'apartment' as UnitType,
        unitId: a.id,
        unitLabel: `Apto ${a.unitNumber}`,
        payerName: a.ownerName || '',
        area: a.areaSqm || 0,
      })),
    ...params.villas
      .filter((v) => v.condominiumId === condominium.id)
      .map((v) => ({
        unitType: 'villa' as UnitType,
        unitId: v.id,
        unitLabel: `Vivenda ${v.villaNumber}`,
        payerName: v.ownerName || '',
        area: v.builtAreaSqm || v.landAreaSqm || 0,
      })),
  ];

  const batch = writeBatch(db);
  let created = 0;
  let skipped = 0;
  const cleanPeriod = billingPeriod.replace('-', '');

  for (const unit of targets) {
    const key = `${unit.unitType}:${unit.unitId}`;
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }

    const rawAmount = mode === 'per_sqm' ? Math.max(0, unit.area * baseValue) : Math.max(0, baseValue);
    const amount = Math.round(rawAmount);
    if (amount <= 0) {
      skipped += 1;
      continue;
    }

    const chargeId = generateCleanId('chg');
    const refCode = `QT-${condominium.code}-${cleanPeriod}-${chargeId.slice(-4).toUpperCase()}`;
    const status = computeChargeStatus(amount, 0, 0, dueDate);

    batch.set(doc(db, 'charges', chargeId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      unitType: unit.unitType,
      unitId: unit.unitId,
      unitLabel: sanitizeText(unit.unitLabel, 80),
      payerName: sanitizeText(unit.payerName, 140),
      referenceCode: sanitizeText(refCode, 50),
      chargeType: 'quota',
      billingPeriod: sanitizeText(billingPeriod, 12),
      description: sanitizeText(
        params.description || `Quota mensal ${billingPeriod} — ${condominium.name}`,
        240,
      ),
      amount,
      paidAmount: 0,
      discountAmount: 0,
      currency,
      dueDate: sanitizeText(dueDate, 20),
      status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created += 1;
  }

  if (created > 0) {
    try {
      await batch.commit();
      await logAuditEvent({
        companyId: condominium.companyId,
        actorId: actor.uid,
        actorEmail: actor.email,
        action: 'quotas.geradas_lote',
        entityType: 'condominium',
        entityId: condominium.id,
        summary: `${created} quota(s) mensal(ais) emitida(s) para ${condominium.name} (${billingPeriod}).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'charges/bulk_generate');
    }
  }

  return { created, skipped };
}

export async function createPayment(
  actor: UserProfile,
  input: {
    charge: Charge;
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceCode?: string;
    proofReference?: string;
    notes?: string;
    bankAccount?: BankAccount;
    confirmImmediately?: boolean;
  },
): Promise<string> {
  const { charge } = input;
  const paymentId = generateCleanId('pay');
  const amount = Math.max(0.01, Number(input.amount) || 0);
  const referenceCode =
    sanitizeText(input.referenceCode || '', 60) ||
    `PAG-${paymentId.slice(-6).toUpperCase()}`;

  // Security rule: Bank transfers and deposits MUST always start as pending for admin validation
  const requiresValidation = input.method === 'bank_transfer' || input.method === 'deposit';
  const shouldConfirm = Boolean(input.confirmImmediately && !requiresValidation && input.bankAccount);
  const initialStatus: PaymentStatus = shouldConfirm ? 'confirmed' : 'pending';
  const receiptNumber = shouldConfirm ? `REC-${new Date().getFullYear()}-${paymentId.slice(-5).toUpperCase()}` : '';

  try {
    await setDoc(doc(db, 'payments', paymentId), {
      companyId: charge.companyId,
      condominiumId: charge.condominiumId,
      chargeId: charge.id,
      chargeRef: charge.referenceCode,
      unitLabel: charge.unitLabel,
      payerName: charge.payerName || '',
      bankAccountId: shouldConfirm && input.bankAccount ? input.bankAccount.id : '',
      amount,
      currency: charge.currency,
      method: input.method,
      paymentDate: sanitizeText(input.paymentDate, 20),
      referenceCode,
      receiptNumber,
      proofReference: sanitizeText(input.proofReference || '', 180),
      notes: sanitizeText(input.notes || '', 500),
      reversalReason: '',
      status: initialStatus,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (shouldConfirm && input.bankAccount) {
      const nextPaid = Math.max(0, (charge.paidAmount || 0) + amount);
      const nextStatus = computeChargeStatus(
        charge.amount,
        nextPaid,
        charge.discountAmount || 0,
        charge.dueDate,
      );
      const txId = generateCleanId('trx');
      const batch = writeBatch(db);

      batch.update(doc(db, 'charges', charge.id), {
        paidAmount: nextPaid,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'bank_accounts', input.bankAccount.id), {
        currentBalance: (input.bankAccount.currentBalance || 0) + amount,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'treasury_transactions', txId), {
        companyId: charge.companyId,
        condominiumId: charge.condominiumId,
        bankAccountId: input.bankAccount.id,
        bankAccountName: sanitizeText(input.bankAccount.name, 120),
        txType: 'income',
        category: charge.chargeType,
        referenceCode: receiptNumber || referenceCode,
        description: sanitizeText(`Pagamento confirmado ${charge.unitLabel} (${charge.referenceCode})`, 240),
        amount,
        currency: charge.currency,
        txDate: sanitizeText(input.paymentDate, 20),
        relatedEntityType: 'payment',
        relatedEntityId: paymentId,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    }

    await logAuditEvent({
      companyId: charge.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: shouldConfirm ? 'pagamento.confirmado' : 'pagamento.registado',
      entityType: 'payment',
      entityId: paymentId,
      summary: `${shouldConfirm ? 'Pagamento confirmado' : 'Pagamento registado (pendente validação)'}: ${referenceCode} (${amount} ${charge.currency}).`,
    });

    return paymentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `payments/${paymentId}`);
  }
}

export async function confirmPayment(
  actor: UserProfile,
  params: {
    payment: Payment;
    charge: Charge;
    bankAccount: BankAccount;
    receiptNumber?: string;
    notes?: string;
  },
): Promise<void> {
  const { payment, charge, bankAccount } = params;
  const receiptNumber =
    sanitizeText(params.receiptNumber || '', 50) ||
    `REC-${new Date().getFullYear()}-${payment.id.slice(-5).toUpperCase()}`;
  const nextPaid = Math.max(0, (charge.paidAmount || 0) + payment.amount);
  const nextChargeStatus = computeChargeStatus(
    charge.amount,
    nextPaid,
    charge.discountAmount || 0,
    charge.dueDate,
  );
  const txId = generateCleanId('trx');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.id), {
      status: 'confirmed',
      bankAccountId: bankAccount.id,
      receiptNumber,
      notes: sanitizeText(params.notes ?? payment.notes ?? '', 500),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'charges', charge.id), {
      paidAmount: nextPaid,
      status: nextChargeStatus,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'bank_accounts', bankAccount.id), {
      currentBalance: (bankAccount.currentBalance || 0) + payment.amount,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'treasury_transactions', txId), {
      companyId: payment.companyId,
      condominiumId: payment.condominiumId,
      bankAccountId: bankAccount.id,
      bankAccountName: sanitizeText(bankAccount.name, 120),
      txType: 'income',
      category: charge.chargeType,
      referenceCode: receiptNumber,
      description: sanitizeText(`Recebimento ${charge.unitLabel} · Ref ${payment.referenceCode}`, 240),
      amount: payment.amount,
      currency: payment.currency,
      txDate: payment.paymentDate,
      relatedEntityType: 'payment',
      relatedEntityId: payment.id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await logAuditEvent({
      companyId: payment.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'pagamento.confirmado',
      entityType: 'payment',
      entityId: payment.id,
      summary: `Pagamento ${payment.referenceCode} validado com recibo ${receiptNumber}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function updatePaymentStatus(
  actor: UserProfile,
  payment: Payment,
  status: 'processing' | 'failed' | 'cancelled',
  notes?: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'payments', payment.id), {
      status,
      notes: sanitizeText(notes ?? payment.notes ?? '', 500),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payment.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `pagamento.${status}`,
      entityType: 'payment',
      entityId: payment.id,
      summary: `Estado do pagamento ${payment.referenceCode} alterado para ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function reversePayment(
  actor: UserProfile,
  params: {
    payment: Payment;
    charge?: Charge;
    bankAccount?: BankAccount;
    reason: string;
  },
): Promise<void> {
  const { payment, charge, bankAccount } = params;
  const cleanReason = sanitizeText(params.reason, 300);
  const wasConfirmed = payment.status === 'confirmed';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.id), {
      status: 'reversed',
      reversalReason: cleanReason,
      updatedAt: serverTimestamp(),
    });

    if (wasConfirmed && charge) {
      const nextPaid = Math.max(0, (charge.paidAmount || 0) - payment.amount);
      const nextStatus = computeChargeStatus(
        charge.amount,
        nextPaid,
        charge.discountAmount || 0,
        charge.dueDate,
      );
      batch.update(doc(db, 'charges', charge.id), {
        paidAmount: nextPaid,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }

    if (wasConfirmed && bankAccount) {
      const txId = generateCleanId('trx');
      batch.update(doc(db, 'bank_accounts', bankAccount.id), {
        currentBalance: (bankAccount.currentBalance || 0) - payment.amount,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'treasury_transactions', txId), {
        companyId: payment.companyId,
        condominiumId: payment.condominiumId,
        bankAccountId: bankAccount.id,
        bankAccountName: sanitizeText(bankAccount.name, 120),
        txType: 'reversal',
        category: 'estorno',
        referenceCode: `EST-${payment.referenceCode}`,
        description: sanitizeText(`Estorno ${payment.referenceCode}: ${cleanReason}`, 240),
        amount: payment.amount,
        currency: payment.currency,
        txDate: new Date().toISOString().slice(0, 10),
        relatedEntityType: 'payment',
        relatedEntityId: payment.id,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await logAuditEvent({
      companyId: payment.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'pagamento.estornado',
      entityType: 'payment',
      entityId: payment.id,
      summary: `Estorno registado para ${payment.referenceCode}. Motivo: ${cleanReason}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function createExpense(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    category: ExpenseCategory;
    description: string;
    supplierName?: string;
    amount: number;
    currency: CurrencyCode;
    expenseDate: string;
    dueDate?: string;
    documentRef?: string;
  },
): Promise<string> {
  const expenseId = generateCleanId('exp');
  try {
    await setDoc(doc(db, 'expenses', expenseId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      category: input.category,
      description: sanitizeText(input.description, 220),
      supplierName: sanitizeText(input.supplierName || '', 140),
      amount: Math.max(0.01, Number(input.amount) || 0),
      currency: input.currency,
      expenseDate: sanitizeText(input.expenseDate, 20),
      dueDate: sanitizeText(input.dueDate || '', 20),
      bankAccountId: '',
      documentRef: sanitizeText(input.documentRef || '', 80),
      status: 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'despesa.registada',
      entityType: 'expense',
      entityId: expenseId,
      summary: `Despesa "${sanitizeText(input.description, 80)}" (${input.amount} ${input.currency}) registada.`,
    });
    return expenseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `expenses/${expenseId}`);
  }
}

export async function payExpense(
  actor: UserProfile,
  expense: Expense,
  bankAccount: BankAccount,
): Promise<void> {
  const txId = generateCleanId('trx');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'expenses', expense.id), {
      status: 'paid',
      bankAccountId: bankAccount.id,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'bank_accounts', bankAccount.id), {
      currentBalance: (bankAccount.currentBalance || 0) - expense.amount,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'treasury_transactions', txId), {
      companyId: expense.companyId,
      condominiumId: expense.condominiumId,
      bankAccountId: bankAccount.id,
      bankAccountName: sanitizeText(bankAccount.name, 120),
      txType: 'expense',
      category: expense.category,
      referenceCode: expense.documentRef || `DSP-${expense.id.slice(-5).toUpperCase()}`,
      description: sanitizeText(`Pagamento despesa: ${expense.description}`, 240),
      amount: expense.amount,
      currency: expense.currency,
      txDate: new Date().toISOString().slice(0, 10),
      relatedEntityType: 'expense',
      relatedEntityId: expense.id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await logAuditEvent({
      companyId: expense.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'despesa.paga',
      entityType: 'expense',
      entityId: expense.id,
      summary: `Despesa "${expense.description}" liquidada via ${bankAccount.name}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${expense.id}`);
  }
}

export async function cancelExpense(
  actor: UserProfile,
  expense: Expense,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'expenses', expense.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: expense.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'despesa.cancelada',
      entityType: 'expense',
      entityId: expense.id,
      summary: `Despesa "${expense.description}" cancelada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${expense.id}`);
  }
}

export async function deleteExpense(
  actor: UserProfile,
  expense: Expense,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', expense.id));
    await logAuditEvent({
      companyId: expense.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'despesa.removida',
      entityType: 'expense',
      entityId: expense.id,
      summary: `Despesa pendente "${expense.description}" removida.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expense.id}`);
  }
}

/**
 * Explicit user-triggered sample setup for Phase 3 (sequential commits so
 * security rules see committed parent docs).
 */
export async function seedPhase3Examples(
  actor: UserProfile,
  condominium: Condominium,
  firstApartment?: Apartment,
  firstVilla?: Villa,
): Promise<void> {
  const companyId = condominium.companyId;
  const bankId = generateCleanId('bnk');
  const cashId = generateCleanId('bnk');
  const today = new Date().toISOString().slice(0, 10);
  const period = today.slice(0, 7);

  try {
    const accountsBatch = writeBatch(db);
    accountsBatch.set(doc(db, 'bank_accounts', bankId), {
      companyId,
      condominiumId: condominium.id,
      name: 'Conta Corrente BAI Principal',
      bankName: 'Banco Angolano de Investimentos (BAI)',
      accountNumber: '0040-189234010-1',
      iban: 'AO06004000001892340101102',
      accountType: 'bank',
      currency: 'AOA',
      initialBalance: 4500000,
      currentBalance: 4325000,
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    accountsBatch.set(doc(db, 'bank_accounts', cashId), {
      companyId,
      condominiumId: condominium.id,
      name: 'Caixa Operacional da Administração',
      bankName: 'Caixa Interno',
      accountNumber: 'CX-01',
      iban: '',
      accountType: 'cash',
      currency: 'AOA',
      initialBalance: 250000,
      currentBalance: 250000,
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await accountsBatch.commit();

    const chg1Id = generateCleanId('chg');
    const chg2Id = generateCleanId('chg');
    const unit1Type: UnitType = firstApartment ? 'apartment' : firstVilla ? 'villa' : 'apartment';
    const unit1Id = firstApartment?.id || firstVilla?.id || generateCleanId('unt');
    const unit1Label = firstApartment ? `Apto ${firstApartment.unitNumber}` : firstVilla ? `Vivenda ${firstVilla.villaNumber}` : 'Apto 101-A';
    const unit1Payer = firstApartment?.ownerName || firstVilla?.ownerName || 'Carlos Alberto Mendes';

    const chargesBatch = writeBatch(db);
    chargesBatch.set(doc(db, 'charges', chg1Id), {
      companyId,
      condominiumId: condominium.id,
      unitType: unit1Type,
      unitId: unit1Id,
      unitLabel: unit1Label,
      payerName: unit1Payer,
      referenceCode: `QT-${condominium.code}-${period.replace('-', '')}-01`,
      chargeType: 'quota',
      billingPeriod: period,
      description: `Quota mensal de condomínio (${period})`,
      amount: 185000,
      paidAmount: 185000,
      discountAmount: 0,
      currency: 'AOA',
      dueDate: today,
      status: 'paid',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    chargesBatch.set(doc(db, 'charges', chg2Id), {
      companyId,
      condominiumId: condominium.id,
      unitType: unit1Type,
      unitId: unit1Id,
      unitLabel: unit1Label,
      payerName: 'Helena Sofia Ferreira',
      referenceCode: `EX-${condominium.code}-${period.replace('-', '')}-02`,
      chargeType: 'extraordinary',
      billingPeriod: period,
      description: 'Fundo extraordinário de manutenção de elevadores',
      amount: 95000,
      paidAmount: 0,
      discountAmount: 0,
      currency: 'AOA',
      dueDate: today,
      status: 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await chargesBatch.commit();

    const pay1Id = generateCleanId('pay');
    const pay2Id = generateCleanId('pay');
    const exp1Id = generateCleanId('exp');
    const trx1Id = generateCleanId('trx');
    const trx2Id = generateCleanId('trx');

    const finalBatch = writeBatch(db);
    finalBatch.set(doc(db, 'payments', pay1Id), {
      companyId,
      condominiumId: condominium.id,
      chargeId: chg1Id,
      chargeRef: `QT-${condominium.code}-${period.replace('-', '')}-01`,
      unitLabel: unit1Label,
      payerName: unit1Payer,
      bankAccountId: bankId,
      amount: 185000,
      currency: 'AOA',
      method: 'multicaixa_express',
      paymentDate: today,
      referenceCode: `MCX-${pay1Id.slice(-6).toUpperCase()}`,
      receiptNumber: `REC-${new Date().getFullYear()}-0001`,
      proofReference: 'Ref. Multicaixa Express',
      notes: 'Quota liquidada na totalidade.',
      reversalReason: '',
      status: 'confirmed',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    finalBatch.set(doc(db, 'payments', pay2Id), {
      companyId,
      condominiumId: condominium.id,
      chargeId: chg2Id,
      chargeRef: `EX-${condominium.code}-${period.replace('-', '')}-02`,
      unitLabel: unit1Label,
      payerName: 'Helena Sofia Ferreira',
      bankAccountId: '',
      amount: 95000,
      currency: 'AOA',
      method: 'bank_transfer',
      paymentDate: today,
      referenceCode: `TRF-${pay2Id.slice(-6).toUpperCase()}`,
      receiptNumber: '',
      proofReference: 'Comprovativo BFA #88210',
      notes: 'Aguarda validação administrativa do extrato bancário.',
      reversalReason: '',
      status: 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    finalBatch.set(doc(db, 'expenses', exp1Id), {
      companyId,
      condominiumId: condominium.id,
      category: 'security',
      description: 'Serviço mensal de segurança patrimonial 24h',
      supplierName: 'Vigilância Atlântico, Lda.',
      amount: 360000,
      currency: 'AOA',
      expenseDate: today,
      dueDate: today,
      bankAccountId: bankId,
      documentRef: 'FT-2026/418',
      status: 'paid',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    finalBatch.set(doc(db, 'treasury_transactions', trx1Id), {
      companyId,
      condominiumId: condominium.id,
      bankAccountId: bankId,
      bankAccountName: 'Conta Corrente BAI Principal',
      txType: 'income',
      category: 'quota',
      referenceCode: `REC-${new Date().getFullYear()}-0001`,
      description: `Recebimento quota ${unit1Label}`,
      amount: 185000,
      currency: 'AOA',
      txDate: today,
      relatedEntityType: 'payment',
      relatedEntityId: pay1Id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
    finalBatch.set(doc(db, 'treasury_transactions', trx2Id), {
      companyId,
      condominiumId: condominium.id,
      bankAccountId: bankId,
      bankAccountName: 'Conta Corrente BAI Principal',
      txType: 'expense',
      category: 'security',
      referenceCode: 'FT-2026/418',
      description: 'Pagamento segurança patrimonial 24h',
      amount: 360000,
      currency: 'AOA',
      txDate: today,
      relatedEntityType: 'expense',
      relatedEntityId: exp1Id,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });
    await finalBatch.commit();

    await logAuditEvent({
      companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'financeiro.inicializado',
      entityType: 'condominium',
      entityId: condominium.id,
      summary: 'Dados financeiros iniciais criados (2 contas, 2 cobranças, 2 pagamentos, 1 despesa).',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_phase3_examples');
  }
}

// ============================================================
// PHASE 4 — SEGURANÇA, PORTARIA, VISITANTES E MANUTENÇÃO
// ============================================================

function addFrequencyToDate(dateStr: string, frequency: PreventiveFrequency): string {
  const base = dateStr ? new Date(`${dateStr}T12:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  if (frequency === 'weekly') base.setUTCDate(base.getUTCDate() + 7);
  else if (frequency === 'monthly') base.setUTCMonth(base.getUTCMonth() + 1);
  else if (frequency === 'quarterly') base.setUTCMonth(base.getUTCMonth() + 3);
  else if (frequency === 'semiannual') base.setUTCMonth(base.getUTCMonth() + 6);
  else base.setUTCFullYear(base.getUTCFullYear() + 1);
  return base.toISOString().slice(0, 10);
}

export async function createVisitor(
  actor: UserProfile,
  input: {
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
    gateNote?: string;
    status?: VisitStatus;
  },
): Promise<string> {
  const visitorId = generateCleanId('vis');
  const status: VisitStatus = input.status || 'scheduled';
  const checkInTime = status === 'checked_in' ? new Date().toISOString().slice(11, 16) : '';
  try {
    await setDoc(doc(db, 'visitors', visitorId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      unitLabel: sanitizeText(input.unitLabel, 80),
      hostName: sanitizeText(input.hostName || '', 140),
      visitorName: sanitizeText(input.visitorName, 140),
      documentNumber: sanitizeText(input.documentNumber || '', 50),
      phone: sanitizeText(input.phone || '', 40),
      vehiclePlate: sanitizeText(input.vehiclePlate || '', 30).toUpperCase(),
      visitType: input.visitType,
      expectedDate: sanitizeText(input.expectedDate, 20),
      checkInTime,
      checkOutTime: '',
      gateNote: sanitizeText(input.gateNote || '', 300),
      status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portaria.visitante_registado',
      entityType: 'visitor',
      entityId: visitorId,
      summary: `Visitante "${sanitizeText(input.visitorName, 80)}" registado para ${sanitizeText(input.unitLabel, 40)}.`,
    });
    return visitorId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visitors/${visitorId}`);
  }
}

export async function updateVisitorStatus(
  actor: UserProfile,
  visitor: Visitor,
  status: VisitStatus,
  gateNote?: string,
): Promise<void> {
  const nowHm = new Date().toISOString().slice(11, 16);
  const payload: Record<string, unknown> = {
    status,
    gateNote: sanitizeText(gateNote ?? visitor.gateNote ?? '', 300),
    updatedAt: serverTimestamp(),
  };
  if (status === 'checked_in' && !visitor.checkInTime) payload.checkInTime = nowHm;
  if (status === 'checked_out') payload.checkOutTime = nowHm;

  try {
    await updateDoc(doc(db, 'visitors', visitor.id), payload);
    await logAuditEvent({
      companyId: visitor.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `portaria.visitante_${status}`,
      entityType: 'visitor',
      entityId: visitor.id,
      summary: `Visitante "${visitor.visitorName}" atualizado para ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `visitors/${visitor.id}`);
  }
}

export async function deleteVisitor(
  actor: UserProfile,
  visitor: Visitor,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'visitors', visitor.id));
    await logAuditEvent({
      companyId: visitor.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portaria.visitante_removido',
      entityType: 'visitor',
      entityId: visitor.id,
      summary: `Registo de visitante "${visitor.visitorName}" removido.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `visitors/${visitor.id}`);
  }
}

export async function createVehicle(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    unitLabel: string;
    ownerName?: string;
    plateNumber: string;
    brandModel: string;
    color?: string;
    parkingSpot?: string;
    tagCode?: string;
  },
): Promise<string> {
  const vehicleId = generateCleanId('veh');
  try {
    await setDoc(doc(db, 'vehicles', vehicleId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      unitLabel: sanitizeText(input.unitLabel, 80),
      ownerName: sanitizeText(input.ownerName || '', 140),
      plateNumber: sanitizeText(input.plateNumber, 30).toUpperCase(),
      brandModel: sanitizeText(input.brandModel, 100),
      color: sanitizeText(input.color || '', 40),
      parkingSpot: sanitizeText(input.parkingSpot || '', 40),
      tagCode: sanitizeText(input.tagCode || '', 40).toUpperCase(),
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portaria.viatura_registada',
      entityType: 'vehicle',
      entityId: vehicleId,
      summary: `Viatura ${sanitizeText(input.plateNumber, 20).toUpperCase()} associada a ${sanitizeText(input.unitLabel, 40)}.`,
    });
    return vehicleId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `vehicles/${vehicleId}`);
  }
}

export async function toggleVehicleStatus(
  actor: UserProfile,
  vehicle: Vehicle,
): Promise<void> {
  const nextStatus = vehicle.status === 'active' ? 'inactive' : 'active';
  try {
    await updateDoc(doc(db, 'vehicles', vehicle.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: vehicle.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portaria.viatura_estado',
      entityType: 'vehicle',
      entityId: vehicle.id,
      summary: `Acesso da viatura ${vehicle.plateNumber} alterado para ${nextStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vehicles/${vehicle.id}`);
  }
}

export async function deleteVehicle(
  actor: UserProfile,
  vehicle: Vehicle,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'vehicles', vehicle.id));
    await logAuditEvent({
      companyId: vehicle.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portaria.viatura_removida',
      entityType: 'vehicle',
      entityId: vehicle.id,
      summary: `Viatura ${vehicle.plateNumber} removida.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `vehicles/${vehicle.id}`);
  }
}

export async function createSecurityIncident(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    title: string;
    category: IncidentCategory;
    severity: IncidentSeverity;
    location?: string;
    incidentDate: string;
    description: string;
    reportedByName?: string;
  },
): Promise<string> {
  const incidentId = generateCleanId('inc');
  try {
    await setDoc(doc(db, 'security_incidents', incidentId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      title: sanitizeText(input.title, 160),
      category: input.category,
      severity: input.severity,
      location: sanitizeText(input.location || '', 140),
      incidentDate: sanitizeText(input.incidentDate, 20),
      description: sanitizeText(input.description, 1000),
      reportedByName: sanitizeText(input.reportedByName || actor.displayName, 120),
      resolutionNote: '',
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'seguranca.ocorrencia_aberta',
      entityType: 'security_incident',
      entityId: incidentId,
      summary: `Ocorrência "${sanitizeText(input.title, 80)}" registada (${input.severity}).`,
    });
    return incidentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `security_incidents/${incidentId}`);
  }
}

export async function updateSecurityIncident(
  actor: UserProfile,
  incident: SecurityIncident,
  input: {
    status: IncidentStatus;
    severity?: IncidentSeverity;
    resolutionNote?: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'security_incidents', incident.id), {
      status: input.status,
      severity: input.severity || incident.severity,
      resolutionNote: sanitizeText(input.resolutionNote ?? incident.resolutionNote ?? '', 600),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: incident.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'seguranca.ocorrencia_atualizada',
      entityType: 'security_incident',
      entityId: incident.id,
      summary: `Ocorrência "${incident.title}" atualizada para ${input.status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `security_incidents/${incident.id}`);
  }
}

export async function createMaintenanceOrder(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    title: string;
    description?: string;
    category: MaintenanceCategory;
    priority: MaintenancePriority;
    location?: string;
    assignedToName?: string;
    scheduledDate?: string;
    estimatedCost?: number;
    currency: CurrencyCode;
    preventivePlanId?: string;
  },
): Promise<string> {
  const orderId = generateCleanId('mnt');
  const code = `OS-${new Date().getFullYear()}-${orderId.slice(-4).toUpperCase()}`;
  const status: MaintenanceStatus = input.assignedToName?.trim() ? 'assigned' : 'open';
  try {
    await setDoc(doc(db, 'maintenance_orders', orderId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      code,
      title: sanitizeText(input.title, 160),
      description: sanitizeText(input.description || '', 1000),
      category: input.category,
      priority: input.priority,
      location: sanitizeText(input.location || '', 140),
      assignedToName: sanitizeText(input.assignedToName || '', 140),
      scheduledDate: sanitizeText(input.scheduledDate || new Date().toISOString().slice(0, 10), 20),
      completedDate: '',
      estimatedCost: Math.max(0, Number(input.estimatedCost) || 0),
      actualCost: 0,
      currency: input.currency,
      preventivePlanId: input.preventivePlanId || '',
      resolutionNote: '',
      status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.ordem_criada',
      entityType: 'maintenance_order',
      entityId: orderId,
      summary: `Ordem de serviço ${code} criada: "${sanitizeText(input.title, 80)}".`,
    });
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `maintenance_orders/${orderId}`);
  }
}

export async function updateMaintenanceOrder(
  actor: UserProfile,
  order: MaintenanceOrder,
  input: {
    status: MaintenanceStatus;
    assignedToName?: string;
    actualCost?: number;
    resolutionNote?: string;
  },
): Promise<void> {
  const completedDate =
    input.status === 'completed' ? order.completedDate || new Date().toISOString().slice(0, 10) : order.completedDate || '';
  try {
    await updateDoc(doc(db, 'maintenance_orders', order.id), {
      status: input.status,
      assignedToName: sanitizeText(input.assignedToName ?? order.assignedToName ?? '', 140),
      actualCost: Math.max(0, Number(input.actualCost ?? order.actualCost ?? 0)),
      completedDate,
      resolutionNote: sanitizeText(input.resolutionNote ?? order.resolutionNote ?? '', 600),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: order.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.ordem_atualizada',
      entityType: 'maintenance_order',
      entityId: order.id,
      summary: `Ordem ${order.code} atualizada para ${input.status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `maintenance_orders/${order.id}`);
  }
}

export async function deleteMaintenanceOrder(
  actor: UserProfile,
  order: MaintenanceOrder,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'maintenance_orders', order.id));
    await logAuditEvent({
      companyId: order.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.ordem_removida',
      entityType: 'maintenance_order',
      entityId: order.id,
      summary: `Ordem de serviço ${order.code} removida.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `maintenance_orders/${order.id}`);
  }
}

export async function createPreventivePlan(
  actor: UserProfile,
  input: {
    companyId: string;
    condominiumId: string;
    assetName: string;
    category: MaintenanceCategory;
    frequency: PreventiveFrequency;
    nextDueDate: string;
    responsibleName?: string;
    estimatedCost?: number;
    currency: CurrencyCode;
    checklistNote?: string;
  },
): Promise<string> {
  const planId = generateCleanId('prv');
  try {
    await setDoc(doc(db, 'preventive_plans', planId), {
      companyId: input.companyId,
      condominiumId: input.condominiumId,
      assetName: sanitizeText(input.assetName, 140),
      category: input.category,
      frequency: input.frequency,
      nextDueDate: sanitizeText(input.nextDueDate, 20),
      lastExecutedDate: '',
      responsibleName: sanitizeText(input.responsibleName || '', 140),
      estimatedCost: Math.max(0, Number(input.estimatedCost) || 0),
      currency: input.currency,
      checklistNote: sanitizeText(input.checklistNote || '', 600),
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: input.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.plano_criado',
      entityType: 'preventive_plan',
      entityId: planId,
      summary: `Plano preventivo criado para "${sanitizeText(input.assetName, 80)}".`,
    });
    return planId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `preventive_plans/${planId}`);
  }
}

export async function generateOrderFromPlan(
  actor: UserProfile,
  plan: PreventivePlan,
): Promise<string> {
  const orderId = generateCleanId('mnt');
  const code = `PRV-${new Date().getFullYear()}-${orderId.slice(-4).toUpperCase()}`;
  const today = new Date().toISOString().slice(0, 10);
  const nextDue = addFrequencyToDate(plan.nextDueDate || today, plan.frequency);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'maintenance_orders', orderId), {
      companyId: plan.companyId,
      condominiumId: plan.condominiumId,
      code,
      title: sanitizeText(`Preventiva: ${plan.assetName}`, 160),
      description: sanitizeText(plan.checklistNote || 'Execução agendada do plano de manutenção preventiva.', 1000),
      category: plan.category,
      priority: 'medium',
      location: sanitizeText(plan.assetName, 140),
      assignedToName: sanitizeText(plan.responsibleName || '', 140),
      scheduledDate: plan.nextDueDate || today,
      completedDate: '',
      estimatedCost: Math.max(0, Number(plan.estimatedCost) || 0),
      actualCost: 0,
      currency: plan.currency,
      preventivePlanId: plan.id,
      resolutionNote: '',
      status: plan.responsibleName?.trim() ? 'assigned' : 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'preventive_plans', plan.id), {
      lastExecutedDate: today,
      nextDueDate: nextDue,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logAuditEvent({
      companyId: plan.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.preventiva_gerada',
      entityType: 'maintenance_order',
      entityId: orderId,
      summary: `Ordem preventiva ${code} gerada para "${plan.assetName}". Próxima data: ${nextDue}.`,
    });
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `preventive_plans/${plan.id}/generate`);
  }
}

export async function togglePreventivePlanStatus(
  actor: UserProfile,
  plan: PreventivePlan,
): Promise<void> {
  const nextStatus = plan.status === 'active' ? 'paused' : 'active';
  try {
    await updateDoc(doc(db, 'preventive_plans', plan.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `preventive_plans/${plan.id}`);
  }
}

export async function deletePreventivePlan(
  actor: UserProfile,
  plan: PreventivePlan,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'preventive_plans', plan.id));
    await logAuditEvent({
      companyId: plan.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'manutencao.plano_removido',
      entityType: 'preventive_plan',
      entityId: plan.id,
      summary: `Plano preventivo "${plan.assetName}" eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `preventive_plans/${plan.id}`);
  }
}

/**
 * Explicit user-triggered sample setup for Phase 4 (security & maintenance).
 */
export async function seedPhase4Examples(
  actor: UserProfile,
  condominium: Condominium,
  firstUnitLabel = 'Apto 801-A',
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const visId = generateCleanId('vis');
  const vehId = generateCleanId('veh');
  const incId = generateCleanId('inc');
  const prvId = generateCleanId('prv');
  const mntId = generateCleanId('mnt');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'visitors', visId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      unitLabel: firstUnitLabel,
      hostName: 'Carlos Alberto Mendes',
      visitorName: 'Pedro Afonso Tavares',
      documentNumber: '005281942LA033',
      phone: '+244 923 701 440',
      vehiclePlate: 'LD-48-21-HF',
      visitType: 'service_provider',
      expectedDate: today,
      checkInTime: '09:15',
      checkOutTime: '',
      gateNote: 'Técnico de climatização autorizado pelo titular.',
      status: 'checked_in',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'vehicles', vehId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      unitLabel: firstUnitLabel,
      ownerName: 'Carlos Alberto Mendes',
      plateNumber: 'LD-72-90-GA',
      brandModel: 'Toyota Land Cruiser Prado',
      color: 'Prata',
      parkingSpot: 'P1-14',
      tagCode: 'TAG-0801A',
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'security_incidents', incId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      title: 'Portão lateral com fecho intermitente',
      category: 'access_breach',
      severity: 'medium',
      location: 'Entrada secundária Nascente',
      incidentDate: today,
      description: 'Durante a ronda das 06h30 verificou-se atraso no fecho automático do portão pedonal.',
      reportedByName: 'Segurança de Turno',
      resolutionNote: '',
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'preventive_plans', prvId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      assetName: 'Gerador Principal 250kVA',
      category: 'generator',
      frequency: 'monthly',
      nextDueDate: addFrequencyToDate(today, 'monthly'),
      lastExecutedDate: today,
      responsibleName: 'Equipa Técnica Atlântico',
      estimatedCost: 180000,
      currency: 'AOA',
      checklistNote: 'Verificar nível de óleo, filtros de combustível, baterias e teste de transferência automática.',
      status: 'active',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'maintenance_orders', mntId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      code: `OS-${new Date().getFullYear()}-0001`,
      title: 'Calibração da mola do portão pedonal',
      description: 'Ajustar braço hidráulico e testar leitor de cartões na entrada secundária.',
      category: 'security_system',
      priority: 'high',
      location: 'Entrada secundária Nascente',
      assignedToName: 'Joaquim Manuel Domingos',
      scheduledDate: today,
      completedDate: '',
      estimatedCost: 65000,
      actualCost: 0,
      currency: 'AOA',
      preventivePlanId: '',
      resolutionNote: '',
      status: 'assigned',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await logAuditEvent({
      companyId: condominium.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'operacoes.fase4_inicializada',
      entityType: 'condominium',
      entityId: condominium.id,
      summary: 'Dados iniciais de Segurança e Manutenção criados (visitante, viatura, ocorrência, plano preventivo e ordem).',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_phase4_examples');
  }
}

// ==================================================
// PHASE 5 — PORTAL DO MORADOR & COMUNICAÇÃO
// ==================================================

export async function createAnnouncement(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    title: string;
    category: AnnouncementCategory;
    priority: AnnouncementPriority;
    content: string;
    publishDate?: string;
    expiresAt?: string;
    pinned?: boolean;
  },
): Promise<string> {
  const id = generateCleanId('ann');
  const today = new Date().toISOString().slice(0, 10);
  try {
    await setDoc(doc(db, 'announcements', id), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      title: sanitizeText(payload.title, 160),
      category: payload.category,
      priority: payload.priority,
      content: sanitizeText(payload.content, 2000),
      publishDate: sanitizeText(payload.publishDate || today, 20),
      expiresAt: sanitizeText(payload.expiresAt || '', 20),
      authorName: sanitizeText(actor.displayName || actor.email, 120),
      pinned: Boolean(payload.pinned),
      status: 'published',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payload.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.aviso_publicado',
      entityType: 'announcement',
      entityId: id,
      summary: `Comunicado "${sanitizeText(payload.title, 120)}" publicado.`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcements/${id}`);
  }
}

export async function updateAnnouncement(
  actor: UserProfile,
  announcement: Announcement,
  patch: {
    title?: string;
    category?: AnnouncementCategory;
    priority?: AnnouncementPriority;
    content?: string;
    expiresAt?: string;
    pinned?: boolean;
    status?: 'published' | 'archived';
  },
): Promise<void> {
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.title !== undefined) updatePayload.title = sanitizeText(patch.title, 160);
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.priority !== undefined) updatePayload.priority = patch.priority;
    if (patch.content !== undefined) updatePayload.content = sanitizeText(patch.content, 2000);
    if (patch.expiresAt !== undefined) updatePayload.expiresAt = sanitizeText(patch.expiresAt, 20);
    if (patch.pinned !== undefined) updatePayload.pinned = Boolean(patch.pinned);
    if (patch.status !== undefined) updatePayload.status = patch.status;

    await updateDoc(doc(db, 'announcements', announcement.id), updatePayload);
    await logAuditEvent({
      companyId: announcement.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.aviso_atualizado',
      entityType: 'announcement',
      entityId: announcement.id,
      summary: `Comunicado "${announcement.title}" atualizado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `announcements/${announcement.id}`);
  }
}

export async function deleteAnnouncement(
  actor: UserProfile,
  announcement: Announcement,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', announcement.id));
    await logAuditEvent({
      companyId: announcement.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.aviso_removido',
      entityType: 'announcement',
      entityId: announcement.id,
      summary: `Comunicado "${announcement.title}" eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${announcement.id}`);
  }
}

export async function createCommonArea(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    name: string;
    capacity: number;
    hourlyRate: number;
    currency: CurrencyCode;
    openHours?: string;
    rulesNote?: string;
    status?: 'available' | 'maintenance' | 'inactive';
  },
): Promise<string> {
  const id = generateCleanId('are');
  try {
    await setDoc(doc(db, 'common_areas', id), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      name: sanitizeText(payload.name, 120),
      capacity: Math.max(1, Math.min(5000, Math.round(Number(payload.capacity) || 1))),
      hourlyRate: Math.max(0, Number(payload.hourlyRate) || 0),
      currency: payload.currency,
      openHours: sanitizeText(payload.openHours || '', 80),
      rulesNote: sanitizeText(payload.rulesNote || '', 600),
      status: payload.status || 'available',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payload.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.espaco_criado',
      entityType: 'common_area',
      entityId: id,
      summary: `Espaço comum "${sanitizeText(payload.name, 100)}" registado.`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `common_areas/${id}`);
  }
}

export async function updateCommonArea(
  actor: UserProfile,
  area: CommonArea,
  patch: {
    name?: string;
    capacity?: number;
    hourlyRate?: number;
    openHours?: string;
    rulesNote?: string;
    status?: 'available' | 'maintenance' | 'inactive';
  },
): Promise<void> {
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) updatePayload.name = sanitizeText(patch.name, 120);
    if (patch.capacity !== undefined) updatePayload.capacity = Math.max(1, Math.min(5000, Math.round(Number(patch.capacity) || 1)));
    if (patch.hourlyRate !== undefined) updatePayload.hourlyRate = Math.max(0, Number(patch.hourlyRate) || 0);
    if (patch.openHours !== undefined) updatePayload.openHours = sanitizeText(patch.openHours, 80);
    if (patch.rulesNote !== undefined) updatePayload.rulesNote = sanitizeText(patch.rulesNote, 600);
    if (patch.status !== undefined) updatePayload.status = patch.status;

    await updateDoc(doc(db, 'common_areas', area.id), updatePayload);
    await logAuditEvent({
      companyId: area.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.espaco_atualizado',
      entityType: 'common_area',
      entityId: area.id,
      summary: `Espaço comum "${area.name}" atualizado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `common_areas/${area.id}`);
  }
}

export async function deleteCommonArea(
  actor: UserProfile,
  area: CommonArea,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'common_areas', area.id));
    await logAuditEvent({
      companyId: area.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.espaco_removido',
      entityType: 'common_area',
      entityId: area.id,
      summary: `Espaço comum "${area.name}" eliminado.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `common_areas/${area.id}`);
  }
}

export async function createReservation(
  actor: UserProfile,
  payload: {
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
    status?: ReservationStatus;
  },
): Promise<string> {
  const id = generateCleanId('res');
  try {
    await setDoc(doc(db, 'reservations', id), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      areaId: payload.areaId,
      areaName: sanitizeText(payload.areaName, 120),
      unitLabel: sanitizeText(payload.unitLabel, 80),
      residentName: sanitizeText(payload.residentName, 140),
      reservationDate: sanitizeText(payload.reservationDate, 20),
      startTime: sanitizeText(payload.startTime, 10),
      endTime: sanitizeText(payload.endTime, 10),
      guestsCount: Math.max(1, Math.min(5000, Math.round(Number(payload.guestsCount) || 1))),
      feeAmount: Math.max(0, Number(payload.feeAmount) || 0),
      currency: payload.currency,
      notes: sanitizeText(payload.notes || '', 400),
      status: payload.status || 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payload.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.reserva_solicitada',
      entityType: 'reservation',
      entityId: id,
      summary: `Reserva de "${sanitizeText(payload.areaName, 80)}" para ${payload.reservationDate} (${payload.startTime}-${payload.endTime}).`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reservations/${id}`);
  }
}

export async function updateReservationStatus(
  actor: UserProfile,
  reservation: Reservation,
  status: ReservationStatus,
  notes?: string,
): Promise<void> {
  try {
    const updatePayload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (notes !== undefined) {
      updatePayload.notes = sanitizeText(notes, 400);
    }
    await updateDoc(doc(db, 'reservations', reservation.id), updatePayload);
    await logAuditEvent({
      companyId: reservation.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `portal.reserva_${status}`,
      entityType: 'reservation',
      entityId: reservation.id,
      summary: `Reserva "${reservation.areaName}" (${reservation.reservationDate}) alterada para ${status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reservations/${reservation.id}`);
  }
}

export async function deleteReservation(
  actor: UserProfile,
  reservation: Reservation,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reservations', reservation.id));
    await logAuditEvent({
      companyId: reservation.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.reserva_removida',
      entityType: 'reservation',
      entityId: reservation.id,
      summary: `Reserva "${reservation.areaName}" (${reservation.reservationDate}) eliminada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reservations/${reservation.id}`);
  }
}

export async function createResidentRequest(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    unitLabel: string;
    requesterName: string;
    type: ResidentRequestType;
    subject: string;
    description: string;
  },
): Promise<string> {
  const id = generateCleanId('req');
  const suffix = String(Date.now()).slice(-4);
  const code = `PED-${new Date().getFullYear()}-${suffix}`;
  try {
    await setDoc(doc(db, 'resident_requests', id), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      code,
      unitLabel: sanitizeText(payload.unitLabel, 80),
      requesterName: sanitizeText(payload.requesterName || actor.displayName, 140),
      type: payload.type,
      subject: sanitizeText(payload.subject, 160),
      description: sanitizeText(payload.description, 1200),
      responseNote: '',
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payload.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.pedido_submetido',
      entityType: 'resident_request',
      entityId: id,
      summary: `Pedido ${code}: "${sanitizeText(payload.subject, 100)}".`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `resident_requests/${id}`);
  }
}

export async function updateResidentRequest(
  actor: UserProfile,
  request: ResidentRequest,
  patch: {
    status: ResidentRequestStatus;
    responseNote?: string;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'resident_requests', request.id), {
      status: patch.status,
      responseNote: sanitizeText(patch.responseNote ?? request.responseNote ?? '', 800),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: request.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.pedido_respondido',
      entityType: 'resident_request',
      entityId: request.id,
      summary: `Pedido ${request.code} atualizado para ${patch.status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `resident_requests/${request.id}`);
  }
}

export async function createPoll(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    title: string;
    description?: string;
    closingDate: string;
    options: string[];
  },
): Promise<string> {
  const cleanOptions = payload.options
    .map((o) => sanitizeText(o, 120))
    .filter((o) => o.length > 0)
    .slice(0, 6);
  if (cleanOptions.length < 2) {
    throw new Error('A votação deve ter pelo menos 2 opções.');
  }
  const id = generateCleanId('pol');
  try {
    await setDoc(doc(db, 'polls', id), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      title: sanitizeText(payload.title, 160),
      description: sanitizeText(payload.description || '', 800),
      closingDate: sanitizeText(payload.closingDate, 20),
      options: cleanOptions,
      voteCounts: cleanOptions.map(() => 0),
      voterIds: [],
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: payload.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.votacao_criada',
      entityType: 'poll',
      entityId: id,
      summary: `Votação "${sanitizeText(payload.title, 120)}" aberta até ${payload.closingDate}.`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `polls/${id}`);
  }
}

export async function voteOnPoll(
  actor: UserProfile,
  pollId: string,
  optionIndex: number,
): Promise<void> {
  const pollRef = doc(db, 'polls', pollId);
  try {
    const snap = await getDoc(pollRef);
    if (!snap.exists()) {
      throw new Error('Votação não encontrada.');
    }
    const existing = snap.data() as Omit<Poll, 'id'>;
    if (existing.status !== 'open') {
      throw new Error('Esta votação já foi encerrada.');
    }
    if (existing.voterIds.includes(actor.uid)) {
      throw new Error('Já registou o seu voto nesta votação.');
    }
    if (optionIndex < 0 || optionIndex >= existing.options.length) {
      throw new Error('Opção de voto inválida.');
    }
    const nextCounts = existing.voteCounts.map((count, idx) =>
      idx === optionIndex ? (Number(count) || 0) + 1 : Number(count) || 0,
    );
    const nextVoterIds = [...existing.voterIds, actor.uid];

    await updateDoc(pollRef, {
      voteCounts: nextCounts,
      voterIds: nextVoterIds,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: existing.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.voto_registado',
      entityType: 'poll',
      entityId: pollId,
      summary: `Voto registado na votação "${existing.title}".`,
    });
  } catch (error) {
    if (error instanceof Error && !('code' in error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `polls/${pollId}`);
  }
}

export async function closePoll(
  actor: UserProfile,
  poll: Poll,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'polls', poll.id), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      companyId: poll.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.votacao_encerrada',
      entityType: 'poll',
      entityId: poll.id,
      summary: `Votação "${poll.title}" encerrada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `polls/${poll.id}`);
  }
}

export async function deletePoll(
  actor: UserProfile,
  poll: Poll,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'polls', poll.id));
    await logAuditEvent({
      companyId: poll.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'comunicacao.votacao_removida',
      entityType: 'poll',
      entityId: poll.id,
      summary: `Votação "${poll.title}" eliminada.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `polls/${poll.id}`);
  }
}

/**
 * Explicit user-triggered sample setup for Phase 5 (portal & communication).
 * Commits common_areas FIRST so Firestore exists()/get() rules pass for reservations.
 */
export async function seedPhase5Examples(
  actor: UserProfile,
  condominium: Condominium,
  firstUnitLabel = 'Apto 801-A',
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const nextWeekDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const nextMonthDate = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const area1Id = generateCleanId('are');
  const area2Id = generateCleanId('are');
  const ann1Id = generateCleanId('ann');
  const ann2Id = generateCleanId('ann');
  const resId = generateCleanId('res');
  const reqId = generateCleanId('req');
  const polId = generateCleanId('pol');

  try {
    // Batch 1: Parent common_areas (must exist before reservations reference areaId)
    const parentBatch = writeBatch(db);
    parentBatch.set(doc(db, 'common_areas', area1Id), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      name: 'Salão de Festas e Eventos',
      capacity: 60,
      hourlyRate: 25000,
      currency: 'AOA',
      openHours: '09h00 – 23h00',
      rulesNote: 'Caução reembolsável na entrega das chaves. Som moderado após as 22h00.',
      status: 'available',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    parentBatch.set(doc(db, 'common_areas', area2Id), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      name: 'Churrasqueira e Terraço Gourmet',
      capacity: 25,
      hourlyRate: 12000,
      currency: 'AOA',
      openHours: '10h00 – 22h00',
      rulesNote: 'Limpeza básica após utilização incluída nas regras de convivência.',
      status: 'available',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await parentBatch.commit();

    // Batch 2: Announcements, reservation referencing area1Id, resident request & poll
    const childBatch = writeBatch(db);
    childBatch.set(doc(db, 'announcements', ann1Id), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      title: 'Assembleia Geral Ordinária — Aprovação do Orçamento',
      category: 'assembly',
      priority: 'important',
      content: 'Convocam-se todos os condóminos para a Assembleia Geral Ordinária no Salão de Festas, às 18h30. Ordem de trabalhos: apresentação do relatório de contas, orçamento anual e fundo de reserva.',
      publishDate: today,
      expiresAt: nextMonthDate,
      authorName: sanitizeText(actor.displayName || actor.email, 120),
      pinned: true,
      status: 'published',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    childBatch.set(doc(db, 'announcements', ann2Id), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      title: 'Manutenção programada dos reservatórios de água',
      category: 'maintenance',
      priority: 'normal',
      content: 'Informamos que na próxima sexta-feira, entre as 09h00 e as 13h00, será realizada a higienização semestral dos reservatórios. Recomenda-se reserva preventiva para consumo imediato.',
      publishDate: today,
      expiresAt: nextWeekDate,
      authorName: sanitizeText(actor.displayName || actor.email, 120),
      pinned: false,
      status: 'published',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    childBatch.set(doc(db, 'reservations', resId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      areaId: area1Id,
      areaName: 'Salão de Festas e Eventos',
      unitLabel: firstUnitLabel,
      residentName: 'Carlos Alberto Mendes',
      reservationDate: nextWeekDate,
      startTime: '14:00',
      endTime: '20:00',
      guestsCount: 35,
      feeAmount: 150000,
      currency: 'AOA',
      notes: 'Encontro familiar de aniversário.',
      status: 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    childBatch.set(doc(db, 'resident_requests', reqId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      code: `PED-${new Date().getFullYear()}-0001`,
      unitLabel: firstUnitLabel,
      requesterName: 'Carlos Alberto Mendes',
      type: 'suggestion',
      subject: 'Instalação de iluminação LED no corredor do piso 8',
      description: 'Sugiro substituir as lâmpadas fluorescentes do piso 8 por luminárias LED com sensor de presença para reduzir o consumo energético comum.',
      responseNote: '',
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    childBatch.set(doc(db, 'polls', polId), {
      companyId: condominium.companyId,
      condominiumId: condominium.id,
      title: 'Reforço da iluminação solar nos jardins comuns',
      description: 'Consulta prévia aos moradores sobre a aplicação parcial do fundo de reserva em candeeiros solares de baixa manutenção.',
      closingDate: nextMonthDate,
      options: [
        'Aprovar execução neste trimestre',
        'Aprovar e fasear em duas etapas',
        'Adiar para a próxima assembleia anual',
      ],
      voteCounts: [0, 0, 0],
      voterIds: [],
      status: 'open',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await childBatch.commit();

    await logAuditEvent({
      companyId: condominium.companyId,
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'portal.fase5_inicializada',
      entityType: 'condominium',
      entityId: condominium.id,
      summary: 'Dados iniciais do Portal do Morador e Comunicação criados (espaços, comunicados, reserva, pedido e votação).',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_phase5_examples');
  }
}

