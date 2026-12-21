import { ReactNode, useState } from 'react';
import {
  BarChart3,
  Camera,
  ClipboardList,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { ModuleKey, UserRole } from '../../types/dms';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'deliveries', label: 'Delivery Management', icon: Package },
  { key: 'import', label: 'Excel Import', icon: FileSpreadsheet },
  { key: 'couriers', label: 'Courier Management', icon: Truck },
  { key: 'assignment', label: 'Delivery Assignment', icon: ClipboardList },
  { key: 'proofs', label: 'Proof of Delivery', icon: Camera },
  { key: 'reports', label: 'Delivery Reports', icon: BarChart3 },
  { key: 'users', label: 'User Management', icon: Users, adminOnly: true },
  { key: 'settings', label: 'Settings', icon: Settings },
  { key: 'audit', label: 'Audit Logs', icon: History },
];

interface AppShellProps {
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  onSignOut: () => void;
  pageAction?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  activeModule,
  onSelectModule,
  userEmail,
  userName,
  userRole,
  onSignOut,
  pageAction,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentItem = NAV_ITEMS.find((i) => i.key === activeModule) ?? NAV_ITEMS[0];
  const visibleItems = NAV_ITEMS.filter((i) => !i.adminOnly || userRole === UserRole.ADMIN);

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-white">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#E6E3DC] px-5">
        <button
          type="button"
          onClick={() => {
            onSelectModule('dashboard');
            setMobileOpen(false);
          }}
          className="text-left focus:outline-none"
        >
          <div className="font-[family-name:var(--font-display)] text-lg font-semibold leading-tight tracking-tight text-[#1F2421]">
            First Love
          </div>
          <div className="text-[11px] font-medium text-[#767E7A]">Delivery Management</div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1.5 text-[#535B57] hover:bg-[#F3EFE7] lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onSelectModule(item.key);
                setMobileOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#EAF2F1] text-[#245957]'
                  : 'text-[#535B57] hover:bg-[#F3EFE7]/70 hover:text-[#1F2421]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${active ? 'text-[#2F6F6D]' : 'text-[#767E7A]'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account footer */}
      <div className="shrink-0 border-t border-[#E6E3DC] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[#1F2421]">{userName}</div>
            <div className="truncate text-xs text-[#767E7A]">{userEmail}</div>
            <div className="mt-0.5 text-[11px] font-medium capitalize text-[#2F6F6D]">
              {userRole === UserRole.ADMIN ? 'Head Office Admin' : userRole}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E6E3DC] text-[#535B57] transition-colors hover:bg-[#F9ECEC] hover:text-[#8C2D2D]"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F7F4] text-[#1F2421]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[252px] shrink-0 border-r border-[#E6E3DC] lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1F2421]/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] border-r border-[#E6E3DC] bg-white shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[252px]">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E6E3DC] bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E6E3DC] text-[#1F2421] hover:bg-[#F8F7F4] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[#767E7A] sm:inline">Head Office</span>
              <span className="hidden text-[#C5C0B6] sm:inline">/</span>
              <h1 className="truncate font-semibold text-[#1F2421]">{currentItem.label}</h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">{pageAction}</div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
