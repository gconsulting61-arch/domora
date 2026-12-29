import {
  Building2,
  Check,
  CheckCircle2,
  Crown,
  FileText,
  Printer,
  Receipt,
  Server,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { updateCompany } from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import {
  createPlanChangeRequest,
  createSubscriptionInvoice,
  fetchCommercialLeads,
  fetchPlanRequests,
  fetchSubscriptionInvoices,
  getPlanPrice,
  INVOICE_STATUS_LABELS,
  LEAD_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
  resolvePlanRequest,
  SAAS_FEATURES,
  updateCommercialLeadStatus,
  updateSubscriptionInvoiceStatus,
  type CommercialLead,
  type LeadStatus,
  type PlanChangeRequest,
  type SubscriptionBillingCycle,
  type SubscriptionInvoice,
} from '../../services/saasService';
import type {
  AccountStatus,
  Apartment,
  Company,
  CurrencyCode,
  DeploymentMode,
  SubscriptionPlan,
  UserProfile,
  Villa,
} from '../../types/domora';
import {
  ACCOUNT_STATUS_LABELS,
  DEPLOYMENT_LABELS,
  formatMoney,
  PLAN_LABELS,
  PLAN_LIMITS,
} from '../../utils/constants';

interface SaasCommercialModuleProps {
  profile: UserProfile;
  companies: Company[];
  apartments: Apartment[];
  villas: Villa[];
  onRefresh: () => Promise<void>;
}

const PLANS: SubscriptionPlan[] = ['starter', 'professional', 'business', 'enterprise'];

export function SaasCommercialModule({
  profile,
  companies,
  apartments,
  villas,
  onRefresh,
}: SaasCommercialModuleProps) {
  const isSuperAdmin = profile.role === 'super_admin';
  const activeCompany =
    companies.find((c) => c.id === profile.companyId) || companies[0] || null;

  const [tab, setTab] = useState<'subscription' | 'plans' | 'invoices' | 'console' | 'requests' | 'leads'>(
    isSuperAdmin ? 'console' : 'subscription',
  );
  const [cycle, setCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [currency, setCurrency] = useState<CurrencyCode>('AOA');
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [planRequests, setPlanRequests] = useState<PlanChangeRequest[]>([]);
  const [leads, setLeads] = useState<CommercialLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<SubscriptionInvoice | null>(null);

  // Upgrade request modal state
  const [upgradeTarget, setUpgradeTarget] = useState<{ plan: SubscriptionPlan; mode: DeploymentMode } | null>(null);
  const [upgradeNotes, setUpgradeNotes] = useState('');
  const [estimatedUnits, setEstimatedUnits] = useState('50');

  // Super Admin invoice creation
  const [invCompanyId, setInvCompanyId] = useState(companies[0]?.id || '');
  const [invCycle, setInvCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [invCurrency, setInvCurrency] = useState<CurrencyCode>('AOA');
  const [invPeriod, setInvPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [invDueDate, setInvDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });

  const loadCommercial = useCallback(async () => {
    setLoading(true);
    try {
      const [invs, reqs, leadList] = await Promise.all([
        fetchSubscriptionInvoices(profile, activeCompany?.id),
        fetchPlanRequests(profile, activeCompany?.id),
        isSuperAdmin ? fetchCommercialLeads() : Promise.resolve([]),
      ]);
      setInvoices(invs);
      setPlanRequests(reqs);
      setLeads(leadList);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Não foi possível carregar os dados comerciais.',
      });
    } finally {
      setLoading(false);
    }
  }, [profile, activeCompany?.id, isSuperAdmin]);

  useEffect(() => {
    void loadCommercial();
  }, [loadCommercial]);

  const activeUnitsUsed = useMemo(() => {
    if (!activeCompany) return 0;
    return (
      apartments.filter((a) => a.companyId === activeCompany.id).length +
      villas.filter((v) => v.companyId === activeCompany.id).length
    );
  }, [activeCompany, apartments, villas]);

  const quotaPct = activeCompany?.maxUnits
    ? Math.min(100, Math.round((activeUnitsUsed / activeCompany.maxUnits) * 100))
    : 0;

  // Super Admin Commercial KPIs
  const commercialStats = useMemo(() => {
    const activeCompanies = companies.filter((c) => c.status === 'active');
    const trialCompanies = companies.filter((c) => c.status === 'trial');
    const privateCompanies = companies.filter((c) => c.deploymentMode === 'private');
    const estimatedMrr = activeCompanies.reduce(
      (sum, c) => sum + getPlanPrice(c.plan, currency, 'monthly'),
      0,
    );
    const estimatedArr = estimatedMrr * 12;
    const paidInvoicesTotal = invoices
      .filter((i) => i.status === 'paid' && i.currency === currency)
      .reduce((s, i) => s + i.amount, 0);
    const pendingInvoicesTotal = invoices
      .filter((i) => (i.status === 'pending' || i.status === 'overdue') && i.currency === currency)
      .reduce((s, i) => s + i.amount, 0);
    return {
      activeCount: activeCompanies.length,
      trialCount: trialCompanies.length,
      privateCount: privateCompanies.length,
      estimatedMrr,
      estimatedArr,
      paidInvoicesTotal,
      pendingInvoicesTotal,
    };
  }, [companies, invoices, currency]);

  const handleRequestUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !upgradeTarget) return;
    try {
      await createPlanChangeRequest(profile, activeCompany, {
        requestedPlan: upgradeTarget.plan,
        requestedMode: upgradeTarget.mode,
        estimatedUnits: Number(estimatedUnits) || activeUnitsUsed || 10,
        notes: upgradeNotes,
      });
      setUpgradeTarget(null);
      setUpgradeNotes('');
      setFeedback({
        type: 'success',
        message: 'Pedido enviado à equipa comercial DOMORA. Receberá confirmação após análise.',
      });
      await loadCommercial();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#C5A46D] tracking-wide">
            Fase 7 · Licenciamento e Receita
          </p>
          <h1 className="text-2xl font-semibold text-[#111C2C]">
            Comercialização SaaS e Private
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            {isSuperAdmin
              ? 'Governação comercial global, facturação de subscrições, upgrades e propostas DOMORA Private.'
              : 'Consulte o seu plano atual, consumo de unidades, facturação e pedidos de upgrade ou instalação dedicada.'}
          </p>
        </div>

        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          aria-label="Moeda de referência"
          className="self-start sm:self-auto px-3 py-2 text-xs font-medium bg-white border border-[#E2E6EC] rounded-md text-[#111C2C]"
        >
          <option value="AOA">AOA (Kz)</option>
          <option value="USD">USD ($)</option>
          <option value="EUR">EUR (€)</option>
        </select>
      </div>

      {feedback && (
        <FeedbackBanner type={feedback.type} message={feedback.message} onDismiss={() => setFeedback(null)} />
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#E2E6EC]">
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('console')}
            className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
              tab === 'console' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
            }`}
          >
            Consola Comercial
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('subscription')}
          className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
            tab === 'subscription' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
          }`}
        >
          Subscrição atual
        </button>
        <button
          type="button"
          onClick={() => setTab('plans')}
          className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
            tab === 'plans' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
          }`}
        >
          Planos e Private
        </button>
        <button
          type="button"
          onClick={() => setTab('invoices')}
          className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
            tab === 'invoices' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
          }`}
        >
          Facturação ({invoices.length})
        </button>
        {isSuperAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('requests')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
                tab === 'requests' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
              }`}
            >
              Pedidos de upgrade ({planRequests.filter((r) => r.status === 'pending').length})
            </button>
            <button
              type="button"
              onClick={() => setTab('leads')}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${
                tab === 'leads' ? 'border-[#C5A46D] text-[#111C2C] bg-white' : 'border-transparent text-[#5C6A7D]'
              }`}
            >
              Leads comerciais ({leads.length})
            </button>
          </>
        )}
      </div>

      {loading && <p className="text-xs text-[#5C6A7D]">A carregar dados comerciais...</p>}

      {/* SUPER ADMIN: COMMERCIAL CONSOLE */}
      {isSuperAdmin && tab === 'console' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111C2C] text-white rounded-lg p-5 space-y-1">
              <p className="text-xs text-[#C5A46D] flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" /> MRR estimado
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums">
                {formatMoney(commercialStats.estimatedMrr, currency)}
              </p>
              <p className="text-[11px] text-white/60 font-mono tabular-nums">
                ARR: {formatMoney(commercialStats.estimatedArr, currency)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
              <p className="text-xs text-[#5C6A7D]">Empresas ativas</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#111C2C]">
                {commercialStats.activeCount}
              </p>
              <p className="text-[11px] text-[#5C6A7D]">
                {commercialStats.trialCount} experimental · {commercialStats.privateCount} Private
              </p>
            </div>
            <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
              <p className="text-xs text-[#5C6A7D]">Faturas liquidadas</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {formatMoney(commercialStats.paidInvoicesTotal, currency)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-1">
              <p className="text-xs text-[#5C6A7D]">Por receber (licenças)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                {formatMoney(commercialStats.pendingInvoicesTotal, currency)}
              </p>
            </div>
          </div>

          {/* Company Licensing Table */}
          <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#E2E6EC]">
              <h2 className="text-sm font-semibold text-[#111C2C]">Gestão de licenças por empresa</h2>
            </div>
            <div className="divide-y divide-[#E2E6EC]">
              {companies.length === 0 ? (
                <p className="p-6 text-sm text-[#5C6A7D] text-center">Sem empresas registadas.</p>
              ) : (
                companies.map((c) => {
                  const used =
                    apartments.filter((a) => a.companyId === c.id).length +
                    villas.filter((v) => v.companyId === c.id).length;
                  return (
                    <div key={c.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-semibold text-[#111C2C] truncate">{c.name}</p>
                        <p className="text-xs text-[#5C6A7D]">
                          {used}/{c.maxUnits} unidades · {c.email} · {ACCOUNT_STATUS_LABELS[c.status]}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={c.plan}
                          onChange={async (e) => {
                            await updateCompany(profile, c.id, { plan: e.target.value as SubscriptionPlan });
                            setFeedback({ type: 'success', message: `Plano de ${c.name} atualizado.` });
                            await onRefresh();
                          }}
                          className="px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                        >
                          {PLANS.map((p) => (
                            <option key={p} value={p}>{PLAN_LABELS[p]}</option>
                          ))}
                        </select>
                        <select
                          value={c.deploymentMode}
                          onChange={async (e) => {
                            await updateCompany(profile, c.id, { deploymentMode: e.target.value as DeploymentMode });
                            setFeedback({ type: 'success', message: `Modalidade de ${c.name} atualizada.` });
                            await onRefresh();
                          }}
                          className="px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                        >
                          <option value="cloud">Cloud (SaaS)</option>
                          <option value="private">Private (Dedicado)</option>
                        </select>
                        <select
                          value={c.status}
                          onChange={async (e) => {
                            await updateCompany(profile, c.id, { status: e.target.value as AccountStatus });
                            setFeedback({ type: 'success', message: `Estado de ${c.name} atualizado.` });
                            await onRefresh();
                          }}
                          className="px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md"
                        >
                          <option value="active">Ativa</option>
                          <option value="trial">Experimental</option>
                          <option value="suspended">Suspensa</option>
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TENANT SUBSCRIPTION OVERVIEW */}
      {tab === 'subscription' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-[#111C2C] text-white rounded-xl p-6 space-y-5">
            {activeCompany ? (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#C5A46D] flex items-center gap-1.5">
                      <Crown className="w-4 h-4" />
                      {DEPLOYMENT_LABELS[activeCompany.deploymentMode]}
                    </p>
                    <h2 className="text-2xl font-semibold">Plano {PLAN_LABELS[activeCompany.plan]}</h2>
                    <p className="text-xs text-white/70">{activeCompany.name} · Estado: {ACCOUNT_STATUS_LABELS[activeCompany.status]}</p>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-[#C5A46D]">
                    {formatMoney(getPlanPrice(activeCompany.plan, currency, 'monthly'), currency)}
                    <span className="text-xs font-normal text-white/60">/mês</span>
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/75">Utilização de unidades licenciadas</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {activeUnitsUsed} / {activeCompany.maxUnits} ({quotaPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${quotaPct >= 90 ? 'bg-rose-500' : 'bg-[#C5A46D]'}`}
                      style={{ width: `${quotaPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setTab('plans')}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C]"
                  >
                    Ver planos e upgrades
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpgradeTarget({ plan: 'enterprise', mode: 'private' })}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-white/25 text-white hover:bg-white/10"
                  >
                    Pedir DOMORA Private
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-white/75">Sem empresa ativa associada.</p>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E2E6EC] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#111C2C]">
              <Server className="w-4 h-4 text-[#C5A46D]" />
              DOMORA Cloud vs Private
            </div>
            <p className="text-xs text-[#5C6A7D] leading-relaxed">
              A modalidade <strong>Cloud (SaaS)</strong> oferece ativação imediata e atualizações contínuas com isolamento lógico por empresa. A modalidade <strong>Private</strong> entrega infraestrutura dedicada, domínio próprio, SLA personalizado e licenciamento anual.
            </p>
            <ul className="space-y-1.5 text-xs text-[#26364B] pt-1">
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#C5A46D]" /> Base de dados independente por grupo imobiliário</li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#C5A46D]" /> Domínio institucional próprio</li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-[#C5A46D]" /> Onboarding assistido e backups dedicados</li>
            </ul>
          </div>
        </div>
      )}

      {/* PLANS CATALOG */}
      {tab === 'plans' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <p className="text-sm text-[#5C6A7D]">Escolha a capacidade adequada à sua carteira.</p>
            <div className="flex gap-1 p-1 bg-white border border-[#E2E6EC] rounded-lg">
              <button
                type="button"
                onClick={() => setCycle('monthly')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${cycle === 'monthly' ? 'bg-[#111C2C] text-white' : 'text-[#5C6A7D]'}`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setCycle('annual')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${cycle === 'annual' ? 'bg-[#111C2C] text-white' : 'text-[#5C6A7D]'}`}
              >
                Anual (-20%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLANS.map((plan) => {
              const isCurrent = activeCompany?.plan === plan;
              const price = getPlanPrice(plan, currency, cycle);
              return (
                <div
                  key={plan}
                  className={`rounded-xl p-6 border flex flex-col ${
                    plan === 'business'
                      ? 'bg-[#111C2C] text-white border-[#111C2C]'
                      : 'bg-white text-[#111C2C] border-[#E2E6EC]'
                  }`}
                >
                  <p className={`text-xs ${plan === 'business' ? 'text-[#C5A46D]' : 'text-[#5C6A7D]'}`}>
                    Até {PLAN_LIMITS[plan]} unidades
                  </p>
                  <h3 className="text-xl font-semibold mt-1">{PLAN_LABELS[plan]}</h3>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-3">
                    {formatMoney(price, currency)}
                  </p>
                  <p className={`text-[11px] ${plan === 'business' ? 'text-white/60' : 'text-[#5C6A7D]'}`}>
                    {cycle === 'annual' ? 'por ano (20% desconto)' : 'por mês'}
                  </p>
                  <ul className={`mt-5 pt-4 border-t space-y-2 text-xs flex-1 ${plan === 'business' ? 'border-white/15 text-white/85' : 'border-[#E2E6EC] text-[#5C6A7D]'}`}>
                    {SAAS_FEATURES[plan].map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-[#C5A46D] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => setUpgradeTarget({ plan, mode: plan === 'enterprise' ? 'private' : 'cloud' })}
                    className={`mt-5 w-full py-2.5 text-xs font-semibold rounded-md transition-colors disabled:opacity-50 ${
                      plan === 'business'
                        ? 'bg-[#C5A46D] text-[#111C2C]'
                        : 'bg-[#111C2C] text-white hover:bg-[#26364B]'
                    }`}
                  >
                    {isCurrent ? 'Plano atual' : `Solicitar ${PLAN_LABELS[plan]}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* INVOICES */}
      {tab === 'invoices' && (
        <div className="space-y-5">
          {isSuperAdmin && companies.length > 0 && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const comp = companies.find((c) => c.id === invCompanyId) || companies[0];
                if (!comp) return;
                try {
                  await createSubscriptionInvoice(profile, comp, {
                    billingCycle: invCycle,
                    periodLabel: invPeriod,
                    currency: invCurrency,
                    dueDate: invDueDate,
                  });
                  setFeedback({ type: 'success', message: `Fatura de subscrição emitida para ${comp.name}.` });
                  await loadCommercial();
                } catch (err) {
                  setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
                }
              }}
              className="bg-white border border-[#E2E6EC] rounded-lg p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-[#111C2C]">Emitir fatura de licença SaaS / Private</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <select value={invCompanyId} onChange={(e) => setInvCompanyId(e.target.value)} className="px-3 py-2 text-xs border border-[#E2E6EC] rounded-md">
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ({PLAN_LABELS[c.plan]})</option>)}
                </select>
                <select value={invCycle} onChange={(e) => setInvCycle(e.target.value as SubscriptionBillingCycle)} className="px-3 py-2 text-xs border border-[#E2E6EC] rounded-md">
                  <option value="monthly">Mensal</option>
                  <option value="annual">Anual (-20%)</option>
                </select>
                <select value={invCurrency} onChange={(e) => setInvCurrency(e.target.value as CurrencyCode)} className="px-3 py-2 text-xs border border-[#E2E6EC] rounded-md">
                  <option value="AOA">AOA (Kz)</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
                <input type="text" required value={invPeriod} onChange={(e) => setInvPeriod(e.target.value)} placeholder="Período (2026-12)" className="px-3 py-2 text-xs border border-[#E2E6EC] rounded-md" />
                <input type="date" required value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className="px-3 py-2 text-xs border border-[#E2E6EC] rounded-md" />
              </div>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">
                Emitir fatura
              </button>
            </form>
          )}

          <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
            {invoices.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#5C6A7D]">
                <Receipt className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />
                Sem faturas de subscrição emitidas.
              </div>
            ) : (
              invoices.map((inv) => (
                <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold">
                      {inv.invoiceNumber} · {inv.companyName}
                    </p>
                    <p className="text-xs text-[#5C6A7D]">
                      {PLAN_LABELS[inv.plan]} ({inv.deploymentMode}) · {inv.periodLabel} · Vence {inv.dueDate} · {INVOICE_STATUS_LABELS[inv.status]}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono font-bold tabular-nums">{formatMoney(inv.amount, inv.currency)}</span>
                    <button
                      type="button"
                      onClick={() => setPrintInvoice(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md hover:border-[#C5A46D]"
                    >
                      <FileText className="w-3.5 h-3.5" /> PDF
                    </button>
                    {isSuperAdmin && inv.status !== 'paid' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateSubscriptionInvoiceStatus(profile, inv, 'paid', `PAY-${Date.now()}`);
                          setFeedback({ type: 'success', message: `Fatura ${inv.invoiceNumber} marcada como paga.` });
                          await loadCommercial();
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white"
                      >
                        Marcar paga
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUPER ADMIN: UPGRADE REQUESTS */}
      {isSuperAdmin && tab === 'requests' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
          {planRequests.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#5C6A7D]">Sem pedidos de alteração de plano.</p>
          ) : (
            planRequests.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold">
                    {r.companyName}: {PLAN_LABELS[r.currentPlan]} → {PLAN_LABELS[r.requestedPlan]} ({r.requestedMode})
                  </p>
                  <p className="text-xs text-[#5C6A7D]">
                    {r.requesterEmail} · {r.estimatedUnits} unidades · Estado: {REQUEST_STATUS_LABELS[r.status]}
                  </p>
                  {r.notes && <p className="text-xs text-[#26364B] mt-1">{r.notes}</p>}
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await resolvePlanRequest(profile, r, true, 'Aprovado pela gestão comercial DOMORA.');
                        setFeedback({ type: 'success', message: `Upgrade aprovado para ${r.companyName}.` });
                        await loadCommercial();
                        await onRefresh();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await resolvePlanRequest(profile, r, false, 'Recusado.');
                        await loadCommercial();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 text-white"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Recusar
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SUPER ADMIN: COMMERCIAL LEADS */}
      {isSuperAdmin && tab === 'leads' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg divide-y divide-[#E2E6EC]">
          {leads.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C6A7D]">
              <Building2 className="w-6 h-6 text-[#C5A46D] mx-auto mb-2" />
              Ainda não existem leads comerciais submetidos na página pública.
            </div>
          ) : (
            leads.map((lead) => (
              <div key={lead.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div className="space-y-0.5">
                  <p className="font-semibold">{lead.companyName} — {lead.fullName}</p>
                  <p className="text-xs text-[#5C6A7D]">
                    {lead.email}{lead.phone ? ` · ${lead.phone}` : ''} · {lead.province || 'Luanda'} · {PLAN_LABELS[lead.interestedPlan]} ({lead.deploymentMode}) · {lead.estimatedUnits} unidades
                  </p>
                  {lead.message && <p className="text-xs text-[#26364B]">{lead.message}</p>}
                </div>
                <select
                  value={lead.status}
                  onChange={async (e) => {
                    await updateCommercialLeadStatus(lead.id, e.target.value as LeadStatus);
                    await loadCommercial();
                  }}
                  className="px-2.5 py-1.5 text-xs border border-[#E2E6EC] rounded-md shrink-0"
                >
                  {(Object.keys(LEAD_STATUS_LABELS) as LeadStatus[]).map((k) => (
                    <option key={k} value={k}>{LEAD_STATUS_LABELS[k]}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {/* UPGRADE REQUEST MODAL */}
      {upgradeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <form
            onSubmit={handleRequestUpgrade}
            className="w-full max-w-md bg-white rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111C2C]">
                Solicitar {PLAN_LABELS[upgradeTarget.plan]} ({upgradeTarget.mode === 'private' ? 'Private' : 'Cloud'})
              </h3>
              <button type="button" onClick={() => setUpgradeTarget(null)} className="p-1 text-[#5C6A7D]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#26364B]">Unidades estimadas</label>
              <input
                type="number"
                min="1"
                value={estimatedUnits}
                onChange={(e) => setEstimatedUnits(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#26364B]">Observações / necessidades</label>
              <textarea
                rows={3}
                value={upgradeNotes}
                onChange={(e) => setUpgradeNotes(e.target.value)}
                placeholder="Ex: Pretendemos migrar 4 condomínios em Talatona com domínio próprio..."
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setUpgradeTarget(null)} className="px-4 py-2 text-xs border border-[#E2E6EC] rounded-md">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">
                Enviar pedido
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRINTABLE SAAS INVOICE */}
      {printInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <div className="w-full max-w-xl bg-white rounded-xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-sm font-semibold">Fatura de Licenciamento</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#111C2C] text-white rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir / PDF
                </button>
                <button type="button" onClick={() => setPrintInvoice(null)} className="p-1.5 bg-[#F4F5F7] rounded-md">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="domora-print-area border border-[#E2E6EC] rounded-lg p-6 space-y-5">
              <div className="flex justify-between border-b border-[#E2E6EC] pb-4">
                <div>
                  <p className="font-display text-lg font-bold tracking-[0.14em]">DOMORA</p>
                  <p className="text-xs text-[#5C6A7D]">Intelligent Property Management · Luanda, Angola</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-mono font-bold">{printInvoice.invoiceNumber}</p>
                  <p className="text-[#5C6A7D]">Vencimento: {printInvoice.dueDate}</p>
                </div>
              </div>
              <div className="text-xs space-y-1">
                <p className="text-[#5C6A7D]">Cliente</p>
                <p className="text-sm font-semibold">{printInvoice.companyName}</p>
                <p>Plano {PLAN_LABELS[printInvoice.plan]} · Modalidade {DEPLOYMENT_LABELS[printInvoice.deploymentMode]}</p>
                <p>Período: {printInvoice.periodLabel} ({printInvoice.billingCycle === 'annual' ? 'Anual' : 'Mensal'})</p>
              </div>
              <div className="flex justify-between items-center pt-4 border-t border-[#E2E6EC]">
                <span className="text-sm font-semibold">Total ({INVOICE_STATUS_LABELS[printInvoice.status]})</span>
                <span className="text-xl font-bold font-mono tabular-nums">
                  {formatMoney(printInvoice.amount, printInvoice.currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
