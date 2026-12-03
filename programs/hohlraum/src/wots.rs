//! WOTS over SHA-256 with n = 32 and w = 16. Pure code, no accounts.
//!
//! F(pub, i, j, x) = SHA256(pub ‖ u8(i) ‖ u8(j) ‖ x)
//! vault_id        = SHA256(pub ‖ pk_0 ‖ … ‖ pk_66)
//! payload         = pub ‖ sig_0 ‖ … ‖ sig_66

use solana_sha256_hasher::hashv;

pub const N: usize = 32;
pub const LEN1: usize = 64;
pub const LEN: usize = 67;
pub const STEPS: u8 = 15;
pub const PAYLOAD_LEN: usize = N + LEN * N;

pub const DOMAIN: &[u8] = b"planck.fun/hohlraum/withdraw/v1";

/// What the owner signs. `mint` is 32 zero bytes for SOL.
pub fn withdraw_digest(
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
}

/// 64 message digits (high nibble first) and 3 checksum digits.
pub fn digits(digest: &[u8; N]) -> [u8; LEN] {
    let mut d = [0u8; LEN];
    let mut checksum: u16 = 0;
    for (k, byte) in digest.iter().enumerate() {
        d[2 * k] = byte >> 4;
        d[2 * k + 1] = byte & 15;
        checksum += 2 * STEPS as u16 - (byte >> 4) as u16 - (byte & 15) as u16;
    }
    d[LEN1] = ((checksum >> 8) & 15) as u8;
    d[LEN1 + 1] = ((checksum >> 4) & 15) as u8;
    d[LEN1 + 2] = (checksum & 15) as u8;
    d
}

/// Finishes every chain and hashes the ends. The signature is valid exactly when the result
/// equals the vault id.
pub fn recover_vault_id(payload: &[u8; PAYLOAD_LEN], digest: &[u8; N]) -> [u8; N] {
    let d = digits(digest);
    // pub ‖ i ‖ j ‖ x, updated in place so that each step hashes one contiguous slice.
    let mut pre = [0u8; 2 * N + 2];
    pre[..N].copy_from_slice(&payload[..N]);
    // On the heap: 2176 bytes would use up half a stack frame.
    let mut ends = Vec::with_capacity(PAYLOAD_LEN);
    ends.extend_from_slice(&payload[..N]);
    for i in 0..LEN {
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
    hashv(&[&ends]).to_bytes()
}
