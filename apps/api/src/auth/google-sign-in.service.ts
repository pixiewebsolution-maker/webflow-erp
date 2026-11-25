import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { randomToken } from '../common/crypto.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Sign-in only: name and email. Calendar access is asked for separately in Integrations. */
const SCOPES = ['openid', 'email', 'profile'];
/** How long a new Google user has to finish the company step. */
const PENDING_TTL_MS = 30 * 60_000;
/** Ties Google's callback to the browser that started it (stops login CSRF). */
export const GOOGLE_STATE_COOKIE = 'wtflo_google_state';

export interface GoogleProfile {
  email: string;
  name: string;
}

/**
 * "Continue with Google" for sign-in and sign-up, over plain HTTPS. Uses the same Google OAuth
 * client as Google Calendar (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
 */
@Injectable()
export class GoogleSignInService {
  private readonly key: Buffer;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = Buffer.from(env.ENCRYPTION_KEY, 'base64');
  }

  get configured(): boolean {
    return !!this.env.GOOGLE_CLIENT_ID && !!this.env.GOOGLE_CLIENT_SECRET;
  }

  /** Add this exact address under "Authorised redirect URIs" in Google Cloud. */
  get redirectUri(): string {
    return `${this.env.APP_URL}/api/v1/auth/google/callback`;
  }

  /** A random value for the state cookie, and the signed state that carries it to Google and back. */
  newState(): { nonce: string; state: string } {
    const nonce = randomToken(16);
    const payload = `${nonce}.${Date.now() + 10 * 60_000}`;
    return { nonce, state: `${Buffer.from(payload).toString('base64url')}.${this.sign('state', payload)}` };
  }

  /** True when the state is ours, unexpired, and matches this browser's cookie. */
  checkState(state: string | undefined, cookieNonce: string | undefined): boolean {
    const payload = this.verify('state', state);
    if (!payload || !cookieNonce) return false;
    const [nonce, expires] = payload.split('.');
    return nonce === cookieNonce && Number(expires) > Date.now();
  }

  authUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      prompt: 'select_account',
      state,
    });
    return `${AUTH_URL}?${params}`;
  }

  /** Exchanges Google's code for the person's verified email and name. */
  async profile(code: string): Promise<GoogleProfile> {
    const res = await fetch(this.env.GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.env.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.env.GOOGLE_CLIENT_SECRET ?? '',
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: string; error_description?: string };
    if (!res.ok || !body.id_token) throw new Error(body.error_description ?? 'Google sign-in failed. Please try again.');
    // The ID token comes straight from Google's token endpoint over TLS (not from the browser),
    // so reading its claims is enough; we still check it was issued for our app.
    const claims = JSON.parse(Buffer.from(body.id_token.split('.')[1] ?? 'e30', 'base64url').toString()) as {
      aud?: string;
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      given_name?: string;
    };
    if (claims.aud !== this.env.GOOGLE_CLIENT_ID) throw new Error('Google sign-in failed. Please try again.');
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (!claims.email || !verified) throw new Error('Your Google account has no verified email address.');
    const email = claims.email.trim().toLowerCase();
    return { email, name: (claims.name || claims.given_name || email.split('@')[0] || 'New user').slice(0, 100) };
  }

  /**
   * A signed, short-lived token holding a new Google user's name and email, handed to the sign-up
   * page so they only add their company. Readable (not secret), but can't be forged or reused late.
   */
  pendingToken(p: GoogleProfile): string {
    const payload = Buffer.from(JSON.stringify({ ...p, exp: Date.now() + PENDING_TTL_MS })).toString('base64url');
    return `${payload}.${this.sign('pending', payload)}`;
  }

  readPending(token: string): GoogleProfile | null {
    const payload = this.verify('pending', token, true);
    if (!payload) return null;
    try {
      const v = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Partial<GoogleProfile> & { exp?: number };
      if (!v.email || !v.name || !v.exp || v.exp < Date.now()) return null;
      return { email: v.email, name: v.name };
    } catch {
      return null;
    }
  }

  private sign(kind: string, payload: string): string {
    return createHmac('sha256', this.key).update(`google-signin:${kind}:${payload}`).digest('base64url');
  }

  /** Returns the payload if the signature matches. `raw`: the payload is kept encoded. */
  private verify(kind: string, token: string | undefined, raw = false): string | null {
    if (!token) return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const encoded = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const decoded = raw ? encoded : Buffer.from(encoded, 'base64url').toString();
    const expected = Buffer.from(this.sign(kind, decoded));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    return decoded;
  }
}
