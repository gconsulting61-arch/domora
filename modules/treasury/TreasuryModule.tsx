import {
  Landmark,
  Lock,
  Pencil,
  Plus,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import { createBankAccount, updateBankAccount } from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  BankAccount,
  Company,
  Condominium,
  CurrencyCode,
  Expense,
  TreasuryTransaction,
  UserProfile,
} from '../../types/domora';
import {
  EXPENSE_CATEGORY_LABELS,
  TREASURY_TX_LABELS,
  formatMoney,
} from '../../utils/constants';

interface TreasuryModuleProps {
  profile: UserProfile;
  companies: Company[];
  condominiums: Condominium[];
  bankAccounts: BankAccount[];
  expenses: Expense[];
  transactions: TreasuryTransaction[];
  onRefresh: () => Promise<void>;
}

const CHART_COLORS = ['#111C2C', '#C5A46D', '#26364B', '#5C6A7D', '#8C6D2E', '#0F766E'];

export function TreasuryModule({
  profile,
  companies,
  condominiums,
  bankAccounts,
  expenses,
  transactions,
  onRefresh,
}: TreasuryModuleProps) {
  const canManageFinance =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager' ||
    profile.role === 'finance_director';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    companyId: profile.companyId || companies[0]?.id || '',
    condominiumId: '',
    name: '',
    bankName: '',
    accountNumber: '',
    iban: '',
    accountType: 'bank' as 'bank' | 'cash',
    currency: 'AOA' as CurrencyCode,
    initialBalance: '0',
    status: 'active' as 'active' | 'inactive',
  });

  const stats = useMemo(() => {
    const active = bankAccounts.filter((a) => a.status === 'active').length;
    const totalBalance = bankAccounts
      .filter((a) => a.status === 'active' && a.currency === 'AOA')
      .reduce((s, a) => s + (a.currentBalance || 0), 0);
    const inflows = transactions
      .filter((t) => t.txType === 'income' && t.currency === 'AOA')
      .reduce((s, t) => s + t.amount, 0);
    const outflows = transactions
      .filter((t) => (t.txType === 'expense' || t.txType === 'reversal') && t.currency === 'AOA')
      .reduce((s, t) => s + t.amount, 0);
    return { active, totalBalance, inflows, outflows };
  }, [bankAccounts, transactions]);

  const cashflowChartData = useMemo(() => {
    const byMonth = new Map<string, { month: string; Entradas: number; Saidas: number }>();
    transactions
      .filter((t) => t.currency === 'AOA')
      .forEach((t) => {
        const month = (t.txDate || '').slice(0, 7) || '—';
        const cur = byMonth.get(month) || { month, Entradas: 0, Saidas: 0 };
        if (t.txType === 'income') cur.Entradas += t.amount;
        else cur.Saidas += t.amount;
        byMonth.set(month, cur);
      });
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [transactions]);

  const expenseCategoryData = useMemo(() => {
    const byCat = new Map<string, number>();
    expenses
      .filter((e) => e.status === 'paid' && e.currency === 'AOA')
      .forEach((e) => {
        const label = EXPENSE_CATEGORY_LABELS[e.category] || e.category;
        byCat.set(label, (byCat.get(label) || 0) + e.amount);
      });
    return Array.from(byCat.entries()).map(([name, value]) => ({ name, value }));
  }, [expenses]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      companyId: profile.companyId || companies[0]?.id || '',
      condominiumId: '',
      name: '',
      bankName: '',
      accountNumber: '',
      iban: '',
      accountType: 'bank',
      currency: 'AOA',
      initialBalance: '0',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (acc: BankAccount) => {
    setEditing(acc);
    setForm({
      companyId: acc.companyId,
      condominiumId: acc.condominiumId || '',
      name: acc.name,
      bankName: acc.bankName || '',
      accountNumber: acc.accountNumber || '',
      iban: acc.iban || '',
      accountType: acc.accountType,
      currency: acc.currency,
      initialBalance: String(acc.initialBalance),
      status: acc.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const companyId = form.companyId || profile.companyId || companies[0]?.id || '';
    if (!companyId) {
      setFeedback({ type: 'error', message: 'Empresa ativa não encontrada.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      if (editing) {
        await updateBankAccount(profile, editing.id, editing.companyId, {
          name: form.name,
          bankName: form.bankName,
          accountNumber: form.accountNumber,
          iban: form.iban,
          status: form.status,
        });
        setFeedback({ type: 'success', message: 'Conta atualizada com sucesso.' });
      } else {
        await createBankAccount(profile, {
          companyId,
          condominiumId: form.condominiumId,
          name: form.name,
          bankName: form.bankName,
          accountNumber: form.accountNumber,
          iban: form.iban,
          accountType: form.accountType,
          currency: form.currency,
          initialBalance: Number(form.initialBalance) || 0,
          status: form.status,
        });
        setFeedback({ type: 'success', message: 'Conta adicionada à tesouraria.' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!canManageFinance) {
    return (
      <EmptyState
        icon={<Lock className="w-5 h-5" />}
        title="Acesso reservado à gestão financeira"
        description="A visualização de contas bancárias, saldos e razão de tesouraria é exclusiva para administradores e diretores financeiros."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#8C6D2E] uppercase tracking-[0.14em]">
            Tesouraria e Contas
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C] mt-1">
            Tesouraria e Fluxo de Caixa
          </h1>
          <p className="text-sm text-[#5C6A7D] mt-1">
            Saldos bancários, caixas operacionais, distribuição de despesas e razão de movimentos imutável.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#111C2C] rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nova conta / caixa
        </button>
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
          <p className="text-xs font-medium text-[#5C6A7D]">Saldo disponível (AOA)</p>
          <p className="text-2xl font-semibold text-[#111C2C] mt-2 font-mono tabular-nums">
            {formatMoney(stats.totalBalance, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Entradas registadas (AOA)</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">
            {formatMoney(stats.inflows, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Saídas e estornos (AOA)</p>
          <p className="text-2xl font-semibold text-red-700 mt-2 font-mono tabular-nums">
            {formatMoney(stats.outflows, 'AOA')}
          </p>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <p className="text-xs font-medium text-[#5C6A7D]">Contas ativas</p>
          <p className="text-2xl font-semibold text-[#26364B] mt-2 font-mono tabular-nums">
            {stats.active}
          </p>
        </div>
      </div>

      {/* Accounts grid */}
      {bankAccounts.length === 0 ? (
        <EmptyState
          icon={<Landmark className="w-5 h-5" />}
          title="Sem contas configuradas"
          description="Adicione as suas contas bancárias (BAI, BFA, BIC, etc.) ou caixas internas para receber pagamentos e liquidar despesas."
          actionLabel="Adicionar primeira conta"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {bankAccounts.map((acc) => (
            <div key={acc.id} className="bg-white border border-[#E2E6EC] rounded-lg p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-[#F4F5F7] text-[#111C2C] flex items-center justify-center shrink-0">
                    {acc.accountType === 'bank' ? <Landmark className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#111C2C] truncate">{acc.name}</h3>
                    <p className="text-xs text-[#5C6A7D] truncate">
                      {acc.bankName || (acc.accountType === 'cash' ? 'Caixa interno' : 'Banco')} · {acc.currency}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(acc)}
                  aria-label="Editar conta"
                  className="p-1.5 text-[#5C6A7D] hover:text-[#111C2C] rounded"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1">
                <p className="text-2xl font-semibold font-mono tabular-nums text-[#111C2C]">
                  {formatMoney(acc.currentBalance, acc.currency)}
                </p>
                <p className="text-xs font-mono text-[#5C6A7D] truncate">
                  {acc.iban || acc.accountNumber || 'Sem IBAN / número registado'}
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#E2E6EC] text-xs text-[#5C6A7D]">
                <span>Inicial: {formatMoney(acc.initialBalance, acc.currency)}</span>
                <span className={acc.status === 'active' ? 'text-emerald-700 font-medium' : 'text-[#5C6A7D]'}>
                  {acc.status === 'active' ? 'Ativa' : 'Inativa'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <h2 className="text-sm font-semibold text-[#111C2C] mb-4">
            Entradas vs Saídas por mês (AOA)
          </h2>
          {cashflowChartData.length === 0 ? (
            <p className="text-sm text-[#5C6A7D] py-12 text-center">
              Sem movimentos financeiros registados para apresentar gráfico.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cashflowChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5C6A7D' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#5C6A7D' }} />
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val) || 0, 'AOA')}
                    contentStyle={{ borderColor: '#E2E6EC', borderRadius: 6, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Entradas" fill="#111C2C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Saidas" name="Saídas" fill="#C5A46D" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5">
          <h2 className="text-sm font-semibold text-[#111C2C] mb-4">
            Despesas pagas por categoria (AOA)
          </h2>
          {expenseCategoryData.length === 0 ? (
            <p className="text-sm text-[#5C6A7D] py-12 text-center">
              Sem despesas liquidadas para análise por categoria.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseCategoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={84}
                    innerRadius={44}
                  >
                    {expenseCategoryData.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatMoney(Number(val) || 0, 'AOA')}
                    contentStyle={{ borderColor: '#E2E6EC', borderRadius: 6, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Immutable Ledger */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111C2C]">
              Razão de tesouraria imutável
            </h2>
            <p className="text-xs text-[#5C6A7D] mt-0.5">
              Registos estritamente cumulativos (apenas leitura após lançamento).
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#5C6A7D]">
            <Lock className="w-3.5 h-3.5 text-[#C5A46D]" />
            Auditoria ativa
          </span>
        </div>

        {transactions.length === 0 ? (
          <p className="text-sm text-[#5C6A7D] py-10 text-center">
            Nenhum movimento lançado até ao momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F4F5F7] text-[#5C6A7D] text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-medium">Data</th>
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 font-medium">Conta</th>
                  <th className="px-4 py-3 font-medium">Descrição · Ref.</th>
                  <th className="px-4 py-3 font-medium text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F4F5F7]/60">
                    <td className="px-4 py-3 font-mono text-xs text-[#5C6A7D] whitespace-nowrap">
                      {t.txDate}
                    </td>
                    <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${
                      t.txType === 'income' ? 'text-emerald-700' : 'text-red-700'
                    }`}>
                      {TREASURY_TX_LABELS[t.txType]}
                    </td>
                    <td className="px-4 py-3 text-[#26364B] whitespace-nowrap">
                      {t.bankAccountName || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[#111C2C]">{t.description}</p>
                      <p className="text-xs font-mono text-[#5C6A7D]">{t.referenceCode || '—'}</p>
                    </td>
                    <td className={`px-4 py-3 font-mono tabular-nums text-right whitespace-nowrap font-medium ${
                      t.txType === 'income' ? 'text-emerald-700' : 'text-red-700'
                    }`}>
                      {t.txType === 'income' ? '+' : '-'}{formatMoney(t.amount, t.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Criar / Editar Conta */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar conta' : 'Nova conta bancária ou caixa'}
        subtitle="Configure os dados institucionais e o saldo inicial para controlo de tesouraria."
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Designação da conta</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex.: Conta Corrente BAI Principal"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </label>
            {!editing && (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#26364B]">Tipo</span>
                  <select
                    value={form.accountType}
                    onChange={(e) => setForm({ ...form, accountType: e.target.value as 'bank' | 'cash' })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
                  >
                    <option value="bank">Conta bancária</option>
                    <option value="cash">Caixa operacional</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#26364B]">Moeda</span>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
                  >
                    <option value="AOA">AOA (Kwanza)</option>
                    <option value="USD">USD (Dólar)</option>
                    <option value="EUR">EUR (Euro)</option>
                  </select>
                </label>
              </>
            )}
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">Instituição bancária</span>
              <input
                type="text"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                placeholder="Ex.: BAI, BFA, Millennium Atlântico"
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26364B]">N.º de conta</span>
              <input
                type="text"
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">IBAN</span>
              <input
                type="text"
                value={form.iban}
                onChange={(e) => setForm({ ...form, iban: e.target.value })}
                placeholder="AO06 ..."
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </label>
            {!editing && (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#26364B]">Condomínio associado (opcional)</span>
                  <select
                    value={form.condominiumId}
                    onChange={(e) => setForm({ ...form, condominiumId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
                  >
                    <option value="">Geral da empresa</option>
                    {condominiums.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#26364B]">Saldo inicial</span>
                  <input
                    type="number"
                    step="any"
                    value={form.initialBalance}
                    onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono tabular-nums"
                  />
                </label>
              </>
            )}
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-[#26364B]">Estado</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white"
              >
                <option value="active">Ativa</option>
                <option value="inactive">Inativa</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : editing ? 'Guardar alterações' : 'Criar conta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
