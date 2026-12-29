import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Copy,
  Download,
  FilePenLine,
  MessageSquareText,
  Printer,
  Send,
  TrendingUp,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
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
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import type { WorkspaceData } from '../../services/domoraService';
import { auth } from '../../services/firebase';
import type { CurrencyCode, UserProfile } from '../../types/domora';
import {
  EXPENSE_CATEGORY_LABELS,
  formatMoney,
} from '../../utils/constants';

interface AnalyticsAIModuleProps {
  profile: UserProfile;
  data: WorkspaceData;
}

interface ExecutiveBriefing {
  healthScoreLabel: 'Excelente' | 'Estável' | 'Atenção' | 'Crítico';
  executiveSummary: string;
  risks: { title: string; severity: 'alta' | 'média' | 'baixa'; detail: string; action: string }[];
  opportunities: { title: string; detail: string; expectedImpact: string }[];
  actionPlan: string[];
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const PIE_COLORS = ['#0F766E', '#C5A46D', '#26364B', '#BE123C', '#94A3B8'];

const DRAFT_KINDS = [
  { value: 'assembly', label: 'Convocatória de assembleia' },
  { value: 'maintenance', label: 'Aviso de manutenção programada' },
  { value: 'overdue_reminder', label: 'Lembrete de quota em atraso' },
  { value: 'request_reply', label: 'Resposta a pedido de morador' },
  { value: 'general_notice', label: 'Comunicado geral' },
] as const;

const QUICK_PROMPTS = [
  'Onde está o maior risco financeiro neste momento?',
  'Como podemos melhorar a taxa de cobrança nos próximos 30 dias?',
  'Prepara um resumo de 4 pontos para a reunião de administração.',
  'Quais são as prioridades operacionais de manutenção e segurança?',
];

export function AnalyticsAIModule({ profile, data }: AnalyticsAIModuleProps) {
  const [selectedCondoId, setSelectedCondoId] = useState<string>('all');
  const [currency, setCurrency] = useState<CurrencyCode>('AOA');
  const [aiTab, setAiTab] = useState<'briefing' | 'ask' | 'draft'>('briefing');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // AI Briefing
  const [briefing, setBriefing] = useState<ExecutiveBriefing | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);

  // AI Ask
  const [question, setQuestion] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  const [asking, setAsking] = useState(false);

  // AI Draft
  const [draftKind, setDraftKind] = useState<(typeof DRAFT_KINDS)[number]['value']>('general_notice');
  const [draftTone, setDraftTone] = useState<'formal' | 'cordial' | 'urgente'>('formal');
  const [draftDetails, setDraftDetails] = useState('');
  const [draftResult, setDraftResult] = useState<{ title: string; body: string } | null>(null);
  const [drafting, setDrafting] = useState(false);

  const inCondo = <T extends { condominiumId?: string }>(item: T) =>
    selectedCondoId === 'all' || item.condominiumId === selectedCondoId;

  const analytics = useMemo(() => {
    const condominiums =
      selectedCondoId === 'all'
        ? data.condominiums
        : data.condominiums.filter((c) => c.id === selectedCondoId);
    const apartments = data.apartments.filter(inCondo);
    const villas = data.villas.filter(inCondo);
    const units = [...apartments, ...villas];

    const occupiedUnits = units.filter((u) => u.occupancyStatus === 'occupied').length;
    const rentedUnits = units.filter((u) => u.occupancyStatus === 'rented').length;
    const vacantUnits = units.filter((u) => u.occupancyStatus === 'vacant').length;
    const maintenanceUnits = units.filter((u) => u.occupancyStatus === 'maintenance').length;
    const occupancyRate =
      units.length > 0 ? Math.round(((occupiedUnits + rentedUnits) / units.length) * 100) : 0;

    const charges = data.charges.filter(inCondo).filter((c) => c.status !== 'cancelled');
    const payments = data.payments.filter(inCondo).filter((p) => p.status === 'confirmed');
    const expenses = data.expenses.filter(inCondo).filter((e) => e.status !== 'cancelled');
    const bankAccounts = data.bankAccounts.filter(
      (b) => selectedCondoId === 'all' || !b.condominiumId || b.condominiumId === selectedCondoId,
    );

    const totalCharged = charges.reduce(
      (s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0)),
      0,
    );
    const totalCollected = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const collectionRate =
      totalCharged > 0 ? Math.min(100, Math.round((totalCollected / totalCharged) * 100)) : 0;

    const overdueCharges = charges.filter((c) => c.status === 'overdue');
    const overdueAmount = overdueCharges.reduce(
      (s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0)),
      0,
    );
    const totalExpenses = expenses.reduce((s, e) => s + (e.amount || 0), 0);
    const netOperatingResult = totalCollected - totalExpenses;
    const bankBalance = bankAccounts.reduce((s, b) => s + (b.currentBalance || 0), 0);

    // Charge status donut
    const chargeStatusData = [
      { name: 'Paga', value: charges.filter((c) => c.status === 'paid').length },
      { name: 'Parcial', value: charges.filter((c) => c.status === 'partial').length },
      { name: 'Pendente', value: charges.filter((c) => c.status === 'pending').length },
      { name: 'Em atraso', value: overdueCharges.length },
    ].filter((d) => d.value > 0);

    // Monthly cashflow (group payments & expenses by YYYY-MM)
    const monthMap = new Map<string, { period: string; receitas: number; despesas: number; vencido: number }>();
    const ensureMonth = (period: string) => {
      if (!monthMap.has(period)) {
        monthMap.set(period, { period, receitas: 0, despesas: 0, vencido: 0 });
      }
      return monthMap.get(period)!;
    };
    payments.forEach((p) => {
      const m = (p.paymentDate || '').slice(0, 7);
      if (m) ensureMonth(m).receitas += p.amount || 0;
    });
    expenses.forEach((e) => {
      const m = (e.expenseDate || '').slice(0, 7);
      if (m) ensureMonth(m).despesas += e.amount || 0;
    });
    overdueCharges.forEach((c) => {
      const m = (c.dueDate || '').slice(0, 7);
      if (m) {
        ensureMonth(m).vencido += Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0));
      }
    });
    const cashflowData = Array.from(monthMap.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .slice(-8);

    // Expense breakdown
    const expMap = new Map<string, number>();
    expenses.forEach((e) => {
      const label = EXPENSE_CATEGORY_LABELS[e.category] || e.category;
      expMap.set(label, (expMap.get(label) || 0) + (e.amount || 0));
    });
    const expenseByCategory = Array.from(expMap.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    // Overdue by unit
    const unitOverdueMap = new Map<string, { unitLabel: string; amount: number; count: number }>();
    overdueCharges.forEach((c) => {
      const bal = Math.max(0, c.amount - (c.discountAmount || 0) - (c.paidAmount || 0));
      const curr = unitOverdueMap.get(c.unitLabel) || { unitLabel: c.unitLabel, amount: 0, count: 0 };
      curr.amount += bal;
      curr.count += 1;
      unitOverdueMap.set(c.unitLabel, curr);
    });
    const topOverdueUnits = Array.from(unitOverdueMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    // Occupancy by condo
    const occupancyByCondo = data.condominiums
      .filter((c) => selectedCondoId === 'all' || c.id === selectedCondoId)
      .map((c) => {
        const cUnits = [
          ...data.apartments.filter((a) => a.condominiumId === c.id),
          ...data.villas.filter((v) => v.condominiumId === c.id),
        ];
        return {
          name: c.name.length > 16 ? `${c.name.slice(0, 15)}…` : c.name,
          ocupadas: cUnits.filter((u) => u.occupancyStatus === 'occupied').length,
          arrendadas: cUnits.filter((u) => u.occupancyStatus === 'rented').length,
          disponiveis: cUnits.filter((u) => u.occupancyStatus === 'vacant').length,
        };
      })
      .slice(0, 8);

    // Operations counts
    const orders = data.maintenanceOrders.filter(inCondo);
    const openMaintenanceOrders = orders.filter(
      (o) => o.status !== 'completed' && o.status !== 'cancelled',
    ).length;
    const urgentMaintenanceOrders = orders.filter(
      (o) => o.priority === 'urgent' && o.status !== 'completed' && o.status !== 'cancelled',
    ).length;
    const openSecurityIncidents = data.securityIncidents
      .filter(inCondo)
      .filter((i) => i.status === 'open' || i.status === 'investigating').length;
    const openResidentRequests = data.residentRequests
      .filter(inCondo)
      .filter((r) => r.status === 'open' || r.status === 'in_review').length;
    const expiringLeasesCount = data.leases
      .filter(inCondo)
      .filter((l) => l.status === 'expiring').length;

    // Deterministic Anomalies
    const anomalies: { id: string; level: 'alta' | 'média'; title: string; detail: string }[] = [];
    const repeatDefaulters = topOverdueUnits.filter((u) => u.count >= 2);
    if (repeatDefaulters.length > 0) {
      anomalies.push({
        id: 'repeat-defaulters',
        level: 'alta',
        title: `${repeatDefaulters.length} unidade(s) com múltiplas quotas em atraso`,
        detail: repeatDefaulters
          .slice(0, 3)
          .map((u) => `${u.unitLabel} (${u.count} quotas · ${formatMoney(u.amount, currency)})`)
          .join(', '),
      });
    }
    if (urgentMaintenanceOrders > 0) {
      anomalies.push({
        id: 'urgent-maint',
        level: 'alta',
        title: `${urgentMaintenanceOrders} ordem(ns) de manutenção urgente em aberto`,
        detail: 'Recomenda-se priorizar alocação técnica para evitar impacto nos moradores.',
      });
    }
    if (totalCharged > 0 && collectionRate < 70) {
      anomalies.push({
        id: 'low-collection',
        level: 'média',
        title: `Taxa de cobrança abaixo do objetivo (${collectionRate}%)`,
        detail: `Permanecem ${formatMoney(overdueAmount, currency)} vencidos no escopo selecionado.`,
      });
    }
    if (expiringLeasesCount > 0) {
      anomalies.push({
        id: 'expiring-leases',
        level: 'média',
        title: `${expiringLeasesCount} contrato(s) de arrendamento a expirar`,
        detail: 'Planeie renovações ou vistorias com antecedência.',
      });
    }
    if (openSecurityIncidents > 0) {
      anomalies.push({
        id: 'open-security',
        level: 'média',
        title: `${openSecurityIncidents} ocorrência(s) de segurança sem encerramento`,
        detail: 'Rever estado da análise junto da equipa de portaria e vigilância.',
      });
    }

    const activeCondoName =
      selectedCondoId === 'all'
        ? 'Carteira completa'
        : condominiums[0]?.name || 'Condomínio';

    const snapshot = {
      scopeLabel: activeCondoName,
      currency,
      condominiumsCount: condominiums.length,
      totalUnits: units.length,
      occupiedUnits,
      vacantUnits,
      rentedUnits,
      occupancyRate,
      totalCharged,
      totalCollected,
      collectionRate,
      overdueAmount,
      overdueCount: overdueCharges.length,
      totalExpenses,
      netOperatingResult,
      bankBalance,
      openMaintenanceOrders,
      urgentMaintenanceOrders,
      openSecurityIncidents,
      openResidentRequests,
      expiringLeasesCount,
      topExpenseCategories: expenseByCategory,
      topOverdueUnits,
    };

    return {
      snapshot,
      activeCondoName,
      maintenanceUnits,
      chargeStatusData,
      cashflowData,
      expenseByCategory,
      topOverdueUnits,
      occupancyByCondo,
      anomalies,
    };
  }, [data, selectedCondoId, currency]);

  const buildAuthHeaders = async (): Promise<Record<string, string>> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error('Sessão expirada. Inicie sessão novamente para usar a IA.');
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  };

  const handleGenerateBriefing = async () => {
    setLoadingBriefing(true);
    setFeedback(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/executive-briefing', {
        method: 'POST',
        headers,
        body: JSON.stringify(analytics.snapshot),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Falha ao gerar diagnóstico executivo.');
      setBriefing(payload as ExecutiveBriefing);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao comunicar com o servidor de IA.',
      });
    } finally {
      setLoadingBriefing(false);
    }
  };

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q) return;
    setAsking(true);
    setFeedback(null);
    const nextHistory: ChatTurn[] = [...chatHistory, { role: 'user', text: q }];
    setChatHistory(nextHistory);
    setQuestion('');
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          snapshot: analytics.snapshot,
          question: q,
          history: chatHistory.slice(-6),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Falha ao obter resposta.');
      setChatHistory([...nextHistory, { role: 'assistant', text: String(payload.answer || '') }]);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao consultar o analista de IA.',
      });
    } finally {
      setAsking(false);
    }
  };

  const handleDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftDetails.trim()) return;
    setDrafting(true);
    setFeedback(null);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/draft', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          kind: draftKind,
          condominiumName: analytics.activeCondoName,
          tone: draftTone,
          details: draftDetails,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Falha ao redigir comunicado.');
      setDraftResult({ title: String(payload.title || ''), body: String(payload.body || '') });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao gerar rascunho.',
      });
    } finally {
      setDrafting(false);
    }
  };

  const handleExportCsv = () => {
    const s = analytics.snapshot;
    const rows = [
      ['Indicador', 'Valor'],
      ['Escopo', s.scopeLabel],
      ['Moeda', s.currency],
      ['Condominios', String(s.condominiumsCount)],
      ['Unidades Totais', String(s.totalUnits)],
      ['Taxa de Ocupacao (%)', String(s.occupancyRate)],
      ['Total Cobrado', String(s.totalCharged)],
      ['Total Recebido', String(s.totalCollected)],
      ['Taxa de Cobranca (%)', String(s.collectionRate)],
      ['Total em Atraso', String(s.overdueAmount)],
      ['Despesas Totais', String(s.totalExpenses)],
      ['Resultado Operacional', String(s.netOperatingResult)],
      ['Saldo de Caixa', String(s.bankBalance)],
      ['Manutencao Aberta', String(s.openMaintenanceOrders)],
      ['Ocorrencias Seguranca Abertas', String(s.openSecurityIncidents)],
      ['Pedidos Moradores Abertos', String(s.openResidentRequests)],
    ];
    const csv = rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `domora-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ type: 'success', message: 'Texto copiado para a área de transferência.' });
    } catch {
      setFeedback({ type: 'error', message: 'Não foi possível copiar automaticamente.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#C5A46D] tracking-wide">
            Fase 6 · Inteligência Executiva
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C]">
            Inteligência Artificial e Analytics
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Indicadores consolidados em tempo real, detecção de anomalias e copiloto executivo para {profile.displayName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCondoId}
            onChange={(e) => setSelectedCondoId(e.target.value)}
            aria-label="Filtrar condomínio"
            className="px-3 py-2 text-xs font-medium bg-white border border-[#E2E6EC] rounded-md text-[#111C2C]"
          >
            <option value="all">Todos os condomínios ({data.condominiums.length})</option>
            {data.condominiums.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            aria-label="Moeda de exibição"
            className="px-3 py-2 text-xs font-medium bg-white border border-[#E2E6EC] rounded-md text-[#111C2C]"
          >
            <option value="AOA">AOA (Kz)</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E2E6EC] rounded-md text-[#26364B] hover:border-[#C5A46D]"
          >
            <Download className="w-3.5 h-3.5 text-[#C5A46D]" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B]"
          >
            <Printer className="w-3.5 h-3.5 text-[#C5A46D]" />
            Imprimir relatório
          </button>
        </div>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      <div className="domora-print-area space-y-6">
        {/* KPI Executive Strip */}
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Taxa de cobrança</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111C2C]">
              {analytics.snapshot.collectionRate}%
            </p>
            <p className="text-[11px] text-[#5C6A7D] font-mono tabular-nums">
              {formatMoney(analytics.snapshot.totalCollected, currency)}
            </p>
          </div>
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Valor vencido</p>
            <p className={`text-xl font-bold font-mono tabular-nums ${analytics.snapshot.overdueAmount > 0 ? 'text-rose-700' : 'text-[#111C2C]'}`}>
              {formatMoney(analytics.snapshot.overdueAmount, currency)}
            </p>
            <p className="text-[11px] text-[#5C6A7D]">
              {analytics.snapshot.overdueCount} quota(s) em atraso
            </p>
          </div>
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Resultado operacional</p>
            <p className={`text-xl font-bold font-mono tabular-nums ${analytics.snapshot.netOperatingResult < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              {formatMoney(analytics.snapshot.netOperatingResult, currency)}
            </p>
            <p className="text-[11px] text-[#5C6A7D] font-mono tabular-nums">
              Desp: {formatMoney(analytics.snapshot.totalExpenses, currency)}
            </p>
          </div>
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Saldo de caixa</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111C2C]">
              {formatMoney(analytics.snapshot.bankBalance, currency)}
            </p>
            <p className="text-[11px] text-[#5C6A7D]">Contas bancárias / caixa</p>
          </div>
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Taxa de ocupação</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111C2C]">
              {analytics.snapshot.occupancyRate}%
            </p>
            <p className="text-[11px] text-[#5C6A7D]">
              {analytics.snapshot.occupiedUnits + analytics.snapshot.rentedUnits}/{analytics.snapshot.totalUnits} unidades
            </p>
          </div>
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-4 space-y-1">
            <p className="text-xs text-[#5C6A7D]">Pendências operacionais</p>
            <p className="text-xl font-bold font-mono tabular-nums text-[#111C2C]">
              {analytics.snapshot.openMaintenanceOrders + analytics.snapshot.openResidentRequests}
            </p>
            <p className="text-[11px] text-[#5C6A7D]">
              {analytics.snapshot.openSecurityIncidents} seg. · {analytics.snapshot.urgentMaintenanceOrders} urg.
            </p>
          </div>
        </section>

        {/* Deterministic Anomalies */}
        {analytics.anomalies.length > 0 && (
          <section className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#C5A46D]" />
              <h2 className="text-sm font-semibold text-[#111C2C]">Alertas e anomalias detetadas automaticamente</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {analytics.anomalies.map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-md bg-[#F4F5F7] border border-[#E2E6EC] space-y-1"
                >
                  <p className="text-xs font-semibold text-[#111C2C]">
                    <span className={a.level === 'alta' ? 'text-rose-700' : 'text-amber-700'}>
                      [{a.level === 'alta' ? 'Prioridade alta' : 'Atenção'}]
                    </span>{' '}
                    {a.title}
                  </p>
                  <p className="text-xs text-[#5C6A7D]">{a.detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Charts Row 1 */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#111C2C]">Fluxo financeiro mensal</h2>
                <p className="text-xs text-[#5C6A7D]">Receitas confirmadas, despesas e quotas vencidas</p>
              </div>
              <TrendingUp className="w-4 h-4 text-[#C5A46D]" />
            </div>
            {analytics.cashflowData.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-sm text-[#5C6A7D] gap-2">
                <BarChart3 className="w-6 h-6 text-[#C5A46D]" />
                <p>Sem movimentos financeiros suficientes para gerar o gráfico mensal.</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.cashflowData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#5C6A7D' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5C6A7D' }} width={70} />
                    <Tooltip
                      formatter={(val: unknown) => formatMoney(Number(val) || 0, currency)}
                      contentStyle={{ borderRadius: 8, borderColor: '#E2E6EC', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="receitas" name="Receitas" fill="#111C2C" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="despesas" name="Despesas" fill="#C5A46D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="vencido" name="Vencido" fill="#BE123C" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111C2C]">Distribuição das quotas</h2>
              <p className="text-xs text-[#5C6A7D]">Estado atual das cobranças emitidas</p>
            </div>
            {analytics.chargeStatusData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs text-[#5C6A7D] text-center">
                Nenhuma quota emitida neste escopo.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.chargeStatusData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="48%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {analytics.chargeStatusData.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E6EC', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Charts Row 2 */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111C2C]">Despesas por categoria</h2>
              <p className="text-xs text-[#5C6A7D]">Principais centros de custo do período</p>
            </div>
            {analytics.expenseByCategory.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-[#5C6A7D]">
                Sem despesas registadas neste escopo.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.expenseByCategory} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#5C6A7D' }} />
                    <YAxis type="category" dataKey="category" tick={{ fontSize: 11, fill: '#26364B' }} width={110} />
                    <Tooltip
                      formatter={(val: unknown) => formatMoney(Number(val) || 0, currency)}
                      contentStyle={{ borderRadius: 8, borderColor: '#E2E6EC', fontSize: 12 }}
                    />
                    <Bar dataKey="amount" name="Despesa" fill="#26364B" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#111C2C]">Ocupação por condomínio</h2>
              <p className="text-xs text-[#5C6A7D]">Fracções e vivendas ocupadas, arrendadas e disponíveis</p>
            </div>
            {analytics.occupancyByCondo.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-[#5C6A7D]">
                Sem condomínios ou unidades registadas.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.occupancyByCondo}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5C6A7D' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5C6A7D' }} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E2E6EC', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="ocupadas" name="Ocupadas" stackId="a" fill="#111C2C" />
                    <Bar dataKey="arrendadas" name="Arrendadas" stackId="a" fill="#C5A46D" />
                    <Bar dataKey="disponiveis" name="Disponíveis" stackId="a" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* AI Copilot Executive Panel */}
        <section className="bg-[#111C2C] text-white rounded-xl p-6 space-y-5 border border-[#26364B]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#C5A46D] flex items-center gap-1.5">
                <Bot className="w-4 h-4" />
                Copiloto Executivo DOMORA
              </p>
              <h2 className="text-lg font-semibold">Análise inteligente sobre dados reais</h2>
            </div>
            <div className="flex gap-1 p-1 rounded-lg bg-white/10 no-print">
              <button
                type="button"
                onClick={() => setAiTab('briefing')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  aiTab === 'briefing' ? 'bg-[#C5A46D] text-[#111C2C]' : 'text-white/75 hover:text-white'
                }`}
              >
                Diagnóstico
              </button>
              <button
                type="button"
                onClick={() => setAiTab('ask')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  aiTab === 'ask' ? 'bg-[#C5A46D] text-[#111C2C]' : 'text-white/75 hover:text-white'
                }`}
              >
                Perguntar
              </button>
              <button
                type="button"
                onClick={() => setAiTab('draft')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  aiTab === 'draft' ? 'bg-[#C5A46D] text-[#111C2C]' : 'text-white/75 hover:text-white'
                }`}
              >
                Redactor
              </button>
            </div>
          </div>

          {/* TAB 1: EXECUTIVE BRIEFING */}
          {aiTab === 'briefing' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-white/70">
                  Gera um relatório executivo com avaliação de saúde, riscos prioritários, oportunidades e plano de 30 dias.
                </p>
                <button
                  type="button"
                  disabled={loadingBriefing}
                  onClick={() => void handleGenerateBriefing()}
                  className="px-4 py-2 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C] hover:bg-[#b39259] disabled:opacity-60 no-print"
                >
                  {loadingBriefing ? 'A analisar portfólio...' : briefing ? 'Atualizar diagnóstico' : 'Gerar diagnóstico executivo'}
                </button>
              </div>

              {briefing && (
                <div className="space-y-4 pt-2 border-t border-white/10">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 max-w-3xl">
                      <p className="text-xs text-[#C5A46D] font-medium">
                        Estado geral: {briefing.healthScoreLabel}
                      </p>
                      <p className="text-sm text-white/90 leading-relaxed">{briefing.executiveSummary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          `Diagnóstico Executivo — ${analytics.activeCondoName}\nEstado: ${briefing.healthScoreLabel}\n\n${briefing.executiveSummary}\n\nPlano de Ação:\n${briefing.actionPlan.map((a, i) => `${i + 1}. ${a}`).join('\n')}`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-white/20 rounded-md hover:bg-white/10 shrink-0 no-print"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white/5 border border-white/10 rounded-lg p-4 space-y-2.5">
                      <p className="text-xs font-semibold text-rose-300">Riscos identificados</p>
                      {briefing.risks.map((r, i) => (
                        <div key={i} className="space-y-0.5 text-xs border-b border-white/10 pb-2 last:border-b-0 last:pb-0">
                          <p className="font-semibold text-white">
                            {r.title} <span className="text-white/50 font-normal">· prioridade {r.severity}</span>
                          </p>
                          <p className="text-white/70">{r.detail}</p>
                          <p className="text-[#C5A46D]">Ação: {r.action}</p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white/5 border border-white/10 rounded-lg p-4 space-y-2.5">
                      <p className="text-xs font-semibold text-emerald-300">Oportunidades de melhoria</p>
                      {briefing.opportunities.map((o, i) => (
                        <div key={i} className="space-y-0.5 text-xs border-b border-white/10 pb-2 last:border-b-0 last:pb-0">
                          <p className="font-semibold text-white">{o.title}</p>
                          <p className="text-white/70">{o.detail}</p>
                          <p className="text-emerald-300/90">Impacto: {o.expectedImpact}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/5 border border-white/10 rounded-lg p-4 space-y-2">
                    <p className="text-xs font-semibold text-[#C5A46D]">Plano de ação (próximos 30 dias)</p>
                    <ul className="space-y-1.5 text-xs text-white/85">
                      {briefing.actionPlan.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#C5A46D] shrink-0 mt-0.5" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ANALYST Q&A */}
          {aiTab === 'ask' && (
            <div className="space-y-4 no-print">
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={asking}
                    onClick={() => void handleAsk(p)}
                    className="px-3 py-1.5 text-xs rounded-md bg-white/10 hover:bg-white/15 text-white/85 text-left transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="bg-white/5 border border-white/10 rounded-lg p-4 max-h-80 overflow-y-auto space-y-3">
                {chatHistory.length === 0 ? (
                  <div className="text-center py-8 space-y-2 text-xs text-white/60">
                    <MessageSquareText className="w-6 h-6 text-[#C5A46D] mx-auto" />
                    <p>Faça uma pergunta sobre receitas, inadimplência, ocupação ou prioridades operacionais.</p>
                  </div>
                ) : (
                  chatHistory.map((turn, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg text-xs whitespace-pre-line leading-relaxed max-w-[88%] ${
                        turn.role === 'user'
                          ? 'ml-auto bg-[#C5A46D] text-[#111C2C] font-medium'
                          : 'bg-[#1A283D] text-white/90 border border-white/10'
                      }`}
                    >
                      {turn.text}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAsk();
                }}
                className="flex gap-2"
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Escreva a sua questão executiva..."
                  className="flex-1 px-3.5 py-2.5 text-sm rounded-md bg-white/10 border border-white/20 text-white placeholder:text-white/45"
                />
                <button
                  type="submit"
                  disabled={asking}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {asking ? 'A pensar...' : 'Perguntar'}
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: COMMUNICATION DRAFTER */}
          {aiTab === 'draft' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print">
              <form onSubmit={handleDraft} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-white/70">Tipo de comunicado</label>
                    <select
                      value={draftKind}
                      onChange={(e) => setDraftKind(e.target.value as (typeof DRAFT_KINDS)[number]['value'])}
                      className="w-full px-3 py-2 text-sm rounded-md bg-[#1A283D] border border-white/15 text-white"
                    >
                      {DRAFT_KINDS.map((k) => (
                        <option key={k.value} value={k.value}>{k.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-white/70">Tom</label>
                    <select
                      value={draftTone}
                      onChange={(e) => setDraftTone(e.target.value as 'formal' | 'cordial' | 'urgente')}
                      className="w-full px-3 py-2 text-sm rounded-md bg-[#1A283D] border border-white/15 text-white"
                    >
                      <option value="formal">Formal</option>
                      <option value="cordial">Cordial</option>
                      <option value="urgente">Urgente</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-white/70">Pontos principais / contexto</label>
                  <textarea
                    rows={4}
                    required
                    value={draftDetails}
                    onChange={(e) => setDraftDetails(e.target.value)}
                    placeholder="Ex: Corte programado de água na próxima quarta-feira entre as 09h e 13h para limpeza do reservatório principal."
                    className="w-full px-3 py-2 text-sm rounded-md bg-white/10 border border-white/20 text-white placeholder:text-white/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={drafting}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C] disabled:opacity-60"
                >
                  <FilePenLine className="w-3.5 h-3.5" />
                  {drafting ? 'A redigir...' : 'Gerar rascunho institucional'}
                </button>
              </form>

              <div className="bg-white/5 border border-white/10 rounded-lg p-4 flex flex-col justify-between space-y-3 min-h-[210px]">
                {draftResult ? (
                  <>
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-[#C5A46D]">{draftResult.title}</p>
                      <p className="text-xs text-white/85 whitespace-pre-line leading-relaxed">{draftResult.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(`${draftResult.title}\n\n${draftResult.body}`)}
                      className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-white/20 rounded-md hover:bg-white/10"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar comunicado
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-white/55 my-auto text-center">
                    O rascunho gerado surgirá aqui pronto a copiar para Comunicação ou Portal do Morador.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
