import 'node:process';
// باید پیش از لایهٔ داده بیاید: migration دیتابیس کنترل همان لحظهٔ import آن اجرا می‌شود.
import { bootSnapshot, markMigrated } from './migrationSnapshot.js';
import express from 'express';
import multer from 'multer';
import compression from 'compression';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  activeWorkspaces, allWorkspaces, authenticateUser, clearLoginFailures, createSession, ensureAdmin, loginThrottle, materializeRecurringRules, recordLoginFailure, runRecognition, runInWorkspace, userFromSession, userIdForUsername, workspaceDatabase, workspaceForUser, approvalModeFor,
} from './db.js';
import { minimumRoleForRequest } from './access.js';
import { EXPERIENCES, experienceForRole, pathNeedsProfessional } from '../shared/experience.js';
import { readOverdraftApproval } from './balanceGuard.js';
import { automaticBackupConfigured, automaticBackupStatus, writeServerBackup } from './backup.js';
import {
  accountLoginFingerprint, csrfTokenFor, csrfTokenIsValid, deviceTokenFor, deviceTokenIsValid, networkOnlyFingerprint, originMatchesHost, requestFingerprint, setSecurityHeaders, validateSecurityConfiguration,
} from './security.js';
import { healthPayload } from './release.js';
import { topicPromotionSweep } from './topicPromotion.js';
import { db as activeDb, controlDb, currentTimeZone, currentWorkspace } from './db/core.js';
import { cookies, deviceCookie, sessionCookie, workspaceCookie, accessPayload, requireRank } from './routes/http.js';
import { log } from './log.js';
import { recordSecurityEvent, recordServerError } from './securityEvents.js';
import {
  FixedWindowLimiter, beginIdempotent, finishIdempotent, inspectBody, rateLimitConfig, validIdempotencyKey,
} from './requestGuards.js';
import { setAiActorResolver, setAiBudgetListener } from './aiBudget.js';
import { registerSecurityRoutes } from './routes/security.js';
import { registerAccountDataRoutes } from './routes/accountData.js';
import { registerLegalRoutes } from './routes/legal.js';
import { acceptanceStatus, currentLegal, openBeforeAcceptance } from './legal.js';
import { enforceRetention } from './accountData.js';
import { staleEditConflict, staleEditTarget } from './staleEdit.js';
import { verifyAuditChain } from './auditLog.js';
import { verifyFinancialEventAuditChain } from './financialEvents/base.js';
import { activeWorkspaceDatabase } from './db/core.js';
import { registerAccountRoutes } from './routes/account.js';
import { registerHomeRoutes } from './routes/home.js';
import { registerCaptureRoutes } from './routes/capture.js';
import { registerUnderstandingRoutes } from './routes/understanding.js';
import { registerReviewRoutes } from './routes/review.js';
import { registerAccountingRoutes } from './routes/accounting.js';
import { registerChartRoutes } from './routes/chart.js';
import { registerTreasuryRoutes } from './routes/treasury.js';
import { registerTaxAndPayrollRoutes } from './routes/taxAndPayroll.js';
import { registerTransferRoutes } from './routes/transfer.js';
import { registerLedgerRoutes } from './routes/ledger.js';
import { registerSystemRoutes } from './routes/system.js';
import { registerPilotRoutes } from './routes/pilot.js';
import { registerProblemReportRoutes } from './routes/problemReports.js';
import { registerSiteSectionRoutes } from './routes/siteSections.js';

const app = express();
const port = Number(process.env.PORT || 4173);
const securityConfig = validateSecurityConfiguration();
const adminState = ensureAdmin();
if (securityConfig.production) app.set('trust proxy', securityConfig.trustProxyHops);

const limits = rateLimitConfig();
const anonymousLimiter = new FixedWindowLimiter({ limit: limits.anonymousPerMinute, windowMs: 60_000 });
const userLimiter = new FixedWindowLimiter({ limit: limits.userPerMinute, windowMs: 60_000 });
const mutationLimiter = new FixedWindowLimiter({ limit: limits.userMutationsPerMinute, windowMs: 60_000 });
const MUTATING = (method) => !['GET', 'HEAD', 'OPTIONS'].includes(method);
const clientAddress = (request) => request.ip || request.socket.remoteAddress || 'unknown';
// شبکه در دفتر رویدادها فقط با اثرانگشت HMAC شناخته می‌شود، نه IP خام.
const networkTag = (request) => networkOnlyFingerprint(clientAddress(request)).slice(0, 16);
const securityEvent = (request, type, values = {}) => recordSecurityEvent(controlDb, {
  type, userId: request.user?.id || null, workspaceId: request.workspace?.id || null, network: networkTag(request), ...values,
});

function tooManyRequests(request, response, { retryAfterSeconds, scope }) {
  response.setHeader('Retry-After', String(retryAfterSeconds));
  // یک رویداد برای هر پنجره، نه برای هر درخواست ردشده؛ وگرنه حمله دفتر رویدادها را پر می‌کرد.
  if (!tooManyRequests.seen.has(`${scope}:${request.user?.id || networkTag(request)}`)) {
    tooManyRequests.seen.add(`${scope}:${request.user?.id || networkTag(request)}`);
    setTimeout(() => tooManyRequests.seen.delete(`${scope}:${request.user?.id || networkTag(request)}`), retryAfterSeconds * 1000).unref();
    securityEvent(request, 'rate-limited', { detail: { scope, path: request.path.slice(0, 120) } });
  }
  return response.status(429).json({ code: 'RATE_LIMIT', message: 'درخواست‌ها در یک دقیقهٔ اخیر بیش از حد بود؛ چند لحظه صبر کن و دوباره امتحان کن.', retryAfterSeconds });
}
tooManyRequests.seen = new Set();

// چه کسی فراخوانی AI را می‌کند: همان کاربر و دفتر درخواست جاری.
setAiActorResolver(() => {
  const context = currentWorkspace();
  return context?.userId ? { userId: context.userId, workspaceId: context.id } : null;
});
setAiBudgetListener(({ userId, workspaceId, kind, scope }) => recordSecurityEvent(controlDb, {
  type: 'ai-budget-exceeded', userId, workspaceId, detail: { kind, scope },
}));

app.disable('x-powered-by');
app.use((request, response, next) => {
  // شناسهٔ درخواست: در پاسخ خطا و در صندوق خطای سرور یکی است، تا گزارش کاربر به خط لاگ برسد.
  request.id = randomBytes(9).toString('base64url');
  response.setHeader('X-Request-Id', request.id);
  setSecurityHeaders(response, { production: process.env.NODE_ENV === 'production' });
  if (request.path.startsWith('/api/')) response.setHeader('Cache-Control', 'no-store, max-age=0');
  next();
});
// فشرده‌سازی پاسخ‌ها (brotli یا gzip). تا ۲۳ آبان ۱۴۰۵ هیچ فشرده‌سازی نبود و بستهٔ اصلی
// برنامه ۶۸۰ کیلوبایت خام فرستاده می‌شد. پاسخ‌های کوچک‌تر از یک کیلوبایت و قالب‌هایی که
// خودشان فشرده‌اند (woff2، تصویر) دست نمی‌خورند.
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '256kb' }));
// شکل بدنه و querystring، برای هر مسیر /api، پیش از هر منطقی (`requestGuards.js`).
app.use('/api', (request, response, next) => {
  const problem = inspectBody(request.body) || inspectBody(request.query);
  if (!problem) return next();
  securityEvent(request, 'input-rejected', { detail: { code: problem, path: request.path.slice(0, 120) } });
  return response.status(400).json({ code: problem, message: 'ساختار درخواست معتبر نیست.' });
});

app.get('/api/health', (_request, response) => response.json(healthPayload()));
// پیش از احراز هویت: سقف هر شبکه برای ورود، وضعیت نشست و هر درخواست بی‌نشست.
const anonymousGate = (request, response) => {
  const result = anonymousLimiter.consume(networkTag(request));
  if (result.allowed) return true;
  tooManyRequests(request, response, { retryAfterSeconds: result.retryAfterSeconds, scope: 'anonymous' });
  return false;
};
app.get('/api/auth/status', (request, response) => {
  if (!anonymousGate(request, response)) return undefined;
  if (!adminState.configured) return response.status(503).json({ code: 'ADMIN_NOT_CONFIGURED', message: 'رمز مالک روی سرور تنظیم نشده است.' });
  const sessionToken = cookies(request).hy_session;
  const user = userFromSession(sessionToken);
  return response.json({ authenticated: Boolean(user), csrfToken: user ? csrfTokenFor(sessionToken) : null, ...(user ? accessPayload(user, request.get('x-workspace-id')) : {}) });
});
/**
 * ورود، با سه قفل مستقل:
 *  - شبکه و مرورگر (IP + User-Agent): ۸ خطا در ۱۵ دقیقه.
 *  - فقط شبکه (IP): ۴۰ خطا در ۱۵ دقیقه؛ عوض‌کردن User-Agent در هر تلاش قفل اول را دور می‌زد.
 *  - نام کاربری: ۲۰ خطا در ۳۰ دقیقه، از هر کجا. مرورگری که پیش‌تر با همین کاربر درست وارد
 *    شده (کوکی دستگاه) از این قفل رد می‌شود تا مهاجم نتواند مالک را عمداً بیرون نگه دارد.
 */
app.post('/api/auth/login', (request, response) => {
  if (!anonymousGate(request, response)) return undefined;
  if (!adminState.configured) return response.status(503).json({ code: 'ADMIN_NOT_CONFIGURED', message: 'ابتدا ADMIN_PASSWORD را روی سرور تنظیم کن.' });
  const address = clientAddress(request);
  const networkFingerprint = requestFingerprint(address, request.get('user-agent'));
  const networkOnly = networkOnlyFingerprint(address);
  const accountFingerprint = accountLoginFingerprint(request.body?.username);
  const claimedUserId = userIdForUsername(request.body?.username);
  const knownDevice = Boolean(claimedUserId) && deviceTokenIsValid(cookies(request).hy_device, claimedUserId);
  const throttles = [loginThrottle(networkFingerprint), loginThrottle(networkOnly), ...(knownDevice ? [] : [loginThrottle(accountFingerprint)])];
  const throttle = throttles.reduce((strictest, item) => (
    item.retryAfterSeconds > strictest.retryAfterSeconds ? item : strictest
  ), { blocked: false, retryAfterSeconds: 0 });
  if (throttle.blocked) {
    response.setHeader('Retry-After', String(throttle.retryAfterSeconds));
    securityEvent(request, 'login-blocked', { userId: claimedUserId, detail: { retryAfterSeconds: throttle.retryAfterSeconds } });
    return response.status(429).json({ code: 'LOGIN_RATE_LIMIT', message: 'تلاش‌های ورود زیاد بود؛ کمی بعد دوباره امتحان کن.' });
  }
  const user = authenticateUser(request.body?.username, request.body?.password);
  if (!user) {
    recordLoginFailure(networkFingerprint);
    recordLoginFailure(networkOnly, new Date(), { limit: 40, lockMinutes: 15 });
    recordLoginFailure(accountFingerprint, new Date(), { limit: 20, lockMinutes: 30 });
    // نام کاربری خام ذخیره نمی‌شود؛ اگر کاربری با این نام هست، شناسه‌اش.
    securityEvent(request, 'login-failure', { userId: claimedUserId, detail: { knownUser: Boolean(claimedUserId), knownDevice } });
    return response.status(401).json({ code: 'INVALID_LOGIN', message: 'نام کاربری یا رمز درست نیست.' });
  }
  // قفل «فقط شبکه» با ورود موفق پاک نمی‌شود: یک ورود درست در دفتر مشترک نباید
  // شمارش مهاجمی را که پشت همان IP است صفر کند. پنجره‌اش خودش تمام می‌شود.
  clearLoginFailures(networkFingerprint);
  clearLoginFailures(accountFingerprint);
  const session = createSession(user.id);
  response.setHeader('Set-Cookie', [sessionCookie(session.token), deviceCookie(deviceTokenFor(user.id))]);
  securityEvent(request, 'login-success', { userId: user.id, detail: { knownDevice } });
  if (user.rehashed) securityEvent(request, 'password-rehashed', { userId: user.id });
  return response.json({ authenticated: true, csrfToken: csrfTokenFor(session.token), ...accessPayload(user) });
});
app.use('/api', (request, response, next) => {
  const sessionToken = cookies(request).hy_session;
  const user = userFromSession(sessionToken);
  if (!user) {
    if (!anonymousGate(request, response)) return undefined;
    return response.status(401).json({ code: 'AUTH_REQUIRED', message: 'برای دیدن اطلاعات مالی وارد حساب شو.' });
  }
  request.user = user;
  // سقف هر کاربر، پیش از هر کار دیگری: همهٔ درخواست‌ها، و تغییردهنده‌ها جداگانه سخت‌تر.
  const overall = userLimiter.consume(user.id);
  if (!overall.allowed) return tooManyRequests(request, response, { retryAfterSeconds: overall.retryAfterSeconds, scope: 'user' });
  if (MUTATING(request.method)) {
    const writes = mutationLimiter.consume(user.id);
    if (!writes.allowed) return tooManyRequests(request, response, { retryAfterSeconds: writes.retryAfterSeconds, scope: 'user-mutations' });
    if (request.headers.origin && !originMatchesHost(request.headers.origin, request.get('host'))) {
      securityEvent(request, 'origin-rejected', { detail: { path: request.path.slice(0, 120) } });
      return response.status(403).json({ code: 'INVALID_ORIGIN', message: 'مبدأ درخواست معتبر نیست.' });
    }
    if (!csrfTokenIsValid(sessionToken, request.get('x-csrf-token'))) {
      securityEvent(request, 'csrf-rejected', { detail: { path: request.path.slice(0, 120) } });
      return response.status(403).json({ code: 'CSRF_INVALID', message: 'نشست امنیتی معتبر نیست؛ صفحه را تازه‌سازی کن.' });
    }
  }
  request.sessionToken = sessionToken;
  const requestedWorkspace = request.get('x-workspace-id') || (['GET', 'HEAD'].includes(request.method) ? request.query.workspace : '') || cookies(request).hy_workspace;
  // کوکیِ دفتری که بایگانی شده، کاربر را قفل نمی‌کند؛ به دفتر فعال بعدی برمی‌گردد.
  // درخواست صریح (هدر) به دفتر بایگانی‌شده همچنان رد می‌شود.
  const workspace = workspaceForUser(user.id, requestedWorkspace)
    || (!request.get('x-workspace-id') && requestedWorkspace === cookies(request).hy_workspace ? workspaceForUser(user.id) : null);
  if (!workspace) {
    // شناسهٔ دفتر خواسته‌شده هم ثبت می‌شود: تلاش برای دفتر دیگران همین‌جا دیده می‌شود.
    securityEvent(request, 'workspace-forbidden', { detail: { requested: String(requestedWorkspace || '').slice(0, 64), path: request.path.slice(0, 120) } });
    return response.status(403).json({ code: 'WORKSPACE_FORBIDDEN', message: 'به این دفتر دسترسی نداری.' });
  }
  request.workspace = workspace;
  response.append('Set-Cookie', workspaceCookie(workspace.id));
  // تأیید حسابدار برای منفی شدن موجودی، فروش بیش از انبار و اصلاح سند صادرشده.
  // دفتری که تأییدکنندهٔ دیگری دارد، تأییدِ ثبت‌کننده برای کار خودش را نمی‌پذیرد
  // (تأیید دونفره)؛ آن‌جا فقط درخواستِ تأییدشده در صف (`X-Approval-Request-Id`) اجرا می‌شود.
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  const approvalMode = mutating ? approvalModeFor(workspace.id, user.id, workspace.role) : 'inline';
  const overdraftApproval = approvalMode === 'inline'
    ? readOverdraftApproval(request.get('x-overdraft-approval'), { role: workspace.role, userId: user.id }) : null;
  const approvalRequestId = String(request.get('x-approval-request-id') || '').trim().slice(0, 64) || null;
  // هشدار «شاید تکراری» را کاربر دیده و ثبت را خواسته (`duplicateGuard.js`).
  const allowDuplicate = mutating && request.get('x-allow-duplicate') === '1';
  return runInWorkspace(workspace.id, {
    ...workspace, userId: user.id, overdraftApproval, approvalMode, approvalRequestId, allowDuplicate,
    requestMethod: request.method, requestPath: `${request.baseUrl}${request.path}`, requestBody: request.body,
  }, next);
});
app.use('/api', (request, response, next) => {
  const path = request.path;
  if (request.user.mustChangePassword && !['/auth/password', '/auth/logout'].includes(path)) {
    return response.status(403).json({ code: 'PASSWORD_CHANGE_REQUIRED', message: 'پیش از ادامه رمز موقت را تغییر بده.' });
  }
  // شرایط استفادهٔ منتشرشده: تا پذیرش نسخهٔ جاری، هیچ چیزی نوشته نمی‌شود. خواندن باز می‌ماند
  // تا رابط پشت برگهٔ پذیرش سالم بار شود؛ خود برگه جلوی کار را می‌گیرد (`LegalGate.jsx`).
  if (MUTATING(request.method) && !openBeforeAcceptance(path) && acceptanceStatus(controlDb, request.user.id, currentLegal()).required) {
    return response.status(403).json({ code: 'TERMS_ACCEPTANCE_REQUIRED', message: 'پیش از ادامه، شرایط استفاده را بخوان و بپذیر.' });
  }
  const minimum = minimumRoleForRequest(request.method, path);
  // رویداد «نقش کافی نبود» در خود requireRank ثبت می‌شود (`routes/http.js`).
  if (!requireRank(request, response, minimum)) return undefined;
  // مرز تجربه در سرور هم اعمال می‌شود.
  //
  // مخفی‌کردن منو امنیت نیست: کسی که آدرس را بداند همچنان صدا می‌زند. و کنترل
  // رتبه‌ای اینجا کمکی نمی‌کند، چون صاحب کسب‌وکار بالاترین رتبه را دارد و از
  // همهٔ کنترل‌های رتبه‌ای رد می‌شود.
  const experience = experienceForRole(request.workspace?.role, request.workspace?.experiencePreference);
  if (experience !== EXPERIENCES.PROFESSIONAL && pathNeedsProfessional(path)) {
    return response.status(403).json({
      code: 'EXPERIENCE_FORBIDDEN',
      message: 'این بخش ابزار حسابدار است و در محیط سادهٔ کسب‌وکار در دسترس نیست.',
    });
  }
  return next();
});
// ویرایش بر پایهٔ نسخهٔ کهنه ۴۰۹ می‌گیرد، نه «آخری برنده» (`staleEdit.js`).
app.use('/api', (request, response, next) => {
  const target = staleEditTarget(request.method, request.path);
  if (!target) return next();
  const conflict = staleEditConflict(activeWorkspaceDatabase(), target, request.body?.updatedAt);
  return conflict ? next(conflict) : next();
});

/**
 * اجرای یک‌باره (`requestGuards.js`): با `Idempotency-Key`، تکرار همان عملیات همان پاسخ
 * را پس می‌گیرد و ثبت دوم نمی‌سازد. بی‌کلید، رفتار همان رفتار قبلی است.
 */
app.use('/api', (request, response, next) => {
  if (!MUTATING(request.method)) return next();
  const key = request.get('idempotency-key');
  if (key === undefined) return next();
  if (!validIdempotencyKey(key)) return response.status(400).json({ code: 'IDEMPOTENCY_KEY_INVALID', message: 'شناسهٔ عملیات معتبر نیست.' });
  const scope = { userId: request.user.id, workspaceId: request.workspace.id, key, method: request.method, path: `${request.baseUrl}${request.path}`, body: request.body };
  const decision = beginIdempotent(controlDb, scope);
  if (decision.action === 'replay') {
    response.setHeader('Idempotent-Replayed', 'true');
    return decision.body === null ? response.status(decision.status).end() : response.status(decision.status).json(decision.body);
  }
  if (decision.action === 'reject') {
    if (decision.retryAfterSeconds) response.setHeader('Retry-After', String(decision.retryAfterSeconds));
    return response.status(decision.status).json({ code: decision.code, message: decision.message });
  }
  let captured;
  const json = response.json.bind(response);
  response.json = (body) => { captured = body; return json(body); };
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    // پاسخ بسته‌شده پیش از پایان (قطع اتصال) یعنی نمی‌دانیم کار انجام شد یا نه؛ کلید
    // آزاد می‌شود و رکورد معلق پس از دو دقیقه کهنه شمرده می‌شود.
    try { finishIdempotent(controlDb, scope, { status: response.writableFinished ? response.statusCode : 500, body: captured }); }
    catch (error) { log.error('idempotency-finish-failed', { requestId: request.id, error }); }
  };
  response.on('finish', settle);
  response.on('close', settle);
  return next();
});

/**
 * دفتر رویدادهای امنیتی برای کارهای حساب و دسترسی: پس از پاسخ موفق، یک‌جا، تا هیچ
 * مسیری فراموش نشود. شکل نشانی ← نوع رویداد.
 */
const AUDITED_ROUTES = [
  ['POST', /^\/auth\/logout$/, 'logout'],
  ['POST', /^\/auth\/password$/, 'password-changed'],
  ['DELETE', /^\/auth\/sessions\/[^/]+$/, 'session-revoked'],
  ['POST', /^\/auth\/sessions\/revoke-others$/, 'sessions-revoked-others'],
  ['POST', /^\/workspace\/members$/, 'member-added'],
  ['PUT', /^\/workspace\/members\/[^/]+$/, 'member-updated'],
  ['DELETE', /^\/workspace\/members\/[^/]+$/, 'member-removed'],
  ['POST', /^\/account\/invitations\/[^/]+\/accept$/, 'invitation-accepted'],
  ['POST', /^\/account\/invitations\/[^/]+\/decline$/, 'invitation-declined'],
  ['PUT', /^\/security\/users\/[^/]+\/workspace-creation$/, 'workspace-creation-changed'],
  ['POST', /^\/workspaces$/, 'workspace-created'],
  ['POST', /^\/workspaces\/[^/]+\/archive$/, 'workspace-archived'],
  ['POST', /^\/workspaces\/[^/]+\/restore$/, 'workspace-restored'],
  ['POST', /^\/backups\/export$/, 'backup-exported'],
  ['POST', /^\/backups\/restore$/, 'backup-restored'],
];
app.use('/api', (request, response, next) => {
  const match = AUDITED_ROUTES.find(([method, pattern]) => method === request.method && pattern.test(request.path));
  if (!match) return next();
  const path = request.path;
  response.on('finish', () => {
    const type = match[2];
    if (response.statusCode >= 400) {
      if (type === 'password-changed') securityEvent(request, 'password-change-failed', { detail: { status: response.statusCode } });
      return;
    }
    // `/workspace/members/<شناسهٔ کاربر>` و `/workspaces/<شناسهٔ دفتر>/archive`
    const memberTarget = path.match(/^\/workspace\/members\/([^/]+)$/)?.[1] || null;
    const workspaceTarget = path.match(/^\/workspaces\/([^/]+)\//)?.[1] || null;
    const invitationTarget = path.match(/^\/account\/invitations\/([^/]+)\//)?.[1] || null;
    const creationTarget = path.match(/^\/security\/users\/([^/]+)\/workspace-creation$/)?.[1] || null;
    securityEvent(request, type, { detail: {
      ...(type.startsWith('member-') ? { targetUserId: memberTarget, role: request.body?.role || null, username: request.body?.username || null } : {}),
      ...(type === 'workspace-archived' || type === 'workspace-restored' ? { targetWorkspaceId: workspaceTarget } : {}),
      ...(type.startsWith('invitation-') ? { targetWorkspaceId: invitationTarget } : {}),
      ...(type === 'workspace-creation-changed' ? { targetUserId: creationTarget, allowed: Boolean(request.body?.allowed) } : {}),
    } });
  });
  return next();
});

// مسیرهای هر بخش در server/routes/؛ ترتیب ثبت همان ترتیب پیشین در همین فایل است.
registerAccountRoutes(app);
registerHomeRoutes(app);
registerCaptureRoutes(app);
registerUnderstandingRoutes(app);
registerReviewRoutes(app);
registerAccountingRoutes(app);
registerChartRoutes(app);
registerTreasuryRoutes(app);
registerTaxAndPayrollRoutes(app);
registerTransferRoutes(app);
registerLedgerRoutes(app);
registerSystemRoutes(app);
registerPilotRoutes(app);
registerProblemReportRoutes(app);
registerSiteSectionRoutes(app);
registerSecurityRoutes(app);
registerAccountDataRoutes(app);
registerLegalRoutes(app);

app.use('/api', (_request, response) => response.status(404).json({ code: 'API_NOT_FOUND', message: 'مسیر درخواستی پیدا نشد.' }));

const dist = resolve('dist');
if (existsSync(dist)) {
  // فایل‌های داخل assets نام هش‌دار دارند و محتوایشان هرگز عوض نمی‌شود، پس
  // می‌توانند یک سال کش شوند.
  app.use('/assets', express.static(resolve(dist, 'assets'), {
    maxAge: '1y', immutable: true, etag: true, index: false,
  }));
  // بقیهٔ فایل‌ها نام ثابت دارند. اگر index.html یا sw.js کش شوند، دیپلوی تازه
  // تا پایان عمر کش برای مرورگر کاربر نامرئی می‌ماند و کاربر مجبور می‌شود
  // Ctrl+Shift+R بزند. no-cache یعنی «هر بار بپرس»، نه «کش نکن»؛ با ETag
  // پاسخ معمولاً یک 304 کوتاه است.
  // قلم‌ها نام نسخه‌دار دارند (Vazirmatn-33.0.3.woff2)، پس مثل assets یک سال کش می‌شوند.
  app.use('/fonts', express.static(resolve(dist, 'fonts'), { maxAge: '1y', immutable: true, etag: true, index: false }));
  const alwaysRevalidate = /(?:index\.html|sw\.js|manifest\.webmanifest)$/;
  app.use(express.static(dist, {
    etag: true,
    index: false,
    setHeaders(response, filePath) {
      response.setHeader('Cache-Control', alwaysRevalidate.test(filePath) ? 'no-cache' : 'public, max-age=3600');
    },
  }));
  // HEAD هم باید پوستهٔ برنامه را بگیرد؛ مانیتورینگ و بعضی proxyها با HEAD
  // سلامت مسیر را می‌سنجند و ۴۰۴ گرفتنشان یعنی هشدار اشتباه.
  app.use((request, response, next) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return next();
    response.setHeader('Cache-Control', 'no-cache');
    return response.sendFile(resolve(dist, 'index.html'));
  });
}

/**
 * خطاها، یک‌جا.
 *
 * - خطای ورودی (`status` کمتر از ۵۰۰) پیام فارسیِ خودش را به کاربر می‌دهد؛ این پیام‌ها را
 *   خودمان نوشته‌ایم و جزئیات فنی ندارند.
 * - هر چیز دیگر ۵۰۰ است: کاربر فقط «خطای داخلی» و شناسهٔ درخواست را می‌بیند؛ stack و
 *   پیام اصلی فقط در لاگ بی‌راز (`log.js`) و صندوق خطای سرور (`securityEvents.js`) می‌مانند.
 * - خطای خود Express (JSON خراب، بدنهٔ بزرگ) پیام انگلیسیِ کتابخانه را به بیرون نمی‌دهد.
 */
app.use((error, request, response, _next) => {
  if (response.headersSent) return response.end();
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return response.status(413).json({ code: 'UPLOAD_TOO_LARGE', message: 'فایل انتخاب‌شده بیش از سقف مجاز است.' });
    return response.status(400).json({ code: 'UPLOAD_INVALID', message: 'فایل بارگذاری‌شده معتبر نیست.' });
  }
  if (error?.type === 'entity.parse.failed') return response.status(400).json({ code: 'BODY_INVALID_JSON', message: 'بدنهٔ درخواست JSON معتبر نیست.', requestId: request.id });
  if (error?.type === 'entity.too.large') return response.status(413).json({ code: 'BODY_TOO_LARGE', message: 'حجم درخواست بیش از سقف مجاز است.', requestId: request.id });
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status >= 500) {
    log.error('request-failed', { requestId: request.id, method: request.method, path: request.path, status, userId: request.user?.id, workspaceId: request.workspace?.id, error });
    recordServerError(controlDb, { error, method: request.method, path: request.originalUrl || request.path, requestId: request.id });
  }
  if (error.retryAfterSeconds) response.setHeader('Retry-After', String(error.retryAfterSeconds));
  const exposeMessage = status < 500 || Boolean(error.status && error.code && error.code !== 'SERVER_ERROR');
  return response.status(status).json({
    code: error.code && exposeMessage ? error.code : 'SERVER_ERROR',
    message: exposeMessage ? error.message : 'خطای داخلی سرور؛ دوباره تلاش کن.',
    requestId: request.id,
    ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    ...(error.provider ? { provider: error.provider } : {}),
    ...(error.requiresAction ? { requiresAction: true } : {}),
    ...(error.details ? { details: error.details } : {}),
    // سؤالی که ثبت را نگه داشته (دورهٔ پوشش، کدام قرارداد، پایان یا ادامه) و
    // نامزدهایش، تا رابط همان را بپرسد نه پیام خام را.
    ...(error.question ? { question: error.question } : {}),
    ...(error.candidates ? { candidates: error.candidates } : {}),
  });
});

/**
 * کار دقیقه‌ای دفتر: قاعده‌های تکرارشونده و شناسایی ماهانهٔ پیش‌پرداخت و درآمد
 * انتقالی.
 *
 * شناسایی تا امروز فقط یک مسیر HTTP داشت که هیچ صفحه‌ای صدایش نمی‌زد؛ یعنی
 * پیش‌پرداخت تا ابد دارایی و درآمد انتقالی تا ابد بدهی می‌ماند. اجرای خودکار
 * حدس نیست: هر رویداد وقتی ثبت شده که کاربر یا حسابدار تأییدش کرده، اجرا فقط
 * قلمِ سررسیدرسیدهٔ رویداد ثبت‌شده را می‌زند، تکرارش سند دوم نمی‌سازد و در دورهٔ
 * بسته چیزی نمی‌نشاند. هر دفتر جدا: خطای یکی، بقیه را نگه نمی‌دارد. دفتر بایگانی‌شده
 * اجرا نمی‌شود؛ داده‌اش همان می‌ماند که هنگام بستن بود.
 */
function jobFailed(job, workspaceId, error) {
  log.error('job-failed', { job, workspaceId, error });
  recordServerError(controlDb, { error, method: 'JOB', path: `/job/${job}` });
}

function runRecurringJob() {
  let workspaces = [];
  try { workspaces = activeWorkspaces(); }
  catch (error) { jobFailed('recurring-list', null, error); return; }
  for (const workspace of workspaces) {
    try { runInWorkspace(workspace.id, { role: 'owner' }, () => materializeRecurringRules()); }
    catch (error) { jobFailed('recurring', workspace.id, error); }
    try { runInWorkspace(workspace.id, { role: 'owner' }, () => runRecognition()); }
    catch (error) { jobFailed('recognition', workspace.id, error); }
    // پیشنهاد ارتقای برچسب: هر ده دقیقه بس است؛ هر برچسب فقط یک بار پرسیده می‌شود.
    if (Date.now() - (lastTopicSweep.get(workspace.id) || 0) >= TOPIC_SWEEP_EVERY_MS) {
      lastTopicSweep.set(workspace.id, Date.now());
      try { runInWorkspace(workspace.id, { role: 'owner' }, () => topicPromotionSweep(activeDb, { timeZone: currentTimeZone() })); }
      catch (error) { jobFailed('topic-promotion', workspace.id, error); }
    }
  }
}
const TOPIC_SWEEP_EVERY_MS = 10 * 60_000;
const lastTopicSweep = new Map();

/**
 * migration همهٔ دفترها پیش از باز کردن پورت.
 *
 * تا پیش از این دیتابیس هر دفتر فقط وقتی تکمیل می‌شد که اولین درخواست یا کار
 * دقیقه‌ای به آن می‌رسید، و خطایش در لاگ گم می‌شد؛ Deploy «موفق» بود و همان دفتر
 * خراب. حالا همهٔ دفترهای فعال همین‌جا تکمیل می‌شوند و اگر یکی بشکند فرایند با کد ۱
 * بیرون می‌رود: پورت باز نمی‌شود، health پاسخ نمی‌دهد و Railway این نسخه را ناموفق
 * می‌شمارد. دفتری که نیمه‌کاره migrate شده نباید سند تازه بگیرد؛ از کار افتادن
 * آشکار از نوشتن روی schema ناقص امن‌تر است. کپی پیش از migration در `migrationSnapshot.js`.
 *
 * دفتر بایگانی‌شده عمداً این‌جا باز نمی‌شود: داده‌اش باید همان بماند که هنگام بستن بود
 * (migration سند جاافتاده را هم می‌زند). هنگام بازگرداندن، همان لحظه migrate می‌شود.
 */
function migrateAllWorkspaces() {
  const failures = [];
  for (const workspace of activeWorkspaces()) {
    try { workspaceDatabase(workspace.id); }
    catch (error) { failures.push(workspace.id); log.error('migration-failed', { workspaceId: workspace.id, error }); }
  }
  if (failures.length) {
    log.error('boot-aborted', { reason: 'migration-failed', workspaces: failures, snapshot: bootSnapshot });
    process.exit(1);
  }
  markMigrated();
  log.info('migrations-complete', { workspaces: activeWorkspaces().length, snapshot: bootSnapshot });
}
migrateAllWorkspaces();

/**
 * خطای بیرون از مسیرها.
 *
 * Promise رهاشده (مثلاً فهم سایه‌ای پس‌زمینه) ثبت و شمرده می‌شود و سرور می‌ماند؛ هیچ
 * حالتی را نیمه‌کاره نمی‌گذارد چون نوشتن‌ها در تراکنش خودشان‌اند. استثنای گرفته‌نشده
 * یعنی حالت فرایند معلوم نیست: ثبت می‌شود و فرایند بیرون می‌رود تا Railway نمونهٔ
 * تمیز تازه بالا بیاورد (`railway.json`: restartPolicyType=ON_FAILURE).
 */
process.on('unhandledRejection', (reason) => {
  log.error('unhandled-rejection', { error: reason });
  recordServerError(controlDb, { error: reason instanceof Error ? reason : new Error(String(reason)), method: 'PROCESS', path: '/process/unhandled-rejection' });
});
process.on('uncaughtException', (error) => {
  log.error('uncaught-exception', { error });
  try { recordServerError(controlDb, { error, method: 'PROCESS', path: '/process/uncaught-exception' }); } catch { /* در حال بیرون رفتن */ }
  process.exit(1);
});

runRecurringJob();
const recurringTimer = setInterval(runRecurringJob, 60_000);
recurringTimer.unref();

async function runBackupJob() {
  if (!automaticBackupConfigured()) return;
  for (const workspace of allWorkspaces()) {
    try {
      const status = await automaticBackupStatus(workspace.id);
      const stale = !status.lastBackup || Date.now() - new Date(status.lastBackup.createdAt).getTime() >= 20 * 60 * 60 * 1000;
      if (stale) await runInWorkspace(workspace.id, { role: 'owner' }, () => writeServerBackup(workspace));
    } catch (error) { jobFailed('backup', workspace.id, error); }
  }
}

/**
 * سر زنجیرهٔ دفتر کار هر دفتر، روزی یک بار در لاگ Railway (`server/auditLog.js`).
 *
 * لاگ بیرون از Volume است: کسی که فایل دیتابیس را عوض کند و زنجیره را از نو بسازد،
 * سرِ تازه‌اش با سری که دیروز در لاگ ماند نمی‌خواند. زنجیرهٔ شکسته همان لحظه در
 * صندوق خطای سرور هم می‌نشیند تا مدیر سامانه ببیند.
 */
function logAuditChainHeads() {
  for (const workspace of activeWorkspaces()) {
    try {
      const database = workspaceDatabase(workspace.id);
      // دو زنجیره: دفتر کار (`audit_log`) و دفتر رویداد صف حسابدار (`financial_event_audit`).
      for (const [chain, label, result] of [
        ['audit-log', 'دفتر کار', verifyAuditChain(database)],
        ['financial-events', 'دفتر رویداد صف حسابدار', verifyFinancialEventAuditChain(database)],
      ]) {
        if (result.ok) log.info('audit-chain-head', { workspaceId: workspace.id, chain, head: result.head, rows: result.checked, legacyRows: result.legacy });
        else {
          log.error('audit-chain-broken', { workspaceId: workspace.id, chain, brokenAt: result.brokenAt, reason: result.reason });
          recordServerError(controlDb, { error: Object.assign(new Error(`زنجیرهٔ ${label} در ردیف ${result.brokenAt} شکسته است (${result.reason}).`), { code: 'AUDIT_CHAIN_BROKEN' }), method: 'JOB', path: `/job/audit-chain/${chain}/${workspace.id}` });
        }
      }
    } catch (error) { jobFailed('audit-chain', workspace.id, error); }
  }
}
// پاک‌سازی روزانهٔ آنچه سیاست نگهداری برایش مدت گذاشته (`server/accountData.js`).
function runRetention() {
  try {
    const result = enforceRetention(controlDb);
    if (result.reportAttachments) log.info('retention-enforced', result);
  } catch (error) { jobFailed('retention', null, error); }
}
function runDailyJobs() { logAuditChainHeads(); runRetention(); }
runDailyJobs();
const auditChainTimer = setInterval(runDailyJobs, 24 * 60 * 60 * 1000);
auditChainTimer.unref();

void runBackupJob();
const backupTimer = setInterval(runBackupJob, 6 * 60 * 60 * 1000);
backupTimer.unref();

// سرور export می‌شود تا تست بتواند بعد از پایان کار ببنددش و فرایند معلق نماند.
// خط «listening on port» ثابت می‌ماند: آزمون‌ها و اسکریپت‌ها پورت را از همین خط می‌خوانند.
export const server = app.listen(port, '0.0.0.0', () => console.log(`HesabYar API listening on port ${server.address().port}`));
export { app };
