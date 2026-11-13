// فهرست همهٔ مسیرهای API از خود Express، با نقش لازم و مرز تجربه.
//
//   node scripts/route-map.mjs            → جدول markdown روی خروجی
//
// منبع یکی است: همان app که سرور سرو می‌کند. آزمون `test/workspace-isolation.test.js`
// همین فهرست را می‌پیماید، پس مسیر تازه بی‌آزمون نمی‌ماند.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.DATABASE_PATH) process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'hy-routes-')), 'db.sqlite');
process.env.PORT ||= '0';
process.env.ADMIN_USERNAME ||= 'route-map-owner';
process.env.ADMIN_PASSWORD ||= 'route-map-strong-password-4417';
process.env.MIGRATION_SNAPSHOTS = 'off';

export async function listRoutes() {
  const { app, server } = await import('../server/index.js');
  const { minimumRoleForRequest } = await import('../server/access.js');
  const { pathNeedsProfessional } = await import('../shared/experience.js');
  const routes = [];
  for (const layer of app.router.stack) {
    if (!layer.route) continue;
    const path = layer.route.path;
    if (typeof path !== 'string' || !path.startsWith('/api/')) continue;
    for (const method of Object.keys(layer.route.methods).map((item) => item.toUpperCase())) {
      const sub = path.slice(4);
      routes.push({ method, path, minimum: minimumRoleForRequest(method, sub), professional: pathNeedsProfessional(sub), params: (path.match(/:\w+/g) || []).map((item) => item.slice(1)) });
    }
  }
  return { routes, server };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const { routes, server } = await listRoutes();
  console.log('| روش | مسیر | کمترین نقش | فقط حرفه‌ای | پارامتر |\n|---|---|---|---|---|');
  for (const route of routes) console.log(`| ${route.method} | \`${route.path}\` | ${route.minimum} | ${route.professional ? 'بله' : ''} | ${route.params.join('، ')} |`);
  console.error(`${routes.length} مسیر`);
  server.close();
  process.exit(0);
}
