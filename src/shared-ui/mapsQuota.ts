// Tier 1 Google Maps Platform quota & auth error listeners
export function registerGoogleMapsQuotaListeners(): void {
  const win = window as unknown as {
    gm_authFailure?: () => void;
    __gmpQuotaListenerRegistered?: boolean;
  };
  if (win.__gmpQuotaListenerRegistered) return;
  win.__gmpQuotaListenerRegistered = true;

  win.gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };

  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    origConsoleError.apply(console, args);
    const msg = args.map((a) => String(a)).join(' ');
    if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  };
}
