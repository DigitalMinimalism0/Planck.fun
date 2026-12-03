//! The program's own WOTS code and the reference code in `common`, compared byte for byte with the
//! vectors that the browser code wrote to packages/planck-crypto/vectors.

mod common;
use common::*;
use serde_json::Value;

#[path = "../src/wots.rs"]
mod wots;

fn load(name: &str) -> Value {
    let p = repo().join("packages/planck-crypto/vectors").join(name);
    serde_json::from_str(&std::fs::read_to_string(&p).unwrap_or_else(|e| panic!("{}: {e}", p.display()))).unwrap()
}
fn bytes(v: &Value) -> Vec<u8> { hex::decode(v.as_str().unwrap()).unwrap() }
fn h(v: &Value) -> H { bytes(v).try_into().unwrap() }
fn payload(v: &Value) -> [u8; wots::PAYLOAD_LEN] { bytes(v).try_into().unwrap() }

#[test]
fn wots_valid_vectors_match() {
    let j = load("wots.json");
    let cases = j["cases"].as_array().unwrap();
    assert!(cases.len() >= 5, "only {} cases", cases.len());
    for c in cases {
        let name = c["name"].as_str().unwrap();
        let (digest, id) = (h(&c["digest"]), h(&c["vaultId"]));
        let key = Key::new(h(&c["sk"]), h(&c["pub"]));
        let pk: Vec<H> = c["pk"].as_array().unwrap().iter().map(h).collect();
        assert_eq!(key.pk, pk, "{name}: pk");
        assert_eq!(key.id, id, "{name}: vault id");
        let want: Vec<usize> = c["digits"].as_array().unwrap().iter().map(|d| d.as_u64().unwrap() as usize).collect();
        assert_eq!(ref_digits(&digest), want, "{name}: digits (reference)");
        assert_eq!(wots::digits(&digest).map(|d| d as usize).to_vec(), want, "{name}: digits (program)");
        let sig = payload(&c["sig"]);
        assert_eq!(key.sign(&digest), sig.to_vec(), "{name}: signature");
        assert_eq!(ref_recover(&sig, &digest), id, "{name}: reference verify");
        assert_eq!(wots::recover_vault_id(&sig, &digest), id, "{name}: program verify");
    }
    println!("{} valid WOTS vectors match", cases.len());
}

#[test]
fn wots_invalid_vectors_are_rejected() {
    let j = load("wots.json");
    let cases = j["invalid"].as_array().unwrap();
    assert!(cases.len() >= 5);
    for c in cases {
        let name = c["name"].as_str().unwrap();
        let raw = bytes(&c["sig"]);
        // A wrong length cannot reach the verifier: the buffer is exactly 2176 bytes.
        let Ok(sig) = <[u8; wots::PAYLOAD_LEN]>::try_from(raw) else { continue };
        assert_ne!(wots::recover_vault_id(&sig, &h(&c["digest"])), h(&c["vaultId"]), "{name} was accepted");
        assert_eq!(wots::recover_vault_id(&sig, &h(&c["digest"])), ref_recover(&sig, &h(&c["digest"])), "{name}");
    }
    println!("{} invalid WOTS vectors rejected", cases.len());
}

#[test]
fn withdraw_digest_vectors_match() {
    let j = load("withdraw.json");
    let cases = j["cases"].as_array().unwrap();
    assert!(cases.len() >= 3);
    for c in cases {
        let name = c["name"].as_str().unwrap();
        let (p, v, rc, m, n) = (h(&c["programId"]), h(&c["vaultPda"]), h(&c["recipient"]), h(&c["mint"]), h(&c["nextVaultId"]));
        let amount: u64 = c["amount"].as_str().unwrap().parse().unwrap();
        let want = h(&c["digest"]);
        assert_eq!(wots::withdraw_digest(&p, &v, &rc, &m, amount, &n), want, "{name}: program");
        assert_eq!(digest(&p, &v, &rc, &m, amount, &n), want, "{name}: reference");
    }
    println!("{} withdraw digests match", cases.len());
}

#[test]
fn vault_keys_match() {
    let j = load("keys.json");
    for v in j["vaults"].as_array().unwrap() {
        assert_eq!(Key::new(h(&v["sk"]), h(&v["pub"])).id, h(&v["vaultId"]));
    }
}

/// One vector key runs through the real program in the VM.
#[test]
fn a_vector_key_opens_a_vault_on_chain() {
    let j = load("wots.json");
    let c = &j["cases"][0];
    let key = Key::new(h(&c["sk"]), h(&c["pub"]));
    assert_eq!(key.id, h(&c["vaultId"]));
    let mut t = World::new();
    let me = t.me();
    let v = t.vault(&key, 5_000_000_000);
    let o = Order::sol(Address::new_unique(), 1_000_000_000, &Key::seeded(2));
    t.upload(&me, v, &o, &o.sign(&key));
    t.ok(&[withdraw_sol(me.pubkey(), v, me.pubkey(), &o)], &[&me]);
    assert_eq!(t.sol(&o.recipient), 1_000_000_000);
}

#[test]
fn every_flipped_byte_changes_the_result() {
    let key = Key::seeded(9);
    let d = sha(&[b"message"]);
    let good: [u8; wots::PAYLOAD_LEN] = key.sign(&d).try_into().unwrap();
    assert_eq!(wots::recover_vault_id(&good, &d), key.id);
    for at in 0..SIG {
        let mut bad = good;
        bad[at] ^= 1 << (at % 8);
        assert_ne!(wots::recover_vault_id(&bad, &d), key.id, "byte {at}");
    }
    for at in 0..32 {
        let mut e = d;
        e[at] ^= 1 << (at % 8);
        assert_ne!(wots::recover_vault_id(&good, &e), key.id, "digest byte {at}");
    }
}
