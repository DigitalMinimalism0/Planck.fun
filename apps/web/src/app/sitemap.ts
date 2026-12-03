import type { MetadataRoute } from 'next';
import { publicConfig } from '@/lib/config';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/emit', '/hohlraum', '/measure', '/annalen'].map((p) => ({ url: `${publicConfig.siteUrl}${p}` }));
}
