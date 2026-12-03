/**
 * Unified analytics dispatcher for Yandex.Metrika, GA4, and Meta Pixel.
 * Supports: quiz_open, quiz_branch_selected, quiz_lead_sent
 */
export function trackEvent(eventName, params = {}) {
  try {
    // Google Analytics 4
    if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, params);
    }

    // Google Tag Manager dataLayer
    if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push({ event: eventName, ...params });
    }

    // Yandex.Metrika (uses configured window.YM_COUNTER_ID if present)
    if (typeof window.ym === 'function' && window.YM_COUNTER_ID) {
      window.ym(window.YM_COUNTER_ID, 'reachGoal', eventName, params);
    }

    // Meta Pixel
    if (typeof window.fbq === 'function') {
      if (eventName === 'quiz_lead_sent') {
        window.fbq('track', 'Lead', params);
      } else {
        window.fbq('trackCustom', eventName, params);
      }
    }

    // Custom browser event for local debugging & tests
    window.dispatchEvent(
      new CustomEvent('sable:analytics', {
        detail: { event: eventName, params, timestamp: Date.now() },
      }),
    );
  } catch {
    // Never block UX if third-party analytics scripts fail
  }
}
