import React from 'react';
import { DomoraLogo } from './DomoraLogo';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Erro inesperado na aplicação.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('DOMORA ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E6EC] rounded-lg p-8 space-y-5">
            <DomoraLogo />
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-[#111C2C]">
                Não foi possível carregar este módulo
              </h1>
              <p className="text-sm text-[#5C6A7D] leading-relaxed">
                Ocorreu uma falha inesperada durante a execução. Recarregue a página para retomar a sessão com segurança.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap"
            >
              Recarregar aplicação
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
