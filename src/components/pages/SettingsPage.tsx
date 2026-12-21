import { useState } from 'react';
import { Building2, Plus, X } from 'lucide-react';
import { ActorContext, saveOutlet, seedInitialMasterOutlets } from '../../services/dmsService';
import { FIREBASE_PROJECT_INFO } from '../../services/firebase';
import { Outlet, UserRole } from '../../types/dms';
import { formatDateTimeID } from '../../utils/dateFormat';

interface SettingsPageProps {
  outlets: Outlet[];
  userRole: UserRole;
  actor: ActorContext;
}

export function SettingsPage({ outlets, userRole, actor }: SettingsPageProps) {
  const isAdmin = userRole === UserRole.ADMIN;
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Outlet | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openCreate = () => {
    setEditing(null);
    setCode(`OUT-${String(outlets.length + 1).padStart(2, '0')}`);
    setName('');
    setAddress('');
    setPhone('');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (o: Outlet) => {
    setEditing(o);
    setCode(o.code);
    setName(o.name);
    setAddress(o.address || '');
    setPhone(o.phone || '');
    setActive(o.active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveOutlet(
        editing?.id || null,
        { code: code.trim(), name: name.trim(), address: address.trim(), phone: phone.trim(), active },
        actor,
      );
      setModalOpen(false);
      setFeedback({ type: 'success', text: `Saved outlet ${name.trim()}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save outlet.' });
    } finally {
      setBusy(false);
    }
  };

  const handleInitOutlets = async () => {
    setBusy(true);
    try {
      const count = await seedInitialMasterOutlets(actor);
      setFeedback({
        type: 'success',
        text: count > 0 ? `Added ${count} starter First Love outlets.` : 'Outlets already exist.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Could not initialize outlets.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
          Settings & Master Outlets
        </h2>
        <p className="mt-1 text-sm text-[#535B57]">
          Manage originating First Love Patisserie outlets and review regional formatting and database isolation.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-md border px-4 py-2.5 text-sm ${
            feedback.type === 'success'
              ? 'border-[#C5DEC9] bg-[#E8F3EC] text-[#215C3F]'
              : 'border-[#E6C5C5] bg-[#F9ECEC] text-[#8C2D2D]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Master Outlets */}
      <section className="rounded-lg border border-[#E6E3DC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4 w-4 text-[#2F6F6D]" />
            <div>
              <h3 className="text-sm font-semibold text-[#1F2421]">Master Outlets</h3>
              <p className="text-xs text-[#767E7A]">Origin points used for deliveries and Excel import mapping.</p>
            </div>
          </div>
          {isAdmin && (
            <div className="flex items-center gap-2">
              {outlets.length === 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInitOutlets()}
                  className="rounded-md border border-[#E6E3DC] bg-white px-3 py-1.5 text-xs font-medium text-[#1F2421] hover:bg-[#F3EFE7]"
                >
                  Initialize Default Outlets
                </button>
              )}
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#245957]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Outlet</span>
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
                <th className="px-5 py-2.5">Code</th>
                <th className="px-4 py-2.5">Outlet Name</th>
                <th className="px-4 py-2.5">Address</th>
                <th className="px-4 py-2.5">Phone</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEDE7]">
              {outlets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#767E7A]">
                    No outlets configured yet. Add an outlet or click Initialize Default Outlets above.
                  </td>
                </tr>
              ) : (
                outlets.map((o) => (
                  <tr key={o.id} className="hover:bg-[#FAF9F6]">
                    <td className="px-5 py-3 font-[family-name:var(--font-mono)] text-xs font-medium">{o.code}</td>
                    <td className="px-4 py-3 font-medium">{o.name}</td>
                    <td className="px-4 py-3 text-xs text-[#535B57]">{o.address || '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-xs text-[#535B57]">{o.phone || '—'}</td>
                    <td className="px-4 py-3 text-xs">
                      {o.active ? (
                        <span className="rounded bg-[#E8F3EC] px-2 py-0.5 font-medium text-[#215C3F]">Active</span>
                      ) : (
                        <span className="rounded bg-[#F2F1EE] px-2 py-0.5 font-medium text-[#5C625E]">Inactive</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {isAdmin && (
                        <button type="button" onClick={() => openEdit(o)} className="text-xs font-medium text-[#2F6F6D] hover:underline">
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Regional & Isolation Info */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-[#E6E3DC] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#1F2421]">Regional Preferences</h3>
          <dl className="mt-3 divide-y divide-[#EFEDE7] text-xs">
            <div className="flex justify-between py-2">
              <dt className="text-[#767E7A]">Date Format</dt>
              <dd className="font-[family-name:var(--font-mono)] font-medium text-[#1F2421]">DD/MM/YYYY</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-[#767E7A]">Timezone</dt>
              <dd className="font-medium text-[#1F2421]">Asia/Jakarta (WIB, UTC+7)</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-[#767E7A]">Current Time Preview</dt>
              <dd className="tabular-nums text-[#535B57]">{formatDateTimeID(new Date())}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-[#E6E3DC] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#1F2421]">Isolated DMS Configuration</h3>
          <dl className="mt-3 divide-y divide-[#EFEDE7] text-xs">
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#767E7A]">Firebase Project</dt>
              <dd className="truncate font-[family-name:var(--font-mono)] text-[#1F2421]">{FIREBASE_PROJECT_INFO.projectId}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#767E7A]">Isolated Database ID</dt>
              <dd className="truncate font-[family-name:var(--font-mono)] text-[#2F6F6D]">{FIREBASE_PROJECT_INFO.databaseId}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <dt className="text-[#767E7A]">Storage Bucket</dt>
              <dd className="truncate font-[family-name:var(--font-mono)] text-[#535B57]">{FIREBASE_PROJECT_INFO.storageBucket}</dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-[#767E7A]">
            FL-DMS runs in its own dedicated Firestore database ID, keeping existing POS/ERP collections completely untouched. Deploy <code className="font-[family-name:var(--font-mono)]">storage.rules</code> in Firebase Console if mobile photo uploads require public courier upload permission.
          </p>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/40 p-4 backdrop-blur-[2px]">
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-md rounded-lg border border-[#E6E3DC] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h3 className="text-base font-semibold">{editing ? 'Edit Outlet' : 'Add Outlet'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-[#535B57]">Outlet Code *</label>
                <input required value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Outlet Name *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Address</label>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm" />
              </div>
              <label className="flex items-center gap-2 pt-1 text-sm">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D]" />
                <span>Active</span>
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#E6E3DC] px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white">{busy ? 'Saving...' : 'Save Outlet'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
