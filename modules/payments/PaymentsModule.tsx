import {
  CheckCircle2,
  CreditCard,
  Plus,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  confirmPayment,
  createPayment,
  reversePayment,
  updatePaymentStatus,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  BankAccount,
  Charge,
  Payment,
  PaymentMethod,
  PaymentStatus,
  UserProfile,
} from '../../types/domora';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatMoney,
} from '../../utils/constants';

interface PaymentsModuleProps {
  profile: UserProfile;
  charges: Charge[];
  payments: Payment[];
  bankAccounts: BankAccount[];
  onRefresh: () => Promise<void>;
}

const STATUS_STYLE: Record<PaymentStatus, string> = {
  pending: 'text-[#8C6D2E]',
  processing: 'text-[#26364B]',
  confirmed: 'text-emerald-700',
  failed: 'text-red-700',
  cancelled: 'text-[#5C6A7D]',
  reversed: 'text-red-800',
};

export function PaymentsModule({
  profile,
  charges,
  payments,
  bankAccounts,
  onRefresh,
}: PaymentsModuleProps) {
  const canManageFinance =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'finance_director';

  const [methodFilter, setMethodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [registerOpen, setRegisterOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<Payment | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const openCharges = useMemo(
    () => charges.filter((c) => c.status !== 'paid' && c.status !== 'cancelled'),
    [charges],
  );
  const activeAccounts = useMemo(
    () => bankAccounts.filter((a) => a.status === 'active'),
    [bankAccounts],
  );
  const chargeMap = useMemo(() => new Map(charges.map((c) => [c.id, c])), [charges]);
  const accountMap = useMemo(() => new Map(bankAccounts.map((a) => [a.id, a])), [bankAccounts]);

  const [form, setForm] = useState({
    chargeId: openCharges[0]?.id || '',
    amount: '',
    method: 'multicaixa_express' as PaymentMethod,
    paymentDate: today,
    referenceCode: '',
    proofReference: '',
    notes: '',
    bankAccountId: activeAccounts[0]?.id || '',
    confirmImmediately: false,
  });

  const [confirmForm, setConfirmForm] = useState({
    bankAccountId: activeAccounts[0]?.id || '',
    receiptNumber: '',
    notes: '',
  });

  const [reverseReason, setReverseReason] = useState('');

  const requiresValidation = form.method === 'bank_transfer' || form.method === 'deposit';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.method !== methodFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.referenceCode.toLowerCase().includes(q) ||
        (p.receiptNumber || '').toLowerCase().includes(q) ||
        (p.unitLabel || '').toLowerCase().includes(q) ||
        (p.payerName || '').toLowerCase().includes(q) ||
        (p.chargeRef || '').toLowerCase().includes(q)
      );
    });
  }, [payments, methodFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    const confirmedCount = payments.filter((p) => p.status === 'confirmed').length;
    const pendingCount = payments.filter((p) => p.status === 'pending' || p.status === 'processing').length;
    const reversedCount = payments.filter((p) => p.status === 'reversed').length;
    const confirmedTotal = payments
      .filter((p) => p.status === 'confirmed' && p.currency === 'AOA')
      .reduce((s, p) => s + p.amount, 0);
    return { confirmedCount, pendingCount, reversedCount, confirmedTotal };
  }, [payments]);

  const handleOpenRegister = () => {
    const firstOpen = openCharges[0];
    setForm({
      chargeId: firstOpen?.id || '',
      amount: firstOpen
        ? String(Math.max(0, firstOpen.amount - (firstOpen.discountAmount || 0) - (firstOpen.paidAmount || 0)))
        : '',
      method: 'multicaixa_express',
      paymentDate: today,
      referenceCode: '',
      proofReference: '',
      notes: '',
      bankAccountId: activeAccounts[0]?.id || '',
      confirmImmediately: false,
    });
    setRegisterOpen(true);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const charge = chargeMap.get(form.chargeId);
    if (!charge) {
      setFeedback({ type: 'error', message: 'Selecione uma cobrança válida.' });
      return;
    }
    const amount = Number(form.amount);
    if (!amount || amount <= 0) {
      setFeedback({ type: 'error', message: 'Indique um valor de pagamento superior a zero.' });
      return;
    }

    const bankAccount = activeAccounts.find((a) => a.id === form.bankAccountId);
    setBusy(true);
    setFeedback(null);
    try {
      await createPayment(profile, {
        charge,
        amount,
        method: form.method,
        paymentDate: form.paymentDate,
        referenceCode: form.referenceCode,
        proofReference: form.proofReference,
        notes: form.notes,
        bankAccount,
        confirmImmediately: !requiresValidation && form.confirmImmediately,
      });
      setRegisterOpen(false);
      await onRefresh();
      setFeedback({
        type: 'success',
        message:
          !requiresValidation && form.confirmImmediately && bankAccount
            ? 'Pagamento confirmado, recibo emitido e entrada lançada na tesouraria.'
            : 'Pagamento registado como pendente de validação administrativa.',
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    const charge = chargeMap.get(confirmTarget.chargeId);
    const bankAccount = activeAccounts.find((a) => a.id === confirmForm.bankAccountId);
    if (!charge || !bankAccount) {
      setFeedback({ type: 'error', message: 'Selecione a conta de destino para validar o recebimento.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await confirmPayment(profile, {
        payment: confirmTarget,
        charge,
        bankAccount,
        receiptNumber: confirmForm.receiptNumber,
        notes: confirmForm.notes,
      });
      setConfirmTarget(null);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Pagamento ${confirmTarget.referenceCode} confirmado e registado em tesouraria.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (payment: Payment, status: 'processing' | 'failed' | 'cancelled') => {
    setBusy(true);
    setFeedback(null);
    try {
      await updatePaymentStatus(profile, payment, status);
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Estado alterado para "${PAYMENT_STATUS_LABELS[status]}".`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 5) {
      setFeedback({ type: 'error', message: 'Documente o motivo do estorno (mínimo 5 caracteres).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const charge = chargeMap.get(reverseTarget.chargeId);
      const bankAccount = reverseTarget.bankAccountId ? accountMap.get(reverseTarget.bankAccountId) : undefined;
      await reversePayment(profile, {
        payment: reverseTarget,
        charge,
        bankAccount,
        reason: reverseReason,
      });
      setReverseTarget(null);
      setReverseReason('');
      await onRefresh();
      setFeedback({
        type: 'success',
        message: `Estorno registado com sucesso para ${reverseTarget.referenceCode}. Histórico mantido na auditoria.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8C6D2E] uppercase tracking-[0.14em]">
            DOMORA Payments
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C] mt-1">
            Pagamentos e Validação
          </h1>
          <p className="text-sm text-[#5C6A7D] mt-1">
            Multicaixa Express, referências, transferências e depósitos com validação administrativa obrigatória e estorno auditável.
          </p>
        </div>

        {canManageFinance && (
          <button
            type="button"
            disabled={openCharges.length === 0}
            onClick={handleOpenRegister}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#111C2C] rounded-md hover:bg-[#26364B] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Registar pagamento
          </button>
        )}
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Security note */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-[#26364B]">
        <ShieldCheck className="w-4 h-4 text-[#C5A46D] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Transferências bancárias e depósitos iniciam sempre com estado <span className="font-semibold">Pendente</span> e nunca são confirmados automaticamente por comprovativos. Pagamentos confirmados não podem ser eliminados — apenas estornados com motivo documentado.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Total confirmado (AOA)</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">
            {formatMoney(kpis.confirmedTotal, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Pagamentos confirmados</p>
          <p className="text-2xl font-semibold text-[#111C2C] mt-2 font-mono tabular-nums">
            {kpis.confirmedCount}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Pendentes de validação</p>
          <p className="text-2xl font-semibold text-[#8C6D2E] mt-2 font-mono tabular-nums">
            {kpis.pendingCount}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Estornados</p>
          <p className="text-2xl font-semibold text-red-700 mt-2 font-mono tabular-nums">
            {kpis.reversedCount}
          </p>
        </div>
      </div>

      {/* Filters + Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E6EC]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              <option value="all">Todos os métodos</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md bg-white"
            >
              <option value="all">Todos os estados</option>
              {Object.entries(PAYMENT_STATUS_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>{lbl}</option>
              ))}
            </select>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar ref., recibo ou unidade..."
            className="px-3 py-1.5 text-sm border border-[#E2E6EC] rounded-md w-60 focus:outline-none focus:border-[#26364B]"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CreditCard className="w-5 h-5" />}
              title="Sem pagamentos registados"
              description="Registe recebimentos por Multicaixa Express, referência, transferência ou pagamento presencial associados às cobranças abertas."
              actionLabel={canManageFinance && openCharges.length > 0 ? 'Registar pagamento' : undefined}
              onAction={handleOpenRegister}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-medium">Data · Ref.</th>
                  <th className="px-4 py-3 font-medium">Unidade · Cobrança</th>
                  <th className="px-4 py-3 font-medium">Método · Comprovativo</th>
                  <th className="px-4 py-3 font-medium text-right">Valor</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F4F5F7]/60">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-mono text-xs text-[#111C2C] font-medium">{p.referenceCode}</p>
                      <p className="font-mono text-xs text-[#5C6A7D]">{p.paymentDate}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#111C2C]">{p.unitLabel || '—'}</p>
                      <p className="text-xs text-[#5C6A7D]">
                        {p.chargeRef || '—'} · {p.payerName || 'Pagador não indicado'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[#26364B]">{PAYMENT_METHOD_LABELS[p.method]}</p>
                      <p className="text-xs text-[#5C6A7D]">
                        {p.receiptNumber ? `Recibo ${p.receiptNumber}` : p.proofReference || 'Sem ref. adicional'}
                      </p>
                      {p.reversalReason && (
                        <p className="text-xs text-red-700 mt-0.5">Estorno: {p.reversalReason}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-right text-[#111C2C] whitespace-nowrap">
                      {formatMoney(p.amount, p.currency)}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[p.status]}`}>
                      {PAYMENT_STATUS_LABELS[p.status]}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canManageFinance && (p.status === 'pending' || p.status === 'processing') && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmTarget(p);
                              setConfirmForm({
                                bankAccountId: activeAccounts[0]?.id || '',
                                receiptNumber: '',
                                notes: p.notes || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirmar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStatusChange(p, 'cancelled')}
                            aria-label="Cancelar pagamento"
                            className="p-1.5 text-[#5C6A7D] hover:text-red-700 rounded"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      {canManageFinance && p.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReverseTarget(p);
                            setReverseReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-800 border border-red-200 rounded hover:bg-red-50 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Estornar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Registar Pagamento */}
      <Modal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Registar pagamento"
        subtitle="Associe o recebimento a uma cobrança em aberto."
      >
        <form onSubmit={(e) => void handleRegister(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Cobrança em aberto</span>
              <select
                required
                value={form.chargeId}
                onChange={(e) => {
                  const selected = chargeMap.get(e.target.value);
                  const balance = selected
                    ? Math.max(0, selected.amount - (selected.discountAmount || 0) - (selected.paidAmount || 0))
                    : 0;
                  setForm({
                    ...form,
                    chargeId: e.target.value,
                    amount: balance > 0 ? String(balance) : '',
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="">Selecionar...</option>
                {openCharges.map((c) => {
                  const due = Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0));
                  return (
                    <option key={c.id} value={c.id}>
                      {c.referenceCode} · {c.unitLabel} (Em dívida: {formatMoney(due, c.currency)})
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Método de pagamento</span>
              <select
                value={form.method}
                onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Valor recebido</span>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Data do pagamento</span>
              <input
                type="date"
                required
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Referência interna / entidade</span>
              <input
                type="text"
                value={form.referenceCode}
                onChange={(e) => setForm({ ...form, referenceCode: e.target.value })}
                placeholder="Gerada se vazio"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Referência do comprovativo</span>
              <input
                type="text"
                value={form.proofReference}
                onChange={(e) => setForm({ ...form, proofReference: e.target.value })}
                placeholder="Ex.: Comprovativo BFA #99218 / ID Multicaixa"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </label>
          </div>

          {requiresValidation ? (
            <p className="text-xs text-[#8C6D2E] bg-[#F4F5F7] border border-[#E2E6EC] rounded-md px-3 py-2">
              Este método exige validação administrativa posterior. O pagamento será gravado como <span className="font-semibold">Pendente</span>.
            </p>
          ) : (
            <div className="space-y-3 bg-[#F4F5F7] border border-[#E2E6EC] rounded-md p-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[#111C2C]">
                <input
                  type="checkbox"
                  checked={form.confirmImmediately}
                  onChange={(e) => setForm({ ...form, confirmImmediately: e.target.checked })}
                  disabled={activeAccounts.length === 0}
                />
                Confirmar imediatamente e lançar na tesouraria
              </label>
              {form.confirmImmediately && activeAccounts.length > 0 && (
                <select
                  value={form.bankAccountId}
                  onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRegisterOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A registar...' : 'Guardar pagamento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirmar Pagamento */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="Validar e confirmar pagamento"
        subtitle={
          confirmTarget
            ? `${confirmTarget.referenceCode} · ${formatMoney(confirmTarget.amount, confirmTarget.currency)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmSubmit(e)} className="space-y-4">
          {activeAccounts.length === 0 ? (
            <p className="text-sm text-red-700">
              Crie uma conta bancária ou caixa ativa na Tesouraria antes de confirmar pagamentos.
            </p>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#26364B]">Conta de destino</span>
                <select
                  required
                  value={confirmForm.bankAccountId}
                  onChange={(e) => setConfirmForm({ ...confirmForm, bankAccountId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.currentBalance, a.currency)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#26364B]">N.º do recibo (opcional)</span>
                <input
                  type="text"
                  value={confirmForm.receiptNumber}
                  onChange={(e) => setConfirmForm({ ...confirmForm, receiptNumber: e.target.value })}
                  placeholder="Gerado automaticamente se vazio"
                  className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
                />
              </label>
            </>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setConfirmTarget(null)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || activeAccounts.length === 0}
              className="px-4 py-2 text-sm font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-60"
            >
              {busy ? 'A confirmar...' : 'Confirmar recebimento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Estorno Documentado */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Estornar pagamento confirmado"
        subtitle={
          reverseTarget
            ? `${reverseTarget.referenceCode} · ${formatMoney(reverseTarget.amount, reverseTarget.currency)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleReverseSubmit(e)} className="space-y-4">
          <p className="text-xs text-[#5C6A7D] leading-relaxed">
            O registo original nunca é eliminado. Este estorno repõe o saldo em dívida na cobrança e gera um movimento de estorno imutável na tesouraria.
          </p>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#26364B]">Motivo documentado do estorno</span>
            <textarea
              required
              rows={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Ex.: Transferência devolvida pelo banco por divergência de IBAN."
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
            />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReverseTarget(null)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-red-700 text-white rounded-md hover:bg-red-800 disabled:opacity-60"
            >
              {busy ? 'A estornar...' : 'Confirmar estorno'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
