import {
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Printer,
  Receipt,
  Sparkles,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  cancelExpense,
  createCharge,
  createExpense,
  deleteCharge,
  deleteExpense,
  generateMonthlyQuotas,
  payExpense,
  seedPhase3Examples,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Apartment,
  BankAccount,
  Charge,
  ChargeStatus,
  ChargeType,
  Condominium,
  CurrencyCode,
  Expense,
  ExpenseCategory,
  Payment,
  UnitType,
  UserProfile,
  Villa,
} from '../../types/domora';
import {
  CHARGE_STATUS_LABELS,
  CHARGE_TYPE_LABELS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatMoney,
} from '../../utils/constants';

interface FinanceModuleProps {
  profile: UserProfile;
  condominiums: Condominium[];
  apartments: Apartment[];
  villas: Villa[];
  bankAccounts: BankAccount[];
  charges: Charge[];
  payments: Payment[];
  expenses: Expense[];
  onRefresh: () => Promise<void>;
}

type FinanceTab = 'charges' | 'expenses' | 'receipts';

const CHARGE_STATUS_STYLE: Record<ChargeStatus, string> = {
  pending: 'text-[#8C6D2E]',
  partial: 'text-[#26364B]',
  paid: 'text-emerald-700',
  overdue: 'text-red-700',
  cancelled: 'text-[#5C6A7D]',
};

const EXPENSE_STATUS_STYLE: Record<Expense['status'], string> = {
  pending: 'text-[#8C6D2E]',
  paid: 'text-emerald-700',
  cancelled: 'text-[#5C6A7D]',
};

export function FinanceModule({
  profile,
  condominiums,
  apartments,
  villas,
  bankAccounts,
  charges,
  payments,
  expenses,
  onRefresh,
}: FinanceModuleProps) {
  const canManageFinance =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'finance_director';

  const [tab, setTab] = useState<FinanceTab>('charges');
  const [condoFilter, setCondoFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [payExpenseTarget, setPayExpenseTarget] = useState<Expense | null>(null);
  const [payExpenseAccountId, setPayExpenseAccountId] = useState('');
  const [receiptTarget, setReceiptTarget] = useState<Payment | null>(null);
  const [deleteChargeTarget, setDeleteChargeTarget] = useState<Charge | null>(null);
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState<Expense | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const currentPeriod = today.slice(0, 7);

  const [chargeForm, setChargeForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    unitKey: '',
    chargeType: 'quota' as ChargeType,
    billingPeriod: currentPeriod,
    description: '',
    amount: '',
    discountAmount: '0',
    currency: 'AOA' as CurrencyCode,
    dueDate: today,
  });

  const [bulkForm, setBulkForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    billingPeriod: currentPeriod,
    dueDate: today,
    mode: 'fixed' as 'fixed' | 'per_sqm',
    baseValue: '150000',
    currency: 'AOA' as CurrencyCode,
    description: '',
  });

  const [expenseForm, setExpenseForm] = useState({
    condominiumId: condominiums[0]?.id || '',
    category: 'maintenance' as ExpenseCategory,
    description: '',
    supplierName: '',
    amount: '',
    currency: 'AOA' as CurrencyCode,
    expenseDate: today,
    dueDate: today,
    documentRef: '',
  });

  const condoMap = useMemo(
    () => new Map(condominiums.map((c) => [c.id, c])),
    [condominiums],
  );

  const activeAccounts = useMemo(
    () => bankAccounts.filter((a) => a.status === 'active'),
    [bankAccounts],
  );

  const availableUnitsForCharge = useMemo(() => {
    const cid = chargeForm.condominiumId || condominiums[0]?.id || '';
    const apts = apartments
      .filter((a) => !cid || a.condominiumId === cid)
      .map((a) => ({
        key: `apartment:${a.id}`,
        unitType: 'apartment' as UnitType,
        unitId: a.id,
        unitLabel: `Apto ${a.unitNumber}`,
        payerName: a.ownerName || '',
        condominiumId: a.condominiumId,
      }));
    const vlas = villas
      .filter((v) => !cid || v.condominiumId === cid)
      .map((v) => ({
        key: `villa:${v.id}`,
        unitType: 'villa' as UnitType,
        unitId: v.id,
        unitLabel: `Vivenda ${v.villaNumber}`,
        payerName: v.ownerName || '',
        condominiumId: v.condominiumId,
      }));
    return [...apts, ...vlas];
  }, [apartments, villas, chargeForm.condominiumId, condominiums]);

  const filteredCharges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return charges.filter((c) => {
      if (condoFilter !== 'all' && c.condominiumId !== condoFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.referenceCode.toLowerCase().includes(q) ||
        c.unitLabel.toLowerCase().includes(q) ||
        (c.payerName || '').toLowerCase().includes(q) ||
        c.billingPeriod.toLowerCase().includes(q)
      );
    });
  }, [charges, condoFilter, statusFilter, search]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (condoFilter !== 'all' && e.condominiumId !== condoFilter) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        (e.supplierName || '').toLowerCase().includes(q) ||
        (e.documentRef || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, condoFilter, statusFilter, search]);

  const confirmedReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (p.status !== 'confirmed') return false;
      if (condoFilter !== 'all' && p.condominiumId !== condoFilter) return false;
      if (!q) return true;
      return (
        (p.receiptNumber || '').toLowerCase().includes(q) ||
        p.referenceCode.toLowerCase().includes(q) ||
        (p.unitLabel || '').toLowerCase().includes(q) ||
        (p.payerName || '').toLowerCase().includes(q)
      );
    });
  }, [payments, condoFilter, search]);

  const stats = useMemo(() => {
    const activeCharges = charges.filter((c) => c.status !== 'cancelled' && c.currency === 'AOA');
    const billed = activeCharges.reduce((s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0)), 0);
    const collected = activeCharges.reduce((s, c) => s + (c.paidAmount || 0), 0);
    const outstanding = Math.max(0, billed - collected);
    const paidExp = expenses
      .filter((e) => e.status === 'paid' && e.currency === 'AOA')
      .reduce((s, e) => s + e.amount, 0);
    return { billed, collected, outstanding, paidExp };
  }, [charges, expenses]);

  const handleSeedExamples = async () => {
    const firstCondo = condominiums[0];
    if (!firstCondo) {
      setFeedback({ type: 'error', message: 'Crie primeiro um condomínio para inicializar dados financeiros.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const firstApt = apartments.find((a) => a.condominiumId === firstCondo.id);
      const firstVilla = villas.find((v) => v.condominiumId === firstCondo.id);
      await seedPhase3Examples(profile, firstCondo, firstApt, firstVilla);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: 'Estrutura financeira inicial criada com contas bancárias, quotas, pagamentos e despesa.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(chargeForm.condominiumId);
    const unit = availableUnitsForCharge.find((u) => u.key === chargeForm.unitKey);
    if (!condo || !unit) {
      setFeedback({ type: 'error', message: 'Selecione o condomínio e a unidade.' });
      return;
    }
    const numericAmount = Number(chargeForm.amount);
    if (!numericAmount || numericAmount <= 0) {
      setFeedback({ type: 'error', message: 'Indique um valor de cobrança válido.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await createCharge(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        unitType: unit.unitType,
        unitId: unit.unitId,
        unitLabel: unit.unitLabel,
        payerName: unit.payerName,
        chargeType: chargeForm.chargeType,
        billingPeriod: chargeForm.billingPeriod,
        description: chargeForm.description,
        amount: numericAmount,
        discountAmount: Number(chargeForm.discountAmount) || 0,
        currency: chargeForm.currency,
        dueDate: chargeForm.dueDate,
      });
      setChargeModalOpen(false);
      await onRefresh();
      setFeedback({ type: 'success', message: `Cobrança emitida para ${unit.unitLabel}.` });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(bulkForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione um condomínio válido.' });
      return;
    }
    const baseValue = Number(bulkForm.baseValue);
    if (!baseValue || baseValue <= 0) {
      setFeedback({ type: 'error', message: 'Indique um valor base positivo para o cálculo das quotas.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const result = await generateMonthlyQuotas(profile, {
        condominium: condo,
        apartments,
        villas,
        existingCharges: charges,
        billingPeriod: bulkForm.billingPeriod,
        dueDate: bulkForm.dueDate,
        mode: bulkForm.mode,
        baseValue,
        currency: bulkForm.currency,
        description: bulkForm.description,
      });
      setBulkModalOpen(false);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `${result.created} quota(s) emitida(s) em lote (${result.skipped} ignorada(s) por já existirem ou sem área definida).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const condo = condoMap.get(expenseForm.condominiumId);
    if (!condo) {
      setFeedback({ type: 'error', message: 'Selecione o condomínio associado à despesa.' });
      return;
    }
    const numericAmount = Number(expenseForm.amount);
    if (!numericAmount || numericAmount <= 0) {
      setFeedback({ type: 'error', message: 'Indique um valor de despesa superior a zero.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await createExpense(profile, {
        companyId: condo.companyId,
        condominiumId: condo.id,
        category: expenseForm.category,
        description: expenseForm.description,
        supplierName: expenseForm.supplierName,
        amount: numericAmount,
        currency: expenseForm.currency,
        expenseDate: expenseForm.expenseDate,
        dueDate: expenseForm.dueDate,
        documentRef: expenseForm.documentRef,
      });
      setExpenseModalOpen(false);
      setExpenseForm({ ...expenseForm, description: '', supplierName: '', amount: '', documentRef: '' });
      await onRefresh();
      setFeedback({ type: 'success', message: 'Despesa registada como pendente de pagamento.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payExpenseTarget) return;
    const account = activeAccounts.find((a) => a.id === payExpenseAccountId);
    if (!account) {
      setFeedback({ type: 'error', message: 'Selecione uma conta bancária ou caixa ativa.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await payExpense(profile, payExpenseTarget, account);
      setPayExpenseTarget(null);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Despesa liquidada e saída lançada na conta ${account.name}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelExpense = async (expense: Expense) => {
    setBusy(true);
    setFeedback(null);
    try {
      await cancelExpense(profile, expense);
      await onRefresh();
      setFeedback({ type: 'success', message: 'Despesa marcada como cancelada.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCharge = async () => {
    if (!deleteChargeTarget) return;
    setBusy(true);
    try {
      await deleteCharge(profile, deleteChargeTarget);
      setDeleteChargeTarget(null);
      await onRefresh();
      setFeedback({ type: 'success', message: 'Cobrança sem pagamentos removida.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deleteExpenseTarget) return;
    setBusy(true);
    try {
      await deleteExpense(profile, deleteExpenseTarget);
      setDeleteExpenseTarget(null);
      await onRefresh();
      setFeedback({ type: 'success', message: 'Despesa pendente removida.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const hasAnyFinancialData = charges.length > 0 || expenses.length > 0 || bankAccounts.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8C6D2E] uppercase tracking-[0.14em]">
            Fase 3 · Gestão Financeira
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C] mt-1">
            Financeiro, Quotas e Despesas
          </h1>
          <p className="text-sm text-[#5C6A7D] mt-1">
            Emissão mensal automática de quotas, controlo de despesas operacionais e emissão de recibos.
          </p>
        </div>

        {canManageFinance && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            {!hasAnyFinancialData && condominiums.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSeedExamples()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#26364B] bg-white border border-[#C5A46D] rounded-md hover:bg-[#F4F5F7] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4 text-[#C5A46D]" />
                Carregar exemplo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBulkForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
                setBulkModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111C2C] bg-white border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarClock className="w-4 h-4" />
              Gerar quotas em lote
            </button>
            <button
              type="button"
              onClick={() => {
                setExpenseForm((f) => ({ ...f, condominiumId: f.condominiumId || condominiums[0]?.id || '' }));
                setExpenseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111C2C] bg-white border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nova despesa
            </button>
            <button
              type="button"
              onClick={() => {
                const defaultCondo = chargeForm.condominiumId || condominiums[0]?.id || '';
                setChargeForm((f) => ({ ...f, condominiumId: defaultCondo }));
                setChargeModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#111C2C] rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nova cobrança
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Total faturado (AOA)</p>
          <p className="text-2xl font-semibold text-[#111C2C] mt-2 font-mono tabular-nums">
            {formatMoney(stats.billed, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Liquidado (AOA)</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">
            {formatMoney(stats.collected, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Em dívida (AOA)</p>
          <p className="text-2xl font-semibold text-[#8C6D2E] mt-2 font-mono tabular-nums">
            {formatMoney(stats.outstanding, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Despesas pagas (AOA)</p>
          <p className="text-2xl font-semibold text-[#26364B] mt-2 font-mono tabular-nums">
            {formatMoney(stats.paidExp, 'AOA')}
          </p>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E6EC] print:hidden">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'charges', label: `Cobranças e Quotas (${charges.length})` },
                { id: 'expenses', label: `Despesas (${expenses.length})` },
                { id: 'receipts', label: `Recibos (${confirmedReceipts.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setStatusFilter('all');
                }}
                className={`px-3.5 py-2 text-sm font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  tab === t.id
                    ? 'bg-[#111C2C] text-white'
                    : 'text-[#5C6A7D] hover:text-[#111C2C] hover:bg-[#F4F5F7]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={condoFilter}
              onChange={(e) => setCondoFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C]"
            >
              <option value="all">Todos os condomínios</option>
              {condominiums.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {tab === 'charges' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C]"
              >
                <option value="all">Todos os estados</option>
                {Object.entries(CHARGE_STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            )}

            {tab === 'expenses' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C]"
              >
                <option value="all">Todos os estados</option>
                {Object.entries(EXPENSE_STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            )}

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar ref., unidade ou nome..."
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md w-52 focus:outline-none focus:border-[#26364B]"
            />
          </div>
        </div>

        {tab === 'charges' && (
          filteredCharges.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<FileSpreadsheet className="w-5 h-5" />}
                title="Sem cobranças registadas"
                description="Emita quotas mensais automaticamente para todas as fracções e vivendas ou registe uma cobrança individual."
                actionLabel={canManageFinance && condominiums.length > 0 ? 'Gerar quotas em lote' : undefined}
                onAction={() => setBulkModalOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Referência</th>
                    <th className="px-4 py-3 font-medium">Unidade · Condomínio</th>
                    <th className="px-4 py-3 font-medium">Tipo · Período</th>
                    <th className="px-4 py-3 font-medium">Vencimento</th>
                    <th className="px-4 py-3 font-medium text-right">Valor</th>
                    <th className="px-4 py-3 font-medium text-right">Pago</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredCharges.map((c) => {
                    const condo = condoMap.get(c.condominiumId);
                    return (
                      <tr key={c.id} className="hover:bg-[#F4F5F7]/60">
                        <td className="px-4 py-3 font-mono text-xs text-[#111C2C] whitespace-nowrap">
                          {c.referenceCode}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#111C2C]">{c.unitLabel}</p>
                          <p className="text-xs text-[#5C6A7D]">
                            {condo?.name || '—'} · {c.payerName || 'Sem pagador indicado'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#26364B] whitespace-nowrap">
                          {CHARGE_TYPE_LABELS[c.chargeType]} · <span className="font-mono text-xs">{c.billingPeriod}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D] whitespace-nowrap">
                          {c.dueDate}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-right text-[#111C2C] whitespace-nowrap">
                          {formatMoney(c.amount - (c.discountAmount || 0), c.currency)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-right text-emerald-700 whitespace-nowrap">
                          {formatMoney(c.paidAmount || 0, c.currency)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${CHARGE_STATUS_STYLE[c.status]}`}>
                          {CHARGE_STATUS_LABELS[c.status]}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canManageFinance && c.paidAmount === 0 && (
                            <button
                              type="button"
                              onClick={() => setDeleteChargeTarget(c)}
                              aria-label="Eliminar cobrança"
                              className="p-1.5 text-[#5C6A7D] hover:text-red-700 rounded"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'expenses' && (
          filteredExpenses.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Wallet className="w-5 h-5" />}
                title="Sem despesas registadas"
                description="Registe faturas de água, energia, segurança, limpeza, manutenção ou salários para controlo rigoroso de custos."
                actionLabel={canManageFinance && condominiums.length > 0 ? 'Registar despesa' : undefined}
                onAction={() => setExpenseModalOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">Data</th>
                    <th className="px-4 py-3 font-medium">Descrição · Fornecedor</th>
                    <th className="px-4 py-3 font-medium">Categoria · Doc.</th>
                    <th className="px-4 py-3 font-medium text-right">Valor</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredExpenses.map((exp) => {
                    const condo = condoMap.get(exp.condominiumId);
                    return (
                      <tr key={exp.id} className="hover:bg-[#F4F5F7]/60">
                        <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D] whitespace-nowrap">
                          {exp.expenseDate}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#111C2C]">{exp.description}</p>
                          <p className="text-xs text-[#5C6A7D]">
                            {condo?.name || '—'} · {exp.supplierName || 'Fornecedor não indicado'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-[#26364B] whitespace-nowrap">
                          {EXPENSE_CATEGORY_LABELS[exp.category]}
                          {exp.documentRef ? ` · ${exp.documentRef}` : ''}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-right text-[#111C2C] whitespace-nowrap">
                          {formatMoney(exp.amount, exp.currency)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${EXPENSE_STATUS_STYLE[exp.status]}`}>
                          {EXPENSE_STATUS_LABELS[exp.status]}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canManageFinance && exp.status === 'pending' && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setPayExpenseTarget(exp);
                                  setPayExpenseAccountId(activeAccounts[0]?.id || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Pagar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCancelExpense(exp)}
                                aria-label="Cancelar despesa"
                                className="p-1.5 text-[#5C6A7D] hover:text-[#111C2C] rounded"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteExpenseTarget(exp)}
                                aria-label="Eliminar despesa pendente"
                                className="p-1.5 text-[#5C6A7D] hover:text-red-700 rounded"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'receipts' && (
          confirmedReceipts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Receipt className="w-5 h-5" />}
                title="Sem recibos emitidos"
                description="Os recibos oficiais ficam disponíveis automaticamente assim que um pagamento é confirmado."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-medium">N.º Recibo</th>
                    <th className="px-4 py-3 font-medium">Unidade · Pagador</th>
                    <th className="px-4 py-3 font-medium">Método · Ref.</th>
                    <th className="px-4 py-3 font-medium">Data</th>
                    <th className="px-4 py-3 font-medium text-right">Valor</th>
                    <th className="px-4 py-3 font-medium text-right">Comprovativo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {confirmedReceipts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F4F5F7]/60">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-[#111C2C] whitespace-nowrap">
                        {p.receiptNumber || `REC-${p.id.slice(-5).toUpperCase()}`}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#111C2C]">{p.unitLabel || '—'}</p>
                        <p className="text-xs text-[#5C6A7D]">{p.payerName || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-[#26364B] whitespace-nowrap">
                        {PAYMENT_METHOD_LABELS[p.method]} · <span className="font-mono text-xs">{p.referenceCode}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D] whitespace-nowrap">
                        {p.paymentDate}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right text-emerald-700 whitespace-nowrap">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setReceiptTarget(p)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111C2C] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Ver / Imprimir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Modal: Nova Cobrança */}
      <Modal
        open={chargeModalOpen}
        onClose={() => setChargeModalOpen(false)}
        title="Nova cobrança individual"
        subtitle="Emita uma quota, multa, taxa extraordinária ou reserva associada a uma unidade."
      >
        <form onSubmit={(e) => void handleCreateCharge(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select
                required
                value={chargeForm.condominiumId}
                onChange={(e) => setChargeForm({ ...chargeForm, condominiumId: e.target.value, unitKey: '' })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar...</option>
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Unidade (Fracção / Vivenda)</span>
              <select
                required
                value={chargeForm.unitKey}
                onChange={(e) => setChargeForm({ ...chargeForm, unitKey: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar...</option>
                {availableUnitsForCharge.map((u) => (
                  <option key={u.key} value={u.key}>
                    {u.unitLabel} {u.payerName ? `· ${u.payerName}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Tipo de cobrança</span>
              <select
                value={chargeForm.chargeType}
                onChange={(e) => setChargeForm({ ...chargeForm, chargeType: e.target.value as ChargeType })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {Object.entries(CHARGE_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Período (AAAA-MM)</span>
              <input
                type="month"
                required
                value={chargeForm.billingPeriod}
                onChange={(e) => setChargeForm({ ...chargeForm, billingPeriod: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Valor</span>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={chargeForm.amount}
                onChange={(e) => setChargeForm({ ...chargeForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Desconto</span>
              <input
                type="number"
                min="0"
                step="any"
                value={chargeForm.discountAmount}
                onChange={(e) => setChargeForm({ ...chargeForm, discountAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Moeda</span>
              <select
                value={chargeForm.currency}
                onChange={(e) => setChargeForm({ ...chargeForm, currency: e.target.value as CurrencyCode })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="AOA">AOA (Kwanza)</option>
                <option value="USD">USD (Dólar)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data de vencimento</span>
              <input
                type="date"
                required
                value={chargeForm.dueDate}
                onChange={(e) => setChargeForm({ ...chargeForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Descrição</span>
            <input
              type="text"
              value={chargeForm.description}
              onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })}
              placeholder="Ex.: Quota ordinária de manutenção"
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setChargeModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A emitir...' : 'Emitir cobrança'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Geração Automática em Lote */}
      <Modal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        title="Gerar quotas mensais em lote"
        subtitle="Emite automaticamente para todas as fracções e vivendas do condomínio, evitando duplicados no mesmo período."
      >
        <form onSubmit={(e) => void handleBulkGenerate(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select
                required
                value={bulkForm.condominiumId}
                onChange={(e) => setBulkForm({ ...bulkForm, condominiumId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar...</option>
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Período de faturação</span>
              <input
                type="month"
                required
                value={bulkForm.billingPeriod}
                onChange={(e) => setBulkForm({ ...bulkForm, billingPeriod: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data de vencimento</span>
              <input
                type="date"
                required
                value={bulkForm.dueDate}
                onChange={(e) => setBulkForm({ ...bulkForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Critério de cálculo</span>
              <select
                value={bulkForm.mode}
                onChange={(e) => setBulkForm({ ...bulkForm, mode: e.target.value as 'fixed' | 'per_sqm' })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="fixed">Valor fixo por unidade</option>
                <option value="per_sqm">Valor proporcional por m²</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">
                {bulkForm.mode === 'fixed' ? 'Valor por unidade' : 'Valor por m²'}
              </span>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={bulkForm.baseValue}
                onChange={(e) => setBulkForm({ ...bulkForm, baseValue: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Moeda</span>
              <select
                value={bulkForm.currency}
                onChange={(e) => setBulkForm({ ...bulkForm, currency: e.target.value as CurrencyCode })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="AOA">AOA (Kwanza)</option>
                <option value="USD">USD (Dólar)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setBulkModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A gerar...' : 'Gerar quotas'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Nova Despesa */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Registar despesa operacional"
        subtitle="Fica pendente até à liquidação por uma conta bancária ou caixa da tesouraria."
      >
        <form onSubmit={(e) => void handleCreateExpense(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Condomínio</span>
              <select
                required
                value={expenseForm.condominiumId}
                onChange={(e) => setExpenseForm({ ...expenseForm, condominiumId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar...</option>
                {condominiums.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Categoria</span>
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseCategory })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Descrição</span>
              <input
                type="text"
                required
                value={expenseForm.description}
                onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                placeholder="Ex.: Gasóleo para gerador principal"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Fornecedor</span>
              <input
                type="text"
                value={expenseForm.supplierName}
                onChange={(e) => setExpenseForm({ ...expenseForm, supplierName: e.target.value })}
                placeholder="Nome da entidade"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">N.º Documento / Fatura</span>
              <input
                type="text"
                value={expenseForm.documentRef}
                onChange={(e) => setExpenseForm({ ...expenseForm, documentRef: e.target.value })}
                placeholder="Ex.: FT-2026/092"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Valor</span>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Moeda</span>
              <select
                value={expenseForm.currency}
                onChange={(e) => setExpenseForm({ ...expenseForm, currency: e.target.value as CurrencyCode })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="AOA">AOA (Kwanza)</option>
                <option value="USD">USD (Dólar)</option>
                <option value="EUR">EUR (Euro)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data da despesa</span>
              <input
                type="date"
                required
                value={expenseForm.expenseDate}
                onChange={(e) => setExpenseForm({ ...expenseForm, expenseDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Vencimento</span>
              <input
                type="date"
                value={expenseForm.dueDate}
                onChange={(e) => setExpenseForm({ ...expenseForm, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : 'Registar despesa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Liquidar Despesa */}
      <Modal
        open={Boolean(payExpenseTarget)}
        onClose={() => setPayExpenseTarget(null)}
        title="Liquidar despesa"
        subtitle={
          payExpenseTarget
            ? `${payExpenseTarget.description} · ${formatMoney(payExpenseTarget.amount, payExpenseTarget.currency)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmPayExpense(e)} className="space-y-4">
          {activeAccounts.length === 0 ? (
            <p className="text-sm text-red-700">
              Não existem contas bancárias ou caixas ativas. Crie uma conta na área de Tesouraria primeiro.
            </p>
          ) : (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Conta de saída</span>
              <select
                required
                value={payExpenseAccountId}
                onChange={(e) => setPayExpenseAccountId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatMoney(a.currentBalance, a.currency)})
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayExpenseTarget(null)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || activeAccounts.length === 0}
              className="px-4 py-2 text-sm font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-60"
            >
              {busy ? 'A liquidar...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Recibo Imprimível */}
      <Modal
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title="Recibo oficial DOMORA"
        subtitle="Comprovativo validado para arquivo e impressão."
        maxWidthClass="max-w-lg"
      >
        {receiptTarget && (
          <div className="space-y-5">
            <div className="border border-[#E2E6EC] rounded-md p-6 bg-white space-y-4">
              <div className="flex items-start justify-between border-b border-[#E2E6EC] pb-4">
                <div>
                  <p className="text-lg font-semibold tracking-tight text-[#111C2C]">DOMORA</p>
                  <p className="text-xs text-[#5C6A7D]">Intelligent Property Management</p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-wider text-[#8C6D2E] font-medium">Recibo</p>
                  <p className="font-mono text-sm font-semibold text-[#111C2C]">
                    {receiptTarget.receiptNumber || `REC-${receiptTarget.id.slice(-5).toUpperCase()}`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-[#5C6A7D]">Condomínio</p>
                  <p className="font-medium text-[#111C2C]">
                    {condoMap.get(receiptTarget.condominiumId)?.name || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#5C6A7D]">Data do pagamento</p>
                  <p className="font-mono text-[#111C2C]">{receiptTarget.paymentDate}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5C6A7D]">Unidade</p>
                  <p className="font-medium text-[#111C2C]">{receiptTarget.unitLabel || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5C6A7D]">Pagador</p>
                  <p className="font-medium text-[#111C2C]">{receiptTarget.payerName || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5C6A7D]">Método</p>
                  <p className="text-[#111C2C]">{PAYMENT_METHOD_LABELS[receiptTarget.method]}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5C6A7D]">Referência</p>
                  <p className="font-mono text-[#111C2C]">{receiptTarget.referenceCode}</p>
                </div>
              </div>

              <div className="border-t border-[#E2E6EC] pt-4 flex items-center justify-between">
                <span className="text-sm text-[#5C6A7D]">Valor recebido</span>
                <span className="text-xl font-semibold font-mono tabular-nums text-[#111C2C]">
                  {formatMoney(receiptTarget.amount, receiptTarget.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-3 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptTarget(null)}
                className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B]"
              >
                <Printer className="w-4 h-4" />
                Imprimir recibo
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteChargeTarget)}
        title="Eliminar cobrança"
        description={`Tem a certeza que deseja eliminar a cobrança ${deleteChargeTarget?.referenceCode || ''}? Apenas cobranças sem pagamentos registados podem ser removidas.`}
        busy={busy}
        onCancel={() => setDeleteChargeTarget(null)}
        onConfirm={() => void handleConfirmDeleteCharge()}
      />

      <ConfirmDialog
        open={Boolean(deleteExpenseTarget)}
        title="Eliminar despesa pendente"
        description={`Tem a certeza que deseja remover a despesa "${deleteExpenseTarget?.description || ''}"?`}
        busy={busy}
        onCancel={() => setDeleteExpenseTarget(null)}
        onConfirm={() => void handleConfirmDeleteExpense()}
      />
    </div>
  );
}
