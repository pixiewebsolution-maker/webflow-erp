import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { BookingEffectsService } from './booking-effects.service.js';
import { WhatsappPermanentError, WhatsappService } from './whatsapp.service.js';

const env = {
  WHATSAPP_PHONE_NUMBER_ID: '1234567890',
  WHATSAPP_ACCESS_TOKEN: 'test-token',
  WHATSAPP_TEMPLATE_CONFIRMED: 'booking_confirmed',
  WHATSAPP_TEMPLATE_REMINDER: 'booking_reminder',
  WHATSAPP_TEMPLATE_LANG: 'en',
  WHATSAPP_API_URL: 'https://graph.test',
  META_GRAPH_VERSION: 'v24.0',
  APP_URL: 'https://app.test',
  ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
} as unknown as Env;

afterEach(() => vi.unstubAllGlobals());

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('WhatsappService', () => {
  it('sends a template with the booking details as body parameters', async () => {
    const fetch = mockFetch(200, { messages: [{ id: 'wamid.1' }] });
    const id = await new WhatsappService(env).sendTemplate('+919812345678', 'confirmed', ['Asha', 'Intro call', 'Acme', 'Fri 3 PM', '']);
    expect(id).toBe('wamid.1');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://graph.test/v24.0/1234567890/messages');
    expect(init.headers.authorization).toBe('Bearer test-token');
    const sent = JSON.parse(init.body);
    expect(sent.to).toBe('919812345678');
    expect(sent.template.name).toBe('booking_confirmed');
    expect(sent.template.language.code).toBe('en');
    // Empty values become "-" (WhatsApp rejects empty parameters).
    expect(sent.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(['Asha', 'Intro call', 'Acme', 'Fri 3 PM', '-']);
  });

  it('treats a rejected template or number as permanent (no retries)', async () => {
    mockFetch(400, { error: { message: 'Template name does not exist', code: 132001 } });
    await expect(new WhatsappService(env).sendTemplate('+15550001111', 'reminder', ['a'])).rejects.toBeInstanceOf(WhatsappPermanentError);
  });

  it('lets server errors retry', async () => {
    mockFetch(503, { error: { message: 'Service unavailable' } });
    await expect(new WhatsappService(env).sendTemplate('+15550001111', 'reminder', ['a'])).rejects.not.toBeInstanceOf(WhatsappPermanentError);
  });
});

describe('Booking WhatsApp messages', () => {
  const start = new Date('2030-01-10T09:30:00.000Z');
  const booking = {
    id: 'b1',
    status: 'CONFIRMED',
    startAt: start,
    timezone: 'Asia/Kolkata',
    inviteeName: 'Asha Verma',
    inviteePhone: '98123 45678',
    notifyWhatsapp: true,
    title: 'Intro call',
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    manageTokenEnc: 'x',
    workspace: { name: 'Acme Media', slug: 'acme', timezone: 'Asia/Kolkata', country: 'IN' },
  };

  function effects(b: unknown, sendTemplate = vi.fn().mockResolvedValue('wamid.1')) {
    const prisma = { booking: { findUnique: vi.fn().mockResolvedValue(b) } };
    const whatsapp = { configured: true, sendTemplate } as unknown as WhatsappService;
    const svc = new BookingEffectsService(prisma as never, {} as never, {} as never, whatsapp, {} as never, env);
    return { svc, sendTemplate };
  }

  it('sends the confirmation to the invitee number in international format', async () => {
    const { svc, sendTemplate } = effects(booking);
    await svc.whatsapp({ bookingId: 'b1', startAt: start.toISOString(), kind: 'confirmed' });
    expect(sendTemplate).toHaveBeenCalledWith('+919812345678', 'confirmed', [
      'Asha',
      'Intro call',
      'Acme Media',
      expect.stringContaining('Thursday 10 January 2030, 3:00 PM'),
      'https://meet.google.com/abc-defg-hij',
    ]);
  });

  it('sends the 30-minute reminder with "in 30 minutes"', async () => {
    const { svc, sendTemplate } = effects(booking);
    await svc.whatsapp({ bookingId: 'b1', startAt: start.toISOString(), kind: '30m' });
    const [, template, params] = sendTemplate.mock.calls[0]!;
    expect(template).toBe('reminder');
    expect(params[3]).toMatch(/^in 30 minutes, Thursday 10 January 2030, 3:00 PM/);
  });

  it('skips moved, cancelled or opted-out bookings and leads without a phone', async () => {
    for (const b of [
      { ...booking, startAt: new Date('2030-01-11T09:30:00.000Z') },
      { ...booking, status: 'CANCELLED' },
      { ...booking, notifyWhatsapp: false },
      { ...booking, inviteePhone: null },
      { ...booking, inviteePhone: '12' },
    ]) {
      const { svc, sendTemplate } = effects(b);
      await svc.whatsapp({ bookingId: 'b1', startAt: start.toISOString(), kind: 'confirmed' });
      expect(sendTemplate).not.toHaveBeenCalled();
    }
  });

  it("doesn't retry when WhatsApp rejects the message for good", async () => {
    const { svc } = effects(booking, vi.fn().mockRejectedValue(new WhatsappPermanentError('Invalid parameter')));
    await expect(svc.whatsapp({ bookingId: 'b1', startAt: start.toISOString(), kind: 'confirmed' })).resolves.toBeUndefined();
  });
});
