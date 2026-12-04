import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Di belakang proxy (Next.js / reverse proxy) supaya IP asli tercatat di audit.
  app.set('trust proxy', 1);
  // File Excel dikirim sebagai base64 di JSON (maks. 5.000 baris), jadi batas body dinaikkan.
  app.useBodyParser('json', { limit: '14mb' });
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
    credentials: true,
  });
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4000);
  // HOST=127.0.0.1 di container Render (hanya Caddy yang membuka port ke luar); bawaan tetap 0.0.0.0.
  await app.listen(port, process.env.HOST ?? '0.0.0.0');
  Logger.log(`API 2M Sembako berjalan di http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();
