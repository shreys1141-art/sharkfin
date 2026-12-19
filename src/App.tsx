import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Menu,
  Plus,
} from 'lucide-react';
import { useCurrency } from './utils/currency';
import { auth, googleProvider } from './firebase/config';
import {
  batchImportTransactions,
  batchSeedDataset,
  createAccountDoc,
  createBudgetDoc,
  createGoalDoc,
  createSubscriptionDoc,
  createTransactionDoc,
  deleteAccountDoc,
  deleteBudgetDoc,
  deleteGoalDoc,
  deleteSubscriptionDoc,
  deleteTransactionDoc,
  getUserProfileDoc,
  saveUserProfileDoc,
  subscribeUserFinanceData,
  updateAccountDoc,
  updateBudgetDoc,
  updateGoalDoc,
  updateSubscriptionDoc,
  updateTransactionDoc,
} from './firebase/financeService';
import { DEMO_PROFILES } from './data/demoProfiles';
import {
  Account,
  Budget,
  DemoProfileId,
  FinanceDataset,
  generateRecordId,
  Goal,
  Holding,
  IncomeSource,
  OverviewPeriod,
  SalaryPlanConfig,
  Subscription,
  Transaction,
  WorkspaceSection,
} from './types/finance';
import { formatMonthLabel, shiftMonth } from './utils/format';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { AskView } from './components/AskView';
import { SalaryPlanView } from './components/SalaryPlanView';
import { TransactionsView } from './components/TransactionsView';
import { AccountsView } from './components/AccountsView';
import { InvestmentsView } from './components/InvestmentsView';
import { BudgetsView } from './components/BudgetsView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { GoalsView } from './components/GoalsView';
import { IntegrationsView } from './components/IntegrationsView';
import { QuietQuoteFooter } from './components/QuoteBanner';
import { CsvImportModal } from './components/CsvImportModal';
import {
  AccountModal,
  BudgetModal,
  GoalModal,
  SubscriptionModal,
  TransactionModal,
} from './components/FinanceModals';

const DEMO_PROFILE_KEY = 'my_finances_demo_profile_v1';
const localKeyForProfile = (profile: DemoProfileId) => `sharkfin_preview_v3_${profile}`;

function loadInitialDemoProfile(): DemoProfileId {
  try {
    const saved = localStorage.getItem(DEMO_PROFILE_KEY);
    if (saved === 'us' || saved === 'india') return saved;
  } catch {
    // default to us
  }
  return 'us';
}

function loadLocalDataset(profile: DemoProfileId): FinanceDataset {
  const fallback = DEMO_PROFILES[profile].dataset;
  try {
    const raw = localStorage.getItem(localKeyForProfile(profile));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as FinanceDataset;
    if (Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
      return {
        ...parsed,
        holdings: Array.isArray(parsed.holdings) ? parsed.holdings : fallback.holdings,
      };
    }
  } catch {
    // fallback to selected profile dataset
  }
  return fallback;
}

const DEFAULT_SALARY_PLANS: Record<DemoProfileId, SalaryPlanConfig> = {
  us: {
    essentialExpenses: 1650,
    personalExpenses: 350,
    savingsAllocation: 550,
    emergencyBuffer: 250,
    targetSalary: 4000,
  },
  india: {
    essentialExpenses: Math.round((17500 / 84.5) * 100) / 100,
    personalExpenses: Math.round((4500 / 84.5) * 100) / 100,
    savingsAllocation: Math.round((6000 / 84.5) * 100) / 100,
    emergencyBuffer: Math.round((2500 / 84.5) * 100) / 100,
    targetSalary: Math.round((45000 / 84.5) * 100) / 100,
  },
};

const DEFAULT_INCOME_SOURCES: Record<DemoProfileId, IncomeSource[]> = {
  us: [
    { id: 'us_inc_1', source: 'Primary Job (Net)', type: 'Full Time', frequency: 'Monthly', status: 'Active', monthlyAmount: 3240 },
    { id: 'us_inc_2', source: 'Weekend Freelance', type: 'Freelance', frequency: 'Monthly', status: 'Active', monthlyAmount: 320 },
  ],
  india: [
    { id: 'in_inc_1', source: 'Monthly Net Salary', type: 'Full Time', frequency: 'Monthly', status: 'Active', monthlyAmount: Math.round((34000 / 84.5) * 100) / 100 },
    { id: 'in_inc_2', source: 'Small Side Gig', type: 'Freelance', frequency: 'Monthly', status: 'Expected', monthlyAmount: Math.round((4500 / 84.5) * 100) / 100 },
  ],
};

function loadSalaryPlan(profile: DemoProfileId): SalaryPlanConfig {
  try {
    const raw = localStorage.getItem(`sharkfin_salary_plan_v2_${profile}`);
    if (raw) return JSON.parse(raw) as SalaryPlanConfig;
  } catch {
    // fallback
  }
  return DEFAULT_SALARY_PLANS[profile];
}

function loadIncomeSources(profile: DemoProfileId): IncomeSource[] {
  try {
    const raw = localStorage.getItem(`sharkfin_income_sources_v2_${profile}`);
    if (raw) {
      const parsed = JSON.parse(raw) as IncomeSource[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  return DEFAULT_INCOME_SOURCES[profile];
}

const SECTION_META: Record<
  WorkspaceSection,
  { title: string; primaryLabel: string | null }
> = {
  overview: { title: 'Overview', primaryLabel: 'Add transaction' },
  ask: { title: 'Quick Answers', primaryLabel: null },
  salary: { title: 'Salary Plan', primaryLabel: null },
  transactions: { title: 'Transactions', primaryLabel: 'Add transaction' },
  accounts: { title: 'Accounts', primaryLabel: 'Add account' },
  investments: { title: 'Investments', primaryLabel: null },
  budgets: { title: 'Budgets', primaryLabel: 'Add budget' },
  subscriptions: { title: 'Subscriptions', primaryLabel: 'Add subscription' },
  goals: { title: 'Goals', primaryLabel: 'Add goal' },
  integrations: { title: 'Integrations', primaryLabel: null },
};

export default function App() {
  const { currency, currencies, setCurrencyCode, formatMoneyWhole } = useCurrency();
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [period, setPeriod] = useState<OverviewPeriod>('monthly');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoProfile, setDemoProfile] = useState<DemoProfileId>(() => loadInitialDemoProfile());
  const [cloudHoldingsOverride, setCloudHoldingsOverride] = useState<Holding[] | null>(null);
  const [salaryPlan, setSalaryPlan] = useState<SalaryPlanConfig>(() =>
    loadSalaryPlan(loadInitialDemoProfile())
  );
  const [incomeSources, setIncomeSources] = useState<IncomeSource[]>(() =>
    loadIncomeSources(loadInitialDemoProfile())
  );

  // Auth & cloud sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsCloudOnboarding, setNeedsCloudOnboarding] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);

  // Active workspace dataset (local preview when signed out, Firestore when signed in)
  const [localData, setLocalData] = useState<FinanceDataset>(() =>
    loadLocalDataset(loadInitialDemoProfile())
  );
  const [cloudAccounts, setCloudAccounts] = useState<Account[]>([]);
  const [cloudTransactions, setCloudTransactions] = useState<Transaction[]>([]);
  const [cloudBudgets, setCloudBudgets] = useState<Budget[]>([]);
  const [cloudSubscriptions, setCloudSubscriptions] = useState<Subscription[]>([]);
  const [cloudGoals, setCloudGoals] = useState<Goal[]>([]);
  const [cloudDataLoaded, setCloudDataLoaded] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);

  // Modal states
  const [txModal, setTxModal] = useState<{ open: boolean; item: Transaction | null }>({
    open: false,
    item: null,
  });
  const [accModal, setAccModal] = useState<{ open: boolean; item: Account | null }>({
    open: false,
    item: null,
  });
  const [budModal, setBudModal] = useState<{ open: boolean; item: Budget | null }>({
    open: false,
    item: null,
  });
  const [subModal, setSubModal] = useState<{ open: boolean; item: Subscription | null }>({
    open: false,
    item: null,
  });
  const [goalModal, setGoalModal] = useState<{ open: boolean; item: Goal | null }>({
    open: false,
    item: null,
  });
  const [csvImportOpen, setCsvImportOpen] = useState(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  // Persist active demo profile and local preview edits per profile
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(DEMO_PROFILE_KEY, demoProfile);
        localStorage.setItem(localKeyForProfile(demoProfile), JSON.stringify(localData));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [localData, demoProfile, user]);

  useEffect(() => {
    try {
      localStorage.setItem(`sharkfin_salary_plan_v2_${demoProfile}`, JSON.stringify(salaryPlan));
      localStorage.setItem(`sharkfin_income_sources_v2_${demoProfile}`, JSON.stringify(incomeSources));
    } catch {
      // ignore storage quota errors
    }
  }, [salaryPlan, incomeSources, demoProfile]);

  // Listen to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setNeedsCloudOnboarding(false);
        setCloudDataLoaded(false);
      }
    });
    return unsub;
  }, []);

  // Check cloud profile and attach bounded real-time listeners when authenticated
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    let active = true;

    getUserProfileDoc(uid)
      .then((profile) => {
        if (!active) return;
        setNeedsCloudOnboarding(!profile);
      })
      .catch(() => {
        if (active) setNeedsCloudOnboarding(false);
      });

    const unsubs = subscribeUserFinanceData(uid, {
      onAccounts: (items) => {
        setCloudAccounts(items);
        setCloudDataLoaded(true);
      },
      onTransactions: (items) => setCloudTransactions(items),
      onBudgets: (items) => setCloudBudgets(items),
      onSubscriptions: (items) => setCloudSubscriptions(items),
      onGoals: (items) => setCloudGoals(items),
      onError: () => {
        notify('Unable to sync with cloud database.');
      },
    });

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, notify]);

  const isCloud = Boolean(user && !needsCloudOnboarding);
  const accounts = isCloud ? cloudAccounts : localData.accounts;
  const transactions = isCloud ? cloudTransactions : localData.transactions;
  const budgets = isCloud ? cloudBudgets : localData.budgets;
  const subscriptions = isCloud ? cloudSubscriptions : localData.subscriptions;
  const goals = isCloud ? cloudGoals : localData.goals;
  const holdings = isCloud
    ? (cloudHoldingsOverride ?? DEMO_PROFILES[demoProfile].dataset.holdings ?? [])
    : (localData.holdings ?? DEMO_PROFILES[demoProfile].dataset.holdings ?? []);

  const handleSelectDemoProfile = (nextProfile: DemoProfileId) => {
    setDemoProfile(nextProfile);
    setLocalData(loadLocalDataset(nextProfile));
    setSalaryPlan(loadSalaryPlan(nextProfile));
    setIncomeSources(loadIncomeSources(nextProfile));
    const meta = DEMO_PROFILES[nextProfile];
    setCurrencyCode(meta.defaultCurrency);
    notify(`Switched demo to ${meta.name} (${meta.defaultCurrency} · ${meta.platformLabel}).`);
  };

  const handleAddIncomeSource = (item: IncomeSource) => {
    setIncomeSources((prev) => [item, ...prev]);
    notify(`Added income source "${item.source}".`);
  };

  const handleToggleIncomeStatus = (id: string) => {
    setIncomeSources((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: item.status === 'Active' ? 'Paused' : 'Active' }
          : item
      )
    );
  };

  const handleDeleteIncomeSource = (id: string) => {
    setIncomeSources((prev) => prev.filter((item) => item.id !== id));
    notify('Income source removed.');
  };

  const handleSyncHoldings = (items: Holding[]) => {
    if (isCloud) {
      setCloudHoldingsOverride(items);
    } else {
      setLocalData((prev) => ({
        ...prev,
        holdings: items,
      }));
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google.');
    } catch {
      notify('Sign-in was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    notify('Signed out. Viewing local preview.');
  };

  const handleImportPreviewToCloud = async () => {
    if (!user) return;
    setCloudBusy(true);
    try {
      await batchSeedDataset(
        user.uid,
        user.displayName ?? 'Member',
        user.email ?? undefined,
        localData
      );
      setNeedsCloudOnboarding(false);
      notify(`${DEMO_PROFILES[demoProfile].location} sample data synced to your cloud workspace.`);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleStartFreshCloud = async () => {
    if (!user) return;
    setCloudBusy(true);
    try {
      await saveUserProfileDoc(
        user.uid,
        {
          displayName: user.displayName ?? 'Member',
          email: user.email ?? undefined,
          seededSampleData: false,
        },
        false
      );
      setNeedsCloudOnboarding(false);
      notify('Created an empty cloud workspace.');
    } finally {
      setCloudBusy(false);
    }
  };

  // ---- CRUD Handlers ----
  const handleSaveTransaction = async (tx: Transaction, isEdit: boolean) => {
    if (user && !needsCloudOnboarding) {
      if (isEdit) await updateTransactionDoc(user.uid, tx);
      else await createTransactionDoc(user.uid, tx);
    } else {
      setLocalData((prev) => ({
        ...prev,
        transactions: isEdit
          ? prev.transactions.map((t) => (t.id === tx.id ? tx : t))
          : [tx, ...prev.transactions],
      }));
    }
    notify(isEdit ? 'Transaction updated.' : 'Transaction added.');
  };

  const handleDeleteTransaction = async (id: string) => {
    if (user && !needsCloudOnboarding) {
      await deleteTransactionDoc(user.uid, id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
    }
    notify('Transaction deleted.');
  };

  const handleCsvImport = async (rows: Omit<Transaction, 'id'>[]) => {
    const withIds: Transaction[] = rows.map((r) => ({
      ...r,
      id: generateRecordId('tx'),
    }));
    if (user && !needsCloudOnboarding) {
      await batchImportTransactions(user.uid, withIds);
    } else {
      setLocalData((prev) => ({
        ...prev,
        transactions: [...withIds, ...prev.transactions],
      }));
    }
    notify(`Imported ${withIds.length} transactions.`);
  };

  const handleSaveAccount = async (acc: Account, isEdit: boolean) => {
    if (user && !needsCloudOnboarding) {
      if (isEdit) await updateAccountDoc(user.uid, acc);
      else await createAccountDoc(user.uid, acc);
    } else {
      setLocalData((prev) => ({
        ...prev,
        accounts: isEdit
          ? prev.accounts.map((a) => (a.id === acc.id ? acc : a))
          : [...prev.accounts, acc],
      }));
    }
    notify(isEdit ? 'Account updated.' : 'Account added.');
  };

  const handleDeleteAccount = async (id: string) => {
    if (user && !needsCloudOnboarding) {
      await deleteAccountDoc(user.uid, id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
      }));
    }
    notify('Account removed.');
  };

  const handleSaveBudget = async (bud: Budget, isEdit: boolean) => {
    if (user && !needsCloudOnboarding) {
      if (isEdit) await updateBudgetDoc(user.uid, bud);
      else await createBudgetDoc(user.uid, bud);
    } else {
      setLocalData((prev) => ({
        ...prev,
        budgets: isEdit
          ? prev.budgets.map((b) => (b.id === bud.id ? bud : b))
          : [...prev.budgets, bud],
      }));
    }
    notify(isEdit ? 'Budget updated.' : 'Budget added.');
  };

  const handleDeleteBudget = async (id: string) => {
    if (user && !needsCloudOnboarding) {
      await deleteBudgetDoc(user.uid, id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== id),
      }));
    }
    notify('Budget deleted.');
  };

  const handleSaveSubscription = async (sub: Subscription, isEdit: boolean) => {
    if (user && !needsCloudOnboarding) {
      if (isEdit) await updateSubscriptionDoc(user.uid, sub);
      else await createSubscriptionDoc(user.uid, sub);
    } else {
      setLocalData((prev) => ({
        ...prev,
        subscriptions: isEdit
          ? prev.subscriptions.map((s) => (s.id === sub.id ? sub : s))
          : [...prev.subscriptions, sub],
      }));
    }
    notify(isEdit ? 'Subscription updated.' : 'Subscription added.');
  };

  const handleToggleSubscription = async (sub: Subscription) => {
    const next = { ...sub, active: !sub.active };
    if (user && !needsCloudOnboarding) {
      await updateSubscriptionDoc(user.uid, next);
    } else {
      setLocalData((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) => (s.id === sub.id ? next : s)),
      }));
    }
    notify(next.active ? `${sub.name} resumed.` : `${sub.name} paused.`);
  };

  const handleDeleteSubscription = async (id: string) => {
    if (user && !needsCloudOnboarding) {
      await deleteSubscriptionDoc(user.uid, id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.filter((s) => s.id !== id),
      }));
    }
    notify('Subscription removed.');
  };

  const handleSaveGoal = async (goal: Goal, isEdit: boolean) => {
    if (user && !needsCloudOnboarding) {
      if (isEdit) await updateGoalDoc(user.uid, goal);
      else await createGoalDoc(user.uid, goal);
    } else {
      setLocalData((prev) => ({
        ...prev,
        goals: isEdit
          ? prev.goals.map((g) => (g.id === goal.id ? goal : g))
          : [...prev.goals, goal],
      }));
    }
    notify(isEdit ? 'Goal updated.' : 'Goal created.');
  };

  const handleContributeGoal = async (goal: Goal, delta: number) => {
    const updated: Goal = {
      ...goal,
      currentAmount: Math.min(goal.targetAmount, goal.currentAmount + delta),
    };
    if (user && !needsCloudOnboarding) {
      await updateGoalDoc(user.uid, updated);
    } else {
      setLocalData((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === goal.id ? updated : g)),
      }));
    }
    notify(`Added ${formatMoneyWhole(delta)} to ${goal.name}.`);
  };

  const handleDeleteGoal = async (id: string) => {
    if (user && !needsCloudOnboarding) {
      await deleteGoalDoc(user.uid, id);
    } else {
      setLocalData((prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => g.id !== id),
      }));
    }
    notify('Goal deleted.');
  };

  const handlePrimaryAction = () => {
    if (activeSection === 'accounts') setAccModal({ open: true, item: null });
    else if (activeSection === 'budgets') setBudModal({ open: true, item: null });
    else if (activeSection === 'subscriptions') setSubModal({ open: true, item: null });
    else if (activeSection === 'goals') setGoalModal({ open: true, item: null });
    else setTxModal({ open: true, item: null });
  };

  const showMonthSwitcher =
    (activeSection === 'overview' && period !== 'yearly') ||
    activeSection === 'transactions' ||
    activeSection === 'budgets';

  const sectionMeta = SECTION_META[activeSection];

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-[#0F172A]">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={user}
        authLoading={!authReady}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        isCloud={isCloud}
        demoProfile={demoProfile}
        onSelectDemoProfile={handleSelectDemoProfile}
        counts={{
          transactions: transactions.length,
          accounts: accounts.length,
          investments: holdings.length,
          budgets: budgets.length,
          subscriptions: subscriptions.length,
          goals: goals.length,
        }}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="h-16 bg-white border-b border-[#E6E8EE] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#0F172A] tracking-tight truncate">
              {sectionMeta.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative flex items-center">
              <Globe className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none" />
              <select
                aria-label="Display currency"
                value={currency.code}
                onChange={(e) => {
                  const next = e.target.value;
                  setCurrencyCode(next);
                  const found = currencies.find((c) => c.code === next);
                  if (found) notify(`Display currency set to ${found.code} (${found.symbol.trim()}).`);
                }}
                className="h-9 pl-8 pr-6 text-xs font-medium text-[#0F172A] bg-white border border-[#E6E8EE] hover:border-[#D0D5DD] rounded-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F5132]/30"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.symbol.trim()}
                  </option>
                ))}
              </select>
            </div>

            {showMonthSwitcher && (
              <div className="hidden sm:flex items-center border border-[#E6E8EE] rounded-md bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                  aria-label="Previous month"
                  className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FB] transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 text-xs font-medium text-[#0F172A] whitespace-nowrap min-w-[112px] text-center">
                  {formatMonthLabel(selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                  aria-label="Next month"
                  className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FB] transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {sectionMeta.primaryLabel && (
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{sectionMeta.primaryLabel}</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
          {/* Mobile Month Switcher */}
          {showMonthSwitcher && (
            <div className="sm:hidden flex items-center justify-between bg-white border border-[#E6E8EE] rounded-md px-2 py-1.5">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
                aria-label="Previous month"
                className="p-1.5 text-[#64748B]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium text-[#0F172A]">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
                aria-label="Next month"
                className="p-1.5 text-[#64748B]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* First-time Cloud Onboarding Banner */}
          {user && needsCloudOnboarding && (
            <div className="bg-white border border-[#D0D5DD] rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Set up your cloud workspace
                </p>
                <p className="text-xs text-[#475569] mt-0.5">
                  Copy your current {DEMO_PROFILES[demoProfile].name} demo entries into your private account or begin with an empty ledger.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleStartFreshCloud}
                  className="px-3.5 py-2 text-xs font-medium text-[#475569] border border-[#D0D5DD] hover:bg-[#F8F9FB] rounded-md disabled:opacity-50"
                >
                  Start empty
                </button>
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={handleImportPreviewToCloud}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md disabled:opacity-50"
                >
                  {cloudBusy ? 'Syncing...' : 'Sync current data'}
                </button>
              </div>
            </div>
          )}

          {/* Loading Skeleton while first Firestore snapshot resolves */}
          {isCloud && !cloudDataLoaded ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-[108px] bg-white border border-[#E6E8EE] rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewView
                  selectedMonth={selectedMonth}
                  period={period}
                  onPeriodChange={setPeriod}
                  accounts={accounts}
                  transactions={transactions}
                  subscriptions={subscriptions}
                  goals={goals}
                  onNavigate={setActiveSection}
                  onAddTransaction={() => setTxModal({ open: true, item: null })}
                />
              )}

              {activeSection === 'ask' && (
                <AskView
                  profileLabel={isCloud ? (user?.displayName ?? 'Cloud Account') : DEMO_PROFILES[demoProfile].name}
                  selectedMonth={selectedMonth}
                  accounts={accounts}
                  holdings={holdings}
                  transactions={transactions}
                  budgets={budgets}
                  subscriptions={subscriptions}
                  goals={goals}
                  salaryPlan={salaryPlan}
                  incomeSources={incomeSources}
                />
              )}

              {activeSection === 'salary' && (
                <SalaryPlanView
                  accounts={accounts}
                  plan={salaryPlan}
                  onUpdatePlan={setSalaryPlan}
                  incomeSources={incomeSources}
                  onAddIncomeSource={handleAddIncomeSource}
                  onToggleIncomeStatus={handleToggleIncomeStatus}
                  onDeleteIncomeSource={handleDeleteIncomeSource}
                />
              )}

              {activeSection === 'transactions' && (
                <TransactionsView
                  selectedMonth={selectedMonth}
                  accounts={accounts}
                  transactions={transactions}
                  onAdd={() => setTxModal({ open: true, item: null })}
                  onEdit={(item) => setTxModal({ open: true, item })}
                  onDelete={handleDeleteTransaction}
                  onOpenCsvImport={() => setCsvImportOpen(true)}
                />
              )}

              {activeSection === 'accounts' && (
                <AccountsView
                  accounts={accounts}
                  onAdd={() => setAccModal({ open: true, item: null })}
                  onEdit={(item) => setAccModal({ open: true, item })}
                  onDelete={handleDeleteAccount}
                />
              )}

              {activeSection === 'investments' && (
                <InvestmentsView
                  demoProfile={demoProfile}
                  holdings={holdings}
                  onSyncLiveHoldings={handleSyncHoldings}
                  onNotify={notify}
                />
              )}

              {activeSection === 'budgets' && (
                <BudgetsView
                  selectedMonth={selectedMonth}
                  budgets={budgets}
                  transactions={transactions}
                  onAdd={() => setBudModal({ open: true, item: null })}
                  onEdit={(item) => setBudModal({ open: true, item })}
                  onDelete={handleDeleteBudget}
                />
              )}

              {activeSection === 'subscriptions' && (
                <SubscriptionsView
                  accounts={accounts}
                  subscriptions={subscriptions}
                  onAdd={() => setSubModal({ open: true, item: null })}
                  onEdit={(item) => setSubModal({ open: true, item })}
                  onToggleActive={handleToggleSubscription}
                  onDelete={handleDeleteSubscription}
                />
              )}

              {activeSection === 'goals' && (
                <GoalsView
                  accounts={accounts}
                  goals={goals}
                  onAdd={() => setGoalModal({ open: true, item: null })}
                  onEdit={(item) => setGoalModal({ open: true, item })}
                  onContribute={handleContributeGoal}
                  onDelete={handleDeleteGoal}
                />
              )}

              {activeSection === 'integrations' && (
                <IntegrationsView
                  onNotify={notify}
                  onGoToInvestments={() => setActiveSection('investments')}
                />
              )}
            </>
          )}

          <QuietQuoteFooter />
        </main>
      </div>

      {/* Modals */}
      <TransactionModal
        open={txModal.open}
        initial={txModal.item}
        accounts={accounts}
        defaultMonth={selectedMonth}
        onClose={() => setTxModal({ open: false, item: null })}
        onSave={handleSaveTransaction}
      />
      <AccountModal
        open={accModal.open}
        initial={accModal.item}
        onClose={() => setAccModal({ open: false, item: null })}
        onSave={handleSaveAccount}
      />
      <BudgetModal
        open={budModal.open}
        initial={budModal.item}
        onClose={() => setBudModal({ open: false, item: null })}
        onSave={handleSaveBudget}
      />
      <SubscriptionModal
        open={subModal.open}
        initial={subModal.item}
        accounts={accounts}
        onClose={() => setSubModal({ open: false, item: null })}
        onSave={handleSaveSubscription}
      />
      <GoalModal
        open={goalModal.open}
        initial={goalModal.item}
        accounts={accounts}
        onClose={() => setGoalModal({ open: false, item: null })}
        onSave={handleSaveGoal}
      />
      <CsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        accounts={accounts}
        onImport={handleCsvImport}
      />

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium text-white bg-[#0F172A] rounded-md shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
