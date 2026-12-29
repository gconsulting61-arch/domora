import { Plus, Trash2, Users } from 'lucide-react';
import React, { useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { Modal } from '../../components/ui/Modal';
import {
  createInvitation,
  revokeInvitation,
  updateUserProfile,
} from '../../services/domoraService';
import { getFriendlyErrorMessage } from '../../services/firestoreErrors';
import type {
  Company,
  Invitation,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../types/domora';
import {
  ASSIGNABLE_ROLES,
  USER_ROLE_LABELS,
  USER_STATUS_LABELS,
  formatDatePt,
} from '../../utils/constants';

interface UsersModuleProps {
  profile: UserProfile;
  companies: Company[];
  users: UserProfile[];
  invitations: Invitation[];
  onRefresh: () => Promise<void>;
}

export function UsersModule({
  profile,
  companies,
  users,
  invitations,
  onRefresh,
}: UsersModuleProps) {
  const canManage =
    profile.role === 'super_admin' ||
    profile.role === 'company_admin' ||
    profile.role === 'condo_manager';

  const [tab, setTab] = useState<'members' | 'invites' | 'rbac'>('members');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    displayName: '',
    email: '',
    role: 'condo_manager' as Exclude<UserRole, 'super_admin'>,
    companyId: profile.companyId || companies[0]?.id || '',
  });
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('resident');
  const [editStatus, setEditStatus] = useState<UserStatus>('active');
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCompany = inviteForm.companyId || profile.companyId || companies[0]?.id;
    if (!targetCompany) {
      setFeedback({ type: 'error', message: 'Selecione uma empresa antes de emitir um convite.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createInvitation(profile, {
        companyId: targetCompany,
        email: inviteForm.email,
        displayName: inviteForm.displayName,
        role: inviteForm.role,
      });
      setInviteOpen(false);
      setInviteForm({
        displayName: '',
        email: '',
        role: 'condo_manager',
        companyId: profile.companyId || companies[0]?.id || '',
      });
      setFeedback({ type: 'success', message: 'Convite registado com sucesso.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateUserProfile(
        profile,
        editingUser.uid,
        {
          displayName: editingUser.displayName,
          phone: editingUser.phone,
          jobTitle: editingUser.jobTitle,
          role: editRole,
          status: editStatus,
        },
        editingUser.companyId || profile.companyId,
      );
      setEditingUser(null);
      setFeedback({ type: 'success', message: 'Permissões do utilizador atualizadas.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await revokeInvitation(profile, revokeTarget.id, revokeTarget.companyId);
      setRevokeTarget(null);
      setFeedback({ type: 'success', message: 'Convite revogado.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', message: getFriendlyErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111C2C] tracking-tight">
            Utilizadores e Permissões
          </h1>
          <p className="text-sm text-[#5C6A7D]">
            Controlo de acessos baseado em perfis (RBAC) com 11 funções organizacionais.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Convidar utilizador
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

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#E8EBEF] rounded-md">
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'members' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Utilizadores ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('invites')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'invites' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Convites ({invitations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rbac')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            tab === 'rbac' ? 'bg-white text-[#111C2C]' : 'text-[#5C6A7D] hover:text-[#111C2C]'
          }`}
        >
          Matriz de Perfis (11)
        </button>
      </div>

      {tab === 'members' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Utilizador</th>
                  <th className="px-4 py-3.5">Perfil RBAC</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5">Registado em</th>
                  {canManage && <th className="px-6 py-3.5 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-[#F4F5F7]/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-medium text-[#111C2C]">{u.displayName}</div>
                      <div className="text-xs text-[#5C6A7D]">{u.email}</div>
                    </td>
                    <td className="px-4 py-4 text-[#26364B]">{USER_ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-4 text-[#26364B]">{USER_STATUS_LABELS[u.status]}</td>
                    <td className="px-4 py-4 text-[#5C6A7D] font-mono tabular-nums text-xs">
                      {formatDatePt(u.createdAt)}
                    </td>
                    {canManage && (
                      <td className="px-6 py-4 text-right">
                        {u.uid !== profile.uid && u.role !== 'super_admin' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUser(u);
                              setEditRole(u.role);
                              setEditStatus(u.status);
                            }}
                            className="text-xs font-medium text-[#26364B] hover:text-[#111C2C] px-2.5 py-1.5 border border-[#E2E6EC] rounded-md"
                          >
                            Gerir perfil
                          </button>
                        ) : (
                          <span className="text-xs text-[#5C6A7D]">
                            {u.uid === profile.uid ? 'Sessão atual' : 'Protegido'}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'invites' &&
        (invitations.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="Sem convites pendentes"
            description="Emita convites para gestores, directores financeiros, porteiros ou moradores da sua organização."
            actionLabel={canManage ? 'Convidar utilizador' : undefined}
            onAction={canManage ? () => setInviteOpen(true) : undefined}
          />
        ) : (
          <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                    <th className="px-6 py-3.5">Convidado</th>
                    <th className="px-4 py-3.5">Perfil atribuído</th>
                    <th className="px-4 py-3.5">Data</th>
                    <th className="px-6 py-3.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {invitations.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#F4F5F7]/50">
                      <td className="px-6 py-4">
                        <div className="font-medium text-[#111C2C]">{inv.displayName}</div>
                        <div className="text-xs text-[#5C6A7D]">{inv.email}</div>
                      </td>
                      <td className="px-4 py-4 text-[#26364B]">{USER_ROLE_LABELS[inv.role]}</td>
                      <td className="px-4 py-4 text-xs font-mono tabular-nums text-[#5C6A7D]">
                        {formatDatePt(inv.createdAt)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(inv)}
                          className="inline-flex items-center gap-1 text-xs text-red-700 hover:text-red-800 px-2.5 py-1.5 border border-red-200 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Revogar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {tab === 'rbac' && (
        <div className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F4F5F7]/60 text-left text-xs font-medium text-[#5C6A7D]">
                  <th className="px-6 py-3.5">Perfil</th>
                  <th className="px-4 py-3.5">Âmbito</th>
                  <th className="px-6 py-3.5">Acesso principal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((role) => (
                  <tr key={role}>
                    <td className="px-6 py-3.5 font-medium text-[#111C2C]">
                      {USER_ROLE_LABELS[role]}
                    </td>
                    <td className="px-4 py-3.5 text-[#5C6A7D] font-mono text-xs">{role}</td>
                    <td className="px-6 py-3.5 text-[#26364B]">
                      {role === 'super_admin' && 'Governação global, empresas, planos e infraestrutura'}
                      {role === 'company_admin' && 'Administração total da empresa, utilizadores e condomínios'}
                      {role === 'condo_manager' && 'Gestão operacional de condomínios, edifícios e vivendas'}
                      {role === 'finance_director' && 'Quotas, tesouraria, despesas e reconciliação (Fase 3)'}
                      {role === 'admin_staff' && 'Apoio administrativo, cadastros e documentos'}
                      {role === 'doorman' && 'Registo de visitantes e portaria (Fase 4)'}
                      {role === 'security' && 'Controlo de acessos e ocorrências (Fase 4)'}
                      {role === 'owner' && 'Consulta patrimonial e portal do proprietário (Fase 5)'}
                      {role === 'tenant' && 'Portal do inquilino, avisos e reservas (Fase 5)'}
                      {role === 'resident' && 'Portal do morador e autorizações QR (Fase 5)'}
                      {role === 'service_provider' && 'Ordens de serviço e manutenção atribuída (Fase 4)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Convidar utilizador"
        subtitle="Quando o convidado iniciar sessão com este e-mail verificado, será vinculado automaticamente à empresa com o perfil atribuído."
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="inv-name" className="block text-sm font-medium text-[#26364B]">
              Nome completo
            </label>
            <input
              id="inv-name"
              type="text"
              required
              minLength={2}
              value={inviteForm.displayName}
              onChange={(e) => setInviteForm({ ...inviteForm, displayName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="inv-email" className="block text-sm font-medium text-[#26364B]">
              E-mail
            </label>
            <input
              id="inv-email"
              type="email"
              required
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md focus:border-[#111C2C] outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="inv-role" className="block text-sm font-medium text-[#26364B]">
              Perfil de acesso
            </label>
            <select
              id="inv-role"
              value={inviteForm.role}
              onChange={(e) =>
                setInviteForm({
                  ...inviteForm,
                  role: e.target.value as Exclude<UserRole, 'super_admin'>,
                })
              }
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {USER_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          {profile.role === 'super_admin' && companies.length > 0 && (
            <div className="space-y-1">
              <label htmlFor="inv-company" className="block text-sm font-medium text-[#26364B]">
                Empresa
              </label>
              <select
                id="inv-company"
                value={inviteForm.companyId}
                onChange={(e) => setInviteForm({ ...inviteForm, companyId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A emitir...' : 'Registar convite'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Gerir permissões do utilizador"
        subtitle={editingUser?.email}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="eu-role" className="block text-sm font-medium text-[#26364B]">
              Perfil
            </label>
            <select
              id="eu-role"
              value={editRole}
              onChange={(e) => setEditRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {USER_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="eu-status" className="block text-sm font-medium text-[#26364B]">
              Estado
            </label>
            <select
              id="eu-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as UserStatus)}
              className="w-full px-3 py-2 text-sm border border-[#E2E6EC] rounded-md bg-white focus:border-[#111C2C] outline-none"
            >
              <option value="active">Ativo</option>
              <option value="invited">Convidado</option>
              <option value="suspended">Suspenso</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="px-4 py-2 text-sm font-medium text-[#26364B] border border-[#E2E6EC] rounded-md hover:bg-[#F4F5F7]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] disabled:opacity-60"
            >
              {busy ? 'A guardar...' : 'Atualizar'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revogar convite"
        description={`Pretende revogar o convite emitido para ${revokeTarget?.email}?`}
        confirmLabel="Revogar convite"
        busy={busy}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={handleRevoke}
      />
    </div>
  );
}
