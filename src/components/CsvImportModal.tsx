import { ChangeEvent, useMemo, useState } from 'react';
import { Upload } from 'lucide-react';
import { Account, Transaction } from '../types/finance';
import { formatDateUS, importTransactionsFromCsv } from '../utils/format';
import { useCurrency } from '../utils/currency';
import { Modal } from './Modal';

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  onImport: (rows: Omit<Transaction, 'id'>[]) => Promise<void> | void;
}

export function CsvImportModal({
  open,
  onClose,
  accounts,
  onImport,
}: CsvImportModalProps) {
  const { currency, formatMoney, convertToUSD } = useCurrency();
  const [rawCsv, setRawCsv] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [submitting, setSubmitting] = useState(false);

  const selectedAccount = accountId || accounts[0]?.id || '';

  const previewRows = useMemo(
    () => importTransactionsFromCsv(rawCsv, selectedAccount),
    [rawCsv, selectedAccount]
  );

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawCsv(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  };

  const handleConfirm = async () => {
    if (previewRows.length === 0 || !selectedAccount) return;
    setSubmitting(true);
    try {
      const normalized = previewRows.map((row) => ({
        ...row,
        amount: Math.round(convertToUSD(row.amount) * 100) / 100,
      }));
      await onImport(normalized);
      setRawCsv('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import CSV Transactions"
      subtitle={`Upload a Notion export or bank statement CSV. Values are imported as ${currency.code}.`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="csv-account"
              className="block text-xs font-medium text-[#475569] mb-1.5"
            >
              Assign to account
            </label>
            <select
              id="csv-account"
              value={selectedAccount}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-[#D0D5DD] rounded-md text-[#0F172A]"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="csv-file"
              className="block text-xs font-medium text-[#475569] mb-1.5"
            >
              Choose CSV file
            </label>
            <label
              htmlFor="csv-file"
              className="flex items-center justify-center gap-2 h-10 px-3 text-sm font-medium text-[#0F172A] bg-[#F8F9FB] hover:bg-[#F2F4F7] border border-dashed border-[#D0D5DD] rounded-md transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#64748B]" />
              Browse CSV
              <input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFile}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div>
          <label
            htmlFor="csv-textarea"
            className="block text-xs font-medium text-[#475569] mb-1.5"
          >
            Or paste CSV rows
          </label>
          <textarea
            id="csv-textarea"
            rows={5}
            value={rawCsv}
            onChange={(e) => setRawCsv(e.target.value)}
            placeholder={`Date,Description,Category,Type,Amount\n2026-12-18,Trader Joe's,Groceries,expense,-86.42\n2026-12-15,Direct Deposit,Salary,income,3420.00`}
            className="w-full p-3 text-xs font-mono bg-white border border-[#D0D5DD] rounded-md text-[#0F172A] placeholder:text-[#94A3B8]"
          />
        </div>

        {previewRows.length > 0 && (
          <div className="border border-[#E6E8EE] rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-[#F8F9FB] border-b border-[#E6E8EE] flex items-center justify-between text-xs">
              <span className="font-medium text-[#0F172A]">
                Ready to import {previewRows.length}{' '}
                {previewRows.length === 1 ? 'row' : 'rows'}
              </span>
              <span className="text-[#64748B]">Showing first 5</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-[#64748B] border-b border-[#E6E8EE]">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Date</th>
                    <th className="text-left font-medium px-3 py-2">Description</th>
                    <th className="text-left font-medium px-3 py-2">Category</th>
                    <th className="text-right font-medium px-3 py-2">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E8EE]">
                  {previewRows.slice(0, 5).map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 text-[#475569] font-money whitespace-nowrap">
                        {formatDateUS(r.date)}
                      </td>
                      <td className="px-3 py-2 text-[#0F172A] truncate max-w-[180px]">
                        {r.description}
                      </td>
                      <td className="px-3 py-2 text-[#64748B] whitespace-nowrap">
                        {r.category}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-money whitespace-nowrap ${
                          r.type === 'income' ? 'text-[#15803D]' : 'text-[#0F172A]'
                        }`}
                      >
                        {r.type === 'expense' ? '−' : '+'}
                        {formatMoney(convertToUSD(r.amount))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] border border-[#D0D5DD] rounded-md transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={previewRows.length === 0 || submitting || !selectedAccount}
            onClick={handleConfirm}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-md transition-colors"
          >
            {submitting
              ? 'Importing...'
              : `Import ${previewRows.length > 0 ? previewRows.length : ''} transactions`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
