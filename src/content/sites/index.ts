import type { SiteAdapter } from '../types';
import { amazonSite } from './amazon';
import { ebaySite } from './ebay';
import { etsySite } from './etsy';
import { microcenterSite } from './microcenter';
import { targetSite } from './target';
import { walmartSite } from './walmart';

export function pickSite(url: URL): SiteAdapter | null {
  const host = url.hostname.toLowerCase();

  if (host === 'amazon.com' || host.endsWith('.amazon.com')) {
    return amazonSite;
  }
  if (host === 'etsy.com' || host.endsWith('.etsy.com')) {
    return etsySite;
  }
  if (host === 'ebay.com' || host.endsWith('.ebay.com')) {
    return ebaySite;
  }
  if (host === 'walmart.com' || host.endsWith('.walmart.com')) {
    return walmartSite;
  }
  if (host === 'target.com' || host.endsWith('.target.com')) {
    return targetSite;
  }
  if (host === 'microcenter.com' || host.endsWith('.microcenter.com')) {
    return microcenterSite;
  }

  return null;
}
