import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../lib/apiClient';
import {
  initializeGscBuyerCheckout,
  previewGscBuyerCheckout,
  type GscBuyerCheckoutPreview,
} from '../lib/gscCommerceSalesClient';

export function PublicBuyerCheckoutPage() {
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<GscBuyerCheckoutPreview | null>(null);
  const [customerEmail, setCustomerEmail] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const checkoutToken = fragment.get('token') ?? '';
    setToken(checkoutToken);
    // The bearer token is read from the fragment (not sent in the page GET) and
    // removed from the address bar before any further navigation.
    window.history.replaceState(null, '', window.location.pathname);
    if (!checkoutToken) {
      setError('This buyer checkout link is missing or invalid.');
      setLoading(false);
      return;
    }
    let active = true;
    void previewGscBuyerCheckout(checkoutToken)
      .then(result => { if (active) setPreview(result); })
      .catch(reason => {
        if (active) setError(reason instanceof ApiError ? reason.message : 'The offer terms could not be loaded.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !preview || !accepted || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await initializeGscBuyerCheckout({
        token,
        customerEmail: customerEmail.trim().toLowerCase(),
        acceptedTermsVersion: preview.offer.termsVersion,
      });
      window.location.assign(result.checkoutUrl);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Secure checkout could not be started. Please contact the seller.');
      setSubmitting(false);
    }
  };

  const formattedPrice = preview
    ? new Intl.NumberFormat('en', { style: 'currency', currency: preview.offer.currency })
        .format(Number(preview.offer.amountMinorUnits) / 100)
    : '';

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Secure buyer checkout</p>
        <h1 className="mt-2 text-2xl font-semibold">Review your offer</h1>
        {loading && <p className="mt-6 text-sm text-slate-600" role="status">Loading the approved offer and its terms…</p>}
        {!loading && error && !preview && <p className="mt-6 rounded-lg bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}
        {preview && (
          <>
            <div className="mt-6 rounded-xl border border-slate-200 p-4">
              <h2 className="text-lg font-semibold">{preview.offer.title}</h2>
              <p className="mt-2 text-2xl font-bold tabular-nums">{formattedPrice}</p>
              <p className="mt-1 text-xs text-slate-500">Terms version {preview.offer.termsVersion}</p>
            </div>
            <section className="mt-6">
              <h2 className="text-sm font-semibold">Offer terms</h2>
              <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                {preview.offer.termsText}
              </div>
            </section>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Customer email
                <input
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  value={customerEmail}
                  onChange={event => setCustomerEmail(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="you@example.com"
                />
              </label>
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={event => setAccepted(event.target.checked)}
                  className="mt-1"
                />
                <span>I have read and agree to the offer terms shown above, version {preview.offer.termsVersion}.</span>
              </label>
              {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
              <button
                type="submit"
                disabled={!accepted || !customerEmail.trim() || submitting}
                className="w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Preparing secure checkout…' : `Continue to payment · ${formattedPrice}`}
              </button>
              <p className="text-xs leading-5 text-slate-500">
                Payment is processed by the configured payment provider. This page does not store your card details.
                Your email is matched against the customer identity on this order before checkout can begin.
              </p>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
