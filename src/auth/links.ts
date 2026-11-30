// Links to the public policy pages (privacy.html, terms.html, support.html, licenses.html).
// On the website they are plain relative links. Inside the app they open the live site in the
// system browser, so the policy shown is always the current one and the app is not navigated away.

import { Capacitor } from '@capacitor/core';
import { PUBLIC_SITE_URL } from '../app/native';

export type PolicyPage = 'privacy' | 'terms' | 'support' | 'licenses';

export function policyUrl(page: PolicyPage, native = Capacitor.isNativePlatform(), hash = ''): string {
  const file = `${page}.html${hash ? `#${hash}` : ''}`;
  return native ? `${PUBLIC_SITE_URL}/${file}` : `./${file}`;
}

/** An <a> to a policy page that opens in a new tab on the web and in the system browser in the app. */
export function policyLink(page: PolicyPage, text: string, className = ''): HTMLAnchorElement {
  const a = document.createElement('a');
  if (className) a.className = className;
  a.textContent = text;
  a.href = policyUrl(page);
  a.target = '_blank';
  a.rel = 'noopener';
  if (Capacitor.isNativePlatform()) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      void import('@capacitor/browser').then(({ Browser }) => Browser.open({ url: a.href })).catch(() => {});
    });
  }
  return a;
}
