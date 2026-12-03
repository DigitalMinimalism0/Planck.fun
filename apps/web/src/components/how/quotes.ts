/** Exact copies of the source. test/source.test.ts fails if a copy and its file differ. */
export interface Quote { file: string; lines: [number, number]; code: string }

export const QUOTES = {
  key: { file: 'packages/planck-crypto/src/key.ts', lines: [55, 60], code: `export function vaultSecrets(entropy: Bytes, index: number): VaultSecrets {
  const i = u32be(index);
  const sk = derive(entropy, concat(utf8(INFO_VAULT_SK), i), N);
  const pub = derive(entropy, concat(utf8(INFO_VAULT_PUB), i), N);
  return { index, sk, pub, vaultId: wotsKeygen(sk, pub).vaultId };
}` },
  register: { file: 'packages/planck-crypto/src/register.ts', lines: [7, 11], code: `export function registrationStatement(wallet: Bytes, slhPk: Bytes): Bytes {
  assertLen(wallet, N, 'wallet');
  assertLen(slhPk, SLH_PK_LEN, 'slhPk');
  return concat(utf8(DOMAIN_REGISTER), wallet, slhPk);
}` },
  digest: { file: 'packages/planck-crypto/src/emit.ts', lines: [14, 23], code: `export function emitDigest(input: EmitInput): Bytes {
  assertLen(input.creator, N, 'creator');
  assertLen(input.mint, N, 'mint');
  return sha256(
    concat(
      utf8(DOMAIN_EMIT), input.creator, input.mint,
      sized(input.name, 'name'), sized(input.symbol, 'symbol'), sized(input.image, 'image'),
    ),
  );
}` },
  sign: { file: 'packages/planck-crypto/src/emit.ts', lines: [29, 32], code: `export function slhSign(message: Bytes, secretKey: Bytes): Bytes {
  assertLen(secretKey, SLH_SK_LEN, 'secretKey');
  return slh_dsa_sha2_128s.sign(message, secretKey, { extraEntropy: false });
}` },
  check: { file: 'packages/planck-crypto/src/emit.ts', lines: [69, 73], code: `  const address = pk ? planckAddress(pk) : null;
  const addressOk = address !== null && address === p.address;
  const digestOk = !!actual && !!claimed && equal(actual, claimed);
  // Verified over the digest rebuilt from the token, never over the one the proof claims.
  const sigOk = !!actual && !!pk && !!sig && slhVerify(sig, actual, pk);` },
  open: { file: 'programs/hohlraum/src/lib.rs', lines: [33, 41], code: `    pub fn open(ctx: Context<Open>, vault_id: [u8; 32]) -> Result<()> {
        ctx.accounts.vault.set_inner(Vault {
            vault_id,
            state: VaultState::Active,
            next: [0; 32],
            bump: ctx.bumps.vault,
        });
        Ok(())
    }` },
  once: { file: 'packages/planck-crypto/src/hohlraum.ts', lines: [280, 290], code: `      const decision = decideSigning({ sk, pub, vaultId, params, buffers, journal, ownPayer });
      if (decision.kind === 'refuse') throw new SigningRefused(decision);

      const entry = journalEntry(vaultId, params);
      let stored: JournalEntry;
      try {
        stored = await commit({ ...entry });
      } catch (e) {
        throw new JournalError(\`the journal could not be written (\${e instanceof Error ? e.message : 'unknown error'})\`);
      }
      const back = await read(readJournal);` },
  order: { file: 'programs/hohlraum/src/wots.rs', lines: [18, 36], code: `pub fn withdraw_digest(
    program_id: &[u8; 32],
    vault: &[u8; 32],
    recipient: &[u8; 32],
    mint: &[u8; 32],
    amount: u64,
    next: &[u8; 32],
) -> [u8; 32] {
    hashv(&[
        DOMAIN,
        program_id,
        vault,
        recipient,
        mint,
        &amount.to_le_bytes(),
        next,
    ])
    .to_bytes()
}` },
  write: { file: 'programs/hohlraum/src/lib.rs', lines: [76, 89], code: `        require!(start <= written, HohlraumError::Gap);
        require!(end <= wots::PAYLOAD_LEN, HohlraumError::TooLong);
        let same = end.min(written) - start;
        require!(b.sig[start..start + same] == bytes[..same], HohlraumError::Mismatch);
        if end > written {
            b.sig[written..end].copy_from_slice(&bytes[same..]);
            b.written = end as u16;
            if end == wots::PAYLOAD_LEN {
                // Happens once. Zero means "not complete", so the clock must be past it.
                let now = Clock::get()?.unix_timestamp;
                require!(now > 0, HohlraumError::BadClock);
                b.completed_at = now;
            }
        }` },
  recover: { file: 'programs/hohlraum/src/wots.rs', lines: [63, 74], code: `    for i in 0..LEN {
        let at = N + i * N;
        pre[N] = i as u8;
        pre[N + 2..].copy_from_slice(&payload[at..at + N]);
        for j in d[i]..STEPS {
            pre[N + 1] = j;
            let h = hashv(&[&pre]);
            pre[N + 2..].copy_from_slice(h.as_ref());
        }
        ends.extend_from_slice(&pre[N + 2..]);
    }
    hashv(&[&ends]).to_bytes()` },
  gate: { file: 'programs/hohlraum/src/lib.rs', lines: [240, 246], code: `    let recovered = wots::recover_vault_id(&b.sig, &digest);
    require!(recovered == vault.vault_id, HohlraumError::BadSignature);
    require_keys_eq!(vault.key(), vault_address(&recovered), HohlraumError::BadSignature);

    vault.state = VaultState::Tombstone;
    vault.next = b.next;
    Ok(Order { recipient: b.recipient, next: b.next, amount: b.amount })` },
  pay: { file: 'programs/hohlraum/src/lib.rs', lines: [94, 104], code: `    pub fn withdraw_sol(ctx: Context<WithdrawSol>) -> Result<()> {
        let a = ctx.accounts;
        let order = authorize(&mut a.vault, &a.buffer, Some(Pubkey::default()))?;
        require_keys_eq!(a.recipient.key(), order.recipient, HohlraumError::BadRecipient);
        require_keys_eq!(a.next_vault.key(), vault_address(&order.next), HohlraumError::BadNext);

        let vault = a.vault.to_account_info();
        require!(order.amount <= spendable(&vault)?, HohlraumError::InsufficientFunds);
        move_lamports(&vault, &a.recipient, order.amount)?;
        sweep_sol(&vault, &a.next_vault)
    }` },
  skip: { file: 'programs/hohlraum/src/lib.rs', lines: [153, 158], code: `        let completed_at = a.buffer.load()?.completed_at;
        require!(completed_at > 0, HohlraumError::Incomplete);
        let ready_at = completed_at.checked_add(SKIP_DELAY).ok_or(HohlraumError::TooEarly)?;
        require!(Clock::get()?.unix_timestamp >= ready_at, HohlraumError::TooEarly);

        let order = authorize(&mut a.vault, &a.buffer, None)?;` },
} satisfies Record<string, Quote>;
