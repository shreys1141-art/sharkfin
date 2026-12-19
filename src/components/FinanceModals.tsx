import { FormEvent, useEffect, useState } from 'react';
import {
  Account,
  ACCOUNT_TYPE_LABELS,
  AccountType,
  BillingCycle,
  Budget,
  EXPENSE_CATEGORIES,
  FIELD_LIMITS,
  generateRecordId,
  Goal,
  GOAL_CATEGORIES,
  INCOME_CATEGORIES,
  Subscription,
  Transaction,
  TransactionStatus,
  TransactionType,
  TRANSFER_CATEGORIES,
} from '../types/finance';
import { Modal } from './Modal';
import { useCurrency } from '../utils/currency';

const inputClass =
  'w-full h-10 px-3 text-sm bg-white border border-[#D0D5DD] rounded-md text-[#0F172A] placeholder:text-[#94A3B8]';
const labelClass = 'block text-xs font-medium text-[#475569] mb-1.5';

/* -------- Transaction Modal -------- */
interface TransactionModalProps {
  open: boolean;
  initial: Transaction | null;
  accounts: Account[];
  defaultMonth: string;
  onClose: () => void;
  onSave: (tx: Transaction, isEdit: boolean) => Promise<void> | void;
}

export function TransactionModal({
  open,
  initial,
  accounts,
  defaultMonth,
  onClose,
  onSave,
}: TransactionModalProps) {
  const { currency, convertFromUSD, convertToUSD } = useCurrency();
  const [type, setType] = useState<TransactionType>('expense');
  const [date, setDate] = useState(`${defaultMonth}-19`);
  const [description, setDescription] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[1]);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [status, setStatus] = useState<TransactionStatus>('cleared');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      setType(initial.type);
      setDate(initial.date);
      setDescription(initial.description);
      setMerchant(initial.merchant ?? '');
      setCategory(initial.category);
      setAmount(convertFromUSD(initial.amount).toFixed(currency.decimals));
      setAccountId(initial.accountId);
      setStatus(initial.status);
      setNotes(initial.notes ?? '');
    } else {
      setType('expense');
      setDate(`${defaultMonth}-19`);
      setDescription('');
      setMerchant('');
      setCategory(EXPENSE_CATEGORIES[1]);
      setAmount('');
      setAccountId(accounts[0]?.id ?? '');
      setStatus('cleared');
      setNotes('');
    }
  }, [open, initial, accounts, defaultMonth, convertFromUSD, currency.decimals]);

  const categoryOptions =
    type === 'income'
      ? INCOME_CATEGORIES
      : type === 'transfer'
        ? TRANSFER_CATEGORIES
        : EXPENSE_CATEGORIES;

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    const list =
      next === 'income'
        ? INCOME_CATEGORIES
        : next === 'transfer'
          ? TRANSFER_CATEGORIES
          : EXPENSE_CATEGORIES;
    if (!(list as readonly string[]).includes(category)) {
      setCategory(list[0]);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount);
    if (!description.trim()) return setError('Enter a description.');
    if (Number.isNaN(numeric) || numeric <= 0) return setError(`Enter a positive ${currency.code} amount.`);
    if (!accountId) return setError('Please add an account first.');
    if (!FIELD_LIMITS.datePattern.test(date)) return setError('Enter a valid date.');

    await onSave(
      {
        id: initial?.id ?? generateRecordId('tx'),
        date,
        description: description.trim().slice(0, FIELD_LIMITS.descriptionMax),
        merchant: merchant.trim().slice(0, FIELD_LIMITS.merchantMax),
        category: category.trim().slice(0, FIELD_LIMITS.categoryMax),
        type,
        amount: Math.max(0.01, Math.round(convertToUSD(numeric) * 100) / 100),
        accountId,
        status,
        notes: notes.trim().slice(0, FIELD_LIMITS.notesMax),
      },
      Boolean(initial)
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit transaction' : 'Add transaction'}
      subtitle={`All figures are entered in ${currency.name} (${currency.code}).`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center p-1 bg-[#F2F4F7] rounded-md">
          {(['expense', 'income', 'transfer'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleTypeChange(t)}
              className={`flex-1 py-1.5 text-xs font-medium rounded-[4px] capitalize transition-colors ${
                type === t ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-amount" className={labelClass}>
              Amount ({currency.code})
            </label>
            <input
              id="tx-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="tx-date" className={labelClass}>
              Date
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputClass} font-money`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="tx-desc" className={labelClass}>
            Description
          </label>
          <input
            id="tx-desc"
            type="text"
            required
            maxLength={FIELD_LIMITS.descriptionMax}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g., Trader Joe's, Biweekly Payroll"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-category" className={labelClass}>
              Category
            </label>
            <select
              id="tx-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={inputClass}
            >
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tx-account" className={labelClass}>
              Account
            </label>
            <select
              id="tx-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className={inputClass}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="tx-merchant" className={labelClass}>
              Merchant (optional)
            </label>
            <input
              id="tx-merchant"
              type="text"
              maxLength={FIELD_LIMITS.merchantMax}
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g., Whole Foods"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="tx-status" className={labelClass}>
              Status
            </label>
            <select
              id="tx-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TransactionStatus)}
              className={inputClass}
            >
              <option value="cleared">Cleared</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="tx-notes" className={labelClass}>
            Notes (optional)
          </label>
          <input
            id="tx-notes"
            type="text"
            maxLength={FIELD_LIMITS.notesMax}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add context or receipt note..."
            className={inputClass}
          />
        </div>

        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#D0D5DD] rounded-md hover:bg-[#F8F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
          >
            {initial ? 'Save changes' : 'Save transaction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------- Account Modal -------- */
interface AccountModalProps {
  open: boolean;
  initial: Account | null;
  onClose: () => void;
  onSave: (account: Account, isEdit: boolean) => Promise<void> | void;
}

export function AccountModal({ open, initial, onClose, onSave }: AccountModalProps) {
  const { currency, convertFromUSD, convertToUSD } = useCurrency();
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [balance, setBalance] = useState('');
  const [rateLabel, setRateLabel] = useState('');
  const [mask, setMask] = useState('');
  const [apr, setApr] = useState('');
  const [monthlyEmi, setMonthlyEmi] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      setName(initial.name);
      setInstitution(initial.institution);
      setType(initial.type);
      setBalance(convertFromUSD(initial.balance).toFixed(currency.decimals));
      setRateLabel(initial.rateLabel ?? '');
      setMask(initial.mask ?? '');
      setApr(initial.apr !== undefined ? String(initial.apr) : '');
      setMonthlyEmi(
        initial.monthlyEmi !== undefined && initial.monthlyEmi > 0
          ? convertFromUSD(initial.monthlyEmi).toFixed(currency.decimals)
          : ''
      );
    } else {
      setName('');
      setInstitution('');
      setType('checking');
      setBalance('');
      setRateLabel('');
      setMask('');
      setApr('');
      setMonthlyEmi('');
    }
  }, [open, initial, convertFromUSD, currency.decimals]);

  const isDebt = type === 'loan' || type === 'credit';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(balance);
    if (!name.trim() || !institution.trim()) return setError('Enter account name and institution.');
    if (Number.isNaN(numeric)) return setError('Enter a valid balance.');

    let parsedApr: number | undefined;
    let parsedEmi: number | undefined;
    if (isDebt && apr.trim() !== '') {
      const a = parseFloat(apr);
      if (Number.isNaN(a) || a < 0 || a > 100) return setError('Enter an APR between 0 and 100.');
      parsedApr = Math.round(a * 100) / 100;
    }
    if (isDebt && monthlyEmi.trim() !== '') {
      const emiVal = parseFloat(monthlyEmi);
      if (Number.isNaN(emiVal) || emiVal < 0) return setError('Monthly EMI cannot be negative.');
      parsedEmi = Math.round(convertToUSD(emiVal) * 100) / 100;
    }

    const accountPayload: Account = {
      id: initial?.id ?? generateRecordId('acc'),
      name: name.trim().slice(0, FIELD_LIMITS.accountNameMax),
      institution: institution.trim().slice(0, FIELD_LIMITS.institutionMax),
      type,
      balance: Math.round(convertToUSD(numeric) * 100) / 100,
      rateLabel: rateLabel.trim().slice(0, FIELD_LIMITS.rateLabelMax),
      mask: mask.trim().slice(0, FIELD_LIMITS.maskMax),
    };
    if (parsedApr !== undefined) accountPayload.apr = parsedApr;
    if (parsedEmi !== undefined) accountPayload.monthlyEmi = parsedEmi;

    await onSave(accountPayload, Boolean(initial));
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit account' : 'Add account'}
      subtitle="Use negative balances for credit cards or loans."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="acc-name" className={labelClass}>
            Account name
          </label>
          <input
            id="acc-name"
            type="text"
            required
            maxLength={FIELD_LIMITS.accountNameMax}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Chase Total Checking"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="acc-inst" className={labelClass}>
              Institution
            </label>
            <input
              id="acc-inst"
              type="text"
              required
              maxLength={FIELD_LIMITS.institutionMax}
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="e.g., Fidelity, Chase, Marcus"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="acc-type" className={labelClass}>
              Type
            </label>
            <select
              id="acc-type"
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className={inputClass}
            >
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((k) => (
                <option key={k} value={k}>
                  {ACCOUNT_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="acc-bal" className={labelClass}>
              Balance ({currency.code})
            </label>
            <input
              id="acc-bal"
              type="number"
              step="0.01"
              required
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="0.00"
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="acc-rate" className={labelClass}>
              APY / APR / Tag
            </label>
            <input
              id="acc-rate"
              type="text"
              maxLength={FIELD_LIMITS.rateLabelMax}
              value={rateLabel}
              onChange={(e) => setRateLabel(e.target.value)}
              placeholder="e.g., 4.10% APY"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="acc-mask" className={labelClass}>
              Last 4 digits
            </label>
            <input
              id="acc-mask"
              type="text"
              maxLength={FIELD_LIMITS.maskMax}
              value={mask}
              onChange={(e) => setMask(e.target.value)}
              placeholder="4821"
              className={`${inputClass} font-money`}
            />
          </div>
        </div>

        {isDebt && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-[#E6E8EE]">
            <div>
              <label htmlFor="acc-apr" className={labelClass}>
                Annual Interest / APR (%)
              </label>
              <input
                id="acc-apr"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={apr}
                onChange={(e) => setApr(e.target.value)}
                placeholder="e.g., 8.50"
                className={`${inputClass} font-money`}
              />
            </div>
            <div>
              <label htmlFor="acc-emi" className={labelClass}>
                Monthly EMI ({currency.code})
              </label>
              <input
                id="acc-emi"
                type="number"
                step="0.01"
                min="0"
                value={monthlyEmi}
                onChange={(e) => setMonthlyEmi(e.target.value)}
                placeholder="e.g., 435.00"
                className={`${inputClass} font-money`}
              />
            </div>
          </div>
        )}

        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#D0D5DD] rounded-md hover:bg-[#F8F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
          >
            {initial ? 'Save changes' : 'Add account'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------- Budget Modal -------- */
interface BudgetModalProps {
  open: boolean;
  initial: Budget | null;
  onClose: () => void;
  onSave: (budget: Budget, isEdit: boolean) => Promise<void> | void;
}

export function BudgetModal({ open, initial, onClose, onSave }: BudgetModalProps) {
  const { currency, convertFromUSD, convertToUSD } = useCurrency();
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [monthlyLimit, setMonthlyLimit] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      setCategory(initial.category);
      setMonthlyLimit(String(Math.round(convertFromUSD(initial.monthlyLimit))));
      setNotes(initial.notes ?? '');
    } else {
      setCategory(EXPENSE_CATEGORIES[1]);
      setMonthlyLimit('');
      setNotes('');
    }
  }, [open, initial, convertFromUSD]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(monthlyLimit);
    if (Number.isNaN(numeric) || numeric < 1) {
      return setError(`Enter a monthly limit of at least ${currency.symbol.trim()}1.`);
    }
    await onSave(
      {
        id: initial?.id ?? generateRecordId('bud'),
        category: category.trim().slice(0, FIELD_LIMITS.categoryMax),
        monthlyLimit: Math.max(1, Math.round(convertToUSD(numeric) * 100) / 100),
        notes: notes.trim().slice(0, FIELD_LIMITS.budgetNotesMax),
      },
      Boolean(initial)
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit budget' : 'Add budget'}
      subtitle="Monthly spending limit matched to expense transactions."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="bud-cat" className={labelClass}>
            Category
          </label>
          <select
            id="bud-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="bud-limit" className={labelClass}>
            Monthly limit ({currency.code})
          </label>
          <input
            id="bud-limit"
            type="number"
            min="1"
            step="1"
            required
            value={monthlyLimit}
            onChange={(e) => setMonthlyLimit(e.target.value)}
            placeholder="650"
            className={`${inputClass} font-money`}
          />
        </div>

        <div>
          <label htmlFor="bud-notes" className={labelClass}>
            Notes (optional)
          </label>
          <input
            id="bud-notes"
            type="text"
            maxLength={FIELD_LIMITS.budgetNotesMax}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Trader Joe's, Whole Foods, Costco"
            className={inputClass}
          />
        </div>

        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#D0D5DD] rounded-md hover:bg-[#F8F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
          >
            {initial ? 'Save changes' : 'Save budget'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------- Subscription Modal -------- */
interface SubscriptionModalProps {
  open: boolean;
  initial: Subscription | null;
  accounts: Account[];
  onClose: () => void;
  onSave: (sub: Subscription, isEdit: boolean) => Promise<void> | void;
}

export function SubscriptionModal({
  open,
  initial,
  accounts,
  onClose,
  onSave,
}: SubscriptionModalProps) {
  const { currency, convertFromUSD, convertToUSD } = useCurrency();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Subscriptions');
  const [amount, setAmount] = useState('');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [nextBillingDate, setNextBillingDate] = useState('2027-01-01');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      setName(initial.name);
      setCategory(initial.category);
      setAmount(convertFromUSD(initial.amount).toFixed(currency.decimals));
      setCycle(initial.cycle);
      setNextBillingDate(initial.nextBillingDate);
      setAccountId(initial.accountId);
      setActive(initial.active);
    } else {
      setName('');
      setCategory('Subscriptions');
      setAmount('');
      setCycle('monthly');
      setNextBillingDate('2027-01-01');
      setAccountId(accounts[0]?.id ?? '');
      setActive(true);
    }
  }, [open, initial, accounts, convertFromUSD, currency.decimals]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount);
    if (!name.trim()) return setError('Enter service name.');
    if (Number.isNaN(numeric) || numeric <= 0) return setError('Enter a valid amount.');
    if (!accountId) return setError('Add an account first.');

    await onSave(
      {
        id: initial?.id ?? generateRecordId('sub'),
        name: name.trim().slice(0, FIELD_LIMITS.subscriptionNameMax),
        category: category.trim().slice(0, FIELD_LIMITS.categoryMax),
        amount: Math.max(0.01, Math.round(convertToUSD(numeric) * 100) / 100),
        cycle,
        nextBillingDate,
        accountId,
        active,
      },
      Boolean(initial)
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit subscription' : 'Add subscription'}
      subtitle="Track recurring streaming, utility, insurance, and software bills."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="sub-name" className={labelClass}>
            Service name
          </label>
          <input
            id="sub-name"
            type="text"
            required
            maxLength={FIELD_LIMITS.subscriptionNameMax}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Spotify Duo, Verizon Fios"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sub-amt" className={labelClass}>
              Amount ({currency.code})
            </label>
            <input
              id="sub-amt"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="15.99"
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="sub-cycle" className={labelClass}>
              Billing cycle
            </label>
            <select
              id="sub-cycle"
              value={cycle}
              onChange={(e) => setCycle(e.target.value as BillingCycle)}
              className={inputClass}
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sub-date" className={labelClass}>
              Next billing date
            </label>
            <input
              id="sub-date"
              type="date"
              required
              value={nextBillingDate}
              onChange={(e) => setNextBillingDate(e.target.value)}
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="sub-acc" className={labelClass}>
              Charged to
            </label>
            <select
              id="sub-acc"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className={inputClass}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label htmlFor="sub-cat" className={labelClass}>
              Category
            </label>
            <select
              id="sub-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={inputClass}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 h-10 text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-[#0F5132]"
            />
            Active subscription
          </label>
        </div>

        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#D0D5DD] rounded-md hover:bg-[#F8F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
          >
            {initial ? 'Save changes' : 'Add subscription'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------- Goal Modal -------- */
interface GoalModalProps {
  open: boolean;
  initial: Goal | null;
  accounts: Account[];
  onClose: () => void;
  onSave: (goal: Goal, isEdit: boolean) => Promise<void> | void;
}

export function GoalModal({ open, initial, accounts, onClose, onSave }: GoalModalProps) {
  const { currency, convertFromUSD, convertToUSD } = useCurrency();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(GOAL_CATEGORIES[0]);
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('2027-12-31');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initial) {
      setName(initial.name);
      setCategory(initial.category);
      setTargetAmount(String(Math.round(convertFromUSD(initial.targetAmount))));
      setCurrentAmount(String(Math.round(convertFromUSD(initial.currentAmount))));
      setTargetDate(initial.targetDate);
      setLinkedAccountId(initial.linkedAccountId ?? '');
    } else {
      setName('');
      setCategory(GOAL_CATEGORIES[0]);
      setTargetAmount('');
      setCurrentAmount('0');
      setTargetDate('2027-12-31');
      setLinkedAccountId('');
    }
  }, [open, initial, convertFromUSD]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetNum = parseFloat(targetAmount);
    const currentNum = parseFloat(currentAmount || '0');
    if (!name.trim()) return setError('Enter a goal name.');
    if (Number.isNaN(targetNum) || targetNum < 1) {
      return setError(`Enter a target of at least ${currency.symbol.trim()}1.`);
    }
    if (Number.isNaN(currentNum) || currentNum < 0) return setError('Current saved cannot be negative.');

    await onSave(
      {
        id: initial?.id ?? generateRecordId('goal'),
        name: name.trim().slice(0, FIELD_LIMITS.goalNameMax),
        category: category.trim().slice(0, FIELD_LIMITS.goalCategoryMax),
        targetAmount: Math.max(1, Math.round(convertToUSD(targetNum) * 100) / 100),
        currentAmount: Math.max(0, Math.round(convertToUSD(currentNum) * 100) / 100),
        targetDate,
        linkedAccountId,
      },
      Boolean(initial)
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? 'Edit savings goal' : 'Add savings goal'}
      subtitle="Track emergency funds, retirement caps, or major purchases."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="goal-name" className={labelClass}>
            Goal name
          </label>
          <input
            id="goal-name"
            type="text"
            required
            maxLength={FIELD_LIMITS.goalNameMax}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Roth IRA 2026 Contribution"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="goal-current" className={labelClass}>
              Saved so far ({currency.code})
            </label>
            <input
              id="goal-current"
              type="number"
              min="0"
              step="1"
              required
              value={currentAmount}
              onChange={(e) => setCurrentAmount(e.target.value)}
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="goal-target" className={labelClass}>
              Target amount ({currency.code})
            </label>
            <input
              id="goal-target"
              type="number"
              min="1"
              step="1"
              required
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              className={`${inputClass} font-money`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="goal-date" className={labelClass}>
              Target date
            </label>
            <input
              id="goal-date"
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className={`${inputClass} font-money`}
            />
          </div>
          <div>
            <label htmlFor="goal-cat" className={labelClass}>
              Category
            </label>
            <select
              id="goal-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={inputClass}
            >
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="goal-acc" className={labelClass}>
            Linked account (optional)
          </label>
          <select
            id="goal-acc"
            value={linkedAccountId}
            onChange={(e) => setLinkedAccountId(e.target.value)}
            className={inputClass}
          >
            <option value="">None</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#D0D5DD] rounded-md hover:bg-[#F8F9FB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-md"
          >
            {initial ? 'Save changes' : 'Create goal'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
