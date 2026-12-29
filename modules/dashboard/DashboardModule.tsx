import { ArrowRight } from 'lucide-react';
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
import type { WorkspaceData } from '../../services/domoraService';
import type { AppSection, UserProfile } from '../../types/domora';
import {
  CONDO_TYPE_LABELS,
  OCCUPANCY_LABELS,
  PHASE_ROADMAP,
  formatDateTimePt,
  formatMoney,
} from '../../utils/constants';

interface DashboardModuleProps {
  profile: UserProfile;
  data: WorkspaceData;
  onNavigate: (section: AppSection) => void;
}

const OCCUPANCY_COLORS: Record<string, string> = {
  occupied: '#111C2C',
  rented: '#C5A46D',
  vacant: '#94A3B8',
  maintenance: '#D97706',
};

export function DashboardModule({ profile, data, onNavigate }: DashboardModuleProps) {
  const [selectedCondoId, setSelectedCondoId] = useState<string>('all');

  const filteredCondos = useMemo(
    () =>
      selectedCondoId === 'all'
        ? data.condominiums
        : data.condominiums.filter((c) => c.id === selectedCondoId),
    [data.condominiums, selectedCondoId],
  );

  const filteredBuildings = useMemo(
    () =>
      selectedCondoId === 'all'
        ? data.buildings
        : data.buildings.filter((b) => b.condominiumId === selectedCondoId),
    [data.buildings, selectedCondoId],
  );

  const filteredApartments = useMemo(
    () =>
      selectedCondoId === 'all'
        ? data.apartments
        : data.apartments.filter((a) => a.condominiumId === selectedCondoId),
    [data.apartments, selectedCondoId],
  );

  const filteredVillas = useMemo(
    () =>
      selectedCondoId === 'all'
        ? data.villas
        : data.villas.filter((v) => v.condominiumId === selectedCondoId),
    [data.villas, selectedCondoId],
  );

  const totalRegisteredUnits = filteredApartments.length + filteredVillas.length;
  const totalDeclaredCapacity = filteredCondos.reduce((acc, c) => acc + (Number(c.unitCount) || 0), 0);
  const occupiedCount =
    filteredApartments.filter((a) => a.occupancyStatus === 'occupied' || a.occupancyStatus === 'rented').length +
    filteredVillas.filter((v) => v.occupancyStatus === 'occupied' || v.occupancyStatus === 'rented').length;
  const occupancyRate =
    totalRegisteredUnits > 0 ? Math.round((occupiedCount / totalRegisteredUnits) * 100) : 0;

  const condoBarData = useMemo(
    () =>
      filteredCondos.slice(0, 8).map((c) => ({
        name: c.code || c.name.slice(0, 12),
        previstas: Number(c.unitCount) || 0,
        registadas:
          data.apartments.filter((a) => a.condominiumId === c.id).length +
          data.villas.filter((v) => v.condominiumId === c.id).length,
      })),
    [filteredCondos, data.apartments, data.villas],
  );

  const occupancyChartData = useMemo(() => {
    const counts: Record<string, number> = {
      occupied: 0,
      rented: 0,
      vacant: 0,
      maintenance: 0,
    };
    filteredApartments.forEach((a) => {
      counts[a.occupancyStatus] = (counts[a.occupancyStatus] || 0) + 1;
    });
    filteredVillas.forEach((v) => {
      counts[v.occupancyStatus] = (counts[v.occupancyStatus] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({
        key,
        name: OCCUPANCY_LABELS[key as keyof typeof OCCUPANCY_LABELS] || key,
        value,
      }));
  }, [filteredApartments, filteredVillas]);

  const ownersCount = data.people.filter((p) => p.category === 'owner').length;
  const activeLeasesCount = data.leases.filter((l) => l.status === 'active').length;

  const financeMetrics = useMemo(() => {
    const activeCharges = data.charges.filter(
      (c) =>
        c.status !== 'cancelled' &&
        c.currency === 'AOA' &&
        (selectedCondoId === 'all' || c.condominiumId === selectedCondoId),
    );
    const totalBilled = activeCharges.reduce((s, c) => s + Math.max(0, c.amount - (c.discountAmount || 0)), 0);
    const totalCollected = activeCharges.reduce((s, c) => s + (c.paidAmount || 0), 0);
    const pendingDebt = Math.max(0, totalBilled - totalCollected);
    const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;

    const confirmedRevenue = data.payments
      .filter(
        (p) =>
          p.status === 'confirmed' &&
          p.currency === 'AOA' &&
          (selectedCondoId === 'all' || p.condominiumId === selectedCondoId),
      )
      .reduce((s, p) => s + p.amount, 0);

    const paidExpenses = data.expenses
      .filter(
        (e) =>
          e.status === 'paid' &&
          e.currency === 'AOA' &&
          (selectedCondoId === 'all' || e.condominiumId === selectedCondoId),
      )
      .reduce((s, e) => s + e.amount, 0);

    const pendingValidations = data.payments.filter(
      (p) =>
        (p.status === 'pending' || p.status === 'processing') &&
        (selectedCondoId === 'all' || p.condominiumId === selectedCondoId),
    ).length;

    const byMonth = new Map<string, { month: string; Receitas: number; Despesas: number }>();
    data.payments
      .filter(
        (p) =>
          p.status === 'confirmed' &&
          p.currency === 'AOA' &&
          (selectedCondoId === 'all' || p.condominiumId === selectedCondoId),
      )
      .forEach((p) => {
        const month = (p.paymentDate || '').slice(0, 7) || '—';
        const row = byMonth.get(month) || { month, Receitas: 0, Despesas: 0 };
        row.Receitas += p.amount;
        byMonth.set(month, row);
      });
    data.expenses
      .filter(
        (e) =>
          e.status === 'paid' &&
          e.currency === 'AOA' &&
          (selectedCondoId === 'all' || e.condominiumId === selectedCondoId),
      )
      .forEach((e) => {
        const month = (e.expenseDate || '').slice(0, 7) || '—';
        const row = byMonth.get(month) || { month, Receitas: 0, Despesas: 0 };
        row.Despesas += e.amount;
        byMonth.set(month, row);
      });

    const financeChartData = Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));

    return {
      confirmedRevenue,
      paidExpenses,
      pendingDebt,
      collectionRate,
      pendingValidations,
      financeChartData,
    };
  }, [data.charges, data.payments, data.expenses, selectedCondoId]);

  const kpis = [
    { label: 'Empresas', value: data.companies.length, meta: profile.role === 'super_admin' ? 'Plataforma' : 'Conta ativa' },
    { label: 'Condomínios', value: filteredCondos.length, meta: `${totalDeclaredCapacity} unidades previstas` },
    { label: 'Edifícios', value: filteredBuildings.length, meta: `${filteredApartments.length} fracções` },
    { label: 'Vivendas', value: filteredVillas.length, meta: 'Regime horizontal' },
    { label: 'Pessoas', value: data.people.length, meta: `${ownersCount} proprietários` },
    { label: 'Contratos ativos', value: activeLeasesCount, meta: `${occupancyRate}% ocupação` },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Filter */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
            Painel Executivo
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Visão consolidada de condomínios, fracções, vivendas, pessoas, ocupação e contratos ativos.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="dash-condo-filter" className="text-xs font-medium text-[#5C6A7D] whitespace-nowrap">
            Condomínio
          </label>
          <select
            id="dash-condo-filter"
            value={selectedCondoId}
            onChange={(e) => setSelectedCondoId(e.target.value)}
            className="px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white text-[#111C2C] focus:border-[#111C2C] outline-none min-w-[200px]"
          >
            <option value="all">Todos os condomínios</option>
            {data.condominiums.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 6-KPI Flat Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-white border border-[#E2E6EC] rounded-lg p-5 flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-medium text-[#5C6A7D]">{item.label}</span>
            <span className="text-2xl font-semibold text-[#111C2C] font-mono tabular-nums tracking-tight">
              {item.value}
            </span>
            <span className="text-xs text-[#5C6A7D] truncate">{item.meta}</span>
          </div>
        ))}
      </div>

      {/* Financial KPI Strip (Fase 3) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1.5">
          <span className="text-xs font-medium text-[#5C6A7D]">Receitas confirmadas (AOA)</span>
          <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums">
            {formatMoney(financeMetrics.confirmedRevenue, 'AOA')}
          </p>
          <span className="text-xs text-[#5C6A7D]">
            {financeMetrics.pendingValidations} pendente(s) de validação
          </span>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1.5">
          <span className="text-xs font-medium text-[#5C6A7D]">Despesas pagas (AOA)</span>
          <p className="text-xl font-semibold text-[#26364B] font-mono tabular-nums">
            {formatMoney(financeMetrics.paidExpenses, 'AOA')}
          </p>
          <span className="text-xs text-[#5C6A7D]">Saídas liquidadas na tesouraria</span>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1.5">
          <span className="text-xs font-medium text-[#5C6A7D]">Dívidas pendentes (AOA)</span>
          <p className="text-xl font-semibold text-[#8C6D2E] font-mono tabular-nums">
            {formatMoney(financeMetrics.pendingDebt, 'AOA')}
          </p>
          <span className="text-xs text-[#5C6A7D]">Quotas e cobranças em aberto</span>
        </div>
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1.5">
          <span className="text-xs font-medium text-[#5C6A7D]">Taxa de cobrança</span>
          <p className="text-xl font-semibold text-[#111C2C] font-mono tabular-nums">
            {financeMetrics.collectionRate}%
          </p>
          <span className="text-xs text-[#5C6A7D]">Liquidado face ao faturado (AOA)</span>
        </div>
      </div>

      {/* Revenue vs Expenses Chart */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-[#111C2C]">
              Receitas confirmadas versus despesas pagas (AOA)
            </h2>
            <p className="text-xs text-[#5C6A7D] mt-0.5">
              Evolução financeira consolidada por período mensal
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Financeiro e Quotas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('treasury')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Tesouraria
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {financeMetrics.financeChartData.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-sm text-[#5C6A7D] border border-dashed border-[#E2E6EC] rounded-md">
            Registe pagamentos confirmados ou despesas pagas para visualizar a evolução financeira.
          </div>
        ) : (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeMetrics.financeChartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#5C6A7D', fontSize: 12 }} axisLine={{ stroke: '#E2E6EC' }} tickLine={false} />
                <YAxis tick={{ fill: '#5C6A7D', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => formatMoney(Number(value) || 0, 'AOA')}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E6EC',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Receitas" fill="#111C2C" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Despesas" fill="#C5A46D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Operational Strip (Fase 4) */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#111C2C]">
              Operações de portaria, segurança e manutenção
            </h2>
            <p className="text-xs text-[#5C6A7D] mt-0.5">
              Indicadores em tempo real filtrados pelo condomínio selecionado
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Portaria e Segurança
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('maintenance')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Manutenção
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Visitantes no recinto</span>
            <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums">
              {data.visitors.filter((v) => v.status === 'checked_in' && (selectedCondoId === 'all' || v.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Ocorrências abertas</span>
            <p className="text-xl font-semibold text-red-700 font-mono tabular-nums">
              {data.securityIncidents.filter((i) => (i.status === 'open' || i.status === 'investigating') && (selectedCondoId === 'all' || i.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Ordens em aberto</span>
            <p className="text-xl font-semibold text-[#111C2C] font-mono tabular-nums">
              {data.maintenanceOrders.filter((o) => o.status !== 'completed' && o.status !== 'cancelled' && (selectedCondoId === 'all' || o.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Planos preventivos ativos</span>
            <p className="text-xl font-semibold text-[#8C6D2E] font-mono tabular-nums">
              {data.preventivePlans.filter((p) => p.status === 'active' && (selectedCondoId === 'all' || p.condominiumId === selectedCondoId)).length}
            </p>
          </div>
        </div>
      </div>

      {/* Portal & Communication Strip (Fase 5) */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#111C2C]">
              Portal do morador e comunicação
            </h2>
            <p className="text-xs text-[#5C6A7D] mt-0.5">
              Avisos publicados, reservas de espaços comuns, pedidos e votações ativas
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('communication')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Comunicação e Assembleias
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('portalAdmin')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Hub do Morador
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Avisos publicados</span>
            <p className="text-xl font-semibold text-[#111C2C] font-mono tabular-nums">
              {data.announcements.filter((a) => a.status === 'published' && (selectedCondoId === 'all' || a.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Reservas pendentes</span>
            <p className="text-xl font-semibold text-[#8C6D2E] font-mono tabular-nums">
              {data.reservations.filter((r) => r.status === 'pending' && (selectedCondoId === 'all' || r.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Pedidos abertos</span>
            <p className="text-xl font-semibold text-[#26364B] font-mono tabular-nums">
              {data.residentRequests.filter((r) => (r.status === 'open' || r.status === 'in_review') && (selectedCondoId === 'all' || r.condominiumId === selectedCondoId)).length}
            </p>
          </div>
          <div className="border border-[#E2E6EC] rounded-md p-4 space-y-1">
            <span className="text-xs text-[#5C6A7D]">Votações ativas</span>
            <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums">
              {data.polls.filter((p) => p.status === 'open' && (selectedCondoId === 'all' || p.condominiumId === selectedCondoId)).length}
            </p>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#111C2C]">
                Capacidade versus unidades registadas
              </h2>
              <p className="text-xs text-[#5C6A7D] mt-0.5">
                Comparação por código de condomínio
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('condominiums')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Gerir condomínios
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {condoBarData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-[#5C6A7D] border border-dashed border-[#E2E6EC] rounded-md">
              Adicione um condomínio para visualizar a comparação estrutural.
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={condoBarData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#5C6A7D', fontSize: 12 }} axisLine={{ stroke: '#E2E6EC' }} tickLine={false} />
                  <YAxis tick={{ fill: '#5C6A7D', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E6EC',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="previstas" name="Unidades previstas" fill="#111C2C" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="registadas" name="Unidades detalhadas" fill="#C5A46D" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-lg p-6 flex flex-col">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-[#111C2C]">
              Distribuição de ocupação
            </h2>
            <p className="text-xs text-[#5C6A7D] mt-0.5">
              Apartamentos e vivendas registados na base de dados
            </p>
          </div>
          {occupancyChartData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center text-sm text-[#5C6A7D] border border-dashed border-[#E2E6EC] rounded-md">
              Sem fracções ou vivendas registadas até ao momento.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4 flex-1">
              <div className="h-[200px] w-full sm:w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={occupancyChartData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {occupancyChartData.map((entry) => (
                        <Cell key={entry.key} fill={OCCUPANCY_COLORS[entry.key] || '#64748B'} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E6EC',
                        borderRadius: '6px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:w-1/2 space-y-2.5 text-sm">
                {occupancyChartData.map((entry) => (
                  <div key={entry.key} className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[#26364B]">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: OCCUPANCY_COLORS[entry.key] || '#64748B' }}
                        aria-hidden="true"
                      />
                      {entry.name}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-[#111C2C]">
                      {entry.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Portfolio Snapshot + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E6EC] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111C2C]">Condomínios recentes</h2>
            <button
              type="button"
              onClick={() => onNavigate('condominiums')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C]"
            >
              Ver todos
            </button>
          </div>
          {filteredCondos.length === 0 ? (
            <div className="p-8 text-sm text-[#5C6A7D] text-center">
              Nenhum condomínio encontrado para este filtro.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                    <th className="px-6 py-3">Condomínio</th>
                    <th className="px-4 py-3">Tipologia</th>
                    <th className="px-4 py-3">Localização</th>
                    <th className="px-6 py-3 text-right">Unidades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {filteredCondos.slice(0, 5).map((condo) => (
                    <tr key={condo.id} className="hover:bg-[#F4F5F7]/50 transition-colors">
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-[#111C2C]">{condo.name}</div>
                        <div className="text-xs text-[#5C6A7D] font-mono">{condo.code}</div>
                      </td>
                      <td className="px-4 py-3.5 text-[#26364B]">
                        {CONDO_TYPE_LABELS[condo.type]}
                      </td>
                      <td className="px-4 py-3.5 text-[#5C6A7D]">
                        {condo.municipality}, {condo.province}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-[#111C2C]">
                        {condo.unitCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E6EC] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111C2C]">Actividade auditada</h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-[#26364B] hover:text-[#111C2C]"
            >
              Histórico completo
            </button>
          </div>
          {data.auditLogs.length === 0 ? (
            <div className="p-8 text-sm text-[#5C6A7D] text-center">
              As operações administrativas aparecerão aqui em tempo real.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E6EC]">
              {data.auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="px-6 py-3.5 space-y-0.5">
                  <p className="text-sm text-[#111C2C] leading-snug">{log.summary}</p>
                  <p className="text-xs text-[#5C6A7D] font-mono tabular-nums">
                    {log.actorEmail} · {formatDateTimePt(log.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Phase Progress Overview */}
      <div className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-[#111C2C]">
            Plano de implementação por fases
          </h2>
          <span className="text-xs text-[#5C6A7D]">
            Fases 1 a 5 operacionais · Próximos módulos preparados na arquitectura
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {PHASE_ROADMAP.map((item) => {
            const isActive = item.status === 'Em execução';
            const isDone = item.status === 'Concluída';
            return (
              <div
                key={item.phase}
                className={`rounded-md p-3.5 border text-xs space-y-1 ${
                  isActive
                    ? 'bg-[#111C2C] border-[#111C2C] text-white'
                    : isDone
                      ? 'bg-[#F6F1E7] border-[#C5A46D]/60 text-[#111C2C]'
                      : 'bg-[#F4F5F7]/70 border-[#E2E6EC] text-[#26364B]'
                }`}
              >
                <div
                  className={`font-mono ${
                    isActive ? 'text-[#C5A46D]' : isDone ? 'text-[#8B6F3E]' : 'text-[#5C6A7D]'
                  }`}
                >
                  {item.phase} · {item.status}
                </div>
                <div className="font-medium leading-snug">{item.title}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
