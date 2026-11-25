import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_URL: z.url(),
  API_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  COOKIE_DOMAIN: optional,
  TRUST_PROXY: z.string().default('loopback'),
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 random bytes, base64-encoded'),
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  MAIL_FROM: z.string().default('Wtflo CRM <no-reply@localhost>'),
  // Google Calendar sync (optional until you create OAuth credentials in Google Cloud).
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  /** Override only for tests (a fake Google token endpoint). The same Google keys also power "Continue with Google". */
  GOOGLE_TOKEN_URL: z.url().default('https://oauth2.googleapis.com/token'),
  // WhatsApp booking messages (WhatsApp Cloud API, your own number). Optional: empty = off.
  WHATSAPP_PHONE_NUMBER_ID: optional,
  /** A permanent System User token with whatsapp_business_messaging. */
  WHATSAPP_ACCESS_TOKEN: optional,
  /** Approved template names (Meta → WhatsApp Manager → Message templates). */
  WHATSAPP_TEMPLATE_CONFIRMED: z.string().default('booking_confirmed'),
  WHATSAPP_TEMPLATE_REMINDER: z.string().default('booking_reminder'),
  /** The templates' language code, exactly as approved (e.g. en, en_US). */
  WHATSAPP_TEMPLATE_LANG: z.string().default('en'),
  /** Override only for tests (a fake WhatsApp API). */
  WHATSAPP_API_URL: z.url().default('https://graph.facebook.com'),
  /** Resend API key: when set, emails go through Resend (overrides SMTP_*). MAIL_FROM must use a domain verified in Resend. */
  RESEND_API_KEY: optional,
  // Cloudflare Turnstile bot check on public booking pages (optional; recommended in production).
  TURNSTILE_SITE_KEY: optional,
  TURNSTILE_SECRET_KEY: optional,
  // Meta lead ads (optional until your Meta app exists).
  META_APP_ID: optional,
  META_APP_SECRET: optional,
  /** Any random string; enter the same value in the Meta app's webhook settings. */
  META_WEBHOOK_VERIFY_TOKEN: optional,
  /** Facebook Login for Business configuration id. If empty, classic scopes are requested. */
  META_LOGIN_CONFIG_ID: optional,
  /** How often the worker checks switched-on lead forms for new leads (backup for webhooks; the only way leads arrive on localhost). */
  META_POLL_EVERY_SECONDS: z.coerce.number().int().min(30).default(60),
  META_GRAPH_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v24.0'),
  /** Override only for tests (a fake Graph API server). */
  META_GRAPH_URL: z.url().default('https://graph.facebook.com'),
  // Razorpay subscriptions (optional until your Razorpay account is set up). Use test keys first.
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  /** The secret you type when adding the webhook in the Razorpay dashboard. */
  RAZORPAY_WEBHOOK_SECRET: optional,
  /** Override only for tests (a fake Razorpay server). */
  RAZORPAY_API_URL: z.url().default('https://api.razorpay.com'),
  // Leads from the marketing website ("Wtflo landing page" app). Both empty = endpoint off.
  /** Slug of the workspace that receives website leads. */
  WEBSITE_LEADS_WORKSPACE: optional,
  /** Shared secret; set the same value as CRM_LEADS_SECRET in the landing page app. */
  WEBSITE_LEADS_SECRET: optional,
  /** Comma-separated emails that can open the platform admin dashboard. */
  PLATFORM_ADMIN_EMAILS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof envSchema>;

/** Injection token for the validated environment. */
export const ENV = Symbol('ENV');

let cached: Env | undefined;

/** Loads `.env` from the working directory (if present) and validates it. Exits on invalid config. */
export function loadEnv(): Env {
  if (cached) return cached;
  try {
    process.loadEnvFile('.env');
  } catch {
    // No .env file: rely on real environment variables (production).
  }
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
    process.exit(1);
  }
  cached = result.data;
  return cached;
}

/** Turns a redis:// or rediss:// URL into connection options for BullMQ. */
export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
  };
}
