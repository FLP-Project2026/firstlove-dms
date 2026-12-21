import type { Timestamp } from 'firebase/firestore';

export enum DeliveryStatus {
  PENDING = 'pending',
  ASSIGNED = 'assigned',
  IN_TRANSIT = 'in_transit',
  DELIVERED = 'delivered',
  FAILED = 'failed',
  RETURNED = 'returned',
}

export enum UserRole {
  ADMIN = 'admin',
  OPERATIONS = 'operations',
  VIEWER = 'viewer',
}

export enum RunStatus {
  ASSIGNED = 'assigned',
  IN_TRANSIT = 'in_transit',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export type ModuleKey =
  | 'dashboard'
  | 'deliveries'
  | 'import'
  | 'couriers'
  | 'assignment'
  | 'proofs'
  | 'reports'
  | 'users'
  | 'settings'
  | 'audit';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'firstlove.project26@gmail.com';
export const COORDINATOR_USERNAME = 'Coordinator';
export const COORDINATOR_EMAIL = 'coordinator@firstlove.dms';

export const FAILURE_REASONS = [
  'Recipient unavailable',
  'Address not found',
  'Recipient refused delivery',
  'Phone unreachable',
  'Premises closed',
  'Other',
] as const;

export const DMS_FIELD_LIMITS = {
  codeMax: 40,
  nameMax: 120,
  phoneMax: 60,
  emailMax: 160,
  deliveryNumberMax: 80,
  recipientMax: 160,
  addressMax: 500,
  itemDescriptionMax: 500,
  notesMax: 600,
  failureReasonMax: 160,
  failureNoteMax: 500,
  summaryMax: 400,
  auditValueMax: 1200,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  tokenPattern: /^[a-f0-9]{64}$/,
} as const;

export interface DeliveryItem {
  description: string;
  quantity: number;
}

export interface Outlet {
  id: string;
  code: string;
  name: string;
  address?: string;
  phone?: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Courier {
  id: string;
  courierCode: string;
  name: string;
  phone: string;
  active: boolean;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Delivery {
  id: string;
  deliveryNumber: string;
  deliveryDate: Timestamp;
  outletId: string;
  outletName?: string;
  recipient: string;
  phone?: string;
  address: string;
  itemDescription?: string;
  quantity: number;
  items?: DeliveryItem[];
  notes?: string;
  courierId?: string;
  courierName?: string;
  runId?: string;
  runNumber?: string;
  runAccessToken?: string;
  lastActionToken?: string;
  status: DeliveryStatus;
  importBatchId?: string;
  rawSourceData?: Record<string, string | number | boolean | null>;
  lastProofId?: string;
  receivedBy?: string;
  failureReason?: string;
  failureNote?: string;
  startedAt?: Timestamp;
  deliveredAt?: Timestamp;
  failedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryRun {
  id: string;
  runNumber: string;
  courierId: string;
  courierName: string;
  courierPhone?: string;
  deliveryIds: string[];
  accessToken: string;
  active: boolean;
  status: RunStatus;
  createdBy?: string;
  createdByName?: string;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CourierStopSnapshot {
  deliveryId: string;
  deliveryNumber: string;
  recipient: string;
  phone: string;
  address: string;
  itemDescription: string;
  quantity: number;
  notes: string;
}

export interface CourierStopStatus {
  status: DeliveryStatus;
  receivedBy?: string;
  deliveredAtMs?: number;
  failedAtMs?: number;
  failureReason?: string;
  failureNote?: string;
  photoUrl?: string;
}

export interface CourierLinkManifest {
  runId: string;
  runNumber: string;
  courierId: string;
  courierName: string;
  active: boolean;
  runStatus: RunStatus;
  deliveryIds: string[];
  stops: CourierStopSnapshot[];
  itemsStatus: Record<string, CourierStopStatus>;
  startedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryProof {
  id: string;
  deliveryId: string;
  deliveryNumber: string;
  runId: string;
  courierId: string;
  courierName?: string;
  recipientCompany?: string;
  receivedBy: string;
  photoPath: string;
  photoUrl: string;
  accessToken?: string;
  deliveredAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface ImportBatch {
  id: string;
  batchCode: string;
  filename: string;
  sheetName?: string;
  headerRow?: number;
  uploadedBy?: string;
  uploadedByName?: string;
  totalRows: number;
  successCount: number;
  failedCount: number;
  duplicateCount?: number;
  status: 'completed' | 'partial' | 'failed';
  mappingId?: string;
  createdAt?: Timestamp;
}

export interface ImportMapping {
  id: string;
  name: string;
  sheetName?: string;
  headerRow: number;
  columnMap: Record<string, number | string>;
  dateFormatHint?: string;
  createdBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  action: string;
  userId: string;
  userName?: string;
  userRole: string;
  deliveryId?: string;
  deliveryNumber?: string;
  accessToken?: string;
  summary?: string;
  previousValue?: string;
  newValue?: string;
  timestamp?: Timestamp;
}

export const INTERNAL_IMPORT_FIELDS = [
  { key: 'deliveryNumber', label: 'Delivery Number', required: true },
  { key: 'deliveryDate', label: 'Delivery Date', required: true },
  { key: 'originOutlet', label: 'Origin Outlet', required: false },
  { key: 'recipientName', label: 'Recipient Name', required: true },
  { key: 'recipientPhone', label: 'Recipient Phone', required: false },
  { key: 'deliveryAddress', label: 'Delivery Address', required: true },
  { key: 'itemDescription', label: 'Item Description', required: false },
  { key: 'quantity', label: 'Quantity', required: false },
  { key: 'deliveryNotes', label: 'Delivery Notes', required: false },
  { key: 'courierName', label: 'Courier Name', required: false },
] as const;

export type InternalImportFieldKey = (typeof INTERNAL_IMPORT_FIELDS)[number]['key'];
