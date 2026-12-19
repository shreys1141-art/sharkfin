import { User } from 'firebase/auth';
import {
  ArrowLeftRight,
  CalendarClock,
  Landmark,
  LayoutDashboard,
  Link2,
  LogIn,
  LogOut,
  PieChart,
  Search,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { DemoProfileId, WorkspaceSection } from '../types/finance';
import { DEMO_PROFILES } from '../data/demoProfiles';
import { useCurrency } from '../utils/currency';
import { SharkFinLogo } from './SharkFinLogo';

interface SidebarProps {
  activeSection: WorkspaceSection;
  onSelect: (section: WorkspaceSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  isCloud: boolean;
  demoProfile: DemoProfileId;
  onSelectDemoProfile: (profile: DemoProfileId) => void;
  counts: {
    transactions: number;
    accounts: number;
    investments: number;
    budgets: number;
    subscriptions: number;
    goals: number;
  };
}

const NAV_ITEMS: {
  id: WorkspaceSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ask', label: 'Quick Answers', icon: Search },
  { id: 'salary', label: 'Salary Plan', icon: Wallet },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'accounts', label: 'Accounts', icon: Landmark },
  { id: 'investments', label: 'Investments', icon: TrendingUp },
  { id: 'budgets', label: 'Budgets', icon: PieChart },
  { id: 'subscriptions', label: 'Subscriptions', icon: CalendarClock },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'integrations', label: 'Integrations', icon: Link2 },
];

export function Sidebar({
  activeSection,
  onSelect,
  mobileOpen,
  onCloseMobile,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  isCloud,
  demoProfile,
  onSelectDemoProfile,
  counts,
}: SidebarProps) {
  const { currency } = useCurrency();
  const getCount = (id: WorkspaceSection): number | null => {
    if (id === 'overview' || id === 'ask' || id === 'salary' || id === 'integrations') return null;
    return counts[id];
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E6E8EE] w-[248px]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E6E8EE] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <SharkFinLogo className="w-9 h-9 shrink-0" />
          <div className="min-w-0 leading-tight">
            <span className="block text-[17px] font-semibold tracking-tight text-[#0F172A] whitespace-nowrap">
              SharkFin
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto" aria-label="Workspace sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const count = getCount(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#F2F4F7] text-[#0F172A] font-semibold'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8F9FB] font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#0F5132]' : 'text-[#64748B]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && (
                <span className="text-xs text-[#64748B] font-money">{count}</span>
              )}
            </button>
          );
        })}

        {!isCloud && (
          <div className="pt-5 mt-4 border-t border-[#E6E8EE] px-1 space-y-2">
            <p className="px-2 text-[11px] font-medium text-[#64748B] uppercase tracking-wider">
              Demo Profile
            </p>
            <div className="space-y-1">
              {(['us', 'india'] as DemoProfileId[]).map((pid) => {
                const meta = DEMO_PROFILES[pid];
                const selected = demoProfile === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => {
                      onSelectDemoProfile(pid);
                      onCloseMobile();
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors ${
                      selected
                        ? 'bg-[#F8F9FB] border-[#0F5132] text-[#0F172A]'
                        : 'bg-white border-[#E6E8EE] text-[#475569] hover:bg-[#F8F9FB]'
                    }`}
                  >
                    <p className="text-xs font-semibold truncate">{meta.shortLabel}</p>
                    <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                      {meta.defaultCurrency} · {meta.platformLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-[#E6E8EE] shrink-0">
        {authLoading ? (
          <div className="h-10 bg-[#F2F4F7] rounded-md animate-pulse" />
        ) : user ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-[#E6E8EE] shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#0F5132] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A] truncate">
                  {user.displayName ?? 'Account'}
                </p>
                <p className="text-[11px] text-[#64748B] truncate">
                  Cloud synced · {currency.code}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E6E8EE] hover:bg-[#F8F9FB] rounded-md transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-[#64748B] leading-snug">
              Demo: {DEMO_PROFILES[demoProfile].name} · {currency.code}
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
