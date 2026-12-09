export const store = {
  get(k) { try { return localStorage.getItem(`sla.${k}`) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(`sla.${k}`, v); } catch {} },
};

export function errorText(e) {
  const code = String(e?.code || '');
  if (code.includes('api-key')) return 'Firebase rejected the API key. Copy the exact Web API key from Firebase console > Project settings into public/js/config.js.';
  if (code.includes('operation-not-allowed') || code.includes('admin-restricted') || code.includes('configuration-not-found')) return 'Enable Anonymous sign-in in Firebase console > Authentication > Sign-in method.';
  if (code === 'functions/internal' || code === 'functions/unavailable') return 'Cannot reach the game server. Check that the Cloud Functions are deployed.';
  if (code === 'functions/not-found' && (!e.message || e.message === 'not-found')) return 'Game server function not found. Deploy the Cloud Functions.';
  return e?.message || 'Something went wrong.';
}

/** Run an async button action once, with the button disabled meanwhile. */
export async function busy(button, task, onError) {
  if (button.disabled) return;
  button.disabled = true;
  try { await task(); } catch (e) { onError(errorText(e)); } finally { button.disabled = false; }
}
