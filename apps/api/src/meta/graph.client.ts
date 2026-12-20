import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';

export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(message);
  }
  /** Token expired, revoked or missing permissions: needs a reconnect, retrying won't help. */
  get isAuth(): boolean {
    return this.code === 190 || this.code === 102 || this.code === 10 || this.code === 200 || this.status === 401;
  }
  /** Meta refused what we asked for (missing permission or unreadable field), not the token itself. */
  get isRefusedField(): boolean {
    return this.code === 10 || this.code === 100 || (this.code !== undefined && this.code >= 200 && this.code <= 299);
  }
}

export interface GraphPage {
  id: string;
  name: string;
  access_token: string;
  tasks?: string[];
}

export interface GraphForm {
  id: string;
  name: string;
  status?: string;
  questions?: { key: string; label?: string; type: string }[];
}

export interface GraphLead {
  id: string;
  created_time: string;
  field_data: { name: string; values: string[] }[];
  ad_id?: string;
  adset_id?: string;
  campaign_id?: string;
  form_id?: string;
  is_organic?: boolean;
  platform?: string;
}

const LEAD_FIELDS = 'id,created_time,field_data,form_id,is_organic,platform';
const LEAD_AD_FIELDS = 'ad_id,adset_id,campaign_id';

/** Facebook Graph API over plain HTTPS. Every token call carries appsecret_proof. */
@Injectable()
export class GraphClient {
  constructor(@Inject(ENV) private readonly env: Env) {}

  private get base(): string {
    return `${this.env.META_GRAPH_URL}/${this.env.META_GRAPH_VERSION}`;
  }

  private proof(token: string): string {
    return createHmac('sha256', this.env.META_APP_SECRET ?? '').update(token).digest('hex');
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    pathOrUrl: string,
    params: Record<string, string> = {},
    token?: string,
  ): Promise<T> {
    const url = new URL(pathOrUrl.startsWith('http') ? pathOrUrl : `${this.base}${pathOrUrl}`);
    const all: Record<string, string> = { ...params };
    if (token) {
      all.access_token = token;
      all.appsecret_proof = this.proof(token);
    }
    let body: URLSearchParams | undefined;
    if (method === 'GET' || method === 'DELETE') {
      for (const [k, v] of Object.entries(all)) url.searchParams.set(k, v);
    } else {
      body = new URLSearchParams(all);
    }
    const signal = AbortSignal.timeout(15_000);
    const res = await fetch(url, body ? { method, body, signal } : { method, signal });
    const json = (await res.json().catch(() => ({}))) as T & {
      error?: { message?: string; code?: number; error_subcode?: number };
    };
    if (!res.ok || json.error) {
      const e = json.error ?? {};
      throw new GraphError(e.message ?? `Graph API error ${res.status}`, res.status, e.code, e.error_subcode);
    }
    return json;
  }

  /** Follows `paging.next` (at most `maxPages` pages). */
  private async all<T>(path: string, params: Record<string, string>, token: string, maxPages = 20): Promise<T[]> {
    const out: T[] = [];
    let page = await this.request<{ data: T[]; paging?: { next?: string } }>('GET', path, params, token);
    out.push(...page.data);
    for (let i = 1; i < maxPages && page.paging?.next; i++) {
      // `next` already contains the token and params.
      page = await this.request<{ data: T[]; paging?: { next?: string } }>('GET', page.paging.next);
      out.push(...page.data);
    }
    return out;
  }

  // ------------------------------------------------------------- OAuth

  exchangeCode(code: string, redirectUri: string) {
    return this.request<{ access_token: string; expires_in?: number }>('GET', '/oauth/access_token', {
      client_id: this.env.META_APP_ID ?? '',
      client_secret: this.env.META_APP_SECRET ?? '',
      redirect_uri: redirectUri,
      code,
    });
  }

  longLivedToken(shortToken: string) {
    return this.request<{ access_token: string; expires_in?: number }>('GET', '/oauth/access_token', {
      grant_type: 'fb_exchange_token',
      client_id: this.env.META_APP_ID ?? '',
      client_secret: this.env.META_APP_SECRET ?? '',
      fb_exchange_token: shortToken,
    });
  }

  me(userToken: string) {
    return this.request<{ id: string; name?: string }>('GET', '/me', { fields: 'id,name' }, userToken);
  }

  // ------------------------------------------------------------- Pages, forms, leads

  pages(userToken: string) {
    return this.all<GraphPage>('/me/accounts', { fields: 'id,name,access_token,tasks', limit: '100' }, userToken);
  }

  subscribe(pageId: string, pageToken: string) {
    return this.request<{ success: boolean }>('POST', `/${pageId}/subscribed_apps`, { subscribed_fields: 'leadgen' }, pageToken);
  }

  unsubscribe(pageId: string, pageToken: string) {
    return this.request<{ success: boolean }>('DELETE', `/${pageId}/subscribed_apps`, {}, pageToken);
  }

  forms(pageId: string, pageToken: string) {
    return this.all<GraphForm>(`/${pageId}/leadgen_forms`, { fields: 'id,name,status,questions', limit: '100' }, pageToken);
  }

  /**
   * One lead. Meta only shares the ad, ad set and campaign ids with apps that have `ads_management`,
   * so if it refuses them we read the lead again without: the ids are nice to have, the lead is not.
   */
  async lead(leadgenId: string, pageToken: string): Promise<GraphLead> {
    const read = (fields: string) => this.request<GraphLead>('GET', `/${leadgenId}`, { fields }, pageToken);
    try {
      return await read(`${LEAD_FIELDS},${LEAD_AD_FIELDS}`);
    } catch (err) {
      if (!(err instanceof GraphError) || !err.isRefusedField) throw err;
      return read(LEAD_FIELDS);
    }
  }

  /** Lead ids on a form created after `sinceUnix` (seconds). */
  formLeads(formId: string, pageToken: string, sinceUnix: number) {
    return this.all<{ id: string; created_time: string }>(
      `/${formId}/leads`,
      {
        fields: 'id,created_time',
        limit: '100',
        filtering: JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: sinceUnix }]),
      },
      pageToken,
      50,
    );
  }
}
