import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import './styles.css';
import { applyTheme, watchSystemTheme } from './lib/theme.js';
import { installErrorCapture } from './lib/diagnostics.js';
import { installActiveTabReveal } from './lib/revealActiveTab.js';

// آخرین خطاهای اسکریپت برای پیوست «گزارش مشکل» (src/lib/diagnostics.js).
installErrorCapture();

// زبانهٔ فعال هر نوار زبانه در دید می‌ماند (src/lib/revealActiveTab.js).
installActiveTabReveal();

// تم پیش از اولین رنگ‌آمیزی React اعمال می‌شود تا صفحه یک لحظه روشن و بعد تاریک نشود.
applyTheme();
watchSystemTheme();

// قلم Vazirmatn از سرور خودمان می‌آید (`@font-face` در styles.css، فایل در public/fonts).
// تا ۲۲ آبان ۱۴۰۵ از Google Fonts بارگذاری می‌شد: IP هر کاربر در هر بازدید به گوگل
// می‌رفت و در شبکه‌ای که گوگل کند یا بسته است قلم اصلاً نمی‌رسید.

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>,
);

// صفحهٔ آغاز را CSS همان لحظه‌ای که `#root` پر می‌شود پنهان می‌کند؛ این خط فقط
// گرهٔ مرده را از DOM بیرون می‌برد تا صفحه‌خوان‌ها «در حال بارگذاری» را روی
// برنامهٔ بالاآمده نخوانند.
document.getElementById('boot')?.remove();
