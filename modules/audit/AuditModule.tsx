import { History, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import type { AuditLog } from '../../types/domora';
import { formatDateTimePt } from '../../utils/constants';

export function AuditModule({ logs }: { logs: AuditLog[] }) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q),
    );
  }, [logs, search]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
          Registo de Auditoria
        </h1>
        <p className="text-sm text-[#5C6A7D]">
          Histórico cronológico imutável de todas as alterações estruturais executadas na conta.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#5C6A7D] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Pesquisar evento, ação ou utilizador..."
          className="w-full pl-9 pr-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<History className="w-5 h-5" />}
          title="Sem eventos de auditoria"
          description="Qualquer criação, atualização ou remoção de empresas, utilizadores, condomínios ou unidades será registada aqui."
        />
      ) : (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Data / Hora</th>
                  <th className="px-4 py-3.5">Ação</th>
                  <th className="px-4 py-3.5">Descrição</th>
                  <th className="px-6 py-3.5">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {filtered.map((log) => (
                  <tr key={log.id}>
                    <td className="px-6 py-3.5 text-xs font-mono tabular-nums text-[#5C6A7D] whitespace-nowrap">
                      {formatDateTimePt(log.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-mono text-[#26364B] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3.5 text-[#111C2C]">{log.summary}</td>
                    <td className="px-6 py-3.5 text-xs text-[#5C6A7D]">{log.actorEmail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
