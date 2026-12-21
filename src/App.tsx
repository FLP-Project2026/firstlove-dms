/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { CourierPortalPage } from './components/courier/CourierPortalPage';
import { AppShell } from './components/layout/AppShell';
import { AuditLogsPage } from './components/pages/AuditLogsPage';
import { CouriersPage } from './components/pages/CouriersPage';
import { DashboardPage } from './components/pages/DashboardPage';
import { DeliveriesPage } from './components/pages/DeliveriesPage';
import { DeliveryAssignmentPage } from './components/pages/DeliveryAssignmentPage';
import { ExcelImportPage } from './components/pages/ExcelImportPage';
import { LoginPage } from './components/pages/LoginPage';
import { ProofOfDeliveryPage } from './components/pages/ProofOfDeliveryPage';
import { ReportsPage } from './components/pages/ReportsPage';
import { SettingsPage } from './components/pages/SettingsPage';
import { UsersPage } from './components/pages/UsersPage';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import {
  ActorContext,
  ensureAdminUserProfile,
  getUserProfile,
} from './services/dmsService';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from './services/firebase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  COORDINATOR_EMAIL,
  COORDINATOR_USERNAME,
  Courier,
  Delivery,
  DeliveryProof,
  DeliveryRun,
  ImportBatch,
  ImportMapping,
  ModuleKey,
  Outlet,
  UserProfile,
  UserRole,
} from './types/dms';
import { extractCourierTokenFromLocation } from './utils/token';

function FLDMSApp() {
  // Check immediately if opened as a courier secret link (/courier/run/:token)
  const [courierToken, setCourierToken] = useState<string | null>(() =>
    extractCourierTokenFromLocation(),
  );
  const [isCourierPreviewFromAdmin, setIsCourierPreviewFromAdmin] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const preserveErrorOnSignOutRef = useRef(false);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [selectedDelivery, setSelectedDelivery] = useState<Delivery | null>(null);
  const [assignPreselect, setAssignPreselect] = useState<string[]>([]);

  // Live Firestore collections (only subscribed once authenticated & authorized)
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [runs, setRuns] = useState<DeliveryRun[]>([]);
  const [proofs, setProofs] = useState<DeliveryProof[]>([]);
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [mappings, setMappings] = useState<ImportMapping[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    const onPop = () => {
      setCourierToken(extractCourierTokenFromLocation());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        if (!preserveErrorOnSignOutRef.current) {
          setAuthError(null);
          setAuthErrorCode(null);
        }
        preserveErrorOnSignOutRef.current = false;
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setAuthErrorCode(null);

      try {
        const providerId = user.providerData?.[0]?.providerId;
        const emailLower = (user.email || '').toLowerCase();
        const isPasswordCoordinator =
          providerId === 'password' && emailLower === COORDINATOR_EMAIL.toLowerCase();
        const isGoogleBootstrap =
          user.emailVerified && emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        if (!user.emailVerified && !isPasswordCoordinator) {
          preserveErrorOnSignOutRef.current = true;
          setAuthError(`Your account (${user.email || 'unknown'}) does not have a verified email address.`);
          await signOut(auth);
          setAuthReady(true);
          return;
        }

        if (isGoogleBootstrap || isPasswordCoordinator) {
          const profile = await ensureAdminUserProfile(
            user.uid,
            user.email || (isPasswordCoordinator ? COORDINATOR_EMAIL : BOOTSTRAPPED_ADMIN_EMAIL),
            isPasswordCoordinator
              ? COORDINATOR_USERNAME
              : user.displayName || 'Head Office Admin',
          );
          setUserProfile(profile);
        } else {
          const profile = await getUserProfile(user.uid);
          if (!profile || !profile.active) {
            preserveErrorOnSignOutRef.current = true;
            setAuthError(
              `Signed in as ${user.email} (UID: ${user.uid}), but this account is not yet authorized in User Management. Sign in with ${BOOTSTRAPPED_ADMIN_EMAIL} or ask Head Office Admin to add this UID.`,
            );
            setUserProfile(null);
            await signOut(auth);
          } else {
            setUserProfile(profile);
          }
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Unable to verify user permissions.';
        let readable = raw;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.error === 'string') {
            readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType} ${parsed.path})` : ''}`;
          }
        } catch {
          // Keep plain message
        }
        preserveErrorOnSignOutRef.current = true;
        setAuthError(
          `Could not complete sign-in for ${user.email || 'your account'}: ${readable}`,
        );
        setUserProfile(null);
        await signOut(auth);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const isAuthorizedStaff = Boolean(authReady && firebaseUser && userProfile?.active);
  const currentRole: UserRole = userProfile?.role ?? UserRole.VIEWER;

  // Real-time Firestore listeners (strictly gated on authReady + authorized staff)
  useEffect(() => {
    if (!isAuthorizedStaff) {
      setDeliveries([]);
      setCouriers([]);
      setOutlets([]);
      setRuns([]);
      setProofs([]);
      setBatches([]);
      setMappings([]);
      setStaffUsers([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'outlets'), orderBy('name', 'asc'), limit(100)),
        (snap) => setOutlets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Outlet, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'outlets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couriers'), orderBy('name', 'asc'), limit(200)),
        (snap) => setCouriers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Courier, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'couriers'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deliveries'), orderBy('updatedAt', 'desc'), limit(500)),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Delivery, 'id'>) }));
          setDeliveries(list);
          setSelectedDelivery((curr) => (curr ? list.find((item) => item.id === curr.id) ?? curr : null));
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'deliveries'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'delivery_runs'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => setRuns(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRun, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'delivery_runs'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'delivery_proofs'), orderBy('deliveredAt', 'desc'), limit(200)),
        (snap) => setProofs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryProof, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'delivery_proofs'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'import_batches'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => setBatches(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ImportBatch, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'import_batches'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'import_mappings'), orderBy('updatedAt', 'desc'), limit(50)),
        (snap) => setMappings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ImportMapping, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'import_mappings'),
      ),
    );

    if (currentRole === UserRole.ADMIN) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), orderBy('displayName', 'asc'), limit(100)),
          (snap) => setStaffUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
        ),
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [isAuthorizedStaff, currentRole]);

  const actor: ActorContext = useMemo(
    () => ({
      userId: firebaseUser?.uid || 'unknown',
      userName: userProfile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'User',
      userRole: currentRole,
    }),
    [firebaseUser, userProfile, currentRole],
  );

  const formatAuthError = (err: unknown): { code: string | null; message: string } => {
    const maybeErr = err as { code?: string; message?: string };
    const code = maybeErr?.code || null;
    if (code === 'auth/unauthorized-domain') {
      return {
        code,
        message: `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it in Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    }
    if (code === 'auth/popup-blocked') {
      return {
        code,
        message: 'Google Sign-In popup was blocked by your browser. Please allow popups or open the app in a separate browser tab.',
      };
    }
    if (code === 'auth/popup-closed-by-user') {
      return {
        code,
        message: 'Sign-in window was closed before finishing. Please try again.',
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        code,
        message: 'Email/Password sign-in is not yet enabled in Firebase Console.',
      };
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/user-not-found' ||
      code === 'auth/wrong-password'
    ) {
      return {
        code,
        message: 'Invalid username or password. Make sure the Coordinator account has been added in Firebase Authentication.',
      };
    }
    return {
      code,
      message: maybeErr?.message || 'Sign-in failed. Please try again.',
    };
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    preserveErrorOnSignOutRef.current = false;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const formatted = formatAuthError(err);
      setAuthErrorCode(formatted.code);
      setAuthError(formatted.message);
    } finally {
      setSigningIn(false);
    }
  };

  const handlePasswordSignIn = async (usernameOrEmail: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    setAuthErrorCode(null);
    preserveErrorOnSignOutRef.current = false;
    try {
      const normalized = usernameOrEmail.trim().toLowerCase();
      const targetEmail =
        normalized === COORDINATOR_USERNAME.toLowerCase()
          ? COORDINATOR_EMAIL
          : usernameOrEmail.trim();
      await signInWithEmailAndPassword(auth, targetEmail, password);
    } catch (err) {
      const formatted = formatAuthError(err);
      setAuthErrorCode(formatted.code);
      setAuthError(formatted.message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    preserveErrorOnSignOutRef.current = false;
    setAuthError(null);
    setAuthErrorCode(null);
    await signOut(auth);
  };

  // Dedicated Courier Mobile Web Route (no login required)
  if (courierToken) {
    return (
      <CourierPortalPage
        accessToken={courierToken}
        onExitPreview={
          isCourierPreviewFromAdmin
            ? () => {
                setCourierToken(null);
                setIsCourierPreviewFromAdmin(false);
                window.history.pushState({}, '', '/');
              }
            : undefined
        }
      />
    );
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F7F4]">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#2F6F6D] border-t-transparent" />
          <p className="mt-3 text-sm text-[#535B57]">Loading First Love DMS...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile?.active) {
    return (
      <LoginPage
        onGoogleSignIn={handleGoogleSignIn}
        onPasswordSignIn={handlePasswordSignIn}
        errorMessage={authError}
        errorCode={authErrorCode}
        busy={signingIn}
      />
    );
  }

  const openCourierPreview = (token: string) => {
    setIsCourierPreviewFromAdmin(true);
    setCourierToken(token);
  };

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      userEmail={userProfile.email}
      userName={userProfile.displayName}
      userRole={currentRole}
      onSignOut={() => void handleSignOut()}
    >
      {activeModule === 'dashboard' && (
        <DashboardPage
          deliveries={deliveries}
          couriers={couriers}
          loading={dataLoading}
          onOpenDelivery={(d) => {
            setSelectedDelivery(d);
            setActiveModule('deliveries');
          }}
          onNavigate={setActiveModule}
        />
      )}

      {activeModule === 'deliveries' && (
        <DeliveriesPage
          deliveries={deliveries}
          couriers={couriers}
          outlets={outlets}
          proofs={proofs}
          loading={dataLoading}
          userRole={currentRole}
          actor={actor}
          selectedDelivery={selectedDelivery}
          onSelectDelivery={setSelectedDelivery}
          onGoToAssign={(ids) => {
            setAssignPreselect(ids);
            setActiveModule('assignment');
          }}
        />
      )}

      {activeModule === 'import' && (
        <ExcelImportPage
          outlets={outlets}
          batches={batches}
          mappings={mappings}
          userRole={currentRole}
          actor={actor}
        />
      )}

      {activeModule === 'couriers' && (
        <CouriersPage
          couriers={couriers}
          deliveries={deliveries}
          loading={dataLoading}
          userRole={currentRole}
          actor={actor}
        />
      )}

      {activeModule === 'assignment' && (
        <DeliveryAssignmentPage
          deliveries={deliveries}
          couriers={couriers}
          runs={runs}
          userRole={currentRole}
          actor={actor}
          initialSelectedIds={assignPreselect}
          onClearInitialSelected={() => setAssignPreselect([])}
          onOpenCourierPreview={openCourierPreview}
        />
      )}

      {activeModule === 'proofs' && (
        <ProofOfDeliveryPage proofs={proofs} loading={dataLoading} />
      )}

      {activeModule === 'reports' && (
        <ReportsPage deliveries={deliveries} couriers={couriers} outlets={outlets} />
      )}

      {activeModule === 'users' && currentRole === UserRole.ADMIN && (
        <UsersPage users={staffUsers} actor={actor} currentUid={firebaseUser.uid} />
      )}

      {activeModule === 'settings' && (
        <SettingsPage outlets={outlets} userRole={currentRole} actor={actor} />
      )}

      {activeModule === 'audit' && <AuditLogsPage />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FLDMSApp />
    </ErrorBoundary>
  );
}
