# Server Setup (DigitalOcean, no Docker)

One Ubuntu droplet runs the web app, API and worker under PM2, behind Nginx with Let's Encrypt HTTPS. PostgreSQL is your existing DigitalOcean database. Redis runs on the droplet.

Replace `example.com` with your domain throughout.

## 1. DNS

Point two A records at the droplet's IP:

| Host | Purpose |
|---|---|
| `app.example.com` | Dashboard, booking pages, `/api/*` |
| `api.example.com` | Meta / WhatsApp webhooks, health checks |

## 2. Base packages (as root, once)

```bash
adduser --disabled-password --gecos "" wtflo
usermod -aG sudo wtflo
apt update && apt upgrade -y
apt install -y git nginx certbot python3-certbot-nginx redis-server ufw build-essential

# Node.js 24 LTS
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs
npm install -g pnpm@11 pm2

# Firewall
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable
```

## 3. Redis (localhost only, with a password)

```bash
REDIS_PASS=$(openssl rand -hex 24); echo "Redis password: $REDIS_PASS"
sed -i "s/^# *requirepass .*/requirepass $REDIS_PASS/" /etc/redis/redis.conf
sed -i "s/^bind .*/bind 127.0.0.1 ::1/" /etc/redis/redis.conf
systemctl restart redis-server && systemctl enable redis-server
```

## 4. PostgreSQL (existing DigitalOcean database)

In the DigitalOcean control panel → Databases → your cluster:

1. **Users & Databases**: create database `wtflo` and user `wtflo`.
2. **Settings → Trusted sources**: add the droplet.
3. Connect once as `doadmin` and run:
   ```sql
   GRANT ALL ON DATABASE wtflo TO wtflo;
   \c wtflo
   GRANT ALL ON SCHEMA public TO wtflo;
   CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- fast lead search (Phase 1)
   CREATE EXTENSION IF NOT EXISTS btree_gist;  -- needed in Phase 2 (no double-booking)
   ```
4. Copy the connection string. Managed databases need SSL. Download the cluster's **CA certificate** from the panel to `/home/wtflo/do-ca.crt` and use `?sslmode=verify-full&sslrootcert=/home/wtflo/do-ca.crt` at the end of `DATABASE_URL` (the Node Postgres driver verifies certificates, and DigitalOcean uses its own CA).

## 5. App code and environment (as `wtflo`)

```bash
su - wtflo
git clone <your-repo-url> wtflo-crm && cd wtflo-crm
cp apps/api/.env.example apps/api/.env
nano apps/api/.env
```

Production values for `apps/api/.env`:

```
NODE_ENV=production
PORT=4000
APP_URL=https://app.example.com
API_URL=https://api.example.com
DATABASE_URL=postgresql://wtflo:<password>@<db-host>:25060/wtflo?sslmode=verify-full&sslrootcert=/home/wtflo/do-ca.crt
REDIS_URL=redis://:<redis-password>@127.0.0.1:6379
COOKIE_DOMAIN=.example.com
TRUST_PROXY=loopback
ENCRYPTION_KEY=<node -e "console.log(require('crypto').randomBytes(32).toString('base64'))">
SMTP_HOST=<your SMTP host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<smtp user>
SMTP_PASS=<smtp password>
MAIL_FROM="Wtflo CRM <no-reply@example.com>"
```

> Keep `ENCRYPTION_KEY` safe and never change it: it decrypts stored Meta / Google / WhatsApp tokens.

### Google: "Continue with Google" and Google Calendar (optional)

One OAuth client powers both. "Continue with Google" only asks for name and email; calendar access is asked for separately when a user clicks Connect Google Calendar.

1. Google Cloud Console → create a project → **APIs & Services → Library** → enable **Google Calendar API**.
2. **OAuth consent screen**: External, app name "Wtflo CRM", your support email, app domain + privacy/terms URLs, scopes `openid`, `email`, `profile`, `.../auth/calendar.events`, `.../auth/calendar.readonly`. Add yourself as a test user while unverified. Sign-in alone needs no review; submit for verification (calendar scopes) before onboarding other agencies.
3. **Credentials → Create credentials → OAuth client ID** → Web application. Add **both** authorized redirect URIs:
   - `https://app.example.com/api/v1/auth/google/callback` (sign-in)
   - `https://app.example.com/api/v1/integrations/google/callback` (calendar)

   For local testing also add `http://localhost:3000/api/v1/auth/google/callback` and `http://localhost:3000/api/v1/integrations/google/callback`.
4. Put the client ID and secret in `apps/api/.env` as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, then `pm2 reload wtflo-api wtflo-worker`. The "Continue with Google" button appears on sign-in and sign-up once these are set.

### Email through Resend (optional)

Set `RESEND_API_KEY` in `apps/api/.env` and set `MAIL_FROM` to an address on a domain you've verified in Resend (e.g. `Wtflo CRM <bookings@yourdomain.com>`). Resend then sends every email (sign-up, invites, booking confirmations and reminders) and the `SMTP_*` settings are ignored. Reload the worker: `pm2 reload wtflo-worker`.

### Meta Pixel (optional)

Measures our own ads on the homepage and sign-up page only. Put `NEXT_PUBLIC_META_PIXEL_ID=<pixel id>` in `apps/web/.env.production.local` and rebuild with `pnpm build --force` (the ID is built into the pages, and Turborepo doesn't notice changes to this file). Leave it unset to turn the pixel off. The privacy policy describes exactly what it sends, so update both together.

### WhatsApp booking messages (optional)

Every booking with a phone number gets a WhatsApp confirmation right away, plus reminders 24 hours, 1 hour and 30 minutes before (alongside the emails). They come from your WhatsApp Business number through the WhatsApp Cloud API.

1. In Meta Business Manager, add WhatsApp to your Meta app and register your business phone number. Copy its **Phone number ID**.
2. Create a **System User** (Business settings → Users → System users), give it your WhatsApp account with `whatsapp_business_messaging`, and generate a permanent token.
3. In **WhatsApp Manager → Message templates**, create two **Utility** templates in the same language, with these exact body variables:
   - `booking_confirmed`: `Hi {{1}}, your {{2}} with {{3}} is confirmed for {{4}}. Join or manage it here: {{5}}`
   - `booking_reminder`: `Hi {{1}}, a reminder: your {{2}} with {{3}} starts {{4}}. Join or manage it here: {{5}}`

   `{{1}}` first name, `{{2}}` meeting title, `{{3}}` company name, `{{4}}` date and time (reminders start with "tomorrow", "in 1 hour" or "in 30 minutes"), `{{5}}` the meeting link, or the reschedule/cancel link when there's no video link.
4. In `apps/api/.env` set `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, and `WHATSAPP_TEMPLATE_LANG` (the language code the templates were approved in, e.g. `en` or `en_US`). Use `WHATSAPP_TEMPLATE_CONFIRMED` / `WHATSAPP_TEMPLATE_REMINDER` only if you named the templates differently. Then `pm2 reload wtflo-api wtflo-worker`.

Phone numbers typed without a country code use the workspace's country (Settings → Workspace).

### Meta lead ads (Phase 3)

1. [developers.facebook.com](https://developers.facebook.com) → **Create app** → type **Business**. Add the products **Facebook Login for Business** and **Webhooks**.
2. **App settings → Basic**: copy the App ID and App Secret to `META_APP_ID` / `META_APP_SECRET`. Add your privacy policy URL (`https://app.example.com/privacy`), terms URL, and **Data deletion callback URL** `https://api.example.com/v1/webhooks/meta/data-deletion`.
3. **Facebook Login for Business → Settings**: Valid OAuth redirect URI `https://app.example.com/api/v1/integrations/meta/callback`. Optionally create a **Configuration** with the permissions below and put its id in `META_LOGIN_CONFIG_ID`; also set the **Deauthorize callback URL** to `https://api.example.com/v1/webhooks/meta/deauthorize`.
4. **Webhooks**: choose object **Page**, callback URL `https://api.example.com/v1/webhooks/meta`, verify token = any random string you also put in `META_WEBHOOK_VERIFY_TOKEN`, then subscribe to the **leadgen** field.
5. Permissions to request in **App Review** (Advanced Access): `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `leads_retrieval`, `business_management`. This needs **Business Verification** and a screencast of connecting a Page and a lead arriving. Until approved, only people with a role on the app (admins, developers, testers) can connect their Pages, which is enough to test.
6. `pm2 reload wtflo-api wtflo-worker`, then in the CRM: Settings → Integrations → Connect Facebook (every Page you pick on Facebook's screen is switched on automatically) → send a test lead with Meta's **Lead Ads Testing Tool**.

### Subscriptions with Razorpay (free trial, then ₹1,999/month or ₹19,999/year)

Every new agency gets a 7-day free trial with no card. After it, an unpaid agency sees only its first 3 leads (name, phone, email) and can't edit, book or open the calendar until it subscribes. Extra users cost ₹199 a month each (₹2,388 a year on the yearly plan); the owner is included.

1. [dashboard.razorpay.com](https://dashboard.razorpay.com): turn on **Subscriptions** for your account. Start in **Test mode**.
2. **Account & Settings → API keys**: generate a key and put it in `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`.
3. **Account & Settings → Webhooks → Add new webhook**: URL `https://api.example.com/v1/webhooks/razorpay`, a secret you also put in `RAZORPAY_WEBHOOK_SECRET`, and tick every `subscription.*` event (activated, charged, pending, halted, cancelled, completed, updated).
4. Put your own email in `PLATFORM_ADMIN_EMAILS` (comma-separate several). Those accounts see **Admin dashboard** in the avatar menu (`/admin`): every client, trial, plan, payment and the revenue totals. From there you can also **give free access** (everything unlocked, no payment) for 1, 3, 6 or 12 months or with no end date: by email (it applies straight away if they have an account, or when they sign up with that email) or from a client's details.
5. `pm2 reload wtflo-api`, then in the CRM: Settings → Billing → Subscribe, and pay with a Razorpay test card or test UPI id. Plans are created in Razorpay automatically (one per price); you don't create them by hand.
6. When it all works, switch Razorpay to **Live mode**, generate live keys and a live webhook, and replace the three values.

### Bot check on booking pages (optional, recommended)

Create a Cloudflare Turnstile widget for `app.example.com` and set `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`. Without them, booking pages work with rate limiting only.

## 6. First deploy

```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
pm2 startup systemd -u wtflo --hp /home/wtflo   # run the command it prints (as root)
pm2 save
pm2 install pm2-logrotate
```

## 7. Nginx + HTTPS

```bash
sudo cp deploy/nginx/wtflo.conf /etc/nginx/sites-available/wtflo
sudo sed -i 's/example.com/<your-domain>/g' /etc/nginx/sites-available/wtflo
sudo ln -s /etc/nginx/sites-available/wtflo /etc/nginx/sites-enabled/wtflo
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d app.<your-domain> -d api.<your-domain> --redirect -m <your-email> --agree-tos
```

Certbot renews certificates automatically.

## 8. Check it works

```bash
curl https://api.<your-domain>/v1/health       # {"status":"ok","db":"ok","redis":"ok"}
pm2 status                                     # wtflo-api, wtflo-worker, wtflo-web online
pm2 logs wtflo-worker --lines 50               # email jobs
```

Then open `https://app.<your-domain>/signup`.

## Later deploys

```bash
cd ~/wtflo-crm && ./scripts/deploy.sh
```

This can be automated with a GitHub Actions workflow that SSHes in and runs the script on every push to `main`.

## Backups

DigitalOcean managed databases take daily backups automatically (7-day retention). For longer retention, add a nightly `pg_dump` to Spaces.
