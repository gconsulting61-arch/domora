import type { Timestamp } from 'firebase/firestore';
import type { CurrencyCode, PaymentMethod, UnitType } from './domora';

export type ResidentMembershipRole = 'owner' | 'tenant' | 'family_member';

export interface UnitPermissions {
  canViewFinance: boolean;
  canSubmitProof: boolean;
  canReserve: boolean;
  canInviteVisitors: boolean;
  canCreateRequests: boolean;
}

export interface UnitMembership {
  id: string;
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
  status: 'active' | 'pending' | 'suspended' | 'revoked';
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type PaymentProofStatus =
  | 'pending'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface PaymentProof {
  id: string;
  companyId: string;
  condominiumId: string;
  unitId: string;
  unitLabel: string;
  chargeId: string;
  chargeRef: string;
  submittedBy: string;
  submittedByName: string;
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
  status: PaymentProofStatus;
  reviewNote?: string;
  bankReferenceConfirmed?: string;
  reviewedBy?: string;
  reviewedAt?: Timestamp | null;
  createdPaymentId?: string;
  receiptNumber?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type CommunityCategory =
  | 'general'
  | 'notices'
  | 'events'
  | 'security'
  | 'maintenance'
  | 'suggestions';

export interface CommunityPost {
  id: string;
  companyId: string;
  condominiumId: string;
  authorId: string;
  authorName: string;
  authorUnitLabel?: string;
  category: CommunityCategory;
  title?: string;
  content: string;
  photoUrl?: string;
  photoName?: string;
  isOfficial: boolean;
  pinned: boolean;
  commentsDisabled: boolean;
  likedBy: string[];
  reportedBy: string[];
  commentsCount: number;
  status: 'active' | 'hidden' | 'removed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CommunityComment {
  id: string;
  companyId: string;
  condominiumId: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUnitLabel?: string;
  content: string;
  status: 'active' | 'removed';
  createdAt?: Timestamp | null;
}

export type VisitorPassUsage = 'single' | 'multiple';
export type VisitorPassStatus = 'active' | 'used' | 'expired' | 'revoked';

export interface VisitorPass {
  id: string;
  companyId: string;
  condominiumId: string;
  unitId?: string;
  unitLabel: string;
  residentUid: string;
  residentName: string;
  visitorName: string;
  documentHint?: string;
  purpose: string;
  validDate: string;
  validUntil: string;
  usageType: VisitorPassUsage;
  maxUses: number;
  usedCount: number;
  token: string;
  status: VisitorPassStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AccessLog {
  id: string;
  companyId: string;
  condominiumId: string;
  passId?: string;
  unitLabel: string;
  visitorName: string;
  action: 'entry' | 'exit' | 'denied' | 'walk_in';
  note?: string;
  guardUid: string;
  guardName: string;
  createdAt?: Timestamp | null;
}

export type DocumentCategory =
  | 'regulation'
  | 'announcement'
  | 'minutes'
  | 'financial'
  | 'contract'
  | 'declaration'
  | 'unit'
  | 'other';

export interface PortalDocument {
  id: string;
  companyId: string;
  condominiumId: string;
  title: string;
  description?: string;
  category: DocumentCategory;
  visibility: 'all_residents' | 'owners_only' | 'unit_specific' | 'admin_only';
  unitLabel?: string;
  fileUrl: string;
  fileName: string;
  fileSize?: number;
  mimeType?: string;
  uploadedBy: string;
  createdAt?: Timestamp | null;
}

export type DeliveryStatus = 'pending_pickup' | 'delivered' | 'returned';

export interface Delivery {
  id: string;
  companyId: string;
  condominiumId: string;
  unitLabel: string;
  recipientUid?: string;
  recipientName: string;
  carrier: string;
  trackingCode?: string;
  description: string;
  status: DeliveryStatus;
  receivedByName: string;
  pickedUpByName?: string;
  pickedUpAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Conversation {
  id: string;
  companyId: string;
  condominiumId: string;
  residentUid: string;
  residentName: string;
  unitLabel: string;
  subject: string;
  lastMessage: string;
  lastSenderRole: 'resident' | 'admin';
  unreadByAdmin: number;
  unreadByResident: number;
  status: 'open' | 'closed';
  updatedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'resident' | 'admin';
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt?: Timestamp | null;
}

export type NotificationType =
  | 'quota'
  | 'payment'
  | 'security'
  | 'request'
  | 'booking'
  | 'delivery'
  | 'announcement'
  | 'message';

export interface PortalNotification {
  id: string;
  companyId: string;
  condominiumId?: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt?: Timestamp | null;
}

export interface NotificationPrefs {
  pauseAll: boolean;
  quotas: boolean;
  payments: boolean;
  security: boolean;
  requests: boolean;
  bookings: boolean;
  deliveries: boolean;
  announcements: boolean;
  messages: boolean;
  onboardingCompleted?: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  theme?: 'light' | 'dark';
}
