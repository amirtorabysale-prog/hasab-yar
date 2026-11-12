/** @type {import('tailwindcss').Config} */
// رنگ‌ها از متغیرهای CSS خوانده می‌شوند (`src/styles.css`)؛ کلاس `dark` روی `<html>` همهٔ
// صفحه‌ها را یکجا عوض می‌کند. `on-fill` متنِ روی رنگ پر (دکمهٔ اصلی، برچسب پررنگ) است:
// در روشن سفید و در تاریک تیره، تا روی رنگ روشن‌ترِ حالت تاریک هم خوانا بماند.
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        paper: token('paper'), surface: token('surface'), ink: token('ink'), muted: token('muted'),
        line: token('line'), income: token('income'), expense: token('expense'), accent: token('accent'),
        'warn-bg': token('warn-bg'), warn: token('warn'), 'on-fill': token('on-fill'), scrim: token('scrim'),
      },
      fontFamily: { vazir: ['Vazirmatn', 'Tahoma', 'sans-serif'] },
      // زبان دیزاین (docs/projects/design/principles.md): سه وزن، سه گوشه. «bold» و «extrabold»
      // در کد زیاد آمده‌اند؛ این‌جا هر دو به ۶۰۰ می‌رسند تا هیچ متنی سنگین‌تر از عنوان نشود.
      fontWeight: { bold: '600', extrabold: '600', black: '600' },
      // گوشه: کنترل ۴، پنل ۶ تا ۸. گردِ کامل فقط برای آواتار و نشانهٔ کوچک.
      borderRadius: { DEFAULT: '4px', md: '4px', lg: '5px', xl: '7px', '2xl': '8px' },
      opacity: { 12: '0.12' },
      // ارتفاع یک بار اعلام می‌شود: پنل‌ها فقط خط دارند؛ سایه فقط برای چیزی که واقعاً روی صفحه شناور است.
      boxShadow: {
        paper: 'none',
        raised: '0 6px 24px rgb(var(--c-shadow) / 0.14)',
      },
    },
  },
  plugins: [],
};
