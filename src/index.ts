import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { countFamilies } from './db/repository';
import { adminRoutes } from './routes/admin';
import { clockRoutes } from './routes/clock';
import type { AppEnv } from './routes/middleware';
import { setupRoutes } from './routes/setup';
import { telemetryRoutes } from './routes/telemetry';
import { updateRoutes } from './routes/updates';

export const app = new Hono<AppEnv>();

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.get('/api/health', async (c) => {
  let familyCount = 0;
  try {
    familyCount = await countFamilies(c.env.DB);
  } catch {
    familyCount = 0;
  }
  return c.json({
    ok: true,
    service: 'weasley-family-clock',
    mode: 'multi_family',
    familyCount,
    initialized: familyCount > 0,
    requiresRegisterCode: Boolean(c.env.REGISTER_CODE?.trim()),
    time: Date.now(),
  });
});

app.route('/api', setupRoutes);
app.route('/api/app', updateRoutes);
app.route('/api/telemetry', telemetryRoutes);
app.route('/api', clockRoutes);
app.route('/api/admin', adminRoutes);

// 静态 Web 管理后台托管（SPA 回退）
app.all('*', async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'API 接口不存在' }, 404);
  }
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Weasley Family Clock API is running. Deploy web/dist to serve the admin console.', 200);
});

export default app;
