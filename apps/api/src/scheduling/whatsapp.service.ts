import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';

export type WhatsappTemplate = 'confirmed' | 'reminder';

/** Thrown for problems a retry won't fix (bad number, template not approved, wrong token). */
export class WhatsappPermanentError extends Error {}

/**
 * Sends booking messages from your WhatsApp Business number through the WhatsApp Cloud API.
 * Messages to people who haven't written to you first must use templates approved in WhatsApp
 * Manager, so each message is a template filled with the booking details.
 */
@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return !!this.env.WHATSAPP_PHONE_NUMBER_ID && !!this.env.WHATSAPP_ACCESS_TOKEN;
  }

  /**
   * Sends a template message. `to` is an E.164 number (+919812345678). `params` fill the
   * template's {{1}}, {{2}}… in order. Returns WhatsApp's message id.
   */
  async sendTemplate(to: string, template: WhatsappTemplate, params: string[]): Promise<string | null> {
    const name = template === 'confirmed' ? this.env.WHATSAPP_TEMPLATE_CONFIRMED : this.env.WHATSAPP_TEMPLATE_REMINDER;
    const url = `${this.env.WHATSAPP_API_URL}/${this.env.META_GRAPH_VERSION}/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.env.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: to.replace(/^\+/, ''),
        type: 'template',
        template: {
          name,
          language: { code: this.env.WHATSAPP_TEMPLATE_LANG },
          components: [
            {
              type: 'body',
              // WhatsApp rejects empty parameters and line breaks inside them.
              parameters: params.map((p) => ({ type: 'text', text: (p || '-').replace(/\s*\n\s*/g, ' ').slice(0, 1000) })),
            },
          ],
        },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (!res.ok) {
      const message = body.error?.error_data?.details ?? body.error?.message ?? `WhatsApp API error ${res.status}`;
      // 4xx (except rate limits) won't succeed on retry: wrong number, unapproved template, bad token.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new WhatsappPermanentError(message);
      throw new Error(message);
    }
    const id = body.messages?.[0]?.id ?? null;
    this.logger.log(`WhatsApp "${name}" sent to …${to.slice(-4)} (${id})`);
    return id;
  }
}
