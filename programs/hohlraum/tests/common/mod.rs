//! Test harness: a reference WOTS written from the spec (no code shared with the program),
//! instruction builders, and a small world around LiteSVM.
#![allow(dead_code)]

use litesvm::{types::TransactionMetadata, LiteSVM};
use sha2::{Digest, Sha256};
use solana_account::Account;
use solana_clock::Clock;
pub use solana_address::{address, Address};
use solana_compute_budget_interface::ComputeBudgetInstruction;
pub use solana_instruction::{AccountMeta, Instruction};
pub use solana_keypair::Keypair;
use solana_message::Message;
pub use solana_signer::Signer;
use solana_transaction::Transaction;
use std::{path::PathBuf, str::FromStr};

pub const SYSTEM: Address = address!("11111111111111111111111111111111");
pub const ATA_PROGRAM: Address = address!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
pub const SPL: Address = address!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const T22: Address = address!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

pub const SIG: usize = 2176;
pub const CHUNK: usize = 726;
/// Clock at the start of every test.
pub const NOW: i64 = 1_790_000_000;
pub const WEEK: i64 = 7 * 24 * 3600;
/// Offset of the signature in a buffer account.
pub const SIG_AT: usize = 192;

pub mod err {
    pub const NOT_ACTIVE: u32 = 6000;
    pub const NOT_TOMBSTONE: u32 = 6001;
    pub const NEXT_IS_SELF: u32 = 6002;
    pub const BAD_RECIPIENT: u32 = 6003;
    pub const GAP: u32 = 6004;
    pub const TOO_LONG: u32 = 6005;
    pub const INCOMPLETE: u32 = 6006;
    pub const BAD_SIGNATURE: u32 = 6007;
    pub const WRONG_MINT: u32 = 6008;
    pub const BAD_NEXT: u32 = 6009;
    pub const INSUFFICIENT: u32 = 6010;
    pub const BAD_TOKEN_ACCOUNT: u32 = 6011;
    pub const NOTHING: u32 = 6012;
    pub const BELOW_RENT: u32 = 6013;
    pub const IN_USE: u32 = 6014;
    pub const MISMATCH: u32 = 6015;
    pub const TOO_EARLY: u32 = 6016;
    pub const BAD_CLOCK: u32 = 6017;
    // Anchor
    pub const HAS_ONE: u32 = 2001;
    pub const SEEDS: u32 = 2006;
    pub const TOKEN_PROGRAM: u32 = 2022; // ConstraintMintTokenProgram
    pub const ATA: u32 = 2009;
    pub const CLOSED: u32 = 3012; // AccountNotInitialized
    pub const PROGRAM_ID: u32 = 3008;
}

pub fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// The id in declare_id!, so the tests follow `program.ts build --sync`.
pub fn program_id() -> Address {
    let src = include_str!("../../src/lib.rs");
    let at = src.find("declare_id!(\"").unwrap() + 13;
    Address::from_str(&src[at..at + src[at..].find('"').unwrap()]).unwrap()
}

// ------------------------------------------------------------------ reference WOTS

pub type H = [u8; 32];

pub fn sha(parts: &[&[u8]]) -> H {
    let mut h = Sha256::new();
    parts.iter().for_each(|p| h.update(p));
    h.finalize().into()
}
pub fn f(pubseed: &H, i: usize, j: usize, x: &H) -> H {
    sha(&[pubseed, &[i as u8], &[j as u8], x])
}
fn chain(pubseed: &H, i: usize, from: usize, to: usize, mut x: H) -> H {
    for j in from..to {
        x = f(pubseed, i, j, &x);
    }
    x
}
pub fn ref_digits(d: &H) -> Vec<usize> {
    let s: String = hex::encode(d);
    let mut out: Vec<usize> = s.chars().map(|c| c.to_digit(16).unwrap() as usize).collect();
    let c: usize = out.iter().map(|x| 15 - x).sum();
    out.extend([(c >> 8) & 15, (c >> 4) & 15, c & 15]);
    out
}

/// Steps a verifier has to compute. Drives the compute cost.
pub fn verify_steps(d: &H) -> usize {
    ref_digits(d).iter().map(|x| 15 - x).sum()
}

#[derive(Clone)]
pub struct Key {
    pub sk: H,
    pub pubseed: H,
    pub pk: Vec<H>,
    pub id: H,
}
impl Key {
    pub fn new(sk: H, pubseed: H) -> Self {
        let pk: Vec<H> =
            (0..67).map(|i| chain(&pubseed, i, 0, 15, sha(&[&sk, &[i as u8]]))).collect();
        let id = sha(&[&pubseed, &pk.concat()]);
        Key { sk, pubseed, pk, id }
    }
    pub fn seeded(n: u64) -> Self {
        Key::new(sha(&[b"sk", &n.to_le_bytes()]), sha(&[b"pub", &n.to_le_bytes()]))
    }
    pub fn sign(&self, digest: &H) -> Vec<u8> {
        let mut out = self.pubseed.to_vec();
        for (i, d) in ref_digits(digest).into_iter().enumerate() {
            out.extend(chain(&self.pubseed, i, 0, d, sha(&[&self.sk, &[i as u8]])));
        }
        assert_eq!(out.len(), SIG);
        out
    }
    pub fn vault(&self) -> Address {
        vault_pda(&self.id)
    }
}

pub fn ref_recover(sig: &[u8], digest: &H) -> H {
    let p: H = sig[..32].try_into().unwrap();
    let mut all = p.to_vec();
    for (i, d) in ref_digits(digest).into_iter().enumerate() {
        all.extend(chain(&p, i, d, 15, sig[32 + 32 * i..64 + 32 * i].try_into().unwrap()));
    }
    sha(&[&all])
}

#[derive(Clone)]
pub struct Order {
    pub recipient: Address,
    pub mint: Address,
    pub amount: u64,
    pub next: H,
}
pub fn digest(program: &[u8], vault: &[u8], recipient: &[u8], mint: &[u8], amount: u64, next: &[u8]) -> H {
    sha(&[b"planck.fun/hohlraum/withdraw/v1", program, vault, recipient, mint, &amount.to_le_bytes(), next])
}
impl Order {
    pub fn sol(recipient: Address, amount: u64, next: &Key) -> Self {
        Order { recipient, mint: SYSTEM, amount, next: next.id }
    }
    pub fn token(recipient: Address, mint: Address, amount: u64, next: &Key) -> Self {
        Order { recipient, mint, amount, next: next.id }
    }
    pub fn digest(&self, vault: &Address) -> H {
        digest(
            program_id().as_ref(), vault.as_ref(), self.recipient.as_ref(), self.mint.as_ref(),
            self.amount, &self.next,
        )
    }
    pub fn sign(&self, key: &Key) -> Vec<u8> {
        key.sign(&self.digest(&key.vault()))
    }
}

// ------------------------------------------------------------------ addresses, instructions

pub fn vault_pda(id: &H) -> Address {
    Address::find_program_address(&[b"hohlraum", id], &program_id()).0
}
pub fn buffer_pda(vault: &Address, payer: &Address) -> Address {
    Address::find_program_address(&[b"buffer", vault.as_ref(), payer.as_ref()], &program_id()).0
}
pub fn ata(owner: &Address, mint: &Address, tp: &Address) -> Address {
    Address::find_program_address(&[owner.as_ref(), tp.as_ref(), mint.as_ref()], &ATA_PROGRAM).0
}
pub fn w(a: Address) -> AccountMeta { AccountMeta::new(a, false) }
pub fn r(a: Address) -> AccountMeta { AccountMeta::new_readonly(a, false) }
pub fn s(a: Address) -> AccountMeta { AccountMeta::new(a, true) }

pub fn ix(name: &str, accounts: Vec<AccountMeta>, args: &[&[u8]]) -> Instruction {
    let mut data = sha(&[b"global:", name.as_bytes()])[..8].to_vec();
    args.iter().for_each(|a| data.extend_from_slice(a));
    Instruction { program_id: program_id(), accounts, data }
}
pub fn open(payer: Address, id: &H) -> Instruction {
    ix("open", vec![s(payer), w(vault_pda(id)), r(SYSTEM)], &[id])
}
pub fn init_buffer(payer: Address, vault: Address, o: &Order) -> Instruction {
    ix("init_buffer", vec![s(payer), r(vault), w(buffer_pda(&vault, &payer)), r(SYSTEM)],
        &[o.recipient.as_ref(), o.mint.as_ref(), &o.amount.to_le_bytes(), &o.next])
}
pub fn write_chunk(signer: Address, buffer: Address, offset: usize, bytes: &[u8]) -> Instruction {
    ix("write_chunk", vec![AccountMeta::new_readonly(signer, true), w(buffer)],
        &[&(offset as u16).to_le_bytes(), &(bytes.len() as u32).to_le_bytes(), bytes])
}
pub fn withdraw_sol(executor: Address, vault: Address, payer: Address, o: &Order) -> Instruction {
    ix("withdraw_sol", vec![
        s(executor), w(vault), w(buffer_pda(&vault, &payer)), w(payer), w(o.recipient), w(vault_pda(&o.next)),
    ], &[])
}
/// Account positions in withdraw_token.
pub mod wt { pub const RECIPIENT: usize = 4; pub const NEXT: usize = 5; pub const MINT: usize = 6; pub const VAULT_ATA: usize = 7; pub const RECIPIENT_ATA: usize = 8; pub const NEXT_ATA: usize = 9; pub const TP: usize = 10; }
pub fn withdraw_token(executor: Address, vault: Address, payer: Address, o: &Order, tp: Address) -> Instruction {
    let next = vault_pda(&o.next);
    ix("withdraw_token", vec![
        s(executor), w(vault), w(buffer_pda(&vault, &payer)), w(payer), r(o.recipient), w(next), r(o.mint),
        w(ata(&vault, &o.mint, &tp)), w(ata(&o.recipient, &o.mint, &tp)), w(ata(&next, &o.mint, &tp)),
        r(tp), r(ATA_PROGRAM), r(SYSTEM),
    ], &[])
}
pub fn skip(executor: Address, vault: Address, payer: Address, next: &H) -> Instruction {
    ix("skip", vec![s(executor), w(vault), w(buffer_pda(&vault, &payer)), w(payer), w(vault_pda(next))], &[])
}
pub fn forward_sol(executor: Address, vault: Address, next: &H) -> Instruction {
    ix("forward_sol", vec![s(executor), w(vault), w(vault_pda(next))], &[])
}
pub fn forward_token(executor: Address, vault: Address, next: &H, mint: Address, tp: Address) -> Instruction {
    let n = vault_pda(next);
    ix("forward_token", vec![
        s(executor), r(vault), r(n), r(mint), w(ata(&vault, &mint, &tp)), w(ata(&n, &mint, &tp)),
        r(tp), r(ATA_PROGRAM), r(SYSTEM),
    ], &[])
}
pub fn cancel_buffer(signer: Address, vault: Address, buffer: Address) -> Instruction {
    ix("cancel_buffer", vec![s(signer), r(vault), w(buffer)], &[])
}
pub fn sol_transfer(from: Address, to: Address, lamports: u64) -> Instruction {
    let mut data = 2u32.to_le_bytes().to_vec();
    data.extend(lamports.to_le_bytes());
    Instruction { program_id: SYSTEM, accounts: vec![s(from), w(to)], data }
}
fn create_account(from: Address, to: Address, lamports: u64, space: u64, owner: Address) -> Instruction {
    let mut data = 0u32.to_le_bytes().to_vec();
    data.extend(lamports.to_le_bytes());
    data.extend(space.to_le_bytes());
    data.extend(owner.as_ref());
    Instruction { program_id: SYSTEM, accounts: vec![s(from), s(to)], data }
}
pub fn create_ata(payer: Address, owner: Address, mint: Address, tp: Address) -> Instruction {
    Instruction {
        program_id: ATA_PROGRAM,
        accounts: vec![s(payer), w(ata(&owner, &mint, &tp)), r(owner), r(mint), r(SYSTEM), r(tp)],
        data: vec![1],
    }
}

// ------------------------------------------------------------------ world

/// What a Token-2022 mint is created with.
pub enum Ext {
    None,
    /// metadata-pointer + token-metadata, like the coins pump.fun creates.
    PumpLike,
    TransferFee(u16),
    FrozenByDefault,
    Hook(Address),
}

pub struct World {
    pub svm: LiteSVM,
    /// The owner's wallet. Pays for everything unless a test says otherwise.
    pub me: Keypair,
    pub stranger: Keypair,
}

pub fn so_path() -> PathBuf {
    if let Ok(p) = std::env::var("HOHLRAUM_SO") {
        return p.into();
    }
    repo().join("target/deploy/hohlraum.so")
}

impl World {
    pub fn new() -> Self {
        Self::from(LiteSVM::new())
    }
    pub fn mainnet() -> Self {
        Self::from(LiteSVM::new().with_mainnet_features())
    }
    fn from(svm: LiteSVM) -> Self {
        let mut svm = svm.with_transaction_history(0);
        let so = so_path();
        svm.add_program_from_file(program_id(), &so)
            .unwrap_or_else(|e| panic!("load {}: {e:?}. Run `pnpm program:build` first.", so.display()));
        let (me, stranger) = (Keypair::new(), Keypair::new());
        svm.airdrop(&me.pubkey(), 1_000_000_000_000).unwrap();
        svm.airdrop(&stranger.pubkey(), 1_000_000_000_000).unwrap();
        let mut t = World { svm, me, stranger };
        t.set_time(NOW);
        t
    }
    pub fn set_time(&mut self, unix: i64) {
        let mut c: Clock = self.svm.get_sysvar();
        c.unix_timestamp = unix;
        self.svm.set_sysvar(&c);
    }

    fn run(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> Result<TransactionMetadata, (String, Option<u32>)> {
        let mut all = vec![ComputeBudgetInstruction::set_compute_unit_limit(1_400_000)];
        all.extend_from_slice(ixs);
        // A new blockhash each time, so equal transactions are not taken for duplicates.
        self.svm.expire_blockhash();
        let tx = Transaction::new(
            signers,
            Message::new(&all, Some(&signers[0].pubkey())),
            self.svm.latest_blockhash(),
        );
        self.svm.send_transaction(tx).map_err(|e| {
            let text = format!("{:?}", e.err);
            let code = text.find("Custom(").map(|at| {
                text[at + 7..].split(')').next().unwrap().parse().unwrap()
            });
            (format!("{text}\n{}", e.meta.logs.join("\n")), code)
        })
    }
    #[track_caller]
    pub fn ok(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> u64 {
        match self.run(ixs, signers) {
            Ok(m) => m.compute_units_consumed,
            Err((e, _)) => panic!("expected success: {e}"),
        }
    }
    #[track_caller]
    pub fn fails(&mut self, ixs: &[Instruction], signers: &[&Keypair], code: u32) {
        match self.run(ixs, signers) {
            Ok(_) => panic!("expected error {code}, but it passed"),
            Err((e, got)) => assert_eq!(got, Some(code), "wrong error: {e}"),
        }
    }
    /// Fails with any error. Returns the error text with the logs.
    #[track_caller]
    pub fn fails_any(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> String {
        self.run(ixs, signers).expect_err("expected a failure").0
    }

    pub fn me(&self) -> Keypair { self.me.insecure_clone() }
    pub fn stranger(&self) -> Keypair { self.stranger.insecure_clone() }
    pub fn sol(&self, a: &Address) -> u64 { self.svm.get_balance(a).unwrap_or(0) }
    pub fn rent(&self, len: usize) -> u64 { self.svm.minimum_balance_for_rent_exemption(len) }
    pub fn data(&self, a: &Address) -> Vec<u8> { self.svm.get_account(a).map(|x| x.data).unwrap_or_default() }
    pub fn exists(&self, a: &Address) -> bool { self.sol(a) > 0 }
    /// 0 = active, 1 = tombstone
    pub fn vault_state(&self, v: &Address) -> u8 { self.data(v)[40] }
    pub fn tokens(&self, owner: &Address, mint: &Address, tp: &Address) -> u64 {
        let d = self.data(&ata(owner, mint, tp));
        if d.is_empty() { 0 } else { u64::from_le_bytes(d[64..72].try_into().unwrap()) }
    }

    /// Opens the vault and gives it `lamports` on top of its rent.
    pub fn vault(&mut self, key: &Key, lamports: u64) -> Address {
        let me = self.me();
        self.ok(&[open(me.pubkey(), &key.id)], &[&me]);
        if lamports > 0 {
            self.ok(&[sol_transfer(me.pubkey(), key.vault(), lamports)], &[&me]);
        }
        key.vault()
    }
    /// init_buffer + three write_chunk transactions.
    pub fn upload(&mut self, payer: &Keypair, vault: Address, o: &Order, sig: &[u8]) -> Address {
        let b = buffer_pda(&vault, &payer.pubkey());
        self.ok(&[init_buffer(payer.pubkey(), vault, o)], &[payer]);
        for (n, c) in sig.chunks(CHUNK).enumerate() {
            self.ok(&[write_chunk(payer.pubkey(), b, n * CHUNK, c)], &[payer]);
        }
        b
    }
    /// Overwrites raw account data, to reach states without sending transactions.
    pub fn poke(&mut self, a: &Address, f: impl FnOnce(&mut Account)) {
        let mut acc = self.svm.get_account(a).unwrap();
        f(&mut acc);
        self.svm.set_account(*a, acc).unwrap();
    }

    pub fn mint(&mut self, tp: Address, ext: Ext) -> Address {
        let (me, mint) = (self.me(), Keypair::new());
        let m = mint.pubkey();
        let init = |data: Vec<u8>| Instruction { program_id: tp, accounts: vec![w(m)], data };
        let a = me.pubkey();
        let (space, mut pre, post): (u64, Vec<Instruction>, Vec<Instruction>) = match ext {
            Ext::None => (82, vec![], vec![]),
            Ext::PumpLike => {
                let mut d = vec![39, 0];
                d.extend(a.as_ref());
                d.extend(m.as_ref());
                let mut meta = sha(&[b"spl_token_metadata_interface:initialize_account"])[..8].to_vec();
                for t in ["Planck", "H", "https://example.com/metadata.json"] {
                    meta.extend((t.len() as u32).to_le_bytes());
                    meta.extend(t.as_bytes());
                }
                let set = Instruction {
                    program_id: tp,
                    accounts: vec![w(m), r(a), r(m), AccountMeta::new_readonly(a, true)],
                    data: meta,
                };
                (166 + 4 + 64, vec![init(d)], vec![set])
            }
            Ext::TransferFee(bps) => {
                let mut d = vec![26, 0, 1];
                d.extend(a.as_ref());
                d.push(1);
                d.extend(a.as_ref());
                d.extend(bps.to_le_bytes());
                d.extend(u64::MAX.to_le_bytes());
                (166 + 4 + 108, vec![init(d)], vec![])
            }
            Ext::FrozenByDefault => (166 + 4 + 1, vec![init(vec![28, 0, 2])], vec![]),
            Ext::Hook(program) => {
                let mut d = vec![36, 0];
                d.extend(a.as_ref());
                d.extend(program.as_ref());
                (166 + 4 + 64, vec![init(d)], vec![])
            }
        };
        let mut d = vec![20, 6];
        d.extend(a.as_ref());
        d.push(1);
        d.extend(a.as_ref());
        let mut all = vec![create_account(a, m, 50_000_000, space, tp)];
        all.append(&mut pre);
        all.push(init(d));
        all.extend(post);
        self.ok(&all, &[&me, &mint]);
        m
    }
    pub fn mint_to(&mut self, mint: Address, tp: Address, owner: Address, amount: u64) {
        let me = self.me();
        let to = ata(&owner, &mint, &tp);
        let mut d = vec![7];
        d.extend(amount.to_le_bytes());
        let mt = Instruction {
            program_id: tp,
            accounts: vec![w(mint), w(to), AccountMeta::new_readonly(me.pubkey(), true)],
            data: d,
        };
        self.ok(&[create_ata(me.pubkey(), owner, mint, tp), mt], &[&me]);
    }
    pub fn thaw(&mut self, mint: Address, tp: Address, owner: Address) {
        self.freeze_ix(11, mint, tp, owner)
    }
    pub fn freeze(&mut self, mint: Address, tp: Address, owner: Address) {
        self.freeze_ix(10, mint, tp, owner)
    }
    fn freeze_ix(&mut self, tag: u8, mint: Address, tp: Address, owner: Address) {
        let me = self.me();
        let i = Instruction {
            program_id: tp,
            accounts: vec![w(ata(&owner, &mint, &tp)), r(mint), AccountMeta::new_readonly(me.pubkey(), true)],
            data: vec![tag],
        };
        self.ok(&[i], &[&me]);
    }
}
