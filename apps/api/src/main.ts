import { Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { loadEnv } from './config/env.js';

async function bootstrap() {
  const env = loadEnv();
  // rawBody: needed later to verify Meta/WhatsApp webhook signatures.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  // Behind Nginx and the Next.js proxy: trust them so req.ip is the real client IP.
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.enableCors({ origin: env.APP_URL, credentials: true });
  app.setGlobalPrefix('v1');
  // CSV imports send up to 5,000 rows in one request.
  app.useBodyParser('json', { limit: '5mb' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();

  await app.listen(env.PORT);
  Logger.log(`API listening on http://localhost:${env.PORT}/v1`, 'Bootstrap');
}

await bootstrap();
