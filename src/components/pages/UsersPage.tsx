import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { ActorContext, saveUserProfile } from '../../services/dmsService';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile, UserRole } from '../../types/dms';
import { formatDateTimeID } from '../../utils/dateFormat';

interface UsersPageProps {
  users: UserProfile[];
  actor: ActorContext;
  currentUid: string;
}

export function UsersPage({ users, actor, currentUid }: UsersPageProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [uidInput, setUidInput] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.OPERATIONS);
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openEdit = (u: UserProfile) => {
    setEditing(u);
    setUidInput(u.id);
    setEmail(u.email);
    setDisplayName(u.displayName);
    setRole(u.role);
    setActive(u.active);
    setModalOpen(true);
  };

  const openAdd = () => {
    setEditing(null);
    setUidInput('');
    setEmail('');
    setDisplayName('');
    setRole(UserRole.OPERATIONS);
    setActive(true);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !displayName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await saveUserProfile(
        editing ? editing.id : uidInput.trim() || null,
        {
          email: email.trim().toLowerCase(),
          displayName: displayName.trim(),
          role,
          active,
        },
        actor,
      );
      setModalOpen(false);
      setFeedback({ type: 'success', text: `Saved access role for ${displayName.trim()}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save user.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[#1F2421]">
            User Management
          </h2>
          <p className="mt-1 text-sm text-[#535B57]">
            Control Head Office staff access and roles. Primary admin: {BOOTSTRAPPED_ADMIN_EMAIL}.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white hover:bg-[#245957]"
        >
          <Plus className="h-4 w-4" />
          <span>Add Staff User</span>
        </button>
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

      <div className="overflow-x-auto rounded-lg border border-[#E6E3DC] bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#E6E3DC] bg-[#F8F7F4] text-xs font-semibold text-[#535B57]">
              <th className="px-5 py-2.5">Display Name</th>
              <th className="px-4 py-2.5">Email</th>
              <th className="px-4 py-2.5">Role</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Updated</th>
              <th className="px-5 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEDE7]">
            {users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#767E7A]">
                  No staff user profiles recorded yet.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-[#FAF9F6]">
                  <td className="px-5 py-3 font-medium text-[#1F2421]">
                    {u.displayName}
                    {u.id === currentUid && (
                      <span className="ml-2 text-xs font-normal text-[#767E7A]">(You)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#535B57]">{u.email}</td>
                  <td className="px-4 py-3 text-xs font-medium capitalize text-[#245957]">
                    {u.role === UserRole.ADMIN ? 'Head Office Admin' : u.role}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {u.active ? (
                      <span className="rounded bg-[#E8F3EC] px-2 py-0.5 font-medium text-[#215C3F]">Active</span>
                    ) : (
                      <span className="rounded bg-[#F2F1EE] px-2 py-0.5 font-medium text-[#5C625E]">Disabled</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-xs text-[#767E7A]">
                    {formatDateTimeID(u.updatedAt)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      className="text-xs font-medium text-[#2F6F6D] hover:underline"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-[#E6E3DC] bg-[#F3EFE7]/50 p-4 text-xs leading-relaxed text-[#535B57]">
        <strong className="text-[#1F2421]">Role Permissions:</strong> Head Office Admin has full access to all modules including User Management and audited status corrections. Operations can manage deliveries, Excel imports, couriers, and delivery runs. Viewer has read-only access to dashboards, deliveries, proofs, and reports. Couriers never need a staff account.
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/40 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-md rounded-lg border border-[#E6E3DC] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h3 className="text-base font-semibold text-[#1F2421]">
                {editing ? 'Edit User Role' : 'Register Staff User'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#767E7A]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {!editing && (
                <div>
                  <label className="text-xs font-medium text-[#535B57]">Firebase Auth UID (optional)</label>
                  <input
                    value={uidInput}
                    onChange={(e) => setUidInput(e.target.value)}
                    placeholder="Paste user's UID to grant immediate login access"
                    className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-xs font-[family-name:var(--font-mono)]"
                  />
                </div>
              )}
              <div>
                <label className="text-xs font-medium text-[#535B57]">Display Name *</label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Email Address *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] bg-white px-3 py-2 text-sm"
                >
                  <option value={UserRole.ADMIN}>Head Office Admin</option>
                  <option value={UserRole.OPERATIONS}>Operations</option>
                  <option value={UserRole.VIEWER}>Viewer (Read-Only)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-1 text-sm">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CBC6BA] text-[#2F6F6D]"
                />
                <span>Active account</span>
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#E6E3DC] px-4 py-2 text-sm">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-md bg-[#2F6F6D] px-4 py-2 text-sm font-medium text-white">
                {busy ? 'Saving...' : 'Save User'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
