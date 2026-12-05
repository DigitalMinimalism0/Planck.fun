import type { NextConfig } from 'next';

// Local mode: embedded database and a local IPFS folder, so nothing needs an account. Never on in a Vercel build.
const local = !process.env.VERCEL && (process.env.NODE_ENV === 'development' || process.env.PLANCK_LOCAL === '1');

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
  "frame-src https://dexscreener.com",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');

const config: NextConfig = {
  transpilePackages: ['@planck/crypto', '@planck/hohlraum-client'],
  serverExternalPackages: ['@electric-sql/pglite', 'postgres'],
  env: {
    NEXT_PUBLIC_PLANCK_LOCAL: local ? '1' : '',
    NEXT_PUBLIC_PLATFORM_FEE_SOL: process.env.PLATFORM_FEE_SOL || '0',
    NEXT_PUBLIC_CLUSTER: process.env.NEXT_PUBLIC_CLUSTER || 'mainnet-beta',
  },
  experimental: { inlineCss: true },
  // The share pictures read their fonts from disk.
  outputFileTracingIncludes: { '/coin/**': ['./assets/fonts/*.woff'] },
  // Title, description and share picture are in <head> for everybody. Otherwise they follow in the body for all but a
  // list of known crawlers, and a chat app that is not on that list would show a link without its card.
  htmlLimitedBots: /.*/,
  distDir: process.env.NEXT_DIST_DIR || '.next', // a second copy can run next to the first
  poweredByHeader: false,
  // Workspace packages import './x.ts' / './x.js' siblings written in TypeScript.
  webpack: (c) => {
    c.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'], ...c.resolve.extensionAlias };
    return c;
  },
  async rewrites() { return [{ source: '/ipfs/:cid', destination: '/api/ipfs/:cid' }]; },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
};
export default config;
