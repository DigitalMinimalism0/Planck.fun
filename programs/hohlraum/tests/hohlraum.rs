//! Behaviour of the compiled program, in LiteSVM.

mod common;
use common::*;

const SOL: u64 = 1_000_000_000;
const VAULT_LEN: usize = 74;
const BUFFER_LEN: usize = 2368;

/// Vault 1 with `lamports`, and the key of vault 2.
fn setup(lamports: u64) -> (World, Key, Key, Address) {
    let mut t = World::new();
    let (k1, k2) = (Key::seeded(1), Key::seeded(2));
    let v = t.vault(&k1, lamports);
    (t, k1, k2, v)
}

/// Vault 1 with SOL and `balance` of a new mint.
fn setup_token(tp: Address, ext: Ext, lamports: u64, balance: u64) -> (World, Key, Key, Address, Address) {
    let (mut t, k1, k2, v) = setup(lamports);
    let mint = t.mint(tp, ext);
    if balance > 0 {
        t.mint_to(mint, tp, v, balance);
    }
    (t, k1, k2, v, mint)
}

// ------------------------------------------------------------------ open

#[test]
fn open_stores_the_vault() {
    let (t, k1, _, v) = setup(0);
    let d = t.data(&v);
    assert_eq!(d.len(), VAULT_LEN);
    assert_eq!(&d[8..40], &k1.id);
    assert_eq!(d[40], 0);
    assert_eq!(&d[41..73], &[0; 32]);
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN));
}

#[test]
fn open_works_on_a_funded_address() {
    for (n, extra) in [(1, -1i64), (2, 0), (3, 1), (4, 5 * SOL as i64), (5, -100_000)] {
        let mut t = World::new();
        let me = t.me();
        let k = Key::seeded(n);
        let rent = t.rent(VAULT_LEN);
        let pre = (rent as i64 + extra) as u64;
        t.ok(&[sol_transfer(me.pubkey(), k.vault(), pre)], &[&me]);
        t.ok(&[open(me.pubkey(), &k.id)], &[&me]);
        assert_eq!(t.sol(&k.vault()), pre.max(rent), "extra {extra}");
        assert_eq!(&t.data(&k.vault())[8..40], &k.id);
    }
}

#[test]
fn open_twice_fails_and_wrong_pda_fails() {
    let (mut t, k1, k2, v) = setup(0);
    let me = t.me();
    t.fails_any(&[open(me.pubkey(), &k1.id)], &[&me]);
    let mut i = open(me.pubkey(), &k2.id);
    i.accounts[1] = w(v);
    t.fails_any(&[i], &[&me]);
    // A stranger may pay for opening someone's vault.
    let st = t.stranger();
    t.ok(&[open(st.pubkey(), &k2.id)], &[&st]);
}

// ------------------------------------------------------------------ SOL

#[test]
fn withdraw_sol_with_rest() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), 3 * SOL, &k2);
    let b = t.upload(&me, v, &o, &o.sign(&k1));
    let before = t.sol(&me.pubkey());
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&o.recipient), 3 * SOL);
    assert_eq!(t.sol(&k2.vault()), 7 * SOL);
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN));
    assert_eq!(t.vault_state(&v), 1);
    assert_eq!(&t.data(&v)[41..73], &k2.id);
    assert!(!t.exists(&b));
    assert_eq!(t.sol(&me.pubkey()), before + t.rent(BUFFER_LEN) - 5000);
}

#[test]
fn withdraw_sol_without_rest() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), 10 * SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&o.recipient), 10 * SOL);
    assert!(!t.exists(&k2.vault()));
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN));
}

#[test]
fn withdraw_zero_rolls_the_vault_over_and_the_next_vault_works() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), 0, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert!(!t.exists(&o.recipient));
    assert_eq!(t.sol(&k2.vault()), 10 * SOL);
    // The next vault is opened on top of the SOL it already holds, and can be spent.
    t.ok(&[open(me.pubkey(), &k2.id)], &[&me]);
    let o2 = Order::sol(me.pubkey(), 10 * SOL - t.rent(VAULT_LEN), &Key::seeded(3));
    t.upload(&me, k2.vault(), &o2, &o2.sign(&k2));
    t.ok(&[withdraw_sol(me.pubkey(), k2.vault(), me.pubkey(), &o2)], &[&me]);
    assert_eq!(t.sol(&k2.vault()), t.rent(VAULT_LEN));
}

#[test]
fn withdraw_more_than_spendable_fails_then_works_after_a_deposit() {
    let (mut t, k1, k2, v) = setup(SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL + 1, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let i = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    t.fails(&[i.clone()], &[&me], err::INSUFFICIENT);
    assert_eq!(t.vault_state(&v), 0);
    t.ok(&[sol_transfer(me.pubkey(), v, 1)], &[&me]);
    t.ok(&[i], &[&me]);
}

#[test]
fn recipient_may_be_the_next_vault_or_the_payer_or_the_executor() {
    let (mut t, k1, k2, v) = setup(5 * SOL);
    let me = t.me();
    let o = Order::sol(k2.vault(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL);

    let (mut t, k1, k2, v) = setup(5 * SOL);
    let me = t.me();
    let o = Order::sol(me.pubkey(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let before = t.sol(&me.pubkey());
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&me.pubkey()), before + SOL + t.rent(BUFFER_LEN) - 5000);
    assert_eq!(t.sol(&k2.vault()), 4 * SOL);
}

#[test]
fn foreign_executor_gets_nothing() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), 3 * SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let (mine, theirs) = (t.sol(&me.pubkey()), t.sol(&st.pubkey()));
    // The executor cannot name itself as the one who gets the rent.
    let mut steal = withdraw_sol(st.pubkey(), v, me.pubkey(), &o);
    steal.accounts[3] = w(st.pubkey());
    t.fails(&[steal], &[&st], err::HAS_ONE);
    let theirs = theirs.min(t.sol(&st.pubkey()));
    t.ok(&[withdraw_sol(st.pubkey(), v, me.pubkey(), &o)], &[&st]);
    assert_eq!(t.sol(&me.pubkey()), mine + t.rent(BUFFER_LEN));
    assert_eq!(t.sol(&st.pubkey()), theirs - 5000);
    assert_eq!(t.sol(&o.recipient), 3 * SOL);
}

#[test]
fn stranger_buffer_does_not_stop_the_owner() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    // Garbage from a stranger, complete and waiting.
    let theirs = Order::sol(st.pubkey(), 10 * SOL, &Key::seeded(66));
    let sb = t.upload(&st, v, &theirs, &[7; SIG]);
    t.fails(&[withdraw_sol(st.pubkey(), v, st.pubkey(), &theirs)], &[&st], err::BAD_SIGNATURE);
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&o.recipient), SOL);
    // The stranger gets the rent back once the vault is a tombstone.
    t.ok(&[cancel_buffer(st.pubkey(), v, sb)], &[&st]);
    assert!(!t.exists(&sb));
}

#[test]
fn a_copied_signature_in_a_strangers_buffer_pays_the_same_people() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), 4 * SOL, &k2);
    let sig = o.sign(&k1);
    let b = t.upload(&me, v, &o, &sig);
    t.upload(&st, v, &o, &sig);
    t.ok(&[withdraw_sol(st.pubkey(), v, st.pubkey(), &o)], &[&st]);
    assert_eq!(t.sol(&o.recipient), 4 * SOL);
    assert_eq!(t.sol(&k2.vault()), 6 * SOL);
    // The owner's own buffer is now useless, and closes.
    t.fails(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me], err::NOT_ACTIVE);
    t.ok(&[cancel_buffer(me.pubkey(), v, b)], &[&me]);
}

// ------------------------------------------------------------------ signature and parameters

#[test]
fn wrong_signatures_fail() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let other_key = k2.sign(&o.digest(&v));
    let other_vault = k1.sign(&o.digest(&k2.vault()));
    t.upload(&me, v, &o, &other_key);
    t.fails(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me], err::BAD_SIGNATURE);
    for bad in [other_vault, vec![0; SIG], vec![0xff; SIG]] {
        let p = Keypair::new();
        t.svm.airdrop(&p.pubkey(), SOL).unwrap();
        t.upload(&p, v, &o, &bad);
        t.fails(&[withdraw_sol(p.pubkey(), v, p.pubkey(), &o)], &[&p], err::BAD_SIGNATURE);
    }
    assert_eq!(t.vault_state(&v), 0);
    assert_eq!(t.sol(&v), 10 * SOL + t.rent(VAULT_LEN));
    // A bad upload spoils only that wallet's buffer. The right signature still works from another.
    let st = t.stranger();
    t.upload(&st, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, st.pubkey(), &o)], &[&me]);
}

/// The buffer is the public record that the vault has signed, so nothing in it may be erased.
#[test]
fn written_bytes_can_never_be_changed() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let sig = o.sign(&k1);
    let p = me.pubkey();
    let b = t.upload(&me, v, &o, &sig);
    let full = t.data(&b);
    for (offset, len) in [(0, 1), (0, 32), (31, 2), (700, 900), (2175, 1)] {
        // Zeros, and the real bytes with only the last one changed.
        let mut last = sig[offset..offset + len].to_vec();
        last[len - 1] ^= 1;
        t.fails(&[write_chunk(p, b, offset, &vec![0; len])], &[&me], err::MISMATCH);
        t.fails(&[write_chunk(p, b, offset, &last)], &[&me], err::MISMATCH);
        t.ok(&[write_chunk(p, b, offset, &sig[offset..offset + len])], &[&me]);
    }
    t.ok(&[write_chunk(p, b, 10, &[])], &[&me]);
    t.fails(&[cancel_buffer(p, v, b)], &[&me], err::IN_USE);
    t.fails_any(&[init_buffer(p, v, &Order::sol(p, 10 * SOL, &k2))], &[&me]);
    assert_eq!(t.data(&b), full);

    // A chunk that overlaps and extends: the overlap must match, the rest is appended.
    let st = t.stranger();
    let (p, sb) = (st.pubkey(), buffer_pda(&v, &st.pubkey()));
    t.ok(&[init_buffer(p, v, &o)], &[&st]);
    t.ok(&[write_chunk(p, sb, 0, &sig[..700])], &[&st]);
    let mut bad = sig[600..1400].to_vec();
    bad[0] ^= 1;
    t.fails(&[write_chunk(p, sb, 600, &bad)], &[&st], err::MISMATCH);
    t.ok(&[write_chunk(p, sb, 600, &sig[600..1400])], &[&st]);
    t.ok(&[write_chunk(p, sb, 1300, &sig[1300..])], &[&st]);
    assert_eq!(&t.data(&sb)[SIG_AT..], &sig[..]);
    t.ok(&[withdraw_sol(me.pubkey(), v, p, &o)], &[&me]);
}

/// All 2176 positions, through the real program.
#[test]
fn every_flipped_byte_is_rejected_on_chain() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let b = t.upload(&me, v, &o, &o.sign(&k1));
    let i = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    for at in 0..SIG {
        let mask = 1u8 << (at % 8);
        t.poke(&b, |a| a.data[SIG_AT + at] ^= mask);
        t.fails(&[i.clone()], &[&me], err::BAD_SIGNATURE);
        t.poke(&b, |a| a.data[SIG_AT + at] ^= mask);
    }
    t.ok(&[i], &[&me]);
}

#[test]
fn changed_parameters_fail() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let st = t.stranger();
    let signed = Order::sol(Address::new_unique(), SOL, &k2);
    let sig = signed.sign(&k1);
    let mint = t.mint(SPL, Ext::None);
    t.mint_to(mint, SPL, v, 100);
    let changed = [
        Order { recipient: st.pubkey(), ..signed.clone() },
        Order { amount: SOL + 1, ..signed.clone() },
        Order { amount: 0, ..signed.clone() },
        Order { next: Key::seeded(66).id, ..signed.clone() },
    ];
    for o in changed {
        // A fresh payer each time, since a buffer with bytes in it cannot be cancelled.
        let p = Keypair::new();
        t.svm.airdrop(&p.pubkey(), SOL).unwrap();
        t.upload(&p, v, &o, &sig);
        t.fails(&[withdraw_sol(p.pubkey(), v, p.pubkey(), &o)], &[&p], err::BAD_SIGNATURE);
    }
    // A SOL signature cannot move a token.
    let o = Order { mint, amount: 100, ..signed.clone() };
    t.upload(&st, v, &o, &sig);
    t.fails(&[withdraw_token(st.pubkey(), v, st.pubkey(), &o, SPL)], &[&st], err::BAD_SIGNATURE);
    // Nor can a token buffer be used with withdraw_sol.
    t.fails(&[withdraw_sol(st.pubkey(), v, st.pubkey(), &o)], &[&st], err::WRONG_MINT);
}

#[test]
fn passed_accounts_must_match_the_signed_ones() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let base = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    let with = |n: usize, a: Address| {
        let mut i = base.clone();
        i.accounts[n] = w(a);
        i
    };
    t.fails(&[with(4, me.pubkey())], &[&me], err::BAD_RECIPIENT);
    t.fails(&[with(5, me.pubkey())], &[&me], err::BAD_NEXT);
    t.fails(&[with(5, vault_pda(&Key::seeded(66).id))], &[&me], err::BAD_NEXT);
    t.fails(&[with(5, v)], &[&me], err::BAD_NEXT);
    // PDA of the right id under another program.
    let alien = Address::find_program_address(&[b"hohlraum", &k2.id], &SPL).0;
    t.fails(&[with(5, alien)], &[&me], err::BAD_NEXT);
    // Another vault with this buffer.
    let v2 = t.vault(&k2, SOL);
    t.fails(&[with(1, v2)], &[&me], err::HAS_ONE);
    t.ok(&[base], &[&me]);
}

#[test]
fn a_vault_account_of_another_owner_is_rejected() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let fake = Address::new_unique();
    let mut acc = t.svm.get_account(&v).unwrap();
    acc.owner = SPL;
    t.svm.set_account(fake, acc.clone()).unwrap();
    let mut i = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    i.accounts[1] = w(fake);
    t.fails(&[i.clone()], &[&me], 3007);
    // Even with the program as owner, the address must be the PDA of the stored id.
    acc.owner = program_id();
    t.svm.set_account(fake, acc).unwrap();
    t.fails(&[i], &[&me], err::SEEDS);
}

#[test]
fn replay_and_tombstone_fail() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let sig = o.sign(&k1);
    t.upload(&me, v, &o, &sig);
    let i = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    t.ok(&[i.clone()], &[&me]);
    t.fails_any(&[i], &[&me]);
    // No new buffer on a tombstone, not even by a stranger.
    let st = t.stranger();
    t.fails(&[init_buffer(me.pubkey(), v, &o)], &[&me], err::NOT_ACTIVE);
    t.fails(&[init_buffer(st.pubkey(), v, &o)], &[&st], err::NOT_ACTIVE);
    // A late deposit can only be forwarded, not withdrawn, and the vault cannot be reopened.
    t.ok(&[sol_transfer(me.pubkey(), v, 2 * SOL)], &[&me]);
    t.fails_any(&[open(me.pubkey(), &k1.id)], &[&me]);
    t.ok(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st]);
    assert_eq!(t.sol(&k2.vault()), 9 * SOL + 2 * SOL);
}

#[test]
fn a_complete_buffer_on_a_tombstone_cannot_withdraw() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let (a, b) = (Order::sol(me.pubkey(), SOL, &k2), Order::sol(me.pubkey(), 2 * SOL, &k2));
    // Both really signed, as if the one-time key had been used twice.
    t.upload(&me, v, &a, &a.sign(&k1));
    t.upload(&st, v, &b, &b.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &a)], &[&me]);
    t.ok(&[sol_transfer(me.pubkey(), v, 5 * SOL)], &[&me]);
    t.fails(&[withdraw_sol(st.pubkey(), v, st.pubkey(), &b)], &[&st], err::NOT_ACTIVE);
}

#[test]
fn withdraw_and_replay_in_one_transaction_fails() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let i = withdraw_sol(me.pubkey(), v, me.pubkey(), &o);
    // Refilling the closed buffer's rent between the two does not revive it either.
    let refill = sol_transfer(me.pubkey(), buffer_pda(&v, &me.pubkey()), SOL);
    t.fails_any(&[i.clone(), refill, i.clone()], &[&me]);
    t.ok(&[i], &[&me]);
}

// ------------------------------------------------------------------ small remainders, forward

#[test]
fn small_remainder_stays_and_can_be_forwarded_later() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let min0 = t.rent(0);
    let o = Order::sol(Address::new_unique(), 10 * SOL - (min0 - 1), &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert!(!t.exists(&k2.vault()));
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN) + min0 - 1);
    let st = t.stranger();
    t.fails(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st], err::BELOW_RENT);
    t.ok(&[sol_transfer(me.pubkey(), v, 1)], &[&me]);
    t.ok(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st]);
    assert_eq!(t.sol(&k2.vault()), min0);
    t.fails(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st], err::NOTHING);
}

#[test]
fn remainder_of_exactly_the_minimum_moves_and_small_one_moves_to_an_open_vault() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    let min0 = t.rent(0);
    let o = Order::sol(Address::new_unique(), 10 * SOL - min0, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&k2.vault()), min0);

    let (mut t, k1, k2, v) = setup(10 * SOL);
    let me = t.me();
    t.vault(&k2, 0);
    let o = Order::sol(Address::new_unique(), 10 * SOL - 1, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&k2.vault()), t.rent(VAULT_LEN) + 1);
}

#[test]
fn forward_on_an_active_vault_fails() {
    let (mut t, _, k2, v, mint) = setup_token(SPL, Ext::None, 5 * SOL, 100);
    let st = t.stranger();
    let zero = [0; 32];
    t.fails(&[forward_sol(st.pubkey(), v, &zero)], &[&st], err::NOT_TOMBSTONE);
    t.fails_any(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st]);
    t.fails(&[forward_token(st.pubkey(), v, &zero, mint, SPL)], &[&st], err::NOT_TOMBSTONE);
    t.fails_any(&[forward_token(st.pubkey(), v, &k2.id, mint, SPL)], &[&st]);
}

#[test]
fn forward_goes_to_the_next_vault_only() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, 5 * SOL, 0);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    t.ok(&[sol_transfer(me.pubkey(), v, SOL)], &[&me]);
    t.mint_to(mint, SPL, v, 777);
    let evil = Key::seeded(66);
    t.fails(&[forward_sol(st.pubkey(), v, &evil.id)], &[&st], err::SEEDS);
    t.fails(&[forward_token(st.pubkey(), v, &evil.id, mint, SPL)], &[&st], err::SEEDS);
    let mut i = forward_token(st.pubkey(), v, &k2.id, mint, SPL);
    i.accounts[5] = w(ata(&st.pubkey(), &mint, &SPL));
    t.fails(&[i], &[&st], err::BAD_TOKEN_ACCOUNT);
    let payer_before = t.sol(&st.pubkey());
    t.ok(&[forward_token(st.pubkey(), v, &k2.id, mint, SPL)], &[&st]);
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 777);
    assert_eq!(t.tokens(&v, &mint, &SPL), 0);
    assert_eq!(t.sol(&st.pubkey()), payer_before - 5000 - t.rent(165), "the caller pays for the account");
    t.fails(&[forward_token(st.pubkey(), v, &k2.id, mint, SPL)], &[&st], err::NOTHING);
    t.ok(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st]);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL);
}

// ------------------------------------------------------------------ tokens

fn token_roundtrip(tp: Address, ext: Ext, amount: u64) -> (World, Key, Key, Address, Address, Order) {
    let (mut t, k1, k2, v, mint) = setup_token(tp, ext, 5 * SOL, 1_000_000);
    let me = t.me();
    let o = Order::token(Address::new_unique(), mint, amount, &k2);
    let b = t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, tp)], &[&me]);
    assert_eq!(t.vault_state(&v), 1);
    assert_eq!(&t.data(&v)[41..73], &k2.id);
    assert!(!t.exists(&b));
    assert_eq!(t.tokens(&v, &mint, &tp), 0);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL, "the SOL moves too");
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN));
    (t, k1, k2, v, mint, o)
}

#[test]
fn withdraw_spl() {
    let (t, _, k2, _, mint, o) = token_roundtrip(SPL, Ext::None, 400_000);
    assert_eq!(t.tokens(&o.recipient, &mint, &SPL), 400_000);
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 600_000);
    let (t, _, k2, _, mint, o) = token_roundtrip(SPL, Ext::None, 1_000_000);
    assert_eq!(t.tokens(&o.recipient, &mint, &SPL), 1_000_000);
    assert!(!t.exists(&ata(&k2.vault(), &mint, &SPL)), "no account for a rest of zero");
}

#[test]
fn withdraw_token_2022() {
    let (t, _, k2, _, mint, o) = token_roundtrip(T22, Ext::None, 400_000);
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 400_000);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 600_000);
    let (t, _, k2, _, mint, _) = token_roundtrip(T22, Ext::None, 1_000_000);
    assert!(!t.exists(&ata(&k2.vault(), &mint, &T22)));
}

#[test]
fn withdraw_pump_like_mint() {
    let (t, _, k2, _, mint, o) = token_roundtrip(T22, Ext::PumpLike, 400_000);
    assert!(t.data(&mint).len() > 234, "the mint carries its metadata");
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 400_000);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 600_000);
    token_roundtrip(T22, Ext::PumpLike, 1_000_000);
}

#[test]
fn withdraw_mint_with_transfer_fee() {
    let (t, _, k2, _, mint, o) = token_roundtrip(T22, Ext::TransferFee(100), 400_000);
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 396_000);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 594_000);
}

#[test]
fn withdraw_token_amount_zero_rolls_over() {
    let (t, _, k2, _, mint, o) = token_roundtrip(SPL, Ext::None, 0);
    assert!(!t.exists(&ata(&o.recipient, &mint, &SPL)));
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 1_000_000);
}

#[test]
fn existing_recipient_and_next_accounts_are_used() {
    let (mut t, k1, k2, v, mint) = setup_token(T22, Ext::None, SOL, 1000);
    let me = t.me();
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.mint_to(mint, T22, o.recipient, 5);
    t.mint_to(mint, T22, k2.vault(), 7);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, T22)], &[&me]);
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 405);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 607);
}

#[test]
fn token_recipient_may_be_the_next_vault() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let me = t.me();
    let o = Order::token(k2.vault(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me]);
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 1000);
}

#[test]
fn token_executor_pays_for_accounts_and_payer_gets_the_rent() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let (mine, theirs) = (t.sol(&me.pubkey()), t.sol(&st.pubkey()));
    t.ok(&[withdraw_token(st.pubkey(), v, me.pubkey(), &o, SPL)], &[&st]);
    assert_eq!(t.sol(&me.pubkey()), mine + t.rent(BUFFER_LEN));
    assert_eq!(t.sol(&st.pubkey()), theirs - 5000 - 2 * t.rent(165));
}

#[test]
fn second_token_is_forwarded() {
    let (mut t, k1, k2, v, a) = setup_token(SPL, Ext::None, SOL, 1000);
    let b = t.mint(T22, Ext::PumpLike);
    t.mint_to(b, T22, v, 555);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::token(Address::new_unique(), a, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me]);
    assert_eq!(t.tokens(&v, &b, &T22), 555);
    t.ok(&[forward_token(st.pubkey(), v, &k2.id, b, T22)], &[&st]);
    assert_eq!(t.tokens(&k2.vault(), &b, &T22), 555);
}

#[test]
fn token_accounts_cannot_be_spoofed() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let other = t.mint(SPL, Ext::None);
    let (me, st) = (t.me(), t.stranger());
    t.mint_to(other, SPL, v, 1000);
    t.mint_to(mint, SPL, st.pubkey(), 1);
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let base = withdraw_token(st.pubkey(), v, me.pubkey(), &o, SPL);
    let with = |changes: &[(usize, Address)]| {
        let mut i = base.clone();
        for (n, a) in changes {
            i.accounts[*n].pubkey = *a;
        }
        i
    };
    let mine = ata(&st.pubkey(), &mint, &SPL);
    t.fails(&[with(&[(wt::RECIPIENT_ATA, mine)])], &[&st], err::BAD_TOKEN_ACCOUNT);
    t.fails(&[with(&[(wt::NEXT_ATA, mine)])], &[&st], err::BAD_TOKEN_ACCOUNT);
    t.fails(&[with(&[(wt::RECIPIENT_ATA, ata(&k2.vault(), &mint, &SPL))])], &[&st], err::BAD_TOKEN_ACCOUNT);
    t.fails(&[with(&[(wt::RECIPIENT, st.pubkey()), (wt::RECIPIENT_ATA, mine)])], &[&st], err::BAD_RECIPIENT);
    let evil = vault_pda(&Key::seeded(66).id);
    t.fails(&[with(&[(wt::NEXT, evil), (wt::NEXT_ATA, ata(&evil, &mint, &SPL))])], &[&st], err::BAD_NEXT);
    // The vault's tokens must come from its own associated account.
    t.fails_any(&[with(&[(wt::VAULT_ATA, mine)])], &[&st]);
    t.fails_any(&[with(&[(wt::VAULT_ATA, ata(&v, &other, &SPL))])], &[&st]);
    // Another mint, with all its accounts in place.
    t.fails(
        &[with(&[
            (wt::MINT, other),
            (wt::VAULT_ATA, ata(&v, &other, &SPL)),
            (wt::RECIPIENT_ATA, ata(&o.recipient, &other, &SPL)),
            (wt::NEXT_ATA, ata(&k2.vault(), &other, &SPL)),
        ])],
        &[&st],
        err::WRONG_MINT,
    );
    // The wrong token program, or something that is not one.
    t.fails_any(&[with(&[(wt::TP, T22)])], &[&st]);
    t.fails_any(&[with(&[(wt::TP, SYSTEM)])], &[&st]);
    t.fails_any(&[withdraw_token(st.pubkey(), v, me.pubkey(), &o, T22)], &[&st]);
    assert_eq!(t.vault_state(&v), 0);
    t.ok(&[base], &[&st]);
}

#[test]
fn recipient_account_with_a_changed_owner_is_refused() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.mint_to(mint, SPL, o.recipient, 1);
    // The account keeps its address but now belongs to someone else.
    t.poke(&ata(&o.recipient, &mint, &SPL), |a| a.data[32..64].copy_from_slice(st.pubkey().as_ref()));
    t.upload(&me, v, &o, &o.sign(&k1));
    t.fails_any(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me]);
    assert_eq!(t.vault_state(&v), 0);
}

#[test]
fn withdraw_more_tokens_than_held_fails() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let me = t.me();
    let o = Order::token(Address::new_unique(), mint, 1001, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.fails(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me], err::INSUFFICIENT);
    assert_eq!(t.vault_state(&v), 0);
}

#[test]
fn small_sol_remainder_stays_in_a_token_withdrawal() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, 1234, 1000);
    let me = t.me();
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me]);
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN) + 1234);
    assert!(!t.exists(&k2.vault()));
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 600);
}

#[test]
fn rest_waits_when_the_mint_freezes_new_accounts() {
    let (mut t, k1, k2, v, mint) = setup_token(T22, Ext::FrozenByDefault, SOL, 0);
    let (me, st) = (t.me(), t.stranger());
    t.ok(&[create_ata(me.pubkey(), v, mint, T22)], &[&me]);
    t.thaw(mint, T22, v);
    t.mint_to(mint, T22, v, 1000);
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.ok(&[create_ata(me.pubkey(), o.recipient, mint, T22)], &[&me]);
    t.thaw(mint, T22, o.recipient);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, T22)], &[&me]);
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 400);
    assert_eq!(t.tokens(&v, &mint, &T22), 600);
    t.fails_any(&[forward_token(st.pubkey(), v, &k2.id, mint, T22)], &[&st]);
    t.thaw(mint, T22, k2.vault());
    t.ok(&[forward_token(st.pubkey(), v, &k2.id, mint, T22)], &[&st]);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 600);
}

#[test]
fn a_frozen_vault_account_blocks_only_until_it_is_thawed() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, SOL, 1000);
    let me = t.me();
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.freeze(mint, SPL, v);
    let i = withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL);
    t.fails_any(&[i.clone()], &[&me]);
    assert_eq!(t.vault_state(&v), 0);
    t.thaw(mint, SPL, v);
    t.ok(&[i], &[&me]);
}

/// A mint with the test hook. `hostile` hooks refuse every transfer. Returns the mint and the extra
/// accounts that a transfer needs. Needs the hook program, which `pnpm program:test` builds.
fn hook_mint(t: &mut World, hostile: bool) -> (Address, Vec<AccountMeta>) {
    let so = std::env::var("NOOP_HOOK_SO").expect("NOOP_HOOK_SO: run through `pnpm program:test`");
    let hook = Address::new_unique();
    t.svm.add_program_from_file(hook, so).unwrap();
    let mint = t.mint(T22, Ext::Hook(hook));
    // The list of extra accounts, as the hook interface lays it out: empty, or the system program.
    let metas = Address::find_program_address(&[b"extra-account-metas", mint.as_ref()], &hook).0;
    let mut list = (hostile as u32).to_le_bytes().to_vec();
    if hostile {
        list.push(0);
        list.extend(SYSTEM.as_ref());
        list.extend([0, 0]);
    }
    let mut data = sha(&[b"spl-transfer-hook-interface:execute"])[..8].to_vec();
    data.extend((list.len() as u32).to_le_bytes());
    data.extend(list);
    let me = t.me();
    t.ok(&[sol_transfer(me.pubkey(), metas, SOL)], &[&me]);
    t.poke(&metas, |a| {
        a.owner = hook;
        a.data = data;
    });
    let mut extra = vec![r(hook), r(metas)];
    if hostile {
        extra.push(r(SYSTEM));
    }
    (mint, extra)
}

#[test]
fn transfer_hook_mint() {
    let (mut t, k1, k2, v) = setup(SOL);
    let me = t.me();
    let (mint, extra) = hook_mint(&mut t, false);
    t.mint_to(mint, T22, v, 1000);
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    let mut i = withdraw_token(me.pubkey(), v, me.pubkey(), &o, T22);
    t.fails_any(&[i.clone()], &[&me]); // the hook's accounts are missing
    i.accounts.extend(extra.clone());
    t.ok(&[i], &[&me]);
    assert_eq!(t.tokens(&o.recipient, &mint, &T22), 400);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 600);
    // Late deposit, forwarded with the same extra accounts.
    t.mint_to(mint, T22, v, 50);
    let mut i = forward_token(me.pubkey(), v, &k2.id, mint, T22);
    i.accounts.extend(extra.clone());
    t.ok(&[i], &[&me]);
    assert_eq!(t.tokens(&k2.vault(), &mint, &T22), 650);
}

// ------------------------------------------------------------------ skip

/// Uploads `o` at NOW and returns the skip instruction, called by a stranger.
fn ready_to_skip(t: &mut World, key: &Key, o: &Order) -> Instruction {
    let (me, st) = (t.me(), t.stranger());
    t.upload(&me, key.vault(), o, &o.sign(key));
    skip(st.pubkey(), key.vault(), me.pubkey(), &o.next)
}

#[test]
fn skip_of_a_sol_order_waits_seven_days() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), 4 * SOL, &k2);
    let i = ready_to_skip(&mut t, &k1, &o);
    let b = buffer_pda(&v, &me.pubkey());
    assert_eq!(&t.data(&b)[176..184], &NOW.to_le_bytes());
    for at in [NOW, NOW + 1, NOW + WEEK - 1, NOW - WEEK, 0, -1, i64::MIN] {
        t.set_time(at);
        t.fails(&[i.clone()], &[&st], err::TOO_EARLY);
    }
    // Writing the same bytes again must not move the date.
    t.set_time(NOW + WEEK - 1);
    let sig = o.sign(&k1);
    t.ok(&[write_chunk(me.pubkey(), b, 2000, &sig[2000..])], &[&me]);
    assert_eq!(&t.data(&b)[176..184], &NOW.to_le_bytes());

    t.set_time(NOW + WEEK);
    let mine = t.sol(&me.pubkey());
    t.ok(&[i.clone()], &[&st]);
    assert!(!t.exists(&o.recipient), "nobody is paid");
    assert_eq!(t.sol(&k2.vault()), 10 * SOL);
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN));
    assert_eq!(t.vault_state(&v), 1);
    assert_eq!(&t.data(&v)[41..73], &k2.id);
    assert!(!t.exists(&b));
    assert_eq!(t.sol(&me.pubkey()), mine + t.rent(BUFFER_LEN));
    // Over for good.
    t.fails_any(&[i], &[&st]);
    t.fails(&[init_buffer(me.pubkey(), v, &o)], &[&me], err::NOT_ACTIVE);
    t.ok(&[sol_transfer(me.pubkey(), v, SOL)], &[&me]);
    t.ok(&[forward_sol(st.pubkey(), v, &k2.id)], &[&st]);
    assert_eq!(t.sol(&k2.vault()), 11 * SOL);
}

#[test]
fn skip_needs_a_complete_and_valid_signature() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let sig = o.sign(&k1);
    // Garbage, and a valid signature under changed parameters.
    t.upload(&st, v, &o, &[7; SIG]);
    let p = Keypair::new();
    t.svm.airdrop(&p.pubkey(), SOL).unwrap();
    let evil = Order { next: Key::seeded(66).id, ..o.clone() };
    t.upload(&p, v, &evil, &sig);
    // One byte short.
    let b = buffer_pda(&v, &me.pubkey());
    t.ok(&[init_buffer(me.pubkey(), v, &o)], &[&me]);
    for (n, c) in sig[..SIG - 1].chunks(CHUNK).enumerate() {
        t.ok(&[write_chunk(me.pubkey(), b, n * CHUNK, c)], &[&me]);
    }
    t.set_time(NOW + 10 * WEEK);
    t.fails(&[skip(st.pubkey(), v, st.pubkey(), &o.next)], &[&st], err::BAD_SIGNATURE);
    t.fails(&[skip(st.pubkey(), v, p.pubkey(), &evil.next)], &[&st], err::BAD_SIGNATURE);
    t.fails(&[skip(st.pubkey(), v, me.pubkey(), &o.next)], &[&st], err::INCOMPLETE);
    // The clock starts at completion, not at the first byte.
    t.ok(&[write_chunk(me.pubkey(), b, SIG - 1, &sig[SIG - 1..])], &[&me]);
    t.fails(&[skip(st.pubkey(), v, me.pubkey(), &o.next)], &[&st], err::TOO_EARLY);
    t.set_time(NOW + 11 * WEEK);
    // Wrong next vault, wrong rent receiver.
    t.fails(&[skip(st.pubkey(), v, me.pubkey(), &evil.next)], &[&st], err::BAD_NEXT);
    let mut steal = skip(st.pubkey(), v, me.pubkey(), &o.next);
    steal.accounts[3] = w(st.pubkey());
    t.fails(&[steal], &[&st], err::HAS_ONE);
    assert_eq!(t.vault_state(&v), 0);
    t.ok(&[skip(st.pubkey(), v, me.pubkey(), &o.next)], &[&st]);
}

#[test]
fn a_zero_or_negative_clock_does_not_help() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let sig = o.sign(&k1);
    let b = buffer_pda(&v, &me.pubkey());
    t.ok(&[init_buffer(me.pubkey(), v, &o)], &[&me]);
    t.ok(&[write_chunk(me.pubkey(), b, 0, &sig[..CHUNK])], &[&me]);
    t.ok(&[write_chunk(me.pubkey(), b, CHUNK, &sig[CHUNK..2 * CHUNK])], &[&me]);
    let last = write_chunk(me.pubkey(), b, 2 * CHUNK, &sig[2 * CHUNK..]);
    for at in [0, -1, i64::MIN] {
        t.set_time(at);
        t.fails(&[last.clone()], &[&me], err::BAD_CLOCK);
    }
    t.set_time(NOW);
    t.ok(&[last], &[&me]);
    t.fails(&[skip(st.pubkey(), v, me.pubkey(), &o.next)], &[&st], err::TOO_EARLY);
    // Even account states that the program cannot produce are refused.
    for at in [0, -1, i64::MIN, i64::MAX] {
        t.poke(&b, |a| a.data[176..184].copy_from_slice(&at.to_le_bytes()));
        let code = if at == i64::MAX { err::TOO_EARLY } else { err::INCOMPLETE };
        t.fails(&[skip(st.pubkey(), v, me.pubkey(), &o.next)], &[&st], code);
    }
}

#[test]
fn skip_frees_a_vault_from_a_hostile_hook() {
    let (mut t, k1, k2, v) = setup(5 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let (bad, extra) = hook_mint(&mut t, true);
    let good = t.mint(T22, Ext::PumpLike);
    t.mint_to(bad, T22, v, 1000);
    t.mint_to(good, T22, v, 777);
    let o = Order::token(Address::new_unique(), bad, 400, &k2);
    let i = ready_to_skip(&mut t, &k1, &o);
    let mut pay = withdraw_token(me.pubkey(), v, me.pubkey(), &o, T22);
    pay.accounts.extend(extra);
    let log = t.fails_any(&[pay.clone()], &[&me]);
    assert!(log.contains("invoke [3]"), "the hook itself refused: {log}");
    t.fails(&[i.clone()], &[&st], err::TOO_EARLY);
    t.set_time(NOW + WEEK);
    t.fails_any(&[pay], &[&me]);
    t.ok(&[i], &[&st]);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL);
    t.ok(&[forward_token(st.pubkey(), v, &k2.id, good, T22)], &[&st]);
    assert_eq!(t.tokens(&k2.vault(), &good, &T22), 777);
    assert_eq!(t.tokens(&v, &bad, &T22), 1000, "only the hostile token stays behind");
}

#[test]
fn skip_frees_a_vault_from_a_frozen_recipient() {
    let (mut t, k1, k2, v, mint) = setup_token(SPL, Ext::None, 5 * SOL, 1000);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::token(Address::new_unique(), mint, 400, &k2);
    t.mint_to(mint, SPL, o.recipient, 1);
    t.freeze(mint, SPL, o.recipient);
    let i = ready_to_skip(&mut t, &k1, &o);
    t.set_time(NOW + WEEK);
    t.fails_any(&[withdraw_token(me.pubkey(), v, me.pubkey(), &o, SPL)], &[&me]);
    t.ok(&[i], &[&st]);
    assert_eq!(t.tokens(&o.recipient, &mint, &SPL), 1);
    t.ok(&[forward_token(st.pubkey(), v, &k2.id, mint, SPL)], &[&st]);
    assert_eq!(t.tokens(&k2.vault(), &mint, &SPL), 1000);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL);
}

#[test]
fn skip_frees_a_vault_from_a_recipient_that_cannot_receive_sol() {
    let (mut t, k1, k2, v) = setup(5 * SOL);
    let (me, st) = (t.me(), t.stranger());
    // The runtime makes system accounts such as the clock read-only, so they can never be paid.
    let clock = address!("SysvarC1ock11111111111111111111111111111111");
    let o = Order::sol(clock, SOL, &k2);
    let i = ready_to_skip(&mut t, &k1, &o);
    t.set_time(NOW + WEEK);
    t.fails_any(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    t.ok(&[i], &[&st]);
    assert_eq!(t.sol(&k2.vault()), 5 * SOL);
}

#[test]
fn skip_when_the_sol_is_too_little_for_a_new_account_leaves_it() {
    let (mut t, k1, k2, v) = setup(1234);
    let st = t.stranger();
    let o = Order::sol(Address::new_unique(), 1000, &k2);
    let i = ready_to_skip(&mut t, &k1, &o);
    t.set_time(NOW + WEEK);
    t.ok(&[i], &[&st]);
    assert_eq!(t.sol(&v), t.rent(VAULT_LEN) + 1234);
    assert_eq!(t.vault_state(&v), 1);
}

#[test]
fn a_normal_withdrawal_still_works_after_seven_days() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), 4 * SOL, &k2);
    let i = ready_to_skip(&mut t, &k1, &o);
    t.set_time(NOW + 100 * WEEK);
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&o.recipient), 4 * SOL);
    t.fails_any(&[i], &[&st]);
}

// ------------------------------------------------------------------ buffers

#[test]
fn init_buffer_rules() {
    let (mut t, k1, k2, v) = setup(SOL);
    let me = t.me();
    let good = Order::sol(Address::new_unique(), 1, &k2);
    t.fails(&[init_buffer(me.pubkey(), v, &Order { next: k1.id, ..good.clone() })], &[&me], err::NEXT_IS_SELF);
    t.fails(&[init_buffer(me.pubkey(), v, &Order { recipient: v, ..good.clone() })], &[&me], err::BAD_RECIPIENT);
    let own = buffer_pda(&v, &me.pubkey());
    t.fails(&[init_buffer(me.pubkey(), v, &Order { recipient: own, ..good.clone() })], &[&me], err::BAD_RECIPIENT);
    t.ok(&[init_buffer(me.pubkey(), v, &good)], &[&me]);
    t.fails_any(&[init_buffer(me.pubkey(), v, &good)], &[&me]);
    // Layout, as the client and the spec read it.
    let d = t.data(&own);
    assert_eq!(d.len(), BUFFER_LEN);
    assert_eq!(&d[8..40], v.as_ref());
    assert_eq!(&d[40..72], me.pubkey().as_ref());
    assert_eq!(&d[72..104], good.recipient.as_ref());
    assert_eq!(&d[104..136], SYSTEM.as_ref());
    assert_eq!(&d[136..168], &k2.id);
    assert_eq!(&d[168..176], &1u64.to_le_bytes());
    assert_eq!(&d[176..184], &[0; 8], "completed_at");
    assert_eq!(&d[184..186], &[0, 0], "written");
    // A vault that was never opened has no buffers.
    t.fails_any(&[init_buffer(me.pubkey(), k2.vault(), &good)], &[&me]);
}

#[test]
fn a_funded_buffer_address_does_not_block_init() {
    let (mut t, _, k2, v) = setup(SOL);
    let (me, st) = (t.me(), t.stranger());
    t.ok(&[sol_transfer(st.pubkey(), buffer_pda(&v, &me.pubkey()), SOL)], &[&st]);
    t.ok(&[init_buffer(me.pubkey(), v, &Order::sol(Address::new_unique(), 1, &k2))], &[&me]);
}

#[test]
fn write_chunk_rules() {
    let (mut t, _, k2, v) = setup(SOL);
    let (me, st) = (t.me(), t.stranger());
    let p = me.pubkey();
    let b = buffer_pda(&v, &p);
    let o = Order::sol(Address::new_unique(), 1, &k2);
    t.ok(&[init_buffer(p, v, &o)], &[&me]);
    t.fails(&[write_chunk(st.pubkey(), b, 0, &[1; 10])], &[&st], err::HAS_ONE);
    let mut unsigned = write_chunk(p, b, 0, &[1; 10]);
    unsigned.accounts[0].is_signer = false;
    t.fails(&[unsigned], &[&st], 3010);
    t.fails(&[write_chunk(p, b, 1, &[1; 10])], &[&me], err::GAP);
    t.ok(&[write_chunk(p, b, 0, &[1; 100])], &[&me]);
    t.fails(&[write_chunk(p, b, 101, &[1; 10])], &[&me], err::GAP);
    t.fails(&[write_chunk(p, b, 50, &[2; 10])], &[&me], err::MISMATCH);
    t.ok(&[write_chunk(p, b, 50, &[1; 10])], &[&me]);
    assert_eq!(t.data(&b)[184], 100, "an identical rewrite does not shrink `written`");
    assert_eq!(t.data(&b)[SIG_AT + 55], 1);
    t.ok(&[write_chunk(p, b, 100, &[3; 900])], &[&me]);
    t.ok(&[write_chunk(p, b, 1000, &[3; 900])], &[&me]);
    t.fails(&[write_chunk(p, b, 1900, &[3; 277])], &[&me], err::TOO_LONG);
    t.ok(&[write_chunk(p, b, 1900, &[3; 275])], &[&me]);
    t.fails(&[withdraw_sol(p, v, p, &o)], &[&me], err::INCOMPLETE);
    t.ok(&[write_chunk(p, b, 2175, &[3])], &[&me]);
    t.fails(&[write_chunk(p, b, 2176, &[3])], &[&me], err::TOO_LONG);
    t.fails(&[write_chunk(p, b, 65535, &[3; 10])], &[&me], err::GAP);
    assert_eq!(&t.data(&b)[184..186], &2176u16.to_le_bytes());
}

#[test]
fn cancel_rules() {
    let (mut t, k1, k2, v) = setup(10 * SOL);
    let (me, st) = (t.me(), t.stranger());
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    let b = buffer_pda(&v, &me.pubkey());
    let start = t.sol(&me.pubkey());
    t.ok(&[init_buffer(me.pubkey(), v, &o)], &[&me]);
    t.fails(&[cancel_buffer(st.pubkey(), v, b)], &[&st], err::HAS_ONE);
    t.ok(&[cancel_buffer(me.pubkey(), v, b)], &[&me]);
    assert_eq!(t.sol(&me.pubkey()), start - 10_000);
    // Reusable after cancelling.
    t.ok(&[init_buffer(me.pubkey(), v, &o)], &[&me]);
    t.ok(&[write_chunk(me.pubkey(), b, 0, &[1])], &[&me]);
    t.fails(&[cancel_buffer(me.pubkey(), v, b)], &[&me], err::IN_USE);
    // The vault passed must be the buffer's vault: another tombstone does not unlock it.
    let k3 = Key::seeded(3);
    let v3 = t.vault(&k3, SOL);
    let o3 = Order::sol(Address::new_unique(), SOL, &Key::seeded(4));
    t.upload(&me, v3, &o3, &o3.sign(&k3));
    t.ok(&[withdraw_sol(me.pubkey(), v3, me.pubkey(), &o3)], &[&me]);
    t.fails(&[cancel_buffer(me.pubkey(), v3, b)], &[&me], err::HAS_ONE);
    // Withdraw through a second wallet's buffer, then the first one closes.
    t.upload(&st, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(st.pubkey(), v, st.pubkey(), &o)], &[&st]);
    t.ok(&[cancel_buffer(me.pubkey(), v, b)], &[&me]);
    assert!(!t.exists(&b));
}

// ------------------------------------------------------------------ limits

/// Every transaction the client sends must fit in 1232 bytes, with two compute budget instructions.
#[test]
fn transactions_fit() {
    use solana_compute_budget_interface::ComputeBudgetInstruction as C;
    let me = Keypair::new();
    let st = Keypair::new();
    let (k1, k2) = (Key::seeded(1), Key::seeded(2));
    let o = Order::token(Address::new_unique(), Address::new_unique(), 1, &k2);
    let b = buffer_pda(&k1.vault(), &me.pubkey());
    let size = |ixs: Vec<Instruction>, who: &Keypair| {
        let mut all = vec![C::set_compute_unit_limit(600_000), C::set_compute_unit_price(1)];
        all.extend(ixs);
        let m = solana_message::Message::new(&all, Some(&who.pubkey()));
        1 + 64 * m.header.num_required_signatures as usize + m.serialize().len()
    };
    let first = write_chunk(me.pubkey(), b, 0, &[0; CHUNK]);
    let sizes = [
        ("write_chunk", size(vec![first.clone()], &me)),
        ("init_buffer + write_chunk", size(vec![init_buffer(me.pubkey(), k1.vault(), &o), first], &me)),
        ("withdraw_token", size(vec![withdraw_token(st.pubkey(), k1.vault(), me.pubkey(), &o, T22)], &st)),
    ];
    for (name, n) in sizes {
        println!("{name}: {n} bytes");
        assert!(n <= 1232, "{name}: {n}");
    }
    assert!(3 * CHUNK >= SIG);
}

/// Prints compute units. Run with --nocapture to see them.
#[test]
fn compute_report() {
    let mut t = World::mainnet();
    let me = t.me();
    let next = Key::seeded(1000);
    let report = |t: &mut World, name: &str, o: Order, key: &Key, tp: Option<Address>| -> (u64, usize) {
        let v = key.vault();
        t.upload(&me, v, &o, &o.sign(key));
        let i = match tp {
            Some(tp) => withdraw_token(me.pubkey(), v, me.pubkey(), &o, tp),
            None => withdraw_sol(me.pubkey(), v, me.pubkey(), &o),
        };
        let cu = t.ok(&[i], &[&me]); // includes 150 CU for the compute budget instruction
        let steps = verify_steps(&o.digest(&v));
        println!("CU {name:<34} {cu:>7}  ({steps} chain steps)");
        assert!(cu < 600_000, "{name}: {cu}");
        (cu, steps)
    };

    let k = Key::seeded(1);
    t.vault(&k, 10 * SOL);
    report(&mut t, "SOL", Order::sol(Address::new_unique(), SOL, &next), &k, None);

    for (n, name, tp, ext) in [
        (2, "SPL, both accounts new", SPL, Ext::None),
        (3, "Token-2022, both accounts new", T22, Ext::None),
        (4, "Token-2022 pump-like, both new", T22, Ext::PumpLike),
    ] {
        let k = Key::seeded(n);
        let v = t.vault(&k, SOL);
        let mint = t.mint(tp, ext);
        t.mint_to(mint, tp, v, 1000);
        // A digest from the hard end, not a lucky one.
        let o = (0..200)
            .map(|_| Order::token(Address::new_unique(), mint, 400, &next))
            .max_by_key(|o| verify_steps(&o.digest(&v)))
            .unwrap();
        report(&mut t, name, o, &k, Some(tp));
    }

    // The digest is a hash, so the true worst case (all digits zero) cannot be produced.
    // Measure the hardest and the easiest of many, and extend the line.
    let hunt = |key: &Key, hard: bool| {
        let v = key.vault();
        let recipient = Address::new_unique();
        (0..200_000u64)
            .map(|a| Order::sol(recipient, SOL + a, &next))
            .max_by_key(|o| {
                let n = verify_steps(&o.digest(&v)) as i64;
                if hard { n } else { -n }
            })
            .unwrap()
    };
    let (kh, ke) = (Key::seeded(5), Key::seeded(6));
    t.vault(&kh, 10 * SOL);
    t.vault(&ke, 10 * SOL);
    let (hi, hs) = report(&mut t, "SOL, hardest of 200000 digests", hunt(&kh, true), &kh, None);
    let (lo, ls) = report(&mut t, "SOL, easiest of 200000 digests", hunt(&ke, false), &ke, None);
    let per = (hi as f64 - lo as f64) / (hs as f64 - ls as f64);
    let all_zero = verify_steps(&[0; 32]);
    let bound = hi as f64 + per * (all_zero - hs) as f64;
    println!("CU per chain step {per:.1}; all-zero digest ({all_zero} steps): about {bound:.0}");
    assert!(bound < 600_000.0);
}

/// The whole path also runs with exactly the features that are live on mainnet.
#[test]
fn works_with_mainnet_features() {
    let mut t = World::mainnet();
    let me = t.me();
    let (k1, k2) = (Key::seeded(1), Key::seeded(2));
    let v = t.vault(&k1, 2 * SOL);
    let o = Order::sol(Address::new_unique(), SOL, &k2);
    t.upload(&me, v, &o, &o.sign(&k1));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&k2.vault()), SOL);
}
