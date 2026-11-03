import { useEffect, useRef } from 'react';
import { api } from '../lib/api.js';

// «فعال» یعنی صفحه دیده می‌شود و کاربر در همین مدت اخیر کاری کرده؛ زمانِ باز ماندنِ
// بی‌کار، زمان کار نیست. همان تعریف شاخص «زمان فعال» در server/pilot.js.
const IDLE_AFTER_MS = 90_000;
const SEND_EVERY_SECONDS = 60;
const INPUT_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

/**
 * تپش زمان فعال برای گزارش پایلوت دفتر.
 *
 * هر ثانیه یک بررسی ارزان؛ هر دقیقه، اگر ثانیه‌ای فعال بوده، یک درخواست کوچک. زمان
 * آخرین ورودی در ref است تا هر کلید و کلیک بازرندر نسازد. خطای شبکه بی‌صداست: تپش
 * از دست‌رفته فقط زمان فعال را کمتر نشان می‌دهد، هرگز بیشتر.
 */
export function useActivityHeartbeat({ enabled }) {
  const lastInput = useRef(0);
  const activeSeconds = useRef(0);

  useEffect(() => {
    if (!enabled) return undefined;
    const markInput = () => { lastInput.current = Date.now(); };
    for (const name of INPUT_EVENTS) window.addEventListener(name, markInput, { passive: true, capture: true });
    let ticks = 0;
    const flush = () => {
      const seconds = activeSeconds.current;
      activeSeconds.current = 0;
      if (seconds > 0 && navigator.onLine !== false) api.pilotHeartbeat(seconds).catch(() => {});
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastInput.current < IDLE_AFTER_MS) activeSeconds.current += 1;
      ticks += 1;
      if (ticks >= SEND_EVERY_SECONDS) { ticks = 0; flush(); }
    }, 1000);
    // پیش از پنهان‌شدن صفحه یا بستنش، دقیقهٔ نیمه‌تمام هم فرستاده می‌شود.
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      for (const name of INPUT_EVENTS) window.removeEventListener(name, markInput, { capture: true });
      flush();
    };
  }, [enabled]);
}
