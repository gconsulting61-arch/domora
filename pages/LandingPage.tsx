import { ArrowRight, Building2, Check, CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { DomoraLogo } from '../components/DomoraLogo';
import { ImageWithFallback } from '../components/ui/ImageWithFallback';
import { submitCommercialLead } from '../services/saasService';
import type { DeploymentMode, SubscriptionPlan } from '../types/domora';
import { BRAND_IMAGES } from '../utils/constants';

interface LandingPageProps {
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

const PLANS = [
  {
    name: 'Starter',
    audience: 'Condomínios independentes',
    limit: 'Até 30 unidades',
    mode: 'Cloud',
    features: [
      'Registo de condomínio e edifícios ou vivendas',
      'Controlo de acessos e perfis básicos',
      'Repositório documental e histórico de alterações',
    ],
  },
  {
    name: 'Professional',
    audience: 'Equipas administrativas',
    limit: 'Até 100 unidades',
    mode: 'Cloud',
    features: [
      'Múltiplos condomínios numa única conta',
      'RBAC granular por função operacional',
      'Relatórios executivos de ocupação e estrutura',
    ],
  },
  {
    name: 'Business',
    audience: 'Empresas gestoras',
    limit: 'Até 300 unidades',
    mode: 'Cloud',
    highlighted: true,
    features: [
      'Isolamento multi-tenant completo por empresa',
      'Convites, auditoria imutável e controlo de equipas',
      'Suporte prioritário para operações em Angola',
    ],
  },
  {
    name: 'Enterprise',
    audience: 'Grandes patrimónios',
    limit: 'Mais de 300 unidades',
    mode: 'Cloud ou Private',
    features: [
      'Infraestrutura dedicada e domínio próprio',
      'Políticas de segurança e backups independentes',
      'Licenciamento anual e onboarding assistido',
    ],
  },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteSent, setQuoteSent] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadUnits, setLeadUnits] = useState('60');
  const [leadPlan, setLeadPlan] = useState<SubscriptionPlan>('business');
  const [leadMode, setLeadMode] = useState<DeploymentMode>('cloud');
  const [leadMsg, setLeadMsg] = useState('');

  const openQuoteModal = (plan: SubscriptionPlan = 'business', mode: DeploymentMode = 'cloud') => {
    setLeadPlan(plan);
    setLeadMode(mode);
    setQuoteSent(false);
    setQuoteError(null);
    setQuoteOpen(true);
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteSubmitting(true);
    setQuoteError(null);
    try {
      await submitCommercialLead({
        fullName: leadName,
        companyName: leadCompany,
        email: leadEmail,
        phone: leadPhone,
        estimatedUnits: Number(leadUnits) || 30,
        interestedPlan: leadPlan,
        deploymentMode: leadMode,
        message: leadMsg,
      });
      setQuoteSent(true);
      setLeadName('');
      setLeadCompany('');
      setLeadEmail('');
      setLeadPhone('');
      setLeadMsg('');
    } catch {
      setQuoteError('Não foi possível enviar o pedido neste momento. Tente novamente.');
    } finally {
      setQuoteSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#111C2C]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E6EC]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#inicio" className="font-display text-lg font-bold tracking-[0.14em] text-[#111C2C] whitespace-nowrap shrink-0">
            DOMORA
          </a>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#26364B]">
            <a href="#capacidades" className="hover:text-[#111C2C] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Capacidades
            </a>
            <a href="#modalidades" className="hover:text-[#111C2C] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Modalidades
            </a>
            <a href="#arquitetura" className="hover:text-[#111C2C] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Segurança
            </a>
            <a href="#planos" className="hover:text-[#111C2C] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Planos
            </a>
          </nav>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap shrink-0"
          >
            Entrar na plataforma
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="inicio" className="relative bg-[#111C2C] text-white overflow-hidden">
        <div className="absolute inset-0">
          <ImageWithFallback
            src={BRAND_IMAGES.hero}
            alt="Complexo residencial contemporâneo à beira-mar em Luanda ao entardecer"
            className="w-full h-full object-cover object-center opacity-55"
            fallbackLabel="DOMORA · Intelligent Property Management"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#111C2C] via-[#111C2C]/85 to-[#111C2C]/35" />
        </div>

        <div className="relative max-w-[1280px] mx-auto px-6 py-24 lg:py-32">
          <div className="max-w-2xl space-y-6">
            <p className="text-xs font-medium tracking-[0.16em] text-[#C5A46D]">
              Angola · Mercados Internacionais
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-semibold leading-[1.08] tracking-tight text-white">
              A inteligência por trás de cada espaço.
            </h1>
            <p className="text-base lg:text-lg text-white/80 leading-relaxed max-w-xl">
              Plataforma empresarial para empresas administradoras e condomínios gerirem edifícios, apartamentos, vivendas, equipas e permissões numa única estrutura segura e multi-tenant.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#C5A46D] text-[#111C2C] rounded-md hover:bg-[#b39259] transition-colors whitespace-nowrap"
              >
                Aceder à consola
                <ArrowRight className="w-4 h-4" />
              </button>
              <Link
                to="/morador/login"
                className="inline-flex items-center px-5 py-3 text-sm font-medium text-white border border-[#C5A46D]/60 rounded-md hover:bg-[#C5A46D]/15 transition-colors whitespace-nowrap"
              >
                Portal do Morador
              </Link>
              <a
                href="#planos"
                className="inline-flex items-center px-5 py-3 text-sm font-medium text-white/85 border border-white/25 rounded-md hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Conhecer planos
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Section */}
      <section id="capacidades" className="bg-[#FFFFFF] py-20 lg:py-24 border-b border-[#E2E6EC]">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="max-w-2xl mb-14 space-y-3">
            <p className="text-xs font-medium tracking-[0.14em] text-[#C5A46D]">
              Domínio Patrimonial
            </p>
            <h2 className="text-3xl lg:text-4xl font-semibold tracking-tight text-[#111C2C]">
              Estruturas verticais e horizontais com rigor de engenharia.
            </h2>
            <p className="text-[#5C6A7D] text-base leading-relaxed">
              Concebida para operar desde uma única residencial fechada até carteiras com centenas de condomínios e milhares de fracções autónomas.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <article className="lg:col-span-7 border border-[#E2E6EC] rounded-lg overflow-hidden bg-white flex flex-col">
              <div className="aspect-[16/9] w-full overflow-hidden bg-[#F4F5F7]">
                <ImageWithFallback
                  src={BRAND_IMAGES.vertical}
                  alt="Torre residencial moderna com varandas em pedra"
                  className="w-full h-full object-cover"
                  fallbackLabel="Condomínios Verticais"
                />
              </div>
              <div className="p-7 space-y-2.5 flex-1">
                <p className="text-xs text-[#5C6A7D] font-mono tabular-nums">01. Edifícios e Apartamentos</p>
                <h3 className="text-xl font-semibold text-[#111C2C]">
                  Hierarquia completa de fracções verticais
                </h3>
                <p className="text-sm text-[#5C6A7D] leading-relaxed">
                  Organize condomínio, edifícios, blocos, pisos e apartamentos com tipologia, área útil, garagens, arrecadações e estado real de ocupação.
                </p>
              </div>
            </article>

            <div className="lg:col-span-5 flex flex-col gap-6">
              <article className="border border-[#E2E6EC] rounded-lg overflow-hidden bg-white flex flex-col flex-1">
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#F4F5F7]">
                  <ImageWithFallback
                    src={BRAND_IMAGES.horizontal}
                    alt="Residencial fechada de vivendas contemporâneas"
                    className="w-full h-full object-cover"
                    fallbackLabel="Vivendas e Residenciais"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs text-[#5C6A7D] font-mono tabular-nums">02. Vivendas e Lotes</p>
                  <h3 className="text-lg font-semibold text-[#111C2C]">
                    Zonas, quadras, ruas e residências
                  </h3>
                  <p className="text-sm text-[#5C6A7D] leading-relaxed">
                    Módulo dedicado para condomínios horizontais com área de terreno, área construída, piscina, jardim e anexos.
                  </p>
                </div>
              </article>

              <article className="border border-[#E2E6EC] rounded-lg overflow-hidden bg-white flex flex-col flex-1">
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#F4F5F7]">
                  <ImageWithFallback
                    src={BRAND_IMAGES.commercial}
                    alt="Átrio executivo de edifício comercial moderno"
                    className="w-full h-full object-cover"
                    fallbackLabel="Edifícios Comerciais"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs text-[#5C6A7D] font-mono tabular-nums">03. Complexos Mistos e Comerciais</p>
                  <h3 className="text-lg font-semibold text-[#111C2C]">
                    Gestão centralizada de múltiplas empresas
                  </h3>
                  <p className="text-sm text-[#5C6A7D] leading-relaxed">
                    Controle carteiras empresariais, escritórios e espaços residenciais sob uma única governação e trilha de auditoria.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* Cloud vs Private Modalities */}
      <section id="modalidades" className="bg-[#F4F5F7] py-20 lg:py-24 border-b border-[#E2E6EC]">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="max-w-2xl mb-12 space-y-3">
            <p className="text-xs font-medium tracking-[0.14em] text-[#C5A46D]">
              Modelo Comercial
            </p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#111C2C]">
              Uma arquitectura comum em duas modalidades de operação.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E2E6EC] rounded-lg p-8 space-y-4">
              <p className="text-xs font-mono text-[#5C6A7D]">Modalidade SaaS</p>
              <h3 className="text-2xl font-semibold text-[#111C2C]">DOMORA Cloud</h3>
              <p className="text-sm text-[#5C6A7D] leading-relaxed">
                Subscrição mensal ou anual com isolamento lógico rigoroso por empresa, atualizações contínuas e ativação imediata para administradoras e condomínios.
              </p>
              <div className="pt-3 border-t border-[#E2E6EC] space-y-2.5 text-sm text-[#26364B]">
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Isolamento multi-tenant verificado no servidor</span></div>
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Escala imediata de 30 a mais de 300 unidades</span></div>
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Gestão centralizada de contas e subscrições</span></div>
              </div>
            </div>

            <div className="bg-[#111C2C] text-white border border-[#26364B] rounded-lg p-8 space-y-4">
              <p className="text-xs font-mono text-[#C5A46D]">Instalação Dedicada</p>
              <h3 className="text-2xl font-semibold text-white">DOMORA Private</h3>
              <p className="text-sm text-white/75 leading-relaxed">
                Para grupos imobiliários e instituições que exigem base de dados independente, domínio próprio, políticas internas de backups e licenciamento personalizado.
              </p>
              <div className="pt-3 border-t border-white/15 space-y-2.5 text-sm text-white/85">
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Infraestrutura e base de dados independentes</span></div>
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Configuração à medida e domínio institucional</span></div>
                <div className="flex items-center gap-2.5"><Check className="w-4 h-4 text-[#C5A46D] shrink-0" /><span>Retenção e backups dedicados por contrato</span></div>
              </div>
              <button
                type="button"
                onClick={() => openQuoteModal('enterprise', 'private')}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#C5A46D] text-[#111C2C] hover:bg-[#b39259]"
              >
                Pedir proposta Private
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Security & RBAC */}
      <section id="arquitetura" className="bg-white py-20 border-b border-[#E2E6EC]">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-[#F4F5F7] text-[#111C2C] flex items-center justify-center mb-3">
                <ShieldCheck className="w-5 h-5 text-[#111C2C]" />
              </div>
              <h3 className="text-lg font-semibold text-[#111C2C]">Isolamento Multi-Tenant</h3>
              <p className="text-sm text-[#5C6A7D] leading-relaxed">
                Cada empresa acede exclusivamente aos seus condomínios, edifícios, vivendas e colaboradores através de regras obrigatórias aplicadas diretamente na base de dados.
              </p>
            </div>
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-[#F4F5F7] text-[#111C2C] flex items-center justify-center mb-3">
                <KeyRound className="w-5 h-5 text-[#111C2C]" />
              </div>
              <h3 className="text-lg font-semibold text-[#111C2C]">11 Perfis RBAC</h3>
              <p className="text-sm text-[#5C6A7D] leading-relaxed">
                De Super Administrador DOMORA e Director Financeiro até Porteiros, Proprietários, Inquilinos e Prestadores de Serviços, com controlo de atribuições.
              </p>
            </div>
            <div className="space-y-2.5">
              <div className="w-9 h-9 rounded-md bg-[#F4F5F7] text-[#111C2C] flex items-center justify-center mb-3">
                <Building2 className="w-5 h-5 text-[#111C2C]" />
              </div>
              <h3 className="text-lg font-semibold text-[#111C2C]">Auditoria Imutável</h3>
              <p className="text-sm text-[#5C6A7D] leading-relaxed">
                Todas as alterações estruturais de empresas, utilizadores, condomínios e unidades ficam registadas em histórico cronológico protegido contra eliminação.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Matrix */}
      <section id="planos" className="bg-[#F4F5F7] py-20 lg:py-24">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-2.5 max-w-xl">
              <p className="text-xs font-medium tracking-[0.14em] text-[#C5A46D]">
                Escalabilidade Comercial
              </p>
              <h2 className="text-3xl font-semibold tracking-tight text-[#111C2C]">
                Planos dimensionados à realidade da sua carteira.
              </h2>
            </div>
            <div className="flex flex-wrap gap-3 self-start md:self-auto">
              <button
                type="button"
                onClick={() => openQuoteModal('business', 'cloud')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-[#111C2C] text-[#111C2C] rounded-md hover:bg-white transition-colors whitespace-nowrap"
              >
                Pedir proposta
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap"
              >
                Começar avaliação
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-lg p-6 border flex flex-col ${
                  plan.highlighted
                    ? 'bg-[#111C2C] text-white border-[#111C2C]'
                    : 'bg-white text-[#111C2C] border-[#E2E6EC]'
                }`}
              >
                <div className="space-y-1">
                  <p className={`text-xs ${plan.highlighted ? 'text-[#C5A46D]' : 'text-[#5C6A7D]'}`}>
                    {plan.mode} · {plan.audience}
                  </p>
                  <h3 className="text-xl font-semibold">{plan.name}</h3>
                  <p className={`text-sm font-mono tabular-nums pt-2 ${plan.highlighted ? 'text-white/90' : 'text-[#26364B]'}`}>
                    {plan.limit}
                  </p>
                </div>
                <ul className={`mt-6 pt-5 border-t space-y-2.5 text-sm flex-1 ${plan.highlighted ? 'border-white/15 text-white/80' : 'border-[#E2E6EC] text-[#5C6A7D]'}`}>
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#C5A46D] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-[#E2E6EC] py-12">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <DomoraLogo />
            <p className="text-sm text-[#5C6A7D]">
              DOMORA — Intelligent Property Management · Luanda, Angola
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-[#5C6A7D]">
            <a href="#capacidades" className="hover:text-[#111C2C]">Capacidades</a>
            <a href="#modalidades" className="hover:text-[#111C2C]">Modalidades</a>
            <a href="#planos" className="hover:text-[#111C2C]">Planos</a>
            <Link to="/morador/login" className="text-[#26364B] font-medium hover:underline underline-offset-4">
              Portal do Morador
            </Link>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-[#111C2C] font-medium hover:underline underline-offset-4"
            >
              Aceder à conta
            </button>
          </div>
        </div>
      </footer>

      {quoteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111C2C]/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white text-[#111C2C] rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">Pedir proposta comercial</h3>
              <button type="button" onClick={() => setQuoteOpen(false)} className="p-1 text-[#5C6A7D]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {quoteSent ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold">Pedido registado com sucesso</p>
                <p className="text-xs text-[#5C6A7D]">
                  A equipa comercial DOMORA entrará em contacto em breve para apresentar a proposta ideal.
                </p>
                <button type="button" onClick={() => setQuoteOpen(false)} className="px-4 py-2 text-xs font-semibold rounded-md bg-[#111C2C] text-white">
                  Fechar
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitQuote} className="space-y-3">
                {quoteError && <p className="text-xs text-rose-600">{quoteError}</p>}
                <input required value={leadName} onChange={(e) => setLeadName(e.target.value)} placeholder="Nome completo" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                <input required value={leadCompany} onChange={(e) => setLeadCompany(e.target.value)} placeholder="Empresa ou condomínio" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input type="email" required value={leadEmail} onChange={(e) => setLeadEmail(e.target.value)} placeholder="E-mail profissional" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                  <input value={leadPhone} onChange={(e) => setLeadPhone(e.target.value)} placeholder="Telefone (+244)" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select value={leadPlan} onChange={(e) => setLeadPlan(e.target.value as SubscriptionPlan)} className="px-2 py-2 text-xs border border-[#E2E6EC] rounded-md">
                    <option value="starter">Starter</option>
                    <option value="professional">Professional</option>
                    <option value="business">Business</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                  <select value={leadMode} onChange={(e) => setLeadMode(e.target.value as DeploymentMode)} className="px-2 py-2 text-xs border border-[#E2E6EC] rounded-md">
                    <option value="cloud">Cloud</option>
                    <option value="private">Private</option>
                  </select>
                  <input type="number" min="1" value={leadUnits} onChange={(e) => setLeadUnits(e.target.value)} placeholder="Unidades" className="px-2 py-2 text-xs border border-[#E2E6EC] rounded-md font-mono" />
                </div>
                <textarea rows={2} value={leadMsg} onChange={(e) => setLeadMsg(e.target.value)} placeholder="Detalhes ou objetivos (opcional)" className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md" />
                <button type="submit" disabled={quoteSubmitting} className="w-full py-2.5 text-sm font-semibold rounded-md bg-[#111C2C] text-white disabled:opacity-60">
                  {quoteSubmitting ? 'A enviar...' : 'Enviar pedido de proposta'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
