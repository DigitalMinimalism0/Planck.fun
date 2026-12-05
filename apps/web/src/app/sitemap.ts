import type { MetadataRoute } from 'next';
import { publicConfig } from '@/lib/config';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/emit', '/me', '/hohlraum', '/measure', '/annalen'].map((p) => ({ url: `${publicConfig.siteUrl}${p}` }));
}
