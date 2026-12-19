import { ValidationPipe, VersioningType, ClassSerializerInterceptor } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { NestFactory, Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import cookieParser = require('cookie-parser');
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);

  // Get configurations
  const swaggerEnabled = configService.get<boolean>('swagger.enabled');
  const corsOrigin = configService.get<string>('app.corsOrigin');
  const swaggerPath = configService.get<string>('swagger.path');
  const apiPrefix = configService.get<string>('app.apiPrefix');
  const port = configService.get<number>('app.port');

  // Enable CORS
  const parsedCorsOrigin =
    !corsOrigin || corsOrigin === '*'
      ? true
      : corsOrigin.split(',').map((origin) => origin.trim());
  app.enableCors({
    origin: parsedCorsOrigin,
    credentials: true,
  });

  app.use(cookieParser());

  // Global prefix
  app.setGlobalPrefix(apiPrefix);

  // API Versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Global validation pipe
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

  // Class serializer for excluding fields (like password)
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // Swagger Documentation
  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('Jenji Cafe & POS API')
      .setDescription('Jenji Cafe Backend API Documentation (POS, Table QRIS, Offline Sync, Inventory, AI Alerts, Purchasing & Reports)')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('Authentication')
      .addTag('Authentication', 'Authentication, Refresh Token & Void PIN endpoints')
      .addTag('Users', 'Unlimited Staff & RBAC management endpoints')
      .addTag('Public Web & SEO', 'Landing Page, Biru Statement Theme, Public Menu & Table QR endpoints')
      .addTag('Tables & Zones', 'Floor plan tables, Smoking/Non-Smoking zones & QR tokens')
      .addTag('Menus & Limited Stock', 'Menu categories, items & station-scoped limited stock restock')
      .addTag('Uploads (Cloudinary)', 'Image uploads & deletion via Cloudinary (menus, receipts, general)')
      .addTag('Cashier Shifts (Modal 200rb)', 'Open/Close shift, Modal Rp 200.000 float & cash reconciliation')
      .addTag('POS Orders & Open Bill', 'Pay First, Open Bill add-ons, move table & transaction history')
      .addTag('Payments & Webhooks', 'Midtrans Core API QRIS Dinamis webhook callback')
      .addTag('Void Authorization (PIN) & Void Stock', 'Station-scoped PIN void with Return Stock vs Waste tracking')
      .addTag('Offline Sync (PWA)', 'IndexedDB master bootstrap & FIFO idempotent batch sync')
      .addTag('Inventory & Stock Ledger', 'Raw material inventory per station & immutable stock ledger')
      .addTag('AI Stock Warning (BE -> Gemini AI)', 'Low-stock prediction & restock recommendation via Gemini AI + fallback')
      .addTag('Purchasing (Budget 5 Juta/Bulan)', 'Purchase orders with Rp 5M monthly budget guardrail & Owner approval')
      .addTag('Dashboard, Daily Report & Finance', 'KPI Dashboard, Daily Closing Report, Cash Flow & CSV Export')
      .addTag('Audit Trail', 'Immutable activity & authorization audit logs')
      .addTag('Health', 'Health check endpoints')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    const swaggerCdnAssets = process.env.VERCEL
      ? {
          customCssUrl:
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui.min.css',
          customJs: [
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-bundle.min.js',
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-standalone-preset.min.js',
          ],
        }
      : {};
    SwaggerModule.setup(swaggerPath, app, document, {
      useGlobalPrefix: true,
      ...swaggerCdnAssets,
      swaggerOptions: {
        persistAuthorization: true,
        defaultModelsExpandDepth: -1,
      },
    });
  }

  await app.listen(port);

  console.log(`\n🚀 Application is running on: http://localhost:${port}/`);
  console.log(`🌍 Environment: ${configService.get<string>('app.env')}\n`);
  if (swaggerEnabled) {
    console.log(`📚 Swagger Documentaion on : http://localhost:${port}/api/${swaggerPath}`);
  }
  console.log(`📊 Health check: http://localhost:${port}/health`);
  console.log(`🏓 Ping endpoint: http://localhost:${port}/ping\n`);
}

bootstrap();
