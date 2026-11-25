import type { Request } from 'express';
import type { Role } from '@wtflo/db';
import type { AccessState } from '@wtflo/shared';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  timezone: string;
  avatarUrl: string | null;
  emailVerifiedAt: Date | null;
}

export interface WorkspaceMembership {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  workspace: {
    country: string | null;
    currency: string;
    timezone: string;
    agentsSeeOwnLeadsOnly: boolean;
  };
  /** Trial running, paid, or limited (trial over, not paid). Set by WorkspaceGuard. */
  access: AccessState;
  /** In limited mode: the only leads this workspace may see. */
  limitedLeadIds?: string[];
}

export function isAdminRole(role: Role): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

export interface AppRequest extends Request {
  user?: AuthUser;
  sessionId?: string;
  membership?: WorkspaceMembership;
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function clientMeta(req: Request) {
  return {
    ip: req.ip ?? null,
    userAgent: (req.headers['user-agent'] ?? '').slice(0, 300) || null,
  };
}
