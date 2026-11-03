import { useCallback, useEffect, useRef, useState } from 'react';

// ضبط صدای گزارش مشکل با MediaRecorder.
//
// ضبط ثبت روزانه (src/lib/wavRecorder.js) WAV خام می‌سازد چون موتور تشخیص عدد آن
// را می‌خواهد؛ این‌جا فقط یک انسان گوش می‌دهد، پس Opus فشرده کافی است: سه دقیقه
// حدود ۷۰۰ کیلوبایت، به‌جای نزدیک شش مگابایت. Safari به‌جای webm فایل mp4 می‌سازد.

export const MAX_RECORDING_SECONDS = 180;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export function recordingSupported() {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && Boolean(navigator.mediaDevices?.getUserMedia);
}

function pickMime() {
  if (typeof window.MediaRecorder?.isTypeSupported !== 'function') return '';
  return MIME_CANDIDATES.find((type) => window.MediaRecorder.isTypeSupported(type)) || '';
}

function microphoneMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return 'اجازهٔ میکروفن داده نشده است. از علامت قفل کنار نشانی سایت، میکروفن را مجاز کن؛ یا مشکل را بنویس.';
  if (error?.name === 'NotFoundError') return 'میکروفنی روی این دستگاه پیدا نشد؛ مشکل را بنویس.';
  return 'ضبط صدا شروع نشد؛ مشکل را بنویس یا دوباره امتحان کن.';
}

/**
 * وضعیت‌ها: idle → requesting → recording → done، یا error. `recording.blob` فقط
 * در done پر است. با جداشدن برگه، میکروفن و نشانی موقت پخش آزاد می‌شوند.
 */
export function useReportRecorder() {
  const [state, setState] = useState('idle');
  const [seconds, setSeconds] = useState(0);
  const [recording, setRecording] = useState(null);
  const [error, setError] = useState('');
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(0);
  const startedRef = useRef(0);
  const urlRef = useRef('');

  const releaseMicrophone = useCallback(() => {
    window.clearInterval(timerRef.current);
    timerRef.current = 0;
    for (const track of streamRef.current?.getTracks() || []) track.stop();
    streamRef.current = null;
  }, []);

  const releaseUrl = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = '';
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (!recordingSupported()) { setError('این مرورگر ضبط صدا ندارد؛ مشکل را بنویس.'); setState('error'); return; }
    releaseUrl();
    setRecording(null);
    setError('');
    setSeconds(0);
    setState('requesting');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (failure) {
      setError(microphoneMessage(failure));
      setState('error');
      return;
    }
    streamRef.current = stream;
    const mimeType = pickMime();
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    } catch {
      releaseMicrophone();
      setError('ضبط صدا در این مرورگر شروع نشد؛ مشکل را بنویس.');
      setState('error');
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
    recorder.onstop = () => {
      const duration = Math.round((Date.now() - startedRef.current) / 100) / 10;
      releaseMicrophone();
      recorderRef.current = null;
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      if (!blob.size || duration < 0.5) {
        setError('صدایی ضبط نشد. دوباره دکمهٔ ضبط را بزن و حرف بزن.');
        setState('error');
        return;
      }
      urlRef.current = URL.createObjectURL(blob);
      setRecording({ blob, url: urlRef.current, seconds: duration });
      setSeconds(duration);
      setState('done');
    };
    recorderRef.current = recorder;
    startedRef.current = Date.now();
    recorder.start(1000);
    setState('recording');
    timerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startedRef.current) / 1000;
      setSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) stop();
    }, 250);
  }, [releaseMicrophone, releaseUrl, stop]);

  const discard = useCallback(() => {
    stop();
    releaseUrl();
    setRecording(null);
    setSeconds(0);
    setError('');
    setState('idle');
  }, [releaseUrl, stop]);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder) { recorder.onstop = null; if (recorder.state !== 'inactive') recorder.stop(); }
    releaseMicrophone();
    releaseUrl();
  }, [releaseMicrophone, releaseUrl]);

  return { state, seconds, recording, error, start, stop, discard, supported: recordingSupported() };
}
