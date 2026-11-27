import './config/env';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as path from 'node:path';
import * as fs from 'node:fs';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const origins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4173').split(',');
  app.enableCors({ origin: origins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
  const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  app.useStaticAssets(uploadDir, { prefix: '/uploads/' });

  const webDistCandidates = [
    path.resolve(process.cwd(), 'apps/web/dist'),
    path.resolve(process.cwd(), '../web/dist'),
    path.resolve(__dirname, '../../web/dist'),
  ];
  const webDist = webDistCandidates.find((candidate) => fs.existsSync(path.join(candidate, 'index.html')));
  if (webDist) {
    app.useStaticAssets(webDist);
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      if (path.extname(req.path)) return next();
      return res.sendFile(path.join(webDist, 'index.html'));
    });
  } else {
    // Route racine : répond sous la forme « GET / » quand le frontend n'est pas servi par l'API.
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && req.path === '/') {
        res.json({ status: 'ok', service: 'ecoforce-api', message: 'API ECOFORCE — voir /api/health pour le statut de santé.' });
        return;
      }
      next();
    });
  }

  const port = Number(process.env.PORT || 3001);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(`API ECOFORCE prête sur http://localhost:${port} (${process.env.NODE_ENV || 'development'})`);
}

void bootstrap();
