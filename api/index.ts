import { NestFactory, Reflector } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import {
  ClassSerializerInterceptor,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';
import cookieParser = require('cookie-parser');
import { AppModule } from '../dist/app.module';

const server = express();
let isAppReady = false;
let bootstrapPromise: Promise<void> | null = null;

// Root info endpoint (so / and /api don't 404 on Vercel)
server.get(['/', '/api'], (_req, res) => {
  res.json({
    message: 'Jenji Cafe & POS Backend API is running',
    version: '1.0.0',
    docs: '/api/docs',
    health: '/api/v1/health',
  });
});

async function bootstrapServer() {
  if (isAppReady) return;
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      const app = await NestFactory.create(AppModule, new ExpressAdapter(server));
      const configService = app.get(ConfigService);

      const swaggerEnabled = configService.get<boolean>('swagger.enabled');
      const corsOrigin = configService.get<string>('app.corsOrigin');
      const swaggerPath = configService.get<string>('swagger.path') || 'docs';
      const apiPrefix = configService.get<string>('app.apiPrefix') || 'api';

      const parsedCorsOrigin =
        !corsOrigin || corsOrigin === '*'
          ? true
          : corsOrigin.split(',').map((origin) => origin.trim());

      app.enableCors({
        origin: parsedCorsOrigin,
        credentials: true,
      });

      app.use(cookieParser());
      app.setGlobalPrefix(apiPrefix);

      app.enableVersioning({
        type: VersioningType.URI,
        defaultVersion: '1',
      });

      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
          transformOptions: {
            enableImplicitConversion: true,
          },
        }),
      );

      app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

      if (swaggerEnabled) {
        const config = new DocumentBuilder()
          .setTitle('Jenji Cafe & POS API')
          .setDescription(
            'Jenji Cafe Backend API Documentation (POS, Table QRIS, Offline Sync, Inventory, AI Alerts, Purchasing & Reports)',
          )
          .setVersion('1.0')
          .addBearerAuth()
          .addCookieAuth('Authentication')
          .addTag('Authentication', 'Authentication, Refresh Token & Void PIN endpoints')
          .addTag('Users', 'Unlimited Staff & RBAC management endpoints')
          .addTag(
            'Public Web & SEO',
            'Landing Page, Biru Statement Theme, Public Menu & Table QR endpoints',
          )
          .addTag('Tables & Zones', 'Floor plan tables, Smoking/Non-Smoking zones & QR tokens')
          .addTag(
            'Menus & Limited Stock',
            'Menu categories, items & station-scoped limited stock restock',
          )
          .addTag(
            'Uploads (Cloudinary)',
            'Image uploads & deletion via Cloudinary (menus, receipts, general)',
          )
          .addTag(
            'Cashier Shifts (Modal 200rb)',
            'Open/Close shift, Modal Rp 200.000 float & cash reconciliation',
          )
          .addTag(
            'POS Orders & Open Bill',
            'Pay First, Open Bill add-ons, move table & transaction history',
          )
          .addTag('Payments & Webhooks', 'Midtrans Core API QRIS Dinamis webhook callback')
          .addTag(
            'Void Authorization (PIN) & Void Stock',
            'Station-scoped PIN void with Return Stock vs Waste tracking',
          )
          .addTag('Offline Sync (PWA)', 'IndexedDB master bootstrap & FIFO idempotent batch sync')
          .addTag(
            'Inventory & Stock Ledger',
            'Raw material inventory per station & immutable stock ledger',
          )
          .addTag(
            'AI Stock Warning (BE -> Gemini AI)',
            'Low-stock prediction & restock recommendation via Gemini AI + fallback',
          )
          .addTag(
            'Purchasing (Budget 5 Juta/Bulan)',
            'Purchase orders with Rp 5M monthly budget guardrail & Owner approval',
          )
          .addTag(
            'Dashboard, Daily Report & Finance',
            'KPI Dashboard, Daily Closing Report, Cash Flow & CSV Export',
          )
          .addTag('Audit Trail', 'Immutable activity & authorization audit logs')
          .addTag('Health', 'Health check endpoints')
          .build();

        const document = SwaggerModule.createDocument(app, config);
        SwaggerModule.setup(`${apiPrefix}/${swaggerPath}`, app, document, {
          customCssUrl:
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui.min.css',
          customJs: [
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-bundle.js',
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-standalone-preset.js',
          ],
          swaggerOptions: {
            persistAuthorization: true,
            defaultModelsExpandDepth: -1,
          },
        });
      }

      await app.init();
      isAppReady = true;
    })().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

async function handler(req: any, res: any) {
  try {
    await bootstrapServer();
    server(req, res);
  } catch (err: any) {
    console.error('Vercel Serverless Function Crash:', err);
    if (!res.headersSent) {
      res.status(500).json({
        statusCode: 500,
        message: 'Serverless Function Crash',
        error: err?.message || String(err),
      });
    }
  }
}

export default handler;
module.exports = handler;
module.exports.default = handler;
