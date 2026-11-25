import { defineConfig } from 'prisma/config';

// Load packages/db/.env, falling back to the API's .env so one file can serve both.
for (const file of ['.env', '../../apps/api/.env']) {
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // file not found — try the next one
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Fallback lets `prisma generate` run without a database (e.g. in CI); migrate commands still need it.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
