import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ||
      'postgresql://postgres:postgres@localhost:5432/jenjicaffe?schema=public';
    const isLocalHost =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    const schema = (() => {
      try {
        return new URL(connectionString).searchParams.get('schema') || undefined;
      } catch {
        return undefined;
      }
    })();
    const pool = new Pool({
      connectionString,
      connectionTimeoutMillis: 5000,
      ...(process.env.VERCEL
        ? {
            idleTimeoutMillis: 0,
            allowExitOnIdle: true,
            max: 1,
          }
        : {}),
      ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
    });
    const adapter = new PrismaPg(pool as any, schema ? { schema } : undefined);

    super({
      adapter,
      log: [
        { level: 'error', emit: 'stdout' },
        { level: 'warn', emit: 'stdout' },
      ],
    });
  }

  async onModuleInit() {
    if (process.env.VERCEL) {
      if (
        !process.env.DATABASE_URL ||
        process.env.DATABASE_URL.includes('localhost') ||
        process.env.DATABASE_URL.includes('127.0.0.1')
      ) {
        this.logger.warn(
          '⚠️ DATABASE_URL is not set or points to localhost on Vercel. Database queries will fail until a cloud PostgreSQL DATABASE_URL is provided in Vercel settings.',
        );
        return;
      }
      // Lazy connect on first query to avoid cold-start timeouts on Vercel serverless
      this.logger.log('✅ Prisma Service Initialized (serverless mode)');
      return;
    }

    await this.$connect();
    this.logger.log('✅ Database connected successfully');

    // Log queries in development
    if (process.env.NODE_ENV === 'development') {
      // @ts-ignore
      this.$on('query', (e) => {
        this.logger.debug(`Query: ${e.query}`);
        this.logger.debug(`Duration: ${e.duration}ms`);
      });
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
      this.logger.log('Database disconnected');
    } catch (error: any) {
      this.logger.error(`Database disconnect error: ${error.message}`);
    }
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Cannot clean database in production');
    }

    const models = Reflect.ownKeys(this).filter((key) => key[0] !== '_');

    return Promise.all(models.map((modelKey) => (this as any)[modelKey].deleteMany()));
  }
}
