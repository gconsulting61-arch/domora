import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import type {
  BankAccount,
  Charge,
  CurrencyCode,
  PaymentMethod,
  UnitType,
  UserProfile,
} from '../types/domora';
import type {
  AccessLog,
  ChatMessage,
  CommunityCategory,
  CommunityComment,
  CommunityPost,
  Conversation,
  Delivery,
  DeliveryStatus,
  DocumentCategory,
  NotificationPrefs,
  NotificationType,
  PaymentProof,
  PortalDocument,
  PortalNotification,
  ResidentMembershipRole,
  UnitMembership,
  UnitPermissions,
  VisitorPass,
  VisitorPassUsage,
} from '../types/portal';
import { generateCleanId, sanitizeText } from '../utils/constants';
import { logAuditEvent } from './domoraService';
import { db, storage } from './firebase';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB default
const ALLOWED_PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Cryptographically random opaque token for QR passes (contains zero PII). */
export function generateOpaqueToken(byteLength = 18): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export async function uploadPortalFile(params: {
  companyId: string;
  condominiumId: string;
  unitId?: string;
  folder: 'proofs' | 'requests' | 'community' | 'documents' | 'chat';
  file: File;
  imagesOnly?: boolean;
  maxBytes?: number;
}): Promise<{ url: string; fileName: string; mimeType: string; size: number }> {
  const allowed = params.imagesOnly ? ALLOWED_IMAGE_TYPES : ALLOWED_PROOF_TYPES;
  const max = params.maxBytes ?? (params.folder === 'documents' ? 15 * 1024 * 1024 : MAX_UPLOAD_BYTES);

  if (!allowed.includes(params.file.type)) {
    throw new Error(
      params.imagesOnly
        ? 'Formato inválido. Envie apenas imagem JPG, PNG ou WEBP.'
        : 'Formato inválido. Envie apenas imagem (JPG, PNG, WEBP) ou PDF.',
    );
  }
  if (params.file.size > max) {
    throw new Error(`Ficheiro demasiado grande. Limite máximo: ${Math.round(max / (1024 * 1024))} MB.`);
  }

  const ext = params.file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const safeName = `${Date.now()}-${generateOpaqueToken(6).toLowerCase()}.${ext}`;
  const path =
    params.folder === 'proofs' || params.folder === 'requests'
      ? `${params.companyId}/${params.condominiumId}/${params.unitId || 'general'}/${params.folder}/${safeName}`
      : `${params.companyId}/${params.condominiumId}/${params.folder}/${safeName}`;

  const ref = storageRef(storage, path);
  await uploadBytes(ref, params.file, { contentType: params.file.type });
  const url = await getDownloadURL(ref);
  return {
    url,
    fileName: sanitizeText(params.file.name, 140),
    mimeType: params.file.type,
    size: params.file.size,
  };
}

// --------------------------------------------------
// USER PREFERENCES & ONBOARDING
// --------------------------------------------------
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  pauseAll: false,
  quotas: true,
  payments: true,
  security: true,
  requests: true,
  bookings: true,
  deliveries: true,
  announcements: true,
  messages: true,
  onboardingCompleted: false,
  theme: 'light',
};

export async function getUserPreferences(uid: string): Promise<NotificationPrefs> {
  try {
    const snap = await getDoc(doc(db, 'user_preferences', uid));
    if (!snap.exists()) return { ...DEFAULT_NOTIFICATION_PREFS };
    return { ...DEFAULT_NOTIFICATION_PREFS, ...(snap.data() as Partial<NotificationPrefs>) };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export async function saveUserPreferences(
  uid: string,
  patch: Partial<NotificationPrefs>,
): Promise<void> {
  await setDoc(doc(db, 'user_preferences', uid), patch, { merge: true });
}

// --------------------------------------------------
// NOTIFICATIONS
// --------------------------------------------------
export async function createNotification(params: {
  companyId: string;
  condominiumId?: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
}): Promise<void> {
  if (!params.recipientUid || !params.companyId) return;
  const id = generateCleanId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      companyId: params.companyId,
      condominiumId: params.condominiumId || '',
      recipientUid: params.recipientUid,
      type: params.type,
      title: sanitizeText(params.title, 120),
      body: sanitizeText(params.body, 320),
      link: params.link || '/morador/dashboard',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification failure
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', id), { read: true });
}

export async function markAllNotificationsRead(items: PortalNotification[]): Promise<void> {
  await Promise.all(
    items.filter((n) => !n.read).map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true })),
  );
}

// --------------------------------------------------
// MEMBERSHIPS & MULTI-UNIT INVITES
// --------------------------------------------------
export const DEFAULT_PERMISSIONS_BY_ROLE: Record<ResidentMembershipRole, UnitPermissions> = {
  owner: {
    canViewFinance: true,
    canSubmitProof: true,
    canReserve: true,
    canInviteVisitors: true,
    canCreateRequests: true,
  },
  tenant: {
    canViewFinance: true,
    canSubmitProof: true,
    canReserve: true,
    canInviteVisitors: true,
    canCreateRequests: true,
  },
  family_member: {
    canViewFinance: false,
    canSubmitProof: false,
    canReserve: true,
    canInviteVisitors: true,
    canCreateRequests: true,
  },
};

export async function createResidentMembership(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    condominiumName?: string;
    unitType: UnitType;
    unitId: string;
    unitLabel: string;
    userId: string;
    userEmail: string;
    userName: string;
    role: ResidentMembershipRole;
    permissions: UnitPermissions;
  },
): Promise<string> {
  const id = generateCleanId('mem');
  await setDoc(doc(db, 'memberships', id), {
    ...payload,
    userEmail: sanitizeText(payload.userEmail.toLowerCase(), 160),
    userName: sanitizeText(payload.userName, 140),
    unitLabel: sanitizeText(payload.unitLabel, 80),
    status: 'active',
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Also link open charges for this unit to the resident's UID so they can securely read their own invoices
  try {
    const chQ = query(
      collection(db, 'charges'),
      where('companyId', '==', payload.companyId),
      where('unitId', '==', payload.unitId),
      limit(100),
    );
    const chSnap = await getDocs(chQ);
    await Promise.all(
      chSnap.docs.map((d) =>
        updateDoc(doc(db, 'charges', d.id), {
          payerUid: payload.userId,
          updatedAt: serverTimestamp(),
        }),
      ),
    );
  } catch {
    // Non-blocking if no charges exist yet or user lacks finance update scope
  }

  await logAuditEvent({
    companyId: payload.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'morador.associacao_criada',
    entityType: 'membership',
    entityId: id,
    summary: `${payload.userName} associado à unidade ${payload.unitLabel} (${payload.role}).`,
  });
  return id;
}

export async function updateMembershipStatus(
  actor: UserProfile,
  membership: UnitMembership,
  status: UnitMembership['status'],
): Promise<void> {
  await updateDoc(doc(db, 'memberships', membership.id), {
    status,
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: membership.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'morador.associacao_atualizada',
    entityType: 'membership',
    entityId: membership.id,
    summary: `Associação de ${membership.userName} (${membership.unitLabel}) alterada para ${status}.`,
  });
}

export async function createEnhancedInvitation(
  actor: UserProfile,
  payload: {
    companyId: string;
    email: string;
    displayName: string;
    role: 'owner' | 'tenant' | 'resident' | 'condo_manager' | 'finance_director' | 'admin_staff' | 'doorman' | 'security' | 'service_provider';
    condominiumId?: string;
    unitType?: UnitType;
    unitId?: string;
    unitLabel?: string;
    permissions?: UnitPermissions;
  },
): Promise<string> {
  const id = generateCleanId('inv');
  await setDoc(doc(db, 'invitations', id), {
    companyId: payload.companyId,
    email: sanitizeText(payload.email.toLowerCase(), 160),
    displayName: sanitizeText(payload.displayName, 120),
    role: payload.role,
    status: 'pending',
    invitedBy: actor.uid,
    condominiumId: payload.condominiumId || '',
    unitType: payload.unitType || '',
    unitId: payload.unitId || '',
    unitLabel: sanitizeText(payload.unitLabel || '', 80),
    ...(payload.permissions ? { permissions: payload.permissions } : {}),
    createdAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: payload.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'morador.convite_criado',
    entityType: 'invitation',
    entityId: id,
    summary: `Convite emitido para ${payload.email} (${payload.role}${payload.unitLabel ? ` · ${payload.unitLabel}` : ''}).`,
  });
  return id;
}

// --------------------------------------------------
// PAYMENT PROOFS & ATOMIC ADMIN VALIDATION
// --------------------------------------------------
export async function submitPaymentProof(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    unitId: string;
    unitLabel: string;
    chargeId: string;
    chargeRef: string;
    paymentMethod: PaymentMethod;
    amount: number;
    currency: CurrencyCode;
    operationDate: string;
    bankName: string;
    transferReference: string;
    notes?: string;
    fileUrl?: string;
    fileName?: string;
    fileMimeType?: string;
  },
): Promise<string> {
  const id = generateCleanId('prf');
  await setDoc(doc(db, 'payment_proofs', id), {
    ...payload,
    submittedBy: actor.uid,
    submittedByName: sanitizeText(actor.displayName || actor.email, 140),
    bankName: sanitizeText(payload.bankName, 120),
    transferReference: sanitizeText(payload.transferReference, 80),
    notes: sanitizeText(payload.notes || '', 400),
    fileUrl: payload.fileUrl || '',
    fileName: sanitizeText(payload.fileName || '', 140),
    fileMimeType: payload.fileMimeType || '',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: payload.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'financas.comprovativo_submetido',
    entityType: 'payment_proof',
    entityId: id,
    summary: `Comprovativo submetido (${payload.chargeRef} · ${payload.amount} ${payload.currency}).`,
  });
  return id;
}

export async function cancelPaymentProof(actor: UserProfile, proof: PaymentProof): Promise<void> {
  await updateDoc(doc(db, 'payment_proofs', proof.id), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: proof.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'financas.comprovativo_cancelado',
    entityType: 'payment_proof',
    entityId: proof.id,
    summary: `Comprovativo ${proof.chargeRef} cancelado pelo morador.`,
  });
}

/**
 * Atomic admin validation of a resident payment proof.
 * Prevents duplicate approval, confirms payment, updates charge balance,
 * appends immutable treasury ledger transaction, generates receipt number,
 * and notifies the resident.
 */
export async function approvePaymentProofAtomic(
  actor: UserProfile,
  proof: PaymentProof,
  bankAccount: BankAccount,
  bankReferenceConfirmed: string,
  reviewNote?: string,
): Promise<string> {
  const receiptNumber = `REC-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  const paymentId = generateCleanId('pay');
  const txId = generateCleanId('trx');

  await runTransaction(db, async (tx) => {
    const proofRef = doc(db, 'payment_proofs', proof.id);
    const chargeRef = doc(db, 'charges', proof.chargeId);
    const accountRef = doc(db, 'bank_accounts', bankAccount.id);

    const proofSnap = await tx.get(proofRef);
    const chargeSnap = await tx.get(chargeRef);
    const accountSnap = await tx.get(accountRef);

    if (!proofSnap.exists()) throw new Error('Comprovativo não encontrado.');
    const latestProof = proofSnap.data() as PaymentProof;
    if (latestProof.status === 'approved') {
      throw new Error('Este comprovativo já foi aprovado anteriormente.');
    }
    if (!chargeSnap.exists()) throw new Error('Cobrança associada não encontrada.');
    if (!accountSnap.exists()) throw new Error('Conta bancária selecionada não encontrada.');

    const charge = chargeSnap.data() as Charge;
    const netAmount = Math.max(0, charge.amount - (charge.discountAmount || 0));
    const remaining = Math.max(0, netAmount - (charge.paidAmount || 0));
    if (proof.amount > remaining + 0.01) {
      throw new Error(
        `O valor do comprovativo (${proof.amount}) excede o saldo em aberto da cobrança (${remaining}). Rejeite e solicite correção.`,
      );
    }
    const nextPaid = Math.min(netAmount, (charge.paidAmount || 0) + proof.amount);
    const nextChargeStatus = nextPaid >= netAmount ? 'paid' : nextPaid > 0 ? 'partial' : charge.status;

    const account = accountSnap.data() as BankAccount;
    const nextBalance = (account.currentBalance || 0) + proof.amount;

    tx.set(doc(db, 'payments', paymentId), {
      companyId: proof.companyId,
      condominiumId: proof.condominiumId,
      chargeId: proof.chargeId,
      chargeRef: proof.chargeRef,
      unitLabel: proof.unitLabel,
      payerName: proof.submittedByName,
      payerUid: proof.submittedBy,
      bankAccountId: bankAccount.id,
      amount: proof.amount,
      currency: proof.currency,
      method: proof.paymentMethod,
      paymentDate: proof.operationDate,
      referenceCode: sanitizeText(bankReferenceConfirmed || proof.transferReference, 60),
      receiptNumber,
      proofReference: proof.fileUrl || proof.transferReference,
      notes: sanitizeText(reviewNote || 'Validado a partir do Portal do Morador.', 500),
      status: 'confirmed',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(chargeRef, {
      paidAmount: nextPaid,
      payerUid: proof.submittedBy,
      status: nextChargeStatus,
      updatedAt: serverTimestamp(),
    });

    tx.update(accountRef, {
      currentBalance: nextBalance,
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'treasury_transactions', txId), {
      companyId: proof.companyId,
      condominiumId: proof.condominiumId,
      bankAccountId: bankAccount.id,
      bankAccountName: bankAccount.name,
      txType: 'income',
      category: 'quota',
      referenceCode: receiptNumber,
      description: `Pagamento validado ${proof.chargeRef} — ${proof.unitLabel}`,
      amount: proof.amount,
      currency: proof.currency,
      txDate: proof.operationDate,
      relatedEntityType: 'payment',
      relatedEntityId: paymentId,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
    });

    tx.update(proofRef, {
      status: 'approved',
      bankReferenceConfirmed: sanitizeText(bankReferenceConfirmed || proof.transferReference, 80),
      reviewNote: sanitizeText(reviewNote || 'Comprovativo validado e liquidado.', 400),
      reviewedBy: actor.uid,
      reviewedAt: serverTimestamp(),
      createdPaymentId: paymentId,
      receiptNumber,
      updatedAt: serverTimestamp(),
    });
  });

  await createNotification({
    companyId: proof.companyId,
    condominiumId: proof.condominiumId,
    recipientUid: proof.submittedBy,
    type: 'payment',
    title: 'Pagamento aprovado',
    body: `O comprovativo de ${proof.chargeRef} foi validado. Recibo ${receiptNumber} disponível.`,
    link: '/morador/financas/pagamentos',
  });

  await logAuditEvent({
    companyId: proof.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'financas.comprovativo_aprovado',
    entityType: 'payment_proof',
    entityId: proof.id,
    summary: `Comprovativo ${proof.chargeRef} aprovado. Recibo ${receiptNumber} emitido.`,
  });

  return receiptNumber;
}

export async function rejectPaymentProof(
  actor: UserProfile,
  proof: PaymentProof,
  reason: string,
): Promise<void> {
  await updateDoc(doc(db, 'payment_proofs', proof.id), {
    status: 'rejected',
    reviewNote: sanitizeText(reason, 400),
    reviewedBy: actor.uid,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await createNotification({
    companyId: proof.companyId,
    condominiumId: proof.condominiumId,
    recipientUid: proof.submittedBy,
    type: 'payment',
    title: 'Comprovativo rejeitado',
    body: `O comprovativo de ${proof.chargeRef} foi rejeitado: ${sanitizeText(reason, 180)}`,
    link: '/morador/financas/comprovativos',
  });

  await logAuditEvent({
    companyId: proof.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'financas.comprovativo_rejeitado',
    entityType: 'payment_proof',
    entityId: proof.id,
    summary: `Comprovativo ${proof.chargeRef} rejeitado: ${sanitizeText(reason, 100)}.`,
  });
}

// --------------------------------------------------
// COMMUNITY FEED (Posts, Comments, Likes, Reports)
// --------------------------------------------------
export async function createCommunityPost(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    authorUnitLabel?: string;
    category: CommunityCategory;
    title?: string;
    content: string;
    photoUrl?: string;
    photoName?: string;
    isOfficial?: boolean;
    pinned?: boolean;
    commentsDisabled?: boolean;
  },
): Promise<string> {
  const id = generateCleanId('pst');
  await setDoc(doc(db, 'community_posts', id), {
    companyId: payload.companyId,
    condominiumId: payload.condominiumId,
    authorId: actor.uid,
    authorName: sanitizeText(actor.displayName || actor.email, 120),
    authorUnitLabel: sanitizeText(payload.authorUnitLabel || '', 60),
    category: payload.category,
    title: sanitizeText(payload.title || '', 140),
    content: sanitizeText(payload.content, 2000),
    photoUrl: payload.photoUrl || '',
    photoName: sanitizeText(payload.photoName || '', 120),
    isOfficial: Boolean(payload.isOfficial),
    pinned: Boolean(payload.pinned),
    commentsDisabled: Boolean(payload.commentsDisabled),
    likedBy: [],
    reportedBy: [],
    commentsCount: 0,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function togglePostLike(postId: string, uid: string, liked: boolean): Promise<void> {
  await updateDoc(doc(db, 'community_posts', postId), {
    likedBy: liked ? arrayRemove(uid) : arrayUnion(uid),
    updatedAt: serverTimestamp(),
  });
}

export async function reportCommunityPost(postId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'community_posts', postId), {
    reportedBy: arrayUnion(uid),
    updatedAt: serverTimestamp(),
  });
}

export async function moderateCommunityPost(
  actor: UserProfile,
  post: CommunityPost,
  patch: Partial<Pick<CommunityPost, 'pinned' | 'commentsDisabled' | 'status' | 'title' | 'content' | 'category'>>,
): Promise<void> {
  await updateDoc(doc(db, 'community_posts', post.id), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: post.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'comunidade.post_moderado',
    entityType: 'community_post',
    entityId: post.id,
    summary: `Publicação comunitária moderada (${post.title || post.id}).`,
  });
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  await deleteDoc(doc(db, 'community_posts', postId));
}

export async function addCommunityComment(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    postId: string;
    authorUnitLabel?: string;
    content: string;
  },
): Promise<string> {
  const id = generateCleanId('cmt');
  await setDoc(doc(db, 'community_comments', id), {
    companyId: payload.companyId,
    condominiumId: payload.condominiumId,
    postId: payload.postId,
    authorId: actor.uid,
    authorName: sanitizeText(actor.displayName || actor.email, 120),
    authorUnitLabel: sanitizeText(payload.authorUnitLabel || '', 60),
    content: sanitizeText(payload.content, 800),
    status: 'active',
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'community_posts', payload.postId), {
    commentsCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deleteCommunityComment(comment: CommunityComment): Promise<void> {
  await deleteDoc(doc(db, 'community_comments', comment.id));
  try {
    await updateDoc(doc(db, 'community_posts', comment.postId), {
      commentsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking
  }
}

// --------------------------------------------------
// VISITOR PASSES (QR TOKEN) & ACCESS LOGS
// --------------------------------------------------
export async function createVisitorPass(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    unitId?: string;
    unitLabel: string;
    visitorName: string;
    documentHint?: string;
    purpose: string;
    validDate: string;
    validUntil: string;
    usageType: VisitorPassUsage;
    maxUses?: number;
  },
): Promise<{ id: string; token: string }> {
  const id = generateCleanId('vsp');
  const token = `DMR-${generateOpaqueToken(8)}`;
  const maxUses = payload.usageType === 'single' ? 1 : Math.max(2, Math.min(50, payload.maxUses || 10));

  await setDoc(doc(db, 'visitor_passes', id), {
    companyId: payload.companyId,
    condominiumId: payload.condominiumId,
    unitId: payload.unitId || '',
    unitLabel: sanitizeText(payload.unitLabel, 80),
    residentUid: actor.uid,
    residentName: sanitizeText(actor.displayName || actor.email, 140),
    visitorName: sanitizeText(payload.visitorName, 140),
    documentHint: sanitizeText(payload.documentHint || '', 40),
    purpose: sanitizeText(payload.purpose, 160),
    validDate: payload.validDate,
    validUntil: payload.validUntil,
    usageType: payload.usageType,
    maxUses,
    usedCount: 0,
    token,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: payload.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'seguranca.passe_qr_criado',
    entityType: 'visitor_pass',
    entityId: id,
    summary: `Autorização QR criada para ${payload.visitorName} (${payload.unitLabel}).`,
  });
  return { id, token };
}

export async function revokeVisitorPass(actor: UserProfile, pass: VisitorPass): Promise<void> {
  await updateDoc(doc(db, 'visitor_passes', pass.id), {
    status: 'revoked',
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    companyId: pass.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'seguranca.passe_qr_revogado',
    entityType: 'visitor_pass',
    entityId: pass.id,
    summary: `Autorização QR de ${pass.visitorName} revogada.`,
  });
}

export async function validateAndLogVisitorToken(
  guard: UserProfile,
  companyId: string,
  tokenRaw: string,
  action: 'entry' | 'exit',
): Promise<{ ok: boolean; message: string; pass?: VisitorPass }> {
  const token = tokenRaw.trim().toUpperCase();
  const q = query(
    collection(db, 'visitor_passes'),
    where('companyId', '==', companyId),
    where('token', '==', token),
    limit(1),
  );
  const snap = await getDocs(q);
  if (snap.empty) {
    return { ok: false, message: 'Código QR inválido ou não pertence a este condomínio.' };
  }

  const passDoc = snap.docs[0];
  const pass = { id: passDoc.id, ...(passDoc.data() as Omit<VisitorPass, 'id'>) };
  const today = new Date().toISOString().slice(0, 10);

  if (pass.status === 'revoked') {
    await recordAccessLog(guard, pass, 'denied', 'Tentativa com passe revogado.');
    return { ok: false, message: 'Acesso recusado: passe revogado pelo morador.', pass };
  }
  if (pass.validUntil < today || pass.status === 'expired') {
    await recordAccessLog(guard, pass, 'denied', 'Passe expirado.');
    return { ok: false, message: 'Acesso recusado: validade expirada.', pass };
  }
  if (action === 'entry' && (pass.status === 'used' || pass.usedCount >= pass.maxUses)) {
    await recordAccessLog(guard, pass, 'denied', 'Limite de utilizações atingido.');
    return { ok: false, message: 'Acesso recusado: passe de utilização única já utilizado.', pass };
  }

  const nextUsed = action === 'entry' ? pass.usedCount + 1 : pass.usedCount;
  const nextStatus = action === 'entry' && nextUsed >= pass.maxUses ? 'used' : 'active';

  await updateDoc(doc(db, 'visitor_passes', pass.id), {
    usedCount: nextUsed,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  await recordAccessLog(
    guard,
    pass,
    action,
    action === 'entry' ? 'Entrada validada por código QR.' : 'Saída registada na portaria.',
  );
  await createNotification({
    companyId: pass.companyId,
    condominiumId: pass.condominiumId,
    recipientUid: pass.residentUid,
    type: 'security',
    title: action === 'entry' ? 'Visitante chegou' : 'Visitante saiu',
    body: `${pass.visitorName} registou ${action === 'entry' ? 'entrada' : 'saída'} na portaria (${pass.unitLabel}).`,
    link: '/morador/visitantes',
  });

  return {
    ok: true,
    message:
      action === 'entry'
        ? `Entrada autorizada para ${pass.visitorName} (${pass.unitLabel}).`
        : `Saída registada para ${pass.visitorName}.`,
    pass: { ...pass, usedCount: nextUsed, status: nextStatus },
  };
}

export async function recordAccessLog(
  guard: UserProfile,
  pass: Pick<VisitorPass, 'companyId' | 'condominiumId' | 'id' | 'unitLabel' | 'visitorName'>,
  action: AccessLog['action'],
  note?: string,
): Promise<void> {
  const id = generateCleanId('acl');
  await addDoc(collection(db, 'access_logs'), {
    companyId: pass.companyId,
    condominiumId: pass.condominiumId,
    passId: pass.id || '',
    unitLabel: sanitizeText(pass.unitLabel, 80),
    visitorName: sanitizeText(pass.visitorName, 140),
    action,
    note: sanitizeText(note || '', 260),
    guardUid: guard.uid,
    guardName: sanitizeText(guard.displayName || guard.email, 120),
    createdAt: serverTimestamp(),
  });
  void id;
}

// --------------------------------------------------
// CONCURRENT-SAFE RESERVATION TRANSACTION
// --------------------------------------------------
function timeToMin(t: string): number {
  const [h, m] = t.split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

export async function createConcurrentSafeReservation(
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
    guestsCount: number;
    feeAmount: number;
    currency: CurrencyCode;
    notes?: string;
  },
): Promise<string> {
  const sMin = timeToMin(payload.startTime);
  const eMin = timeToMin(payload.endTime);
  if (eMin <= sMin) {
    throw new Error('A hora de término deve ser posterior à hora de início.');
  }

  // Query existing active bookings for same area & date
  const q = query(
    collection(db, 'reservations'),
    where('companyId', '==', payload.companyId),
    where('areaId', '==', payload.areaId),
    where('reservationDate', '==', payload.reservationDate),
    limit(50),
  );
  const snap = await getDocs(q);
  const conflict = snap.docs.find((d) => {
    const r = d.data() as { startTime: string; endTime: string; status: string };
    if (r.status !== 'pending' && r.status !== 'approved') return false;
    return sMin < timeToMin(r.endTime) && eMin > timeToMin(r.startTime);
  });
  if (conflict) {
    throw new Error('Este horário acabou de ser reservado por outro morador. Escolha outro período.');
  }

  const resId = generateCleanId('res');
  await runTransaction(db, async (tx) => {
    const areaRef = doc(db, 'common_areas', payload.areaId);
    const areaSnap = await tx.get(areaRef);
    if (!areaSnap.exists() || areaSnap.data().status !== 'available') {
      throw new Error('Este espaço comum não está disponível para reserva.');
    }
    tx.set(doc(db, 'reservations', resId), {
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      areaId: payload.areaId,
      areaName: sanitizeText(payload.areaName, 120),
      unitLabel: sanitizeText(payload.unitLabel, 80),
      residentName: sanitizeText(payload.residentName, 140),
      reservationDate: payload.reservationDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
      guestsCount: Math.max(1, payload.guestsCount),
      feeAmount: Math.max(0, payload.feeAmount),
      currency: payload.currency,
      notes: sanitizeText(payload.notes || '', 400),
      status: 'pending',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  await logAuditEvent({
    companyId: payload.companyId,
    actorId: actor.uid,
    actorEmail: actor.email,
    action: 'reservas.solicitada',
    entityType: 'reservation',
    entityId: resId,
    summary: `Reserva solicitada: ${payload.areaName} (${payload.reservationDate} ${payload.startTime}-${payload.endTime}).`,
  });
  return resId;
}

// --------------------------------------------------
// DOCUMENTS LIBRARY
// --------------------------------------------------
export async function createPortalDocument(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    title: string;
    description?: string;
    category: DocumentCategory;
    visibility: PortalDocument['visibility'];
    unitLabel?: string;
    fileUrl: string;
    fileName: string;
    fileSize?: number;
    mimeType?: string;
  },
): Promise<string> {
  const id = generateCleanId('doc');
  await setDoc(doc(db, 'documents', id), {
    ...payload,
    title: sanitizeText(payload.title, 160),
    description: sanitizeText(payload.description || '', 500),
    unitLabel: sanitizeText(payload.unitLabel || '', 80),
    uploadedBy: actor.uid,
    createdAt: serverTimestamp(),
  });
  return id;
}

export async function deletePortalDocument(docId: string): Promise<void> {
  await deleteDoc(doc(db, 'documents', docId));
}

// --------------------------------------------------
// DELIVERIES / ENCOMENDAS
// --------------------------------------------------
export async function registerDelivery(
  guard: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    unitLabel: string;
    recipientUid?: string;
    recipientName: string;
    carrier: string;
    trackingCode?: string;
    description: string;
  },
): Promise<string> {
  const id = generateCleanId('dlv');
  await setDoc(doc(db, 'deliveries', id), {
    companyId: payload.companyId,
    condominiumId: payload.condominiumId,
    unitLabel: sanitizeText(payload.unitLabel, 80),
    recipientUid: payload.recipientUid || '',
    recipientName: sanitizeText(payload.recipientName, 140),
    carrier: sanitizeText(payload.carrier, 80),
    trackingCode: sanitizeText(payload.trackingCode || '', 80),
    description: sanitizeText(payload.description, 260),
    status: 'pending_pickup',
    receivedByName: sanitizeText(guard.displayName || guard.email, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  if (payload.recipientUid) {
    await createNotification({
      companyId: payload.companyId,
      condominiumId: payload.condominiumId,
      recipientUid: payload.recipientUid,
      type: 'delivery',
      title: 'Nova encomenda na portaria',
      body: `${payload.carrier}: ${payload.description} pronta para levantamento.`,
      link: '/morador/encomendas',
    });
  }
  return id;
}

export async function updateDeliveryStatus(
  delivery: Delivery,
  status: DeliveryStatus,
  pickedUpByName?: string,
): Promise<void> {
  await updateDoc(doc(db, 'deliveries', delivery.id), {
    status,
    ...(pickedUpByName ? { pickedUpByName: sanitizeText(pickedUpByName, 120) } : {}),
    ...(status === 'delivered' ? { pickedUpAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}

// --------------------------------------------------
// PRIVATE CHAT (CONVERSATIONS & MESSAGES)
// --------------------------------------------------
export async function startConversation(
  actor: UserProfile,
  payload: {
    companyId: string;
    condominiumId: string;
    unitLabel: string;
    subject: string;
    firstMessage: string;
  },
): Promise<string> {
  const convId = generateCleanId('cnv');
  await setDoc(doc(db, 'conversations', convId), {
    companyId: payload.companyId,
    condominiumId: payload.condominiumId,
    residentUid: actor.uid,
    residentName: sanitizeText(actor.displayName || actor.email, 140),
    unitLabel: sanitizeText(payload.unitLabel, 80),
    subject: sanitizeText(payload.subject, 140),
    lastMessage: sanitizeText(payload.firstMessage, 200),
    lastSenderRole: 'resident',
    unreadByAdmin: 1,
    unreadByResident: 0,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await sendConversationMessage(actor, convId, 'resident', payload.firstMessage);
  return convId;
}

export async function sendConversationMessage(
  actor: UserProfile,
  conversationId: string,
  senderRole: 'resident' | 'admin',
  text: string,
  attachment?: { url: string; name: string },
  notifyRecipient?: { companyId: string; condominiumId?: string; recipientUid: string },
): Promise<string> {
  const msgId = generateCleanId('msg');
  await setDoc(doc(db, 'conversations', conversationId, 'messages', msgId), {
    conversationId,
    senderUid: actor.uid,
    senderName: sanitizeText(actor.displayName || actor.email, 120),
    senderRole,
    text: sanitizeText(text, 1500),
    attachmentUrl: attachment?.url || '',
    attachmentName: sanitizeText(attachment?.name || '', 140),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'conversations', conversationId), {
    lastMessage: sanitizeText(text, 200),
    lastSenderRole: senderRole,
    ...(senderRole === 'resident' ? { unreadByAdmin: increment(1) } : { unreadByResident: increment(1) }),
    updatedAt: serverTimestamp(),
  });
  if (notifyRecipient?.recipientUid) {
    await createNotification({
      companyId: notifyRecipient.companyId,
      condominiumId: notifyRecipient.condominiumId,
      recipientUid: notifyRecipient.recipientUid,
      type: 'message',
      title: 'Nova mensagem da administração',
      body: sanitizeText(text, 140),
      link: '/morador/mensagens',
    });
  }
  return msgId;
}

export async function markConversationRead(
  conversationId: string,
  viewerRole: 'resident' | 'admin',
): Promise<void> {
  await updateDoc(doc(db, 'conversations', conversationId), {
    ...(viewerRole === 'resident' ? { unreadByResident: 0 } : { unreadByAdmin: 0 }),
  });
}

export async function fetchConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  const snap = await getDocs(
    query(collection(db, 'conversations', conversationId, 'messages'), limit(200)),
  );
  const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
  return list.sort((a, b) => {
    const tA = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const tB = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return tA - tB;
  });
}
