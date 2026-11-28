import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AppLogger } from './infrastructure/telemetry/logger.service';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    bufferLogs: true,
  });

  const logger = app.get(AppLogger);
  app.useLogger(logger);

  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3001',
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle('Hospital Insurance Operating System API')
    .setDescription('Core modular monolith API for hospital insurance operations')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  // Fastify binds to localhost unless told otherwise, which is unreachable from outside a container.
  await app.listen(port, '0.0.0.0');
  logger.log(`Hospital Insurance OS API running on port ${port}`);
}

bootstrap().catch((err) => {
  console.error('Fatal error starting Insurance OS backend:', err);
  process.exit(1);
});
