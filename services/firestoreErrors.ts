import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function authDomainNotAuthorizedMessage(): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : 'o domínio atual';
  return `O domínio ${host} não está autorizado para o acesso com Google no Firebase. Adicione-o em Firebase Console → Authentication → Settings → Authorized domains.`;
}

export function getFriendlyErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('auth/unauthorized-domain') || raw.includes('not authorized for OAuth')) {
    return authDomainNotAuthorizedMessage();
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Não tem permissão para executar esta operação nesta empresa.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'O login por e-mail e palavra-passe não está ativado na consola de autenticação. Utilize o acesso com Google.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Credenciais inválidas. Verifique o e-mail e a palavra-passe.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Janela de autenticação fechada antes de concluir o acesso.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'Este e-mail já se encontra registado.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'A palavra-passe deve conter pelo menos 6 caracteres.';
  }
  if (
    raw.includes('the client is offline') ||
    raw.includes('unavailable') ||
    raw.includes('Could not reach Cloud Firestore backend')
  ) {
    return 'Não foi possível comunicar com a base de dados neste momento. Verifique a sua ligação à internet e tente novamente.';
  }
  if (raw.includes('Quota exceeded')) {
    return 'Limite diário de operações atingido. Tente novamente amanhã.';
  }
  return 'Ocorreu um erro ao processar o pedido. Tente novamente.';
}
