import * as Joi from 'joi';

export const validationSchema = Joi.object({
  // Application
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test', 'staging')
    .default('development'),
  PORT: Joi.number().default(3000),
  APP_NAME: Joi.string().default('jenjicafe'),

  // Database
  DATABASE_URL: Joi.string().allow('').default(''),
  DIRECT_URL: Joi.string().optional().allow('').default(''),

  // JWT
  JWT_SECRET: Joi.string().default('jenjicafe-super-secret-jwt-key-change-this-in-production'),
  JWT_EXPIRATION: Joi.string().default('7d'),
  JWT_REFRESH_SECRET: Joi.string().default(
    'jenjicafe-super-secret-refresh-key-change-this-in-production',
  ),
  JWT_REFRESH_EXPIRATION: Joi.string().default('30d'),

  // CORS
  CORS_ORIGIN: Joi.string().default('*'),

  // API
  API_PREFIX: Joi.string().default('api'),


  // Swagger
  SWAGGER_ENABLED: Joi.boolean().default(true),
  SWAGGER_PATH: Joi.string().default('docs'),

  // Redis / BullMQ (Optional until AI worker enabled)
  REDIS_URL: Joi.string().optional().allow(''),

  // Midtrans Core API (QRIS Dinamis)
  MIDTRANS_SERVER_KEY: Joi.string().optional().allow(''),
  MIDTRANS_CLIENT_KEY: Joi.string().optional().allow(''),
  MIDTRANS_IS_PRODUCTION: Joi.boolean().default(false),

  // Gemini AI (Warning Stok BE -> AI)
  GEMINI_API_KEY: Joi.string().optional().allow(''),

  // Cloudinary (Image Uploads)
  CLOUDINARY_URL: Joi.string().optional().allow(''),
  CLOUDINARY_CLOUD_NAME: Joi.string().optional().allow(''),
  CLOUDINARY_API_KEY: Joi.string().optional().allow(''),
  CLOUDINARY_API_SECRET: Joi.string().optional().allow(''),
});
