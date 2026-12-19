import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Account,
  Budget,
  FIELD_LIMITS,
  FinanceDataset,
  Goal,
  sanitizeId,
  Subscription,
  Transaction,
  UserProfile,
} from '../types/finance';
import { db, handleFirestoreError, OperationType } from './config';

function clampString(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val * 100) / 100));
}

function ensureIsoDate(raw: string): string {
  return FIELD_LIMITS.datePattern.test(raw) ? raw : '2026-12-19';
}

export async function getUserProfileDoc(userId: string): Promise<UserProfile | null> {
  const path = `users/${userId}/profile/info`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'profile', 'info'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      ownerId: String(d.ownerId),
      displayName: String(d.displayName ?? 'Member'),
      email: d.email ? String(d.email) : undefined,
      currency: 'USD',
      seededSampleData: Boolean(d.seededSampleData),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfileDoc(
  userId: string,
  profile: Omit<UserProfile, 'ownerId' | 'currency'>,
  isExisting: boolean
): Promise<void> {
  const path = `users/${userId}/profile/info`;
  try {
    const ref = doc(db, 'users', userId, 'profile', 'info');
    if (isExisting) {
      await updateDoc(ref, {
        displayName: clampString(profile.displayName || 'Member', 120) || 'Member',
        ...(profile.email ? { email: clampString(profile.email, 160) } : {}),
        seededSampleData: Boolean(profile.seededSampleData),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        displayName: clampString(profile.displayName || 'Member', 120) || 'Member',
        ...(profile.email ? { email: clampString(profile.email, 160) } : {}),
        currency: 'USD',
        seededSampleData: Boolean(profile.seededSampleData),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export function subscribeUserFinanceData(
  userId: string,
  handlers: {
    onAccounts: (items: Account[]) => void;
    onTransactions: (items: Transaction[]) => void;
    onBudgets: (items: Budget[]) => void;
    onSubscriptions: (items: Subscription[]) => void;
    onGoals: (items: Goal[]) => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe[] {
  const accountsPath = `users/${userId}/accounts`;
  const txPath = `users/${userId}/transactions`;
  const budgetsPath = `users/${userId}/budgets`;
  const subsPath = `users/${userId}/subscriptions`;
  const goalsPath = `users/${userId}/goals`;

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, accountsPath), where('ownerId', '==', userId), limit(50)),
      (snap) => {
        const items: Account[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name),
            institution: String(data.institution),
            type: data.type,
            balance: Number(data.balance),
            rateLabel: data.rateLabel ? String(data.rateLabel) : undefined,
            mask: data.mask ? String(data.mask) : undefined,
            apr: typeof data.apr === 'number' ? data.apr : undefined,
            monthlyEmi: typeof data.monthlyEmi === 'number' ? data.monthlyEmi : undefined,
          };
        });
        handlers.onAccounts(items);
      },
      (err) => {
        handlers.onError(err);
        handleFirestoreError(err, OperationType.LIST, accountsPath);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, txPath), where('ownerId', '==', userId), limit(250)),
      (snap) => {
        const items: Transaction[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              date: String(data.date),
              description: String(data.description),
              merchant: data.merchant ? String(data.merchant) : undefined,
              category: String(data.category),
              type: data.type,
              amount: Number(data.amount),
              accountId: String(data.accountId),
              status: data.status,
              notes: data.notes ? String(data.notes) : undefined,
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        handlers.onTransactions(items);
      },
      (err) => {
        handlers.onError(err);
        handleFirestoreError(err, OperationType.LIST, txPath);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, budgetsPath), where('ownerId', '==', userId), limit(50)),
      (snap) => {
        const items: Budget[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            category: String(data.category),
            monthlyLimit: Number(data.monthlyLimit),
            notes: data.notes ? String(data.notes) : undefined,
          };
        });
        handlers.onBudgets(items);
      },
      (err) => {
        handlers.onError(err);
        handleFirestoreError(err, OperationType.LIST, budgetsPath);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, subsPath), where('ownerId', '==', userId), limit(60)),
      (snap) => {
        const items: Subscription[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name),
              category: String(data.category),
              amount: Number(data.amount),
              cycle: data.cycle,
              nextBillingDate: String(data.nextBillingDate),
              accountId: String(data.accountId),
              active: Boolean(data.active),
            };
          })
          .sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate));
        handlers.onSubscriptions(items);
      },
      (err) => {
        handlers.onError(err);
        handleFirestoreError(err, OperationType.LIST, subsPath);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, goalsPath), where('ownerId', '==', userId), limit(40)),
      (snap) => {
        const items: Goal[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name),
            targetAmount: Number(data.targetAmount),
            currentAmount: Number(data.currentAmount),
            targetDate: String(data.targetDate),
            category: String(data.category),
            linkedAccountId: data.linkedAccountId ? String(data.linkedAccountId) : undefined,
          };
        });
        handlers.onGoals(items);
      },
      (err) => {
        handlers.onError(err);
        handleFirestoreError(err, OperationType.LIST, goalsPath);
      }
    )
  );

  return unsubs;
}

export async function createAccountDoc(userId: string, item: Account): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/accounts/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'accounts', id), {
      ownerId: userId,
      name: clampString(item.name, FIELD_LIMITS.accountNameMax) || 'Account',
      institution: clampString(item.institution, FIELD_LIMITS.institutionMax) || 'Bank',
      type: item.type,
      balance: clampNumber(item.balance, -100_000_000, 1_000_000_000),
      rateLabel: clampString(item.rateLabel, FIELD_LIMITS.rateLabelMax),
      mask: clampString(item.mask, FIELD_LIMITS.maskMax),
      ...(typeof item.apr === 'number' ? { apr: clampNumber(item.apr, 0, 100) } : {}),
      ...(typeof item.monthlyEmi === 'number'
        ? { monthlyEmi: clampNumber(item.monthlyEmi, 0, 100_000_000) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAccountDoc(userId: string, item: Account): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/accounts/${id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'accounts', id), {
      name: clampString(item.name, FIELD_LIMITS.accountNameMax) || 'Account',
      institution: clampString(item.institution, FIELD_LIMITS.institutionMax) || 'Bank',
      type: item.type,
      balance: clampNumber(item.balance, -100_000_000, 1_000_000_000),
      rateLabel: clampString(item.rateLabel, FIELD_LIMITS.rateLabelMax),
      mask: clampString(item.mask, FIELD_LIMITS.maskMax),
      ...(typeof item.apr === 'number' ? { apr: clampNumber(item.apr, 0, 100) } : {}),
      ...(typeof item.monthlyEmi === 'number'
        ? { monthlyEmi: clampNumber(item.monthlyEmi, 0, 100_000_000) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAccountDoc(userId: string, accountId: string): Promise<void> {
  const id = sanitizeId(accountId);
  const path = `users/${userId}/accounts/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'accounts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createTransactionDoc(userId: string, item: Transaction): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'transactions', id), {
      ownerId: userId,
      date: ensureIsoDate(item.date),
      description: clampString(item.description, FIELD_LIMITS.descriptionMax) || 'Transaction',
      merchant: clampString(item.merchant, FIELD_LIMITS.merchantMax),
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Shopping & Home',
      type: item.type,
      amount: clampNumber(Math.abs(item.amount), 0.01, 100_000_000),
      accountId: sanitizeId(item.accountId),
      status: item.status,
      notes: clampString(item.notes, FIELD_LIMITS.notesMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTransactionDoc(userId: string, item: Transaction): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/transactions/${id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'transactions', id), {
      date: ensureIsoDate(item.date),
      description: clampString(item.description, FIELD_LIMITS.descriptionMax) || 'Transaction',
      merchant: clampString(item.merchant, FIELD_LIMITS.merchantMax),
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Shopping & Home',
      type: item.type,
      amount: clampNumber(Math.abs(item.amount), 0.01, 100_000_000),
      accountId: sanitizeId(item.accountId),
      status: item.status,
      notes: clampString(item.notes, FIELD_LIMITS.notesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionDoc(userId: string, txId: string): Promise<void> {
  const id = sanitizeId(txId);
  const path = `users/${userId}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'transactions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createBudgetDoc(userId: string, item: Budget): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/budgets/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'budgets', id), {
      ownerId: userId,
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Category',
      monthlyLimit: clampNumber(item.monthlyLimit, 1, 10_000_000),
      notes: clampString(item.notes, FIELD_LIMITS.budgetNotesMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBudgetDoc(userId: string, item: Budget): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/budgets/${id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'budgets', id), {
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Category',
      monthlyLimit: clampNumber(item.monthlyLimit, 1, 10_000_000),
      notes: clampString(item.notes, FIELD_LIMITS.budgetNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBudgetDoc(userId: string, budgetId: string): Promise<void> {
  const id = sanitizeId(budgetId);
  const path = `users/${userId}/budgets/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'budgets', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createSubscriptionDoc(userId: string, item: Subscription): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/subscriptions/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'subscriptions', id), {
      ownerId: userId,
      name: clampString(item.name, FIELD_LIMITS.subscriptionNameMax) || 'Subscription',
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Subscriptions',
      amount: clampNumber(item.amount, 0.01, 1_000_000),
      cycle: item.cycle,
      nextBillingDate: ensureIsoDate(item.nextBillingDate),
      accountId: sanitizeId(item.accountId),
      active: Boolean(item.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSubscriptionDoc(userId: string, item: Subscription): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/subscriptions/${id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'subscriptions', id), {
      name: clampString(item.name, FIELD_LIMITS.subscriptionNameMax) || 'Subscription',
      category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Subscriptions',
      amount: clampNumber(item.amount, 0.01, 1_000_000),
      cycle: item.cycle,
      nextBillingDate: ensureIsoDate(item.nextBillingDate),
      accountId: sanitizeId(item.accountId),
      active: Boolean(item.active),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSubscriptionDoc(userId: string, subId: string): Promise<void> {
  const id = sanitizeId(subId);
  const path = `users/${userId}/subscriptions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'subscriptions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createGoalDoc(userId: string, item: Goal): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/goals/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'goals', id), {
      ownerId: userId,
      name: clampString(item.name, FIELD_LIMITS.goalNameMax) || 'Goal',
      targetAmount: clampNumber(item.targetAmount, 1, 100_000_000),
      currentAmount: clampNumber(item.currentAmount, 0, 100_000_000),
      targetDate: ensureIsoDate(item.targetDate),
      category: clampString(item.category, FIELD_LIMITS.goalCategoryMax) || 'Safety Net',
      linkedAccountId: item.linkedAccountId ? sanitizeId(item.linkedAccountId) : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateGoalDoc(userId: string, item: Goal): Promise<void> {
  const id = sanitizeId(item.id);
  const path = `users/${userId}/goals/${id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'goals', id), {
      name: clampString(item.name, FIELD_LIMITS.goalNameMax) || 'Goal',
      targetAmount: clampNumber(item.targetAmount, 1, 100_000_000),
      currentAmount: clampNumber(item.currentAmount, 0, 100_000_000),
      targetDate: ensureIsoDate(item.targetDate),
      category: clampString(item.category, FIELD_LIMITS.goalCategoryMax) || 'Safety Net',
      linkedAccountId: item.linkedAccountId ? sanitizeId(item.linkedAccountId) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGoalDoc(userId: string, goalId: string): Promise<void> {
  const id = sanitizeId(goalId);
  const path = `users/${userId}/goals/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'goals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function batchSeedDataset(
  userId: string,
  displayName: string,
  email: string | undefined,
  dataset: FinanceDataset
): Promise<void> {
  const path = `users/${userId} (batch import)`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'users', userId, 'profile', 'info'), {
      ownerId: userId,
      displayName: clampString(displayName || 'Member', 120) || 'Member',
      ...(email ? { email: clampString(email, 160) } : {}),
      currency: 'USD',
      seededSampleData: true,
      createdAt: now,
      updatedAt: now,
    });

    for (const acc of dataset.accounts) {
      const id = sanitizeId(acc.id);
      batch.set(doc(db, 'users', userId, 'accounts', id), {
        ownerId: userId,
        name: clampString(acc.name, FIELD_LIMITS.accountNameMax) || 'Account',
        institution: clampString(acc.institution, FIELD_LIMITS.institutionMax) || 'Bank',
        type: acc.type,
        balance: clampNumber(acc.balance, -100_000_000, 1_000_000_000),
        rateLabel: clampString(acc.rateLabel, FIELD_LIMITS.rateLabelMax),
        mask: clampString(acc.mask, FIELD_LIMITS.maskMax),
        ...(typeof acc.apr === 'number' ? { apr: clampNumber(acc.apr, 0, 100) } : {}),
        ...(typeof acc.monthlyEmi === 'number'
          ? { monthlyEmi: clampNumber(acc.monthlyEmi, 0, 100_000_000) }
          : {}),
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const tx of dataset.transactions.slice(0, 120)) {
      const id = sanitizeId(tx.id);
      batch.set(doc(db, 'users', userId, 'transactions', id), {
        ownerId: userId,
        date: ensureIsoDate(tx.date),
        description: clampString(tx.description, FIELD_LIMITS.descriptionMax) || 'Transaction',
        merchant: clampString(tx.merchant, FIELD_LIMITS.merchantMax),
        category: clampString(tx.category, FIELD_LIMITS.categoryMax) || 'Shopping & Home',
        type: tx.type,
        amount: clampNumber(Math.abs(tx.amount), 0.01, 100_000_000),
        accountId: sanitizeId(tx.accountId),
        status: tx.status,
        notes: clampString(tx.notes, FIELD_LIMITS.notesMax),
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const b of dataset.budgets) {
      const id = sanitizeId(b.id);
      batch.set(doc(db, 'users', userId, 'budgets', id), {
        ownerId: userId,
        category: clampString(b.category, FIELD_LIMITS.categoryMax) || 'Category',
        monthlyLimit: clampNumber(b.monthlyLimit, 1, 10_000_000),
        notes: clampString(b.notes, FIELD_LIMITS.budgetNotesMax),
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const s of dataset.subscriptions) {
      const id = sanitizeId(s.id);
      batch.set(doc(db, 'users', userId, 'subscriptions', id), {
        ownerId: userId,
        name: clampString(s.name, FIELD_LIMITS.subscriptionNameMax) || 'Subscription',
        category: clampString(s.category, FIELD_LIMITS.categoryMax) || 'Subscriptions',
        amount: clampNumber(s.amount, 0.01, 1_000_000),
        cycle: s.cycle,
        nextBillingDate: ensureIsoDate(s.nextBillingDate),
        accountId: sanitizeId(s.accountId),
        active: Boolean(s.active),
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const g of dataset.goals) {
      const id = sanitizeId(g.id);
      batch.set(doc(db, 'users', userId, 'goals', id), {
        ownerId: userId,
        name: clampString(g.name, FIELD_LIMITS.goalNameMax) || 'Goal',
        targetAmount: clampNumber(g.targetAmount, 1, 100_000_000),
        currentAmount: clampNumber(g.currentAmount, 0, 100_000_000),
        targetDate: ensureIsoDate(g.targetDate),
        category: clampString(g.category, FIELD_LIMITS.goalCategoryMax) || 'Safety Net',
        linkedAccountId: g.linkedAccountId ? sanitizeId(g.linkedAccountId) : '',
        createdAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchImportTransactions(
  userId: string,
  items: Transaction[]
): Promise<void> {
  const path = `users/${userId}/transactions (csv import)`;
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const item of items.slice(0, 150)) {
      const id = sanitizeId(item.id);
      batch.set(doc(db, 'users', userId, 'transactions', id), {
        ownerId: userId,
        date: ensureIsoDate(item.date),
        description: clampString(item.description, FIELD_LIMITS.descriptionMax) || 'Transaction',
        merchant: clampString(item.merchant, FIELD_LIMITS.merchantMax),
        category: clampString(item.category, FIELD_LIMITS.categoryMax) || 'Shopping & Home',
        type: item.type,
        amount: clampNumber(Math.abs(item.amount), 0.01, 100_000_000),
        accountId: sanitizeId(item.accountId),
        status: item.status,
        notes: clampString(item.notes, FIELD_LIMITS.notesMax),
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
