// Local development only. Node's fetch ignores HTTPS_PROXY, so route it through the proxy if one is set.
// Use with: NODE_OPTIONS="--import file:///.../scripts/dev-proxy.mjs"
import { createRequire } from 'node:module';
if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY) {
  const { EnvHttpProxyAgent, setGlobalDispatcher } = createRequire(import.meta.url)('undici');
  process.env.NO_PROXY ||= 'localhost,127.0.0.1,::1';
  setGlobalDispatcher(new EnvHttpProxyAgent());
}
