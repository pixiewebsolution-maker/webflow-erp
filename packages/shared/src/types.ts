import type { Role } from './constants.js';

/** API response shapes shared by web and api. Dates are ISO strings over the wire. */

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: Role;
  /** Company logo (https or data: URL), or null to show the initials. */
  logoUrl: string | null;
}

export interface MeResponse {
  id: string;
  email: string;
  name: string;
  timezone: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  /** Can open the platform admin dashboard (PLATFORM_ADMIN_EMAILS on the server). */
  isPlatformAdmin: boolean;
  workspaces: WorkspaceSummary[];
}

export interface WorkspaceResponse {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  country: string | null;
  agentsSeeOwnLeadsOnly: boolean;
  logoUrl: string | null;
  createdAt: string;
}

export interface MemberResponse {
  id: string; // membership id
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}

export interface InvitationResponse {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
}

export interface InvitationLookupResponse {
  email: string;
  role: Role;
  workspaceName: string;
  hasAccount: boolean;
  expired: boolean;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
  error?: string;
}
