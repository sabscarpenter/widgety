import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // La web app gira su un'altra origine (porta 4200): il browser deve poter chiamare l'API
  app.enableCors({ origin: process.env['WEB_ORIGIN'] ?? 'http://localhost:4200' });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
