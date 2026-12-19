import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createBackendApp } from './backend/src/app.ts';
import { AuthService } from './backend/src/auth/auth.service.ts';
import { appConfig } from './backend/src/config/env.ts';
import { PlatformService } from './backend/src/database/platform.service.ts';
import { initializeDatabaseRepository, shutdownDatabase } from './backend/src/database/repository.ts';
import { createStorageService } from './backend/src/storage/storage.service.ts';

function writeBootStatus(status: Record<string, unknown>) {
  try {
    const dir = path.resolve(process.cwd(), '.data');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(path.join(dir, 'boot-status.json'), JSON.stringify(status, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

async function bootstrapServer() {
  writeBootStatus({ stage: 'init_db', pid: process.pid, ts: new Date().toISOString() });
  const repo = await initializeDatabaseRepository();
  const storage = createStorageService();
  const authService = new AuthService(repo);

  const dbStatus = repo.getStatus();
  if (dbStatus.driver === 'local-fallback' || dbStatus.connected) {
    writeBootStatus({ stage: 'sync_admin', pid: process.pid, ts: new Date().toISOString() });
    try {
      await authService.syncEnvAdminIfConfigured();
    } catch (err) {
      console.warn('[Auth] Initial env admin sync skipped:', (err as Error).message);
    }
  } else {
    const mongooseMod = await import('mongoose');
    mongooseMod.default.connection.once('connected', () => {
      authService.syncEnvAdminIfConfigured().catch((err) => {
        console.warn('[Auth] Deferred env admin sync failed:', (err as Error).message);
      });
    });
  }

  writeBootStatus({ stage: 'create_app', pid: process.pid, ts: new Date().toISOString() });
  const platform = new PlatformService(repo, storage);
  const app = createBackendApp({ repo, storage, authService, platform });

  // Automatic backend subscription expiry enforcement (runs even when no user is logged in)
  platform.runSubscriptionExpirySweep(true).catch((err) => {
    console.warn('[Expiry] Initial subscription expiry sweep warning:', (err as Error).message);
  });
  const expiryTimer = setInterval(() => {
    platform.runSubscriptionExpirySweep(true).catch((err) => {
      console.warn('[Expiry] Scheduled subscription expiry sweep warning:', (err as Error).message);
    });
  }, 60 * 1000);
  expiryTimer.unref();

  if (appConfig.nodeEnv !== 'production') {
    writeBootStatus({ stage: 'create_vite', pid: process.pid, ts: new Date().toISOString() });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // Serve a WebSocket-free Vite client shim when HMR is disabled so CSS injection
    // works without attempting blocked wss:// connections in proxy environments.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1d',
        etag: true,
        index: false,
      }),
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Frontend build not found');
      }
    });
  }

  writeBootStatus({ stage: 'listening', pid: process.pid, port: appConfig.port, ts: new Date().toISOString() });
  const server = app.listen(appConfig.port, '0.0.0.0', () => {
    const finalDbStatus = repo.getStatus();
    writeBootStatus({
      stage: 'ready',
      pid: process.pid,
      port: appConfig.port,
      nodeEnv: appConfig.nodeEnv,
      dbDriver: finalDbStatus.driver,
      dbConnected: finalDbStatus.connected,
      dbError: finalDbStatus.error || null,
      storageProvider: storage.getProviderName(),
      jwtSecretConfigured: appConfig.jwtSecretConfigured,
      startedAt: new Date().toISOString(),
    });
    console.log(
      `[MenuCloud] Server listening on http://0.0.0.0:${appConfig.port} (db=${repo.getDriverName()}, storage=${storage.getProviderName()})`,
    );
  });

  const gracefulShutdown = async (signal: string) => {
    console.log(`[MenuCloud] Received ${signal}, shutting down gracefully...`);
    clearInterval(expiryTimer);
    server.close(async () => {
      await shutdownDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

bootstrapServer().catch((err) => {
  console.error('[MenuCloud] Fatal startup error:', err);
  writeBootStatus({
    stage: 'fatal',
    fatalError: err instanceof Error ? err.message : String(err),
    failedAt: new Date().toISOString(),
  });
  process.exit(1);
});
