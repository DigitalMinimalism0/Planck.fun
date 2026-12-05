# Deploying Planck.fun

Do the steps in order. Steps marked **mainnet** spend real SOL. Step 5 cannot be undone.

Before you start: run `pnpm install` in the project folder. On Windows the program is built in WSL (Ubuntu).
If WSL is new on the machine, run this once:

```powershell
wsl -d Ubuntu-24.04 -u root -- bash /mnt/d/project/Planck.fun/scripts/setup-wsl.sh
```

## 1. Make a deployer wallet

Keep the file outside this folder. On Windows, make it inside WSL:

```powershell
wsl -d Ubuntu-24.04 -u root -- bash -lc "mkdir -p ~/.config/solana && ~/.local/share/solana/install/active_release/bin/solana-keygen new -o ~/.config/solana/planck-deployer.json"
```

Write down the recovery words it prints. If the wallet exists already, import its key instead. The key goes into a hidden
prompt and is never printed:

```powershell
pwsh -NoProfile -File scripts/import-deployer.ps1
```

Send about 1.5 SOL to the address. The deposit for this program is about 1.17 SOL, and the deploy command shows the exact
need before it does anything.

In the project's `.env` file (it is ignored by git) set:

```
DEPLOYER_KEYPAIR=~/.config/solana/planck-deployer.json
SOLANA_CLUSTER=devnet
```

The program's address comes from `target/deploy/hohlraum-keypair.json`. **Back this file up** to a safe place outside the
project (for example `E:\Library\Backups\Planck.fun`) before the first mainnet deploy. Without it you cannot deploy to
the same address from a clean copy.

## 2. Devnet first, then mainnet

```powershell
pnpm program:build
```

```powershell
pnpm program:test
```

Get devnet SOL from https://faucet.solana.com for the deployer address, then:

```powershell
pnpm program:deploy
```

It prints the program size, the rent, and your balance, then deploys and writes the program id into `.env` and
`Anchor.toml`. Test a deposit and a withdrawal on devnet.

**mainnet**: set `SOLANA_CLUSTER=mainnet-beta` in `.env`, then:

```powershell
pnpm program:deploy --yes-mainnet
```

Use a paid RPC. The public one refuses most of the many small transactions (error 429, "Max retries exceeded"). The command
takes `RPC_URL`, then `HELIUS_API_KEY`, then `SOLANA_RPC_URL`, and prints which host it uses. If a deploy stops half way,
this closes what it left behind and returns the SOL:

```powershell
pnpm program:reclaim --yes-mainnet
```

## 3. Verify the build

```powershell
pnpm program:verify
```

This compares the program on chain with a clean build and prints the commands that let anyone else check it too.
It needs Docker and a public git repository for the last command.

## 4. Use it before you freeze it

Put a small amount into a Hohlraum on mainnet, withdraw it, and check that the rest moved to the next vault.
Have the program audited if you can. Once it is frozen, a bug can never be fixed.

## 5. Give up the upgrade key (cannot be undone)

Until this is done, whoever holds the deployer key can replace the program and take everything in it.
That key is ed25519, so the vaults are not yet safe from a quantum attacker.

```powershell
pnpm program:finalize --i-understand-this-is-irreversible
```

## 6. Vercel

1. Do not push this folder's git history: it holds reference images that belong to other people. Update
   https://github.com/PlanckFun/Planck.fun from a fresh clone instead: copy the project files in, without
   `design-references/`, the loose `.jpg` files, `brand/`, `promo/` and `.claude/`. Check `git status`: no `.env`, no keypair
   file. Never force-push, because `/annalen` links to a fixed commit.
2. In Vercel, import the repository, or run `vercel deploy --prod` from a clean copy. Set **Root Directory** to `apps/web`. Keep "Include files outside the root directory" on.
3. Set these variables. Nothing here is a private key.

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://www.planck.fun` (the address the site answers on, no slash at the end) |
| `RPC_URL` | Your Helius URL. Stays on the server. When it is out of quota or down, the site asks the public Solana node until it answers again, which is slower and gives fewer pairs. A paid plan is worth it: every visitor's reading goes through this key. |
| `NEXT_PUBLIC_RPC_URL` | Leave empty. The site then uses its own `/api/rpc`, which hides the key. If you set it, use a key limited to your domain. |
| `BSC_RPC_URL`, `ROBINHOOD_RPC_URL` | Optional. Own nodes for BNB Chain and Robinhood Chain, kept on the server. Without them public nodes are used, and on BNB Chain those give only recent trades. |
| `NEXT_PUBLIC_HOHLRAUM_PROGRAM_ID` | Printed by the deploy command |
| `NEXT_PUBLIC_TREASURY` | Your treasury address (only needed if the fee is above 0) |
| `PLATFORM_FEE_SOL` | `0`, or the fee in SOL |
| `NEXT_PUBLIC_AUDITED` | `false` until there is an audit |
| `DATABASE_URL` | Postgres URL (Neon or Supabase, pooled). The production build brings the tables up to date by itself, see step 8. |
| `BLOB_READ_WRITE_TOKEN` | Set by Vercel when you add a Blob store. Coin images and metadata are kept there. |
| `PINATA_JWT` | Optional. With it, files go to IPFS through Pinata instead of the Blob store. |
| `NEXT_PUBLIC_PINATA_GATEWAY` | Optional, only with Pinata: your gateway domain |
| `NEXT_PUBLIC_PUMP_ALT` | Optional, see DECISIONS.md entry 7 |

The fee and all `NEXT_PUBLIC_` values are fixed at build time. Redeploy after changing them.

## 7. Domain

In Vercel, add `planck.fun` and `www.planck.fun` under Domains. The bare domain redirects to `www`. At your DNS provider set the records Vercel shows (usually an `A` record for
the bare domain and a `CNAME` for `www`). Wait until Vercel shows the domain as valid.

## 8. Database

Nothing to do on Vercel. A production build runs `vercel-build`, which first applies every new file in
`apps/web/drizzle` and then builds. If that fails, the build fails and the old site stays. Preview builds leave the
database alone.

Only for a host other than Vercel, run it by hand before the new site goes live. The URL goes into a hidden prompt:

```powershell
$env:DATABASE_URL = Read-Host -MaskInput "DATABASE_URL"; pnpm db:migrate
```

## 9. Smoke test on the live site

First let the machine look. It reads only, and says what works and what does not: pages, the three chains' nodes, the
database, share pictures, and whether `NEXT_PUBLIC_SITE_URL` is right.

```powershell
pnpm live:check
```

Then by hand, with small amounts:

- [ ] `/`, `/emit`, `/hohlraum`, `/measure`, `/me`, `/annalen` load, on a phone too
- [ ] The banner "This program has not been audited." is visible on `/hohlraum`
- [ ] Vault: create a quantum key, save the 24 words, pass the three-word check
- [ ] "Link now": one memo transaction appears on Solscan
- [ ] Launch a test coin with a small first buy locked in the vault. On pump.fun the creator is **your** wallet
- [ ] Verify that mint: the result is "Verified"
- [ ] Buy and sell a small amount on the coin page
- [ ] Withdraw SOL, then the token. The old vault is a tombstone, the new one holds the rest
- [ ] Lock and import the key again from the 24 words in a private window: the same `h1…` address appears
- [ ] BNB Chain: launch a test coin with a small first buy, buy and sell a little, then verify its address. On Flap the
      creator is **your** wallet and the address ends in 8888
- [ ] Robinhood Chain: the same. On Pons the coin's website link leads back to its page here
- [ ] My coins shows the three test coins, and the creator fees that can be claimed
- [ ] Paste a coin's link into X or a chat: the card shows its picture, name and market cap
- [ ] Vercel logs show no errors
