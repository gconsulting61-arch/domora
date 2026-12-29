import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FeedbackBanner } from '../components/ui/FeedbackBanner';
import { getFriendlyErrorMessage } from '../services/firestoreErrors';
import { cancelPaymentProof, submitPaymentProof, uploadPortalFile } from '../services/portalService';
import type { Charge, Payment, PaymentMethod, UserProfile } from '../types/domora';
import type { PaymentProof, UnitMembership } from '../types/portal';
import { CHARGE_STATUS_LABELS, CHARGE_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '../utils/constants';
import { ANGOLA_BANKS, formatKz, PROOF_STATUS_COLORS, PROOF_STATUS_LABELS } from './portalUtils';

interface ResidentFinancePageProps {
  profile: UserProfile;
  condominiumName: string;
  activeMembership: UnitMembership | null;
  charges: Charge[];
  payments: Payment[];
  proofs: PaymentProof[];
  onRefresh: () => void;
}

type PrintDocState =
  | { kind: 'receipt'; payment: Payment }
  | { kind: 'statement' }
  | { kind: 'clearance' }
  | null;

export function ResidentFinancePage({
  profile,
  condominiumName,
  activeMembership,
  charges,
  payments,
  proofs,
  onRefresh,
}: ResidentFinancePageProps) {
  const { pathname } = useLocation();
  const activeTab: 'overview' | 'quotas' | 'pagamentos' | 'comprovativos' = pathname.includes('/quotas')
    ? 'quotas'
    : pathname.includes('/pagamentos')
      ? 'pagamentos'
      : pathname.includes('/comprovativos')
        ? 'comprovativos'
        : 'overview';

  const canViewFinance = activeMembership ? activeMembership.permissions.canViewFinance : true;
  const canSubmitProof = activeMembership ? activeMembership.permissions.canSubmitProof : true;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [printDoc, setPrintDoc] = useState<PrintDocState>(null);

  // Proof submission form state
  const openCharges = useMemo(
    () => charges.filter((c) => c.status !== 'paid' && c.status !== 'cancelled'),
    [charges],
  );
  const [selectedChargeId, setSelectedChargeId] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [amount, setAmount] = useState('');
  const [operationDate, setOperationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bankName, setBankName] = useState(ANGOLA_BANKS[0]);
  const [transferRef, setTransferRef] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [showPreviewConfirm, setShowPreviewConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const selectedCharge = useMemo(
    () => openCharges.find((c) => c.id === selectedChargeId) || openCharges[0] || null,
    [openCharges, selectedChargeId],
  );

  const stats = useMemo(() => {
    const pending = openCharges.reduce(
      (s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0)),
      0,
    );
    const overdue = openCharges
      .filter((c) => c.status === 'overdue')
      .reduce((s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0)), 0);
    const paidTotal = payments
      .filter((p) => p.status === 'confirmed')
      .reduce((s, p) => s + (p.amount || 0), 0);
    const inReviewProofs = proofs.filter((p) => p.status === 'pending' || p.status === 'in_review').length;
    return { pending, overdue, paidTotal, inReviewProofs };
  }, [openCharges, payments, proofs]);

  const filteredCharges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return charges
      .filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter))
      .filter(
        (c) =>
          !q ||
          c.referenceCode.toLowerCase().includes(q) ||
          c.billingPeriod.toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q),
      )
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [charges, statusFilter, search]);

  const groupedPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = payments
      .filter(
        (p) =>
          !q ||
          (p.chargeRef || '').toLowerCase().includes(q) ||
          p.referenceCode.toLowerCase().includes(q) ||
          (p.receiptNumber || '').toLowerCase().includes(q) ||
          p.paymentDate.includes(q),
      )
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
    const map = new Map<string, Payment[]>();
    list.forEach((p) => {
      const key = p.paymentDate || 'Sem data';
      map.set(key, [...(map.get(key) || []), p]);
    });
    return Array.from(map.entries());
  }, [payments, search]);

  const handleFileChange = (file: File | null) => {
    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    setSelectedFile(file);
    setFilePreviewUrl(file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
  };

  const handleValidateAndPreview = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedCharge) {
      setFeedback({ type: 'error', message: 'Selecione uma quota ou factura pendente.' });
      return;
    }
    const parsed = Number(amount || selectedCharge.amount - (selectedCharge.paidAmount || 0));
    if (!parsed || parsed <= 0) {
      setFeedback({ type: 'error', message: 'Indique um valor válido superior a zero.' });
      return;
    }
    if (!transferRef.trim()) {
      setFeedback({ type: 'error', message: 'Indique a referência da operação bancária.' });
      return;
    }
    setAmount(String(parsed));
    setShowPreviewConfirm(true);
  };

  const handleConfirmSubmitProof = async () => {
    if (!selectedCharge || !activeMembership && !profile.companyId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      let fileMeta: { url: string; fileName: string; mimeType: string } | null = null;
      if (selectedFile) {
        const uploaded = await uploadPortalFile({
          companyId: selectedCharge.companyId,
          condominiumId: selectedCharge.condominiumId,
          unitId: selectedCharge.unitId,
          folder: 'proofs',
          file: selectedFile,
        });
        fileMeta = { url: uploaded.url, fileName: uploaded.fileName, mimeType: uploaded.mimeType };
      }

      await submitPaymentProof(profile, {
        companyId: selectedCharge.companyId,
        condominiumId: selectedCharge.condominiumId,
        unitId: selectedCharge.unitId,
        unitLabel: selectedCharge.unitLabel,
        chargeId: selectedCharge.id,
        chargeRef: selectedCharge.referenceCode,
        paymentMethod: method,
        amount: Number(amount),
        currency: selectedCharge.currency,
        operationDate,
        bankName,
        transferReference: transferRef,
        notes,
        fileUrl: fileMeta?.url,
        fileName: fileMeta?.fileName,
        fileMimeType: fileMeta?.mimeType,
      });

      setShowPreviewConfirm(false);
      setTransferRef('');
      setNotes('');
      setAmount('');
      handleFileChange(null);
      setFeedback({
        type: 'success',
        message: 'Comprovativo submetido para validação administrativa. Não é considerado pago até aprovação.',
      });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
      setShowPreviewConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelProof = async (proof: PaymentProof) => {
    setFeedback(null);
    try {
      await cancelPaymentProof(profile, proof);
      setFeedback({ type: 'success', message: 'Comprovativo cancelado.' });
      onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  const handlePrefillResubmit = (proof: PaymentProof) => {
    setSelectedChargeId(proof.chargeId);
    setMethod(proof.paymentMethod);
    setAmount(String(proof.amount));
    setBankName(proof.bankName);
    setTransferRef('');
    setNotes(proof.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!canViewFinance) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-8 text-center space-y-2">
        <Receipt className="w-8 h-8 text-[#C5A46D] mx-auto" />
        <h1 className="text-lg font-semibold">Acesso financeiro restrito</h1>
        <p className="text-sm text-[#5C6A7D] dark:text-white/65">
          O seu perfil nesta unidade não possui permissão para consultar quotas ou pagamentos. Contacte a administração ou o proprietário titular.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Finanças</h1>
          <p className="text-sm text-[#5C6A7D] dark:text-white/65">
            Quotas, histórico de pagamentos, recibos e envio de comprovativos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPrintDoc({ kind: 'statement' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-white dark:bg-[#162336] hover:border-[#C5A46D]"
          >
            <FileText className="w-3.5 h-3.5 text-[#C5A46D]" />
            Extracto
          </button>
          {stats.pending === 0 && payments.some((p) => p.status === 'confirmed') && (
            <button
              type="button"
              onClick={() => setPrintDoc({ kind: 'clearance' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Declaração de quitação
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex gap-1 p-1 rounded-xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 overflow-x-auto">
        {[
          { to: '/morador/financas', label: 'Resumo', key: 'overview' },
          { to: '/morador/financas/quotas', label: 'Quotas', key: 'quotas' },
          { to: '/morador/financas/pagamentos', label: 'Pagamentos', key: 'pagamentos' },
          { to: '/morador/financas/comprovativos', label: 'Comprovativos', key: 'comprovativos' },
        ].map((tab) => (
          <Link
            key={tab.key}
            to={tab.to}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === tab.key
                ? 'bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]'
                : 'text-[#5C6A7D] dark:text-white/65 hover:text-[#111C2C] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1">
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Saldo pendente</p>
          <p className="text-lg font-bold font-mono tabular-nums">{formatKz(stats.pending)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1">
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Em atraso</p>
          <p className={`text-lg font-bold font-mono tabular-nums ${stats.overdue > 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>
            {formatKz(stats.overdue)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1">
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Total pago</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatKz(stats.paidTotal)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-4 space-y-1">
          <p className="text-xs text-[#5C6A7D] dark:text-white/60">Em validação</p>
          <p className="text-lg font-bold font-mono tabular-nums">{stats.inReviewProofs}</p>
        </div>
      </div>

      {/* Search bar (for quotas & pagamentos) */}
      {(activeTab === 'quotas' || activeTab === 'pagamentos') && (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Procurar referência, período ou valor..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 focus:outline-none focus:border-[#C5A46D]"
            />
          </div>
          {activeTab === 'quotas' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2.5 text-sm rounded-xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10"
            >
              <option value="all">Todos os estados</option>
              <option value="pending">Pendentes</option>
              <option value="overdue">Em atraso</option>
              <option value="partial">Parciais</option>
              <option value="paid">Pagas</option>
            </select>
          )}
        </div>
      )}

      {/* OVERVIEW OR QUOTAS LIST */}
      {(activeTab === 'overview' || activeTab === 'quotas') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Quotas e cobranças</h2>
            {activeTab === 'overview' && (
              <Link to="/morador/financas/comprovativos" className="text-xs font-semibold text-[#C5A46D] hover:underline">
                Enviar comprovativo
              </Link>
            )}
          </div>
          <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
            {filteredCharges.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6A7D] dark:text-white/60">
                Nenhuma quota ou taxa registada de momento.
              </div>
            ) : (
              filteredCharges.map((c) => {
                const net = Math.max(0, c.amount - (c.discountAmount || 0));
                const balance = Math.max(0, net - (c.paidAmount || 0));
                return (
                  <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {CHARGE_TYPE_LABELS[c.chargeType]} · {c.billingPeriod}
                      </p>
                      <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                        {c.referenceCode} · Vence {c.dueDate} · {CHARGE_STATUS_LABELS[c.status]}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums">
                          {formatKz(balance > 0 ? balance : net, c.currency)}
                        </p>
                        {c.paidAmount > 0 && balance > 0 && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono">
                            Pago: {formatKz(c.paidAmount, c.currency)}
                          </p>
                        )}
                      </div>
                      {balance > 0 && canSubmitProof && (
                        <Link
                          to="/morador/financas/comprovativos"
                          onClick={() => {
                            setSelectedChargeId(c.id);
                            setAmount(String(balance));
                          }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
                        >
                          Pagar
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* PAYMENTS GROUPED HISTORY (inspired by image_4e5cb14c.png) */}
      {(activeTab === 'overview' || activeTab === 'pagamentos') && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold">Pagamentos confirmados</h2>
          {groupedPayments.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-8 text-center text-sm text-[#5C6A7D] dark:text-white/60">
              Ainda não existem pagamentos confirmados para esta unidade.
            </div>
          ) : (
            groupedPayments.map(([dateKey, items]) => (
              <div key={dateKey} className="space-y-2">
                <p className="text-xs font-medium text-[#5C6A7D] dark:text-white/55 px-1">{dateKey}</p>
                <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
                  {items.map((p) => (
                    <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#F6F1E7] dark:bg-[#C5A46D]/15 text-[#111C2C] dark:text-[#C5A46D] flex items-center justify-center shrink-0">
                          {p.status === 'confirmed' ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Clock className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {p.chargeRef || p.referenceCode}
                          </p>
                          <p className="text-xs text-[#5C6A7D] dark:text-white/55 truncate">
                            {PAYMENT_METHOD_LABELS[p.method]} · {p.receiptNumber || p.referenceCode}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-bold font-mono tabular-nums">
                          {formatKz(p.amount, p.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPrintDoc({ kind: 'receipt', payment: p })}
                          aria-label="Descarregar recibo"
                          className="p-2 rounded-lg border border-[#E2E6EC] dark:border-white/15 hover:border-[#C5A46D]"
                        >
                          <Download className="w-4 h-4 text-[#26364B] dark:text-white" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* PAYMENT PROOF SUBMISSION & TRACKING */}
      {activeTab === 'comprovativos' && (
        <div className="space-y-6">
          {canSubmitProof ? (
            <form
              onSubmit={handleValidateAndPreview}
              className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 sm:p-6 space-y-4"
            >
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold">Submeter comprovativo de pagamento</h2>
                <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                  O pagamento só será confirmado após validação pela administração.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Quota / Factura</label>
                  <select
                    value={selectedCharge?.id || ''}
                    onChange={(e) => {
                      const next = openCharges.find((c) => c.id === e.target.value);
                      setSelectedChargeId(e.target.value);
                      if (next) setAmount(String(Math.max(0, next.amount - (next.paidAmount || 0))));
                    }}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  >
                    {openCharges.length === 0 ? (
                      <option value="">Sem quotas pendentes</option>
                    ) : (
                      openCharges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.referenceCode} — {formatKz(Math.max(0, c.amount - (c.paidAmount || 0)), c.currency)}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Método</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Valor transferido</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={amount || (selectedCharge ? String(Math.max(0, selectedCharge.amount - (selectedCharge.paidAmount || 0))) : '')}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Data da operação</label>
                  <input
                    type="date"
                    required
                    value={operationDate}
                    onChange={(e) => setOperationDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Instituição financeira</label>
                  <select
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                  >
                    {ANGOLA_BANKS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Referência da transferência</label>
                  <input
                    type="text"
                    required
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Ex: TRF-88412034"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D] font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#26364B] dark:text-white/80">Observações (opcional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Informações adicionais para a equipa financeira..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2E6EC] dark:border-white/15 bg-[#F4F5F7] dark:bg-[#1A283D]"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-[#26364B] dark:text-white/80">
                  Ficheiro comprovativo (JPG, PNG, WEBP ou PDF — máx. 5 MB)
                </label>
                <label className="flex items-center justify-center gap-2 px-4 py-5 border border-dashed border-[#C5A46D] rounded-xl bg-[#F6F1E7]/40 dark:bg-[#C5A46D]/10 cursor-pointer text-sm hover:bg-[#F6F1E7]/70 transition-colors">
                  <Upload className="w-4 h-4 text-[#C5A46D]" />
                  <span>{selectedFile ? selectedFile.name : 'Anexar comprovativo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  />
                </label>
                {filePreviewUrl && (
                  <img
                    src={filePreviewUrl}
                    alt="Pré-visualização do comprovativo"
                    className="max-h-48 rounded-xl border border-[#E2E6EC] dark:border-white/10 object-contain"
                  />
                )}
              </div>

              <button
                type="submit"
                disabled={openCharges.length === 0}
                className="w-full sm:w-auto px-6 py-3 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] hover:opacity-95 disabled:opacity-50"
              >
                Pré-visualizar e submeter
              </button>
            </form>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 p-5 text-sm text-[#5C6A7D] dark:text-white/65">
              A sua permissão atual permite apenas consultar movimentos financeiros, sem submissão de comprovativos.
            </div>
          )}

          {/* Proof history */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Comprovativos submetidos</h2>
            <div className="rounded-2xl bg-white dark:bg-[#162336] border border-[#E2E6EC] dark:border-white/10 divide-y divide-[#E2E6EC] dark:divide-white/10 overflow-hidden">
              {proofs.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#5C6A7D] dark:text-white/60">
                  Ainda não submeteu nenhum comprovativo.
                </div>
              ) : (
                proofs.map((prf) => (
                  <div key={prf.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold">
                        {prf.chargeRef} · {formatKz(prf.amount, prf.currency)}
                      </p>
                      <p className="text-xs text-[#5C6A7D] dark:text-white/60">
                        {prf.bankName} · Ref: {prf.transferReference} · {prf.operationDate}
                      </p>
                      <p className={`text-xs font-medium ${PROOF_STATUS_COLORS[prf.status]}`}>
                        {PROOF_STATUS_LABELS[prf.status]}
                        {prf.receiptNumber ? ` · Recibo ${prf.receiptNumber}` : ''}
                      </p>
                      {prf.reviewNote && (
                        <p className="text-xs text-[#5C6A7D] dark:text-white/70">
                          Nota: {prf.reviewNote}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {prf.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleCancelProof(prf)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancelar
                        </button>
                      )}
                      {prf.status === 'rejected' && canSubmitProof && (
                        <button
                          type="button"
                          onClick={() => handlePrefillResubmit(prf)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Reenviar
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Confirm Preview Modal before submitting proof */}
      {showPreviewConfirm && selectedCharge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-[#111C2C] text-[#111C2C] dark:text-white rounded-3xl p-6 space-y-5 shadow-2xl border border-[#E2E6EC] dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Confirmar submissão</h3>
              <button type="button" onClick={() => setShowPreviewConfirm(false)} className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Quota</dt><dd className="font-mono font-semibold">{selectedCharge.referenceCode}</dd></div>
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Valor</dt><dd className="font-mono font-semibold">{formatKz(Number(amount), selectedCharge.currency)}</dd></div>
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Data</dt><dd>{operationDate}</dd></div>
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Banco</dt><dd className="text-right">{bankName}</dd></div>
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Referência</dt><dd className="font-mono">{transferRef}</dd></div>
              <div className="flex justify-between"><dt className="text-[#5C6A7D] dark:text-white/60">Anexo</dt><dd className="truncate max-w-[180px]">{selectedFile?.name || 'Sem ficheiro'}</dd></div>
            </dl>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowPreviewConfirm(false)}
                className="flex-1 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E2E6EC] dark:border-white/15"
              >
                Rever
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmSubmitProof()}
                className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#111C2C] text-white dark:bg-[#C5A46D] dark:text-[#111C2C] disabled:opacity-60"
              >
                {submitting ? 'A enviar...' : 'Confirmar envio'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Financial Document Modal (Receipt / Statement / Clearance) */}
      {printDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white text-[#111C2C] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-semibold">Pré-visualização para PDF</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#111C2C] text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir / Guardar PDF
                </button>
                <button type="button" onClick={() => setPrintDoc(null)} className="p-2 rounded-full bg-[#F4F5F7]">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="domora-print-area space-y-6 border border-[#E2E6EC] rounded-2xl p-6">
              <div className="flex items-start justify-between border-b border-[#E2E6EC] pb-4">
                <div>
                  <p className="font-display text-lg font-bold tracking-[0.14em]">DOMORA</p>
                  <p className="text-xs text-[#5C6A7D]">{condominiumName}</p>
                </div>
                <div className="text-right text-xs text-[#5C6A7D]">
                  <p className="font-semibold text-[#111C2C]">
                    {printDoc.kind === 'receipt'
                      ? `Recibo ${printDoc.payment.receiptNumber || printDoc.payment.referenceCode}`
                      : printDoc.kind === 'clearance'
                        ? 'Declaração de Quitação'
                        : 'Extracto de Conta Corrente'}
                  </p>
                  <p>Emissão: {new Date().toISOString().slice(0, 10)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[#5C6A7D]">Morador</p>
                  <p className="font-semibold">{profile.displayName}</p>
                  <p>{profile.email}</p>
                </div>
                <div className="text-right">
                  <p className="text-[#5C6A7D]">Unidade</p>
                  <p className="font-semibold">{activeMembership?.unitLabel || '—'}</p>
                </div>
              </div>

              {printDoc.kind === 'receipt' && (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between py-2 border-b border-[#E2E6EC]">
                    <span>Quota / Referência</span>
                    <span className="font-mono">{printDoc.payment.chargeRef || printDoc.payment.referenceCode}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-[#E2E6EC]">
                    <span>Data do pagamento</span>
                    <span>{printDoc.payment.paymentDate}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-[#E2E6EC]">
                    <span>Método</span>
                    <span>{PAYMENT_METHOD_LABELS[printDoc.payment.method]}</span>
                  </div>
                  <div className="flex justify-between py-3 text-base font-bold">
                    <span>Total liquidado</span>
                    <span className="font-mono tabular-nums">{formatKz(printDoc.payment.amount, printDoc.payment.currency)}</span>
                  </div>
                </div>
              )}

              {printDoc.kind === 'statement' && (
                <div className="space-y-4">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-[#E2E6EC] text-[#5C6A7D]">
                        <th className="py-2">Referência</th>
                        <th className="py-2">Período</th>
                        <th className="py-2">Vencimento</th>
                        <th className="py-2 text-right">Valor</th>
                        <th className="py-2 text-right">Pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E6EC]">
                      {charges.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2 font-mono">{c.referenceCode}</td>
                          <td className="py-2">{c.billingPeriod}</td>
                          <td className="py-2">{c.dueDate}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{formatKz(c.amount, c.currency)}</td>
                          <td className="py-2 text-right font-mono tabular-nums">{formatKz(c.paidAmount || 0, c.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="flex justify-between pt-3 border-t border-[#E2E6EC] text-sm font-bold">
                    <span>Saldo pendente atual</span>
                    <span className="font-mono tabular-nums">{formatKz(stats.pending)}</span>
                  </div>
                </div>
              )}

              {printDoc.kind === 'clearance' && (
                <p className="text-sm leading-relaxed py-4">
                  Para os devidos efeitos, certifica-se que a unidade <strong>{activeMembership?.unitLabel || '—'}</strong> do condomínio <strong>{condominiumName}</strong>, associada a <strong>{profile.displayName}</strong>, não apresenta quotas ou valores em atraso até à presente data ({new Date().toISOString().slice(0, 10)}).
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
