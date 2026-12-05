# Decisions

Choices made where the brief was open, or where following it word for word would have caused a problem.
Each entry says what was done and why.

## Security

1. **Strangers cannot freeze a vault.** The brief says: if any buffer exists for a vault, never sign different
   parameters. But anyone can open a buffer on anyone's vault (the payer is part of its address), so a stranger
   could block every withdrawal for a little rent. The client therefore only counts a buffer if it holds our own
   signature bytes, or if our own wallet opened it. All others are ignored. Exact rules: `packages/planck-crypto/API.md`.
2. **The payer may close a buffer once its vault is a tombstone, or while nothing is written in it.** Otherwise a
   withdrawal finished through another buffer would lock the rent forever. It is safe: a tombstoned vault can never be
   withdrawn from again. (Written bytes never change, see entry 18.)
3. **Anyone may execute `withdraw`; the buffer's payer gets the rent back.** Every output is fixed by the signed
   digest, so it does not matter who sends the transaction. It also means a stolen wallet key cannot block a withdrawal.
4. **Small remainders stay in the tombstone.** Solana rejects a transfer that leaves the target below the minimum
   rent balance. If the leftover SOL is too small to open the next vault, it stays put and `forward` can move it later.
5. **The image is uploaded before signing.** The digest covers the image address, so that address must exist first.
   `POST /api/emit/image` pins it, then the browser signs, then `POST /api/emit/prepare` pins the metadata.
6. **The browser does not need the RPC key.** If `NEXT_PUBLIC_RPC_URL` is empty, the browser talks to `/api/rpc`, a
   same-site proxy that only allows the methods the app uses.

## Platform

7. **No address lookup table in the pump SDK.** The SDK (4.3.1) does not ship one. A public table found on mainnet
   (`Hyif6eWb…`, run by an unknown party) brings create + first buy + fee + seal from over 1,232 bytes down to 1,146.
   Entries in such a table can be added but never changed, so it cannot redirect funds. If it is missing, the app
   falls back to several transactions. Then the first buy is no longer in the same transaction as the create, so
   another buyer could get in between. Set `NEXT_PUBLIC_PUMP_ALT` to a table you control to avoid relying on it.
8. **Shared keys come from the global environment.** `RPC_URL` falls back to `SOLANA_RPC_URL`. `OPENAI_API_KEY` is
   read as is. Values are never copied into this repository.
9. **Local development needs no accounts.** Without `DATABASE_URL` the app uses an embedded Postgres (PGlite) in
   `.pgdata`. Without `PINATA_JWT` it pins to a local folder using real CIDv1 addresses. Both are refused in production.
10. **The program is built in WSL.** This Windows machine has no Windows SDK, so Rust cannot link here. Ubuntu 24.04 is
    installed in `E:\AppData\WSL`. `scripts/setup-wsl.sh` installs the tools; `pnpm program:*` calls into it.
11. **End-to-end emit runs on a local validator with pump.fun cloned from mainnet.** It spends no real money.
    A small mainnet test is left to the owner.
12. **Next.js 15 and web3.js v1** as asked, although newer major versions exist.
13. **Image model.** `gpt-image-1` from the brief does not exist for the key on this machine, so `.env.example` names
    `gpt-image-2.6-flare`. The pictures were made with `gpt-image-2.6-sunburst`.
14. **One wallet approval for a withdrawal.** The signature is computed before the buffer exists on chain, so that all
    transactions can be approved at once as the brief asks. The journal is written first, and after the buffer is
    confirmed the app looks for other buffers again before it publishes any signature bytes.
15. **The first seal also opens the vault.** An unopened vault cannot be told apart from a normal address on chain, so
    `/measure` could not see that tokens are sealed. Opening it costs about 0.0014 SOL of rent.
16. **`/measure` by `h1…` address needs a hint.** The address is a hash, so the chain cannot be searched for it. The
    site's index suggests a wallet, and that wallet is then checked on chain. Measuring a mint never asks the index.
17. **A stuck vault has a way out (`skip`).** A vault signs once. If it signed a payment that can never succeed, such as
    a hostile token that refuses to move, everything else in it would be stuck forever. So 7 days after a valid
    signature is fully on chain, anyone may call `skip`: nothing is paid, and everything moves to the next vault that
    the same signature names. Nobody can gain from it. Before signing, the app also does a dry run of token payments.
18. **The signature buffer is append-only.** A retry may repeat the same bytes, but may not change them. The buffer is
    the record that a vault has signed, so a stolen wallet must not be able to erase it.
    A wrong upload therefore locks that wallet's buffer, but any other wallet can open its own.
19. **Program format SBPF v3.** Devnet refuses older formats. Mainnet has had v3 enabled since epoch 993 (checked on
    2026-12-03). The program is 227,888 bytes. Its rent was about 1.16 SOL on mainnet that day.
20. **Only associated token accounts are supported.** Tokens sent to another token account that a vault owns cannot be
    moved. The app only ever shows and uses the associated account.
21. **Not deployed to devnet yet.** That needs a deployer key file, which the owner provides. Until then the same program
    file runs on a local test chain with pump.fun copied from mainnet, and the whole site is tested against it in a real
    browser (`apps/web/e2e/local/flow.mts`). `pnpm program:deploy` is checked up to the point where it needs a funded key.
22. **Second design** (replaced by 27). The owner asked for clear sections, an easier flow, a quantum look and no old-book yellow, while
    keeping the texture of the first design. So: the same grain, halftone and serif type on cool silver paper with one
    blue. Labels are plain (Launch, Vault, Verify, quantum key). Routes keep their names from the brief. See `docs/DESIGN.md`.
23. **The 24 words can be copied.** Many people use a password manager. The page says to paste them only there.
    The check afterwards asks for three of the words as multiple choice, which is easier on a phone.
24. **No loading skeleton on the coin page.** It made a coin that does not exist answer 200 instead of 404. A moving line
    on the clicked card shows that the page is coming.
25. **Wallet code loads about a second after the page, or at the first touch.** The styles are inline. This keeps every page
    at 90 or more in Lighthouse on a phone.
26. **Trades and charts come from the chain.** The server reads the bonding curve's transactions and keeps them in the
    database. Anything that is not clearly a buy or a sale is left out.
27. **Third design.** The owner chose a new reference and asked for ease of use above all. See `docs/DESIGN.md`.
28. **A launch needs a wallet and nothing else.** The browser makes a random SLH-DSA key and keeps it, encrypted with a
    key that cannot be exported. It only signs coins, so losing it loses nothing. The create transaction, signed by the
    wallet, names the CID of the metadata that holds the proof. So the wallet vouches for the key and no registration is
    needed (`registration` may be empty). A vault key that is unlocked and linked to the wallet is used instead.
29. **The signature is made while the form is filled in.** SLH-DSA takes a few seconds and is stateless, so a signature
    that is thrown away because the name changed does no harm.
30. **Pairs.** The list is what pump.fun accepts, read from its program. Names come from the RPC provider's token list
    (`HELIUS_API_KEY`, optional) and prices and icons from DexScreener. A first buy with another pair swaps SOL through
    Jupiter in its own transaction.
31. **Jupiter's instructions are checked before the wallet sees them.** Only Jupiter, token accounts of this wallet, and
    wrapping the agreed SOL are allowed (`checkSwap`, `test/swap.test.ts`).
32. **Trading is always SOL in and SOL out.** Graduated coins and coins with another pair go through Jupiter.
33. **Creator fees are claimed on /me.** All of them go to the creator. The site takes no share.
34. **The last known price is kept when the chain does not answer.** A graduated coin is priced from DexScreener,
    because its curve is empty.
35. **Three chains, one launchpad each.** Solana with pump.fun, BNB Chain with Flap, Robinhood Chain with Pons. The contract
    addresses are from docs.flap.sh, docs.ponsfamily.com and Uniswap's deployment list, and were checked on copies of the
    chains (`apps/web/e2e/local/evm.mts`).
36. **On EVM chains the signature comes before the address.** The digest has the chain, the launchpad, the creator, the
    name, the ticker and the image. A 24-byte hash of key, digest and signature (the commitment) starts the salt. On Flap
    the token address is made from the salt, so the address itself shows which signature belongs to it. Somebody who copies
    the salt cannot pass the check, because the creator is in the digest.
37. **Pons carries the commitment in the website link.** Its factory mixes the salt with other values, so the address alone
    does not show it. The link is `<site>/c/<commitment>` and leads to the coin. It is on chain for good, so
    `NEXT_PUBLIC_SITE_URL` must be the real domain. The logo on chain is the signed image.
38. **Flap: V7 for a plain coin, V6 for one with a tax.** Addresses end in 8888 and 7777, as Flap requires. The browser
    looks for the salt, which takes about 65,000 tries.
39. **Native coins only as pairs on EVM chains.** BNB and ETH. Other pairs are left for later.
40. **The site takes nothing on EVM chains.** The commission field of Flap stays empty.
41. **No trade tax unless the creator picks one.** 0, 1, 3 or 5 percent. The form says who pays it.
42. **The server reads EVM chains, wallets write to them.** `/api/evm/<chain>` passes on a fixed list of reading calls.
    The own node comes first (`BSC_RPC_URL`, `ROBINHOOD_RPC_URL`), then public ones. A node that fails rests for a minute.
    A node address on this machine is used alone, so that a test never mixes a copy with the real chain.
43. **Every transaction is tried before the wallet sees it,** and sent with 30 percent more gas than estimated. A graduated
    coin with a tax on Flap needs that.
44. **A first buy on Flap stops at 800 million tokens.** That is where a coin graduates. Flap returns the rest of the money.
45. **A new coin shows up at once.** A confirmed launch clears the list's cache, and My coins is read without one.
46. **Opening a linked vault key signs the coin again with that key,** unless a launch is already running.
47. **Most visitors never connect a wallet, so every page works without one.** See `docs/DESIGN.md`. The watch list is
    kept in the browser (`localStorage`), not on the server: no account, nothing to leak, and it is gone with the browser.
48. **A trial signature before the wallet.** On the launch page the browser signs a made-up text with its launch key and
    shows the time and the size. It is a real SLH-DSA signature, but it is not a coin's proof and is thrown away.
49. **Every coin has its own share picture.** `/coin/<address>/opengraph-image` is drawn on the server and kept for five
    minutes. The fonts are files in `apps/web/assets/fonts` (Inter Tight and Geist Mono, OFL, licences beside them),
    because the picture is made outside the browser. Any uploaded format is turned into PNG with `sharp` first.
50. **The strip on the home page reads the database only.** Totals, the day's volume in dollars and the newest trades come
    from the trades the server has already stored. It asks no chain.
51. **A made-up board for development.** With `PLANCK_DEMO=<file>` the local site reads prices from that file and asks no
    chain for coins or trades. `apps/web/e2e/local/seed.mts` writes the database, the pictures and the file. It is
    refused outside local development, and the smoke test runs on it, so the coin page is always tested.
52. **Solana has spare nodes too.** The server asks `RPC_URL`, then `SOLANA_RPC_URL`, then the public node. A node that
    is out of quota, refuses or is down rests for half a minute. A local chain or a test network is always asked alone.
    The public node is slow and limited, so this keeps the site readable, not fast.
53. **The production build on Vercel updates the database.** `vercel-build` runs the migrations before `next build`, so a
    new table can never be forgotten. The migrations only add things, so the old site keeps working while the new one
    is built. Preview builds do not touch the database.
54. **Title, description and share picture are always in the page's head.** Next.js would otherwise send them later in the
    body to everybody but a list of known crawlers (`htmlLimitedBots`).
55. **`pnpm live:check` looks at the running site from outside.** It reads only. It is the first step after every deploy.
56. **My coins shows the visitor's view at once.** It used to wait for the wallet code, which moved the whole page a
    second later. The hero's live picture now starts when the page has loaded and is idle.
