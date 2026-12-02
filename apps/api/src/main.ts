import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // La web app gira su un'altra origine (porta 4200): il browser deve poter chiamare l'API
  app.enableCors({ origin: process.env['WEB_ORIGIN'] ?? 'http://localhost:4200' });
  // I plugin possono salvare valori fino a 100 KB (più il JSON che li contiene)
  app.useBodyParser('json', { limit: '150kb' });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
