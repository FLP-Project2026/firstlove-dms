import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  AuditLog,
  Courier,
  CourierLinkManifest,
  CourierStopSnapshot,
  CourierStopStatus,
  DMS_FIELD_LIMITS,
  Delivery,
  DeliveryItem,
  DeliveryProof,
  DeliveryRun,
  DeliveryStatus,
  ImportBatch,
  ImportMapping,
  Outlet,
  RunStatus,
  UserProfile,
  UserRole,
} from '../types/dms';
import { generateSafeId, generateSecureToken, normalizeCode } from '../utils/token';
import { OperationType, db, handleFirestoreError, storage } from './firebase';

function clip(value: string | undefined | null, max: number): string {
  if (!value) return '';
  return String(value).trim().slice(0, max);
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export interface ActorContext {
  userId: string;
  userName: string;
  userRole: string;
}

function stringifySnippet(value: unknown): string {
  try {
    return JSON.stringify(value).slice(0, DMS_FIELD_LIMITS.auditValueMax);
  } catch {
    return String(value).slice(0, DMS_FIELD_LIMITS.auditValueMax);
  }
}

export function buildAuditPayload(
  actor: ActorContext,
  action: string,
  opts?: {
    deliveryId?: string;
    deliveryNumber?: string;
    accessToken?: string;
    summary?: string;
    previousValue?: unknown;
    newValue?: unknown;
  },
) {
  return stripUndefined({
    action: clip(action, 80),
    userId: clip(actor.userId, 128),
    userName: clip(actor.userName, DMS_FIELD_LIMITS.nameMax) || undefined,
    userRole: clip(actor.userRole, 40),
    deliveryId: opts?.deliveryId ? clip(opts.deliveryId, 128) : undefined,
    deliveryNumber: opts?.deliveryNumber ? clip(opts.deliveryNumber, DMS_FIELD_LIMITS.deliveryNumberMax) : undefined,
    accessToken: opts?.accessToken ? clip(opts.accessToken, 64) : undefined,
    summary: opts?.summary ? clip(opts.summary, DMS_FIELD_LIMITS.summaryMax) : undefined,
    previousValue: opts?.previousValue !== undefined ? stringifySnippet(opts.previousValue) : undefined,
    newValue: opts?.newValue !== undefined ? stringifySnippet(opts.newValue) : undefined,
    timestamp: serverTimestamp(),
  });
}

// --- User Profile ---
export async function ensureAdminUserProfile(
  uid: string,
  email: string,
  displayName: string,
): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
    }
    const payload = {
      email: clip(email, DMS_FIELD_LIMITS.emailMax),
      displayName: clip(displayName || email.split('@')[0], DMS_FIELD_LIMITS.nameMax),
      role: UserRole.ADMIN,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid), payload);
    const created = await getDoc(doc(db, 'users', uid));
    return created.exists()
      ? { id: created.id, ...(created.data() as Omit<UserProfile, 'id'>) }
      : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<UserProfile, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  id: string | null,
  data: { email: string; displayName: string; role: UserRole; active: boolean },
  actor: ActorContext,
): Promise<string> {
  const userId = id || generateSafeId('usr');
  const path = `users/${userId}`;
  try {
    const batch = writeBatch(db);
    if (id) {
      batch.update(doc(db, 'users', userId), {
        email: clip(data.email, DMS_FIELD_LIMITS.emailMax),
        displayName: clip(data.displayName, DMS_FIELD_LIMITS.nameMax),
        role: data.role,
        active: data.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'users', userId), {
        email: clip(data.email, DMS_FIELD_LIMITS.emailMax),
        displayName: clip(data.displayName, DMS_FIELD_LIMITS.nameMax),
        role: data.role,
        active: data.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const logId = generateSafeId('aud');
    batch.set(
      doc(db, 'audit_logs', logId),
      buildAuditPayload(actor, id ? 'USER_UPDATED' : 'USER_CREATED', {
        summary: `${id ? 'Updated' : 'Created'} user ${data.displayName} (${data.role})`,
        newValue: { email: data.email, role: data.role, active: data.active },
      }),
    );
    await batch.commit();
    return userId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Outlets ---
export async function saveOutlet(
  id: string | null,
  data: { code: string; name: string; address?: string; phone?: string; active: boolean },
  actor: ActorContext,
): Promise<string> {
  const outletId = id || generateSafeId('out');
  const path = `outlets/${outletId}`;
  try {
    const batch = writeBatch(db);
    const cleanCode = normalizeCode(data.code, 'OUT');
    if (id) {
      batch.update(
        doc(db, 'outlets', outletId),
        stripUndefined({
          code: cleanCode,
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          address: clip(data.address, 300),
          phone: clip(data.phone, 40),
          active: data.active,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      batch.set(
        doc(db, 'outlets', outletId),
        stripUndefined({
          code: cleanCode,
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          address: clip(data.address, 300),
          phone: clip(data.phone, 40),
          active: data.active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, id ? 'OUTLET_UPDATED' : 'OUTLET_CREATED', {
        summary: `${id ? 'Updated' : 'Created'} outlet ${data.name} (${cleanCode})`,
      }),
    );
    await batch.commit();
    return outletId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Couriers ---
export async function saveCourier(
  id: string | null,
  data: { courierCode: string; name: string; phone: string; active: boolean; notes?: string },
  actor: ActorContext,
): Promise<string> {
  const courierId = id || generateSafeId('cr');
  const path = `couriers/${courierId}`;
  try {
    const batch = writeBatch(db);
    const cleanCode = normalizeCode(data.courierCode, 'CR');
    if (id) {
      batch.update(
        doc(db, 'couriers', courierId),
        stripUndefined({
          courierCode: cleanCode,
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          phone: clip(data.phone, 40),
          active: data.active,
          notes: clip(data.notes, 400),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      batch.set(
        doc(db, 'couriers', courierId),
        stripUndefined({
          courierCode: cleanCode,
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          phone: clip(data.phone, 40),
          active: data.active,
          notes: clip(data.notes, 400),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, id ? 'COURIER_UPDATED' : 'COURIER_CREATED', {
        summary: `${id ? 'Updated' : 'Created'} courier ${data.name} (${data.active ? 'Active' : 'Inactive'})`,
      }),
    );
    await batch.commit();
    return courierId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Deliveries ---
export async function createDelivery(
  data: {
    deliveryNumber: string;
    deliveryDate: Date;
    outletId: string;
    outletName?: string;
    recipient: string;
    phone?: string;
    address: string;
    itemDescription?: string;
    quantity: number;
    items?: DeliveryItem[];
    notes?: string;
    importBatchId?: string;
    rawSourceData?: Record<string, string | number | boolean | null>;
  },
  actor: ActorContext,
): Promise<string> {
  const deliveryId = generateSafeId('dlv');
  const path = `deliveries/${deliveryId}`;
  try {
    const batch = writeBatch(db);
    const qty = Number.isFinite(data.quantity) && data.quantity >= 0 ? data.quantity : 1;
    const payload = stripUndefined({
      deliveryNumber: clip(data.deliveryNumber, DMS_FIELD_LIMITS.deliveryNumberMax),
      deliveryDate: Timestamp.fromDate(data.deliveryDate),
      outletId: clip(data.outletId, 128),
      outletName: clip(data.outletName, DMS_FIELD_LIMITS.nameMax),
      recipient: clip(data.recipient, DMS_FIELD_LIMITS.recipientMax),
      phone: clip(data.phone, DMS_FIELD_LIMITS.phoneMax),
      address: clip(data.address, DMS_FIELD_LIMITS.addressMax),
      itemDescription: clip(data.itemDescription, DMS_FIELD_LIMITS.itemDescriptionMax),
      quantity: qty,
      items: data.items && data.items.length > 0 ? data.items.slice(0, 50) : undefined,
      notes: clip(data.notes, DMS_FIELD_LIMITS.notesMax),
      status: DeliveryStatus.PENDING,
      importBatchId: data.importBatchId ? clip(data.importBatchId, 128) : undefined,
      rawSourceData: data.rawSourceData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'deliveries', deliveryId), payload);
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, 'DELIVERY_CREATED', {
        deliveryId,
        deliveryNumber: data.deliveryNumber,
        summary: `Created delivery ${data.deliveryNumber} for ${data.recipient}`,
        newValue: { status: DeliveryStatus.PENDING, recipient: data.recipient },
      }),
    );
    await batch.commit();
    return deliveryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDeliveryDetails(
  delivery: Delivery,
  changes: {
    deliveryDate?: Date;
    outletId?: string;
    outletName?: string;
    recipient?: string;
    phone?: string;
    address?: string;
    itemDescription?: string;
    quantity?: number;
    notes?: string;
  },
  actor: ActorContext,
): Promise<void> {
  const path = `deliveries/${delivery.id}`;
  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (changes.deliveryDate) updatePayload.deliveryDate = Timestamp.fromDate(changes.deliveryDate);
    if (changes.outletId !== undefined) updatePayload.outletId = clip(changes.outletId, 128);
    if (changes.outletName !== undefined) updatePayload.outletName = clip(changes.outletName, DMS_FIELD_LIMITS.nameMax);
    if (changes.recipient !== undefined) updatePayload.recipient = clip(changes.recipient, DMS_FIELD_LIMITS.recipientMax);
    if (changes.phone !== undefined) updatePayload.phone = clip(changes.phone, DMS_FIELD_LIMITS.phoneMax);
    if (changes.address !== undefined) updatePayload.address = clip(changes.address, DMS_FIELD_LIMITS.addressMax);
    if (changes.itemDescription !== undefined) updatePayload.itemDescription = clip(changes.itemDescription, DMS_FIELD_LIMITS.itemDescriptionMax);
    if (changes.quantity !== undefined && Number.isFinite(changes.quantity) && changes.quantity >= 0) {
      updatePayload.quantity = changes.quantity;
    }
    if (changes.notes !== undefined) updatePayload.notes = clip(changes.notes, DMS_FIELD_LIMITS.notesMax);

    batch.update(doc(db, 'deliveries', delivery.id), updatePayload);
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, 'DELIVERY_EDITED', {
        deliveryId: delivery.id,
        deliveryNumber: delivery.deliveryNumber,
        summary: `Updated delivery details for ${delivery.deliveryNumber}`,
        previousValue: { recipient: delivery.recipient, address: delivery.address, phone: delivery.phone },
        newValue: {
          recipient: changes.recipient ?? delivery.recipient,
          address: changes.address ?? delivery.address,
          phone: changes.phone ?? delivery.phone,
        },
      }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateDeliveryStatus(
  delivery: Delivery,
  nextStatus: DeliveryStatus,
  reason: string,
  actor: ActorContext,
): Promise<void> {
  const path = `deliveries/${delivery.id}`;
  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === DeliveryStatus.RETURNED && reason) {
      updatePayload.failureNote = clip(reason, DMS_FIELD_LIMITS.failureNoteMax);
    }
    if (nextStatus === DeliveryStatus.FAILED && reason) {
      updatePayload.failureReason = clip(reason, DMS_FIELD_LIMITS.failureReasonMax);
    }
    batch.update(doc(db, 'deliveries', delivery.id), updatePayload);

    const action =
      nextStatus === DeliveryStatus.RETURNED
        ? 'DELIVERY_RETURNED'
        : delivery.status === DeliveryStatus.DELIVERED
          ? 'ADMIN_CORRECTION'
          : 'STATUS_CHANGED';

    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, action, {
        deliveryId: delivery.id,
        deliveryNumber: delivery.deliveryNumber,
        summary: `Status changed ${delivery.status} → ${nextStatus}${reason ? `: ${reason}` : ''}`,
        previousValue: { status: delivery.status },
        newValue: { status: nextStatus, reason },
      }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Delivery Runs & Secure Courier Links ---
export async function createDeliveryRun(
  courier: Courier,
  selectedDeliveries: Delivery[],
  notes: string,
  existingRunCount: number,
  actor: ActorContext,
): Promise<{ runId: string; runNumber: string; accessToken: string }> {
  if (!courier.active) {
    throw new Error('Inactive couriers cannot receive new delivery assignments.');
  }
  if (selectedDeliveries.length === 0) {
    throw new Error('Select at least one delivery to create a delivery run.');
  }

  const runId = generateSafeId('run');
  const year = new Date().getFullYear();
  const seq = String(existingRunCount + 1).padStart(3, '0');
  const runNumber = `RUN-${year}-${seq}`;
  const accessToken = generateSecureToken();
  const deliveryIds = selectedDeliveries.map((d) => d.id);

  const stops: CourierStopSnapshot[] = selectedDeliveries.map((d) => ({
    deliveryId: d.id,
    deliveryNumber: clip(d.deliveryNumber, DMS_FIELD_LIMITS.deliveryNumberMax),
    recipient: clip(d.recipient, DMS_FIELD_LIMITS.recipientMax),
    phone: clip(d.phone, DMS_FIELD_LIMITS.phoneMax),
    address: clip(d.address, DMS_FIELD_LIMITS.addressMax),
    itemDescription: clip(
      d.itemDescription || (d.items?.map((i) => `${i.description} (${i.quantity})`).join(', ') ?? ''),
      DMS_FIELD_LIMITS.itemDescriptionMax,
    ),
    quantity: d.quantity,
    notes: clip(d.notes, DMS_FIELD_LIMITS.notesMax),
  }));

  const itemsStatus: Record<string, CourierStopStatus> = {};
  for (const d of selectedDeliveries) {
    itemsStatus[d.id] = { status: DeliveryStatus.ASSIGNED };
  }

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'delivery_runs', runId),
      stripUndefined({
        runNumber,
        courierId: courier.id,
        courierName: clip(courier.name, DMS_FIELD_LIMITS.nameMax),
        courierPhone: clip(courier.phone, 40),
        deliveryIds,
        accessToken,
        active: true,
        status: RunStatus.ASSIGNED,
        createdBy: actor.userId,
        createdByName: clip(actor.userName, DMS_FIELD_LIMITS.nameMax),
        notes: clip(notes, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    batch.set(doc(db, 'courier_links', accessToken), {
      runId,
      runNumber,
      courierId: courier.id,
      courierName: clip(courier.name, DMS_FIELD_LIMITS.nameMax),
      active: true,
      runStatus: RunStatus.ASSIGNED,
      deliveryIds,
      stops,
      itemsStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const d of selectedDeliveries) {
      batch.update(doc(db, 'deliveries', d.id), {
        courierId: courier.id,
        courierName: clip(courier.name, DMS_FIELD_LIMITS.nameMax),
        runId,
        runNumber,
        runAccessToken: accessToken,
        status: DeliveryStatus.ASSIGNED,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'audit_logs', generateSafeId('aud')),
        buildAuditPayload(actor, d.courierId ? 'COURIER_REASSIGNED' : 'COURIER_ASSIGNED', {
          deliveryId: d.id,
          deliveryNumber: d.deliveryNumber,
          summary: `Assigned ${d.deliveryNumber} to ${courier.name} in ${runNumber}`,
          previousValue: d.courierName ? { courier: d.courierName, runNumber: d.runNumber } : undefined,
          newValue: { courier: courier.name, runNumber },
        }),
      );
    }

    await batch.commit();
    return { runId, runNumber, accessToken };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `delivery_runs/${runId}`);
  }
}

export async function reassignSingleDelivery(
  delivery: Delivery,
  newCourier: Courier,
  actor: ActorContext,
): Promise<{ runId: string; runNumber: string; accessToken: string }> {
  if (!newCourier.active) {
    throw new Error('Cannot reassign delivery to an inactive courier.');
  }
  const runSnap = await getDocs(query(collection(db, 'delivery_runs'), limit(200)));
  return createDeliveryRun(
    newCourier,
    [delivery],
    `Reassigned from ${delivery.courierName || 'unassigned'} (${delivery.runNumber || 'no run'})`,
    runSnap.size,
    actor,
  );
}

export async function toggleRunLinkActive(run: DeliveryRun, active: boolean, actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'delivery_runs', run.id), {
      active,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'courier_links', run.accessToken), {
      active,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(actor, active ? 'RUN_LINK_ENABLED' : 'RUN_LINK_REVOKED', {
        summary: `${active ? 'Re-enabled' : 'Revoked'} courier link for ${run.runNumber} (${run.courierName})`,
      }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `delivery_runs/${run.id}`);
  }
}

// --- Courier Mobile Web Operations (Token-Gated, No Account Required) ---
export async function fetchCourierLinkManifest(accessToken: string): Promise<CourierLinkManifest | null> {
  const path = `courier_links/${accessToken}`;
  try {
    const snap = await getDoc(doc(db, 'courier_links', accessToken));
    if (!snap.exists()) return null;
    return snap.data() as CourierLinkManifest;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function courierStartDeliveryRun(
  accessToken: string,
  manifest: CourierLinkManifest,
): Promise<void> {
  const path = `courier_links/${accessToken}`;
  try {
    const batch = writeBatch(db);
    const updatedItemsStatus: Record<string, CourierStopStatus> = { ...manifest.itemsStatus };
    let startedCount = 0;

    for (const dId of manifest.deliveryIds) {
      const current = manifest.itemsStatus[dId]?.status ?? DeliveryStatus.ASSIGNED;
      if (current === DeliveryStatus.ASSIGNED) {
        startedCount += 1;
        updatedItemsStatus[dId] = {
          ...manifest.itemsStatus[dId],
          status: DeliveryStatus.IN_TRANSIT,
        };
        batch.update(doc(db, 'deliveries', dId), {
          status: DeliveryStatus.IN_TRANSIT,
          startedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastActionToken: accessToken,
        });
      }
    }

    batch.update(doc(db, 'courier_links', accessToken), {
      runStatus: RunStatus.IN_TRANSIT,
      startedAt: serverTimestamp(),
      itemsStatus: updatedItemsStatus,
      updatedAt: serverTimestamp(),
    });

    if (startedCount > 0) {
      batch.set(
        doc(db, 'audit_logs', generateSafeId('aud')),
        stripUndefined({
          action: 'DELIVERY_STARTED',
          userId: manifest.courierId,
          userName: clip(manifest.courierName, DMS_FIELD_LIMITS.nameMax),
          userRole: 'courier',
          accessToken,
          summary: `${manifest.courierName} started ${manifest.runNumber} (${startedCount} deliveries in transit)`,
          timestamp: serverTimestamp(),
        }),
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function uploadProofPhoto(
  deliveryId: string,
  blob: Blob,
  onProgress?: (percent: number) => void,
): Promise<{ photoPath: string; photoUrl: string }> {
  const fileName = `${generateSafeId('pod')}.jpg`;
  const photoPath = `delivery_proofs/${deliveryId}/${fileName}`;
  const storageRef = ref(storage, photoPath);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, {
      contentType: 'image/jpeg',
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (err) => {
        reject(err);
      },
      async () => {
        try {
          const photoUrl = await getDownloadURL(task.snapshot.ref);
          resolve({ photoPath, photoUrl });
        } catch (err) {
          reject(err);
        }
      },
    );
  });
}

export async function courierSubmitProofOfDelivery(params: {
  accessToken: string;
  manifest: CourierLinkManifest;
  stop: CourierStopSnapshot;
  receivedBy: string;
  photoPath: string;
  photoUrl: string;
}): Promise<string> {
  const { accessToken, manifest, stop, receivedBy, photoPath, photoUrl } = params;
  const proofId = generateSafeId('prf');
  const trimmedRecipient = clip(receivedBy, DMS_FIELD_LIMITS.nameMax);
  if (!trimmedRecipient) {
    throw new Error('Recipient name is required.');
  }

  try {
    const batch = writeBatch(db);

    // 1. Atomic immutable Proof of Delivery document
    batch.set(
      doc(db, 'delivery_proofs', proofId),
      stripUndefined({
        deliveryId: stop.deliveryId,
        deliveryNumber: clip(stop.deliveryNumber, DMS_FIELD_LIMITS.deliveryNumberMax),
        runId: manifest.runId,
        courierId: manifest.courierId,
        courierName: clip(manifest.courierName, DMS_FIELD_LIMITS.nameMax),
        recipientCompany: clip(stop.recipient, DMS_FIELD_LIMITS.recipientMax),
        receivedBy: trimmedRecipient,
        photoPath: clip(photoPath, 300),
        photoUrl: clip(photoUrl, 1000),
        accessToken,
        deliveredAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      }),
    );

    // 2. Atomic Delivery transition to DELIVERED
    batch.update(doc(db, 'deliveries', stop.deliveryId), {
      status: DeliveryStatus.DELIVERED,
      receivedBy: trimmedRecipient,
      lastProofId: proofId,
      deliveredAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastActionToken: accessToken,
    });

    // 3. Update token manifest status snapshot
    const nextItemsStatus: Record<string, CourierStopStatus> = {
      ...manifest.itemsStatus,
      [stop.deliveryId]: {
        status: DeliveryStatus.DELIVERED,
        receivedBy: trimmedRecipient,
        deliveredAtMs: Date.now(),
        photoUrl,
      },
    };
    const allDone = manifest.deliveryIds.every((id) => {
      const st = nextItemsStatus[id]?.status;
      return st === DeliveryStatus.DELIVERED || st === DeliveryStatus.FAILED || st === DeliveryStatus.RETURNED;
    });
    batch.update(doc(db, 'courier_links', accessToken), {
      itemsStatus: nextItemsStatus,
      runStatus: allDone ? RunStatus.COMPLETED : RunStatus.IN_TRANSIT,
      updatedAt: serverTimestamp(),
    });

    // 4. Append-only Audit entry
    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      stripUndefined({
        action: 'PROOF_SUBMITTED',
        userId: manifest.courierId,
        userName: clip(manifest.courierName, DMS_FIELD_LIMITS.nameMax),
        userRole: 'courier',
        deliveryId: stop.deliveryId,
        deliveryNumber: stop.deliveryNumber,
        accessToken,
        summary: `Delivered ${stop.deliveryNumber} received by ${trimmedRecipient}`,
        newValue: stringifySnippet({ status: 'delivered', receivedBy: trimmedRecipient, proofId }),
        timestamp: serverTimestamp(),
      }),
    );

    await batch.commit();
    return proofId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `delivery_proofs/${proofId}`);
  }
}

export async function courierReportFailedDelivery(params: {
  accessToken: string;
  manifest: CourierLinkManifest;
  stop: CourierStopSnapshot;
  reason: string;
  note: string;
}): Promise<void> {
  const { accessToken, manifest, stop, reason, note } = params;
  const cleanReason = clip(reason, DMS_FIELD_LIMITS.failureReasonMax);
  if (!cleanReason) {
    throw new Error('Please choose a failure reason.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'deliveries', stop.deliveryId), {
      status: DeliveryStatus.FAILED,
      failureReason: cleanReason,
      failureNote: clip(note, DMS_FIELD_LIMITS.failureNoteMax),
      failedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastActionToken: accessToken,
    });

    const nextItemsStatus: Record<string, CourierStopStatus> = {
      ...manifest.itemsStatus,
      [stop.deliveryId]: {
        status: DeliveryStatus.FAILED,
        failureReason: cleanReason,
        failureNote: clip(note, DMS_FIELD_LIMITS.failureNoteMax),
        failedAtMs: Date.now(),
      },
    };
    const allDone = manifest.deliveryIds.every((id) => {
      const st = nextItemsStatus[id]?.status;
      return st === DeliveryStatus.DELIVERED || st === DeliveryStatus.FAILED || st === DeliveryStatus.RETURNED;
    });
    batch.update(doc(db, 'courier_links', accessToken), {
      itemsStatus: nextItemsStatus,
      runStatus: allDone ? RunStatus.COMPLETED : RunStatus.IN_TRANSIT,
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      stripUndefined({
        action: 'DELIVERY_FAILED',
        userId: manifest.courierId,
        userName: clip(manifest.courierName, DMS_FIELD_LIMITS.nameMax),
        userRole: 'courier',
        deliveryId: stop.deliveryId,
        deliveryNumber: stop.deliveryNumber,
        accessToken,
        summary: `Failed delivery ${stop.deliveryNumber}: ${cleanReason}`,
        newValue: stringifySnippet({ status: 'failed', reason: cleanReason, note: clip(note, 200) }),
        timestamp: serverTimestamp(),
      }),
    );

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveries/${stop.deliveryId}`);
  }
}

// --- Excel Import Mappings & Batches ---
export async function saveImportMapping(
  id: string | null,
  data: {
    name: string;
    sheetName?: string;
    headerRow: number;
    columnMap: Record<string, number | string>;
    dateFormatHint?: string;
  },
  actor: ActorContext,
): Promise<string> {
  const mappingId = id || generateSafeId('map');
  try {
    if (id) {
      await updateDoc(
        doc(db, 'import_mappings', mappingId),
        stripUndefined({
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          sheetName: clip(data.sheetName, 120),
          headerRow: data.headerRow,
          columnMap: data.columnMap,
          dateFormatHint: clip(data.dateFormatHint, 40),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      await setDoc(
        doc(db, 'import_mappings', mappingId),
        stripUndefined({
          name: clip(data.name, DMS_FIELD_LIMITS.nameMax),
          sheetName: clip(data.sheetName, 120),
          headerRow: data.headerRow,
          columnMap: data.columnMap,
          dateFormatHint: clip(data.dateFormatHint, 40),
          createdBy: actor.userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
    return mappingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `import_mappings/${mappingId}`);
  }
}

export async function deleteImportMapping(mappingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'import_mappings', mappingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `import_mappings/${mappingId}`);
  }
}

export async function commitImportBatch(params: {
  filename: string;
  sheetName: string;
  headerRow: number;
  mappingId?: string;
  totalRows: number;
  failedCount: number;
  duplicateCount: number;
  validRows: Array<{
    deliveryNumber: string;
    deliveryDate: Date;
    outletId: string;
    outletName: string;
    recipient: string;
    phone: string;
    address: string;
    itemDescription: string;
    quantity: number;
    notes: string;
    rawSourceData: Record<string, string | number | boolean | null>;
  }>;
  actor: ActorContext;
}): Promise<{ batchId: string; batchCode: string; importedCount: number }> {
  const batchId = generateSafeId('imp');
  const existingBatches = await getDocs(query(collection(db, 'import_batches'), limit(200)));
  const batchCode = `IMP-${new Date().getFullYear()}-${String(existingBatches.size + 1).padStart(3, '0')}`;

  try {
    // Write in chunks of 400 to respect Firestore 500-op batch limit
    const CHUNK = 400;
    for (let i = 0; i < params.validRows.length; i += CHUNK) {
      const slice = params.validRows.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      for (const row of slice) {
        const deliveryId = generateSafeId('dlv');
        batch.set(
          doc(db, 'deliveries', deliveryId),
          stripUndefined({
            deliveryNumber: clip(row.deliveryNumber, DMS_FIELD_LIMITS.deliveryNumberMax),
            deliveryDate: Timestamp.fromDate(row.deliveryDate),
            outletId: clip(row.outletId || 'OUT-HO', 128),
            outletName: clip(row.outletName || 'Head Office', DMS_FIELD_LIMITS.nameMax),
            recipient: clip(row.recipient, DMS_FIELD_LIMITS.recipientMax),
            phone: clip(row.phone, DMS_FIELD_LIMITS.phoneMax),
            address: clip(row.address, DMS_FIELD_LIMITS.addressMax),
            itemDescription: clip(row.itemDescription, DMS_FIELD_LIMITS.itemDescriptionMax),
            quantity: Number.isFinite(row.quantity) && row.quantity >= 0 ? row.quantity : 1,
            notes: clip(row.notes, DMS_FIELD_LIMITS.notesMax),
            status: DeliveryStatus.PENDING,
            importBatchId: batchId,
            rawSourceData: row.rawSourceData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      }
      await batch.commit();
    }

    const metaBatch = writeBatch(db);
    const status: ImportBatch['status'] =
      params.validRows.length === 0
        ? 'failed'
        : params.failedCount > 0 || params.duplicateCount > 0
          ? 'partial'
          : 'completed';

    metaBatch.set(
      doc(db, 'import_batches', batchId),
      stripUndefined({
        batchCode,
        filename: clip(params.filename, 200),
        sheetName: clip(params.sheetName, 120),
        headerRow: params.headerRow,
        uploadedBy: params.actor.userId,
        uploadedByName: clip(params.actor.userName, DMS_FIELD_LIMITS.nameMax),
        totalRows: params.totalRows,
        successCount: params.validRows.length,
        failedCount: params.failedCount,
        duplicateCount: params.duplicateCount,
        status,
        mappingId: params.mappingId,
        createdAt: serverTimestamp(),
      }),
    );

    metaBatch.set(
      doc(db, 'audit_logs', generateSafeId('aud')),
      buildAuditPayload(params.actor, 'EXCEL_IMPORTED', {
        summary: `Imported ${params.validRows.length}/${params.totalRows} deliveries from ${params.filename} (${batchCode})`,
        newValue: {
          batchCode,
          filename: params.filename,
          imported: params.validRows.length,
          failed: params.failedCount,
          duplicates: params.duplicateCount,
        },
      }),
    );
    await metaBatch.commit();

    return { batchId, batchCode, importedCount: params.validRows.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `import_batches/${batchId}`);
  }
}

export async function fetchExistingDeliveryNumbers(): Promise<Set<string>> {
  try {
    const snap = await getDocs(query(collection(db, 'deliveries'), limit(1000)));
    const set = new Set<string>();
    snap.forEach((docSnap) => {
      const num = docSnap.data().deliveryNumber;
      if (typeof num === 'string') set.add(num.trim().toLowerCase());
    });
    return set;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'deliveries');
  }
}

export async function fetchAuditLogs(max = 150): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(max)),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}

export async function fetchDeliveriesByCourier(courierId: string): Promise<Delivery[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'deliveries'), where('courierId', '==', courierId), limit(200)),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Delivery, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'deliveries');
  }
}

export async function seedInitialMasterOutlets(actor: ActorContext): Promise<number> {
  const existing = await getDocs(query(collection(db, 'outlets'), limit(5)));
  if (!existing.empty) return 0;

  const outlets = [
    { code: 'OUT-HO', name: 'Central Kitchen & Head Office', address: 'Jakarta Barat', phone: '021-5550101' },
    { code: 'OUT-PIK', name: 'First Love PIK', address: 'Pantai Indah Kapuk, Jakarta Utara', phone: '021-5550102' },
    { code: 'OUT-SNY', name: 'First Love Senayan', address: 'Senayan City, Jakarta Pusat', phone: '021-5550103' },
  ];

  const batch = writeBatch(db);
  for (const o of outlets) {
    const id = o.code.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    batch.set(doc(db, 'outlets', id), {
      code: o.code,
      name: o.name,
      address: o.address,
      phone: o.phone,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(
    doc(db, 'audit_logs', generateSafeId('aud')),
    buildAuditPayload(actor, 'MASTER_OUTLETS_INITIALIZED', {
      summary: 'Initialized 3 master outlet records',
    }),
  );
  await batch.commit();
  return outlets.length;
}
