import React, { Suspense, lazy } from 'react';
import { recordClientError } from './lib/diagnostics.js';

// برگهٔ گزارش فقط وقتی کاربر دکمه را بزند بار می‌شود؛ صفحهٔ خطا باید بی‌وابستگی بالا بیاید.
const ProblemReportSheet = lazy(() => import('./features/support/ProblemReportSheet.jsx'));

/**
 * بدون این، یک خطای رندر کل برنامه را سفید می‌کند و کاربر هیچ راهی جز بستن
 * مرورگر ندارد — همان اتفاقی که یک تاریخ نامعتبر در کارتابل سند می‌انداخت.
 *
 * برنامه‌ای که دادهٔ مالی نگه می‌دارد نباید صفحهٔ سفید نشان بدهد: کاربر
 * نمی‌داند ثبتش رفته یا نه. حداقل کاری که باید بکند این است که بگوید چه شد،
 * راه برگشت بدهد و بگوید دادهٔ ذخیره‌شده دست‌نخورده است.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, reporting: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // در Production هم لاگ می‌ماند تا بتوان علت را از گزارش کاربر پیدا کرد.
    console.error('[hesab-yar] خطای رندر', error, info?.componentStack);
    recordClientError({ kind: 'render', message: String(error?.message || error), path: String(info?.componentStack || '').trim().split('\n')[0] });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-[560px] flex-col justify-center px-4 py-10">
        <section className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-[12px] font-extrabold text-expense">خطای نمایش</p>
          <h1 className="mt-2 text-xl font-extrabold">این صفحه بالا نیامد</h1>
          <p className="mt-3 text-[13px] leading-7 text-muted">
            ایراد از نمایش است، نه از داده‌ات. هر چیزی که تا این لحظه ثبت شده روی سرور دست‌نخورده باقی مانده است.
          </p>
          <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs leading-6 text-muted" dir="ltr">
            {String(this.state.error?.message || this.state.error).slice(0, 300)}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={() => window.location.reload()}
              className="tap rounded-lg bg-ink font-extrabold text-on-fill hover:bg-ink/90"
            >
              بارگذاری دوباره
            </button>
            <button
              onClick={() => { window.location.href = '/'; }}
              className="tap rounded-lg border border-line bg-surface font-bold hover:bg-paper hover:text-ink"
            >
              بازگشت به صفحهٔ اول
            </button>
          </div>
          <button
            type="button"
            onClick={() => this.setState({ reporting: true })}
            className="tap mt-2 w-full rounded-lg border border-line bg-surface text-sm font-bold hover:bg-paper hover:text-ink"
          >
            گزارش این خطا
          </button>
          <p className="mt-4 text-xs leading-6 text-muted">
            اگر باز هم تکرار شد، «گزارش این خطا» را بزن؛ متن خطا خودکار همراهش می‌رود.
          </p>
        </section>
        {this.state.reporting ? <Suspense fallback={null}>
          <ProblemReportSheet
            close={() => this.setState({ reporting: false })}
            where="صفحهٔ خطای نمایش"
            trigger="render-error"
            prefill={`صفحه بالا نیامد. خطا: ${String(this.state.error?.message || this.state.error).slice(0, 300)}`}
          />
        </Suspense> : null}
      </main>
    );
  }
}
