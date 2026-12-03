# Web contract

Two people work in `apps/web` at the same time.

**Data layer** (lead): `src/lib/**`, `src/db/**`, `src/app/api/**`, `drizzle/**`, `next.config.ts`, `package.json`.
**UI** (line C): `src/app/**` pages/layout/CSS (not `api`), `src/components/**`, `src/viz/**`, `e2e/**`, `playwright.config.ts`, `postcss.config.mjs`.

Types: `src/lib/types.ts`. The UI imports only these modules from the data layer:

```ts
// server (RSC)
'@/lib/server/coins':  listCoins({sort, q, limit}): Promise<CoinSummary[]>, getCoin(mint): Promise<CoinSummary|null>, getStats(): Promise<SiteStats>
// client: all hooks live under <AppProviders> from '@/lib/client/providers'
'@/lib/client/providers': AppProviders({children})            // wallet adapter + planck key + connection
'@/lib/client/planck-key': usePlanckKey(): {
     status: 'loading'|'none'|'locked'|'unlocked', address: string|null, slhPk: string|null,
     create(): {phrase: string},                  // not stored until confirm()
     confirm(phrase, password): Promise<void>, importPhrase(phrase, password): Promise<void>,
     unlock(password): Promise<void>, lock(): void, forget(): Promise<void> }
'@/lib/client/registration': useRegistration(): { status:'unknown'|'none'|'registered', cid: string|null, register(): Promise<string>, refresh(): void }
'@/lib/client/emit': useEmit(): { progress: EmitProgress, emit(form: EmitForm): Promise<{mint:string}|null>, quote(devBuySol:string): Promise<{tokens:string}|null>, reset() }
'@/lib/client/trade': useTrade(mint): { state: {curve: 'active'|'complete'|'missing', balance: string}|null, quoteBuy(sol):Promise<string|null>, quoteSell(tokens):Promise<string|null>, buy(sol):Promise<string>, sell(tokens):Promise<string>, busy, error }
'@/lib/client/vault': useVault(): { current: VaultState|null, chain: VaultState[], loading, refresh(), pendingWithdrawal: {recipient,mint,amount}|null,
     open(): Promise<string>, depositSol(sol): Promise<string>, withdraw({mint, amount, recipient}): Promise<string>, resume(): Promise<string>, forward(index, mint?): Promise<string>, progress: WithdrawProgress }
'@/lib/client/measure': measureMint(mint, onStep: (s: MeasureStep[])=>void): Promise<void>, measureAddress(h1, onStep): Promise<void>
'@/lib/client/wallet': useWalletSummary(): { address: string|null, connect(): void, disconnect(): void, connecting: boolean, wallets: {name, icon, installed, select(): void}[] }
'@/lib/config': publicConfig { siteUrl, programId, treasury, audited, gateway, cluster }
```

Until the data layer lands, code against these signatures with local stubs under `src/components/__mocks__` only if needed.
