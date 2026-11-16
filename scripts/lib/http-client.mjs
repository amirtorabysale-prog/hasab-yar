// کلاینت HTTP برای اندازه‌گیری (perf-report، load-run).
//
// `fetch` (undici) روی ویندوز به هر درخواست حدود ۱۵ میلی‌ثانیه تأخیر ثابت در خود کلاینت
// اضافه می‌کرد: /api/health روی پایگاه خالی ۱۶ ms با fetch و ۱٫۲ ms با http و keep-alive
// (۲۵ آبان ۱۴۰۵). اندازه‌گیری باید زمان سرور را نشان دهد، نه کلاینت.

import http from 'node:http';

export function client(base, { maxSockets = 64 } = {}) {
  const agent = new http.Agent({ keepAlive: true, maxSockets });
  const url = new URL(base);
  /** پاسخ: { status, body (رشته), bytes }. */
  const request = (method, path, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: url.hostname, port: url.port, path, method, agent,
      headers: { 'accept-encoding': 'gzip, br', ...headers, ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}) },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => { const buffer = Buffer.concat(chunks); resolve({ status: response.statusCode, ok: response.statusCode < 400, bytes: buffer.length, body: buffer }); });
      response.on('error', reject);
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
  return { request, close: () => agent.destroy() };
}
