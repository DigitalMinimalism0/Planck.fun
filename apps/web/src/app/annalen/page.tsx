import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Dot } from '@/components/ui/Art';
import { Walkthrough } from '@/components/how/Walkthrough';
import { HowFigures } from '@/viz/HowFigures';
import { WotsChains } from '@/viz/Trees';

export const metadata: Metadata = { title: 'How it works', description: 'What a quantum-safe signature does for a coin, how the vault works, and what neither of them protects.' };

const Code = ({ children }: { children: string }) => <pre tabIndex={0}><code>{children.trim()}</code></pre>;
const Q = ({ q, children }: { q: string; children: ReactNode }) => <details><summary>{q}</summary><p>{children}</p></details>;

export default function HowItWorks() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>How it works</h1><p>Wallets on Solana use elliptic-curve signatures. A large quantum computer could break those one day. Planck.fun adds a second signature that is built from hashes, which such a machine is not known to break.</p></div>
      <HowFigures as="h2" eager />
      <p className="walk-nav"><span>Below is the long version: every step, with the code that does it.</span><a className="link" href="#sign">Sign a coin</a><a className="link" href="#vault">Use the vault</a><a className="link" href="#source">Read the source</a></p>
      <Walkthrough />
      <div className="docs"><div className="doc">
        <h2 id="get">Two things you get</h2>
        <h3>A signed coin</h3>
        <p>Before your coin is created, your quantum key signs its name, ticker, image, address and creator. The proof is a public file that Planck.fun keeps, named by the hash of its bytes, so a changed copy is noticed. Anyone can check it on the <Link className="a" href="/measure">Verify page</Link>. A copycat cannot produce your signature.</p>
        <h3>A vault</h3>
        <p>You can put your own tokens, or SOL, into a vault on Solana. It opens only to a one-time signature from your quantum key. Someone who steals your wallet cannot open it. The vault has no owner, no admin and no fee.</p>

        <h2 id="questions">Questions</h2>
        <Q q="Do I need to know anything about quantum computers?">No. You pick an image and a name, save 24 words, and approve in your wallet.</Q>
        <Q q="What is a quantum key?">A secret made from 24 words, next to your wallet. The wallet pays. The quantum key signs your coins and opens your vault. It is made in your browser and never sent anywhere.</Q>
        <Q q="What if I lose my 24 words?">As long as you remember the password, the key still works in this browser. If both are gone, the key is gone, and whatever is in its vaults stays there for good. Nobody can reset it.</Q>
        <Q q="What does it cost?">Solana and pump.fun charge their own fees. The platform fee, if there is one, is shown before you launch. The vault charges nothing.</Q>
        <Q q="Is my coin itself safe from quantum computers?">No. The coin, its trading and your wallet still depend on Solana’s normal signatures. The signature proves who made the coin. The vault protects what you put into it.</Q>
        <Q q="Why does the vault address change?">Each vault can sign only once. After a withdrawal, the rest moves to a new vault, and the old one is closed. The site does this for you. Old addresses still work: what arrives there can be moved on.</Q>
        <Q q="What are the coloured lines on every coin?">A picture of the digest that was signed, drawn like the light of a glowing gas. Change one letter of the name and every line moves.</Q>
        <Q q="Why the name Planck?">In 1900 Max Planck found that energy comes in whole portions, called quanta. That was the start of quantum physics.</Q>

        <h2 id="protocol">Protocol</h2>
        <p>Everything needed to check a coin, or to open a vault without this website. All hashes are SHA-256. The sign || means that bytes are joined. Text is UTF-8 with no ending byte.</p>

        <h3>1. The quantum key</h3>
        <p>Start from 32 random bytes, called the entropy. Written as a BIP-39 phrase they give 24 words. HKDF-SHA256 turns them into every other secret, with the salt <code>planck.fun/v1</code>:</p>
        <Code>{`
slh seed    = HKDF(entropy, salt, info = "slh",                         L = 48)
vault sk_i  = HKDF(entropy, salt, info = "hohlraum/sk/"  || u32be(i),   L = 32)
vault pub_i = HKDF(entropy, salt, info = "hohlraum/pub/" || u32be(i),   L = 32)
`}</Code>
        <p>The slh seed makes an SLH-DSA-SHA2-128s key pair (FIPS 205). Its public key is 32 bytes, written <code>slhPk</code>. The quantum address is the short form people can read:</p>
        <Code>{`address = "h1" + base58( SHA256("planck.fun/addr/v1" || slhPk)[0..20] )`}</Code>
        <p>In the browser the entropy is stored encrypted. The password goes through argon2id (64 MiB of memory, t = 3, p = 1). The result is the key for AES-256-GCM. The password protects this one copy. The phrase is the only way to recover the key.</p>
        <p className="dim small">A forgotten password is replaced by importing the 24 words again.</p>

        <h3>2. Emission</h3>
        <p>Before a coin is created, the key signs a digest of what makes it this coin and no other. Text fields carry their length first, as two bytes, so that no two coins can share a digest by moving letters between fields.</p>
        <Code>{`
digest = SHA256( "planck.fun/emit/v1\\n"
               || creator            32 bytes
               || mint               32 bytes
               || u16be(len) || name
               || u16be(len) || symbol
               || u16be(len) || image )

sig    = SLH-DSA-SHA2-128s.sign(digest)      7,856 bytes
`}</Code>
        <p>The signature, the public key, the digest and the address of the registration document are inside the coin&rsquo;s metadata, a file named by its IPFS address (CID) and kept by Planck.fun, under <code>planck</code>. To check it:</p>
        <Code>{`
import { verifyPlanckProof } from '@planck/crypto';

const meta = await (await fetch(metadataUrl)).json();
const { ok, checks } = verifyPlanckProof(meta.planck, {
  creator, mint,                  // 32 bytes each, read from the create transaction
  name: meta.name, symbol: meta.symbol, image: meta.image,
});
`}</Code>
        <p>Or with any FIPS 205 library:</p>
        <Code>{`
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';

slh_dsa_sha2_128s.verify(sig, digest, slhPk);   // true or false
`}</Code>
        <p>The coloured strip on every coin is drawn from this digest. It is a picture, not a proof: two strips that look alike prove nothing.</p>

        <h3>3. Registration</h3>
        <p>Wallet and key point at each other. The key signs a statement that names the wallet; the document is kept by Planck.fun under its CID. While the files are not on the IPFS network, a proof can only be read while this site, or a copy of the file, is online. The wallet then signs a Solana memo that names the key and the document.</p>
        <Code>{`
statement = "planck.fun/register/v1\\n" || wallet || slhPk
memo      = planck:v1:key:<slhPkHex>:<cid>
`}</Code>
        <p>A memo counts only if the wallet itself signed the transaction. If a wallet has written several, the earliest one counts.</p>

        <h3>4. The vault (Hohlraum)</h3>
        <p>A vault is guarded by a Winternitz one-time signature, WOTS, with w = 16. A 32-byte digest is read as 64 digits from 0 to 15. Three more digits hold a checksum. That makes 67 chains of 15 steps. One step is:</p>
        <Code>{`F(pub, i, j, x) = SHA256( pub || u8(i) || u8(j) || x )      chain i, step j`}</Code>
        <p>The start of chain <em>i</em> is <code>SHA256(sk || u8(i))</code>. Walk each chain to its end and you have the public key. The vault is named after it:</p>
        <Code>{`
vaultId   = SHA256( pub || pk_0 || … || pk_66 )
vault PDA = find_program_address( ["hohlraum", vaultId], program )
signature = pub || x_0 || … || x_66                        2,176 bytes
`}</Code>
        <div className="wots" style={{ marginBottom: 6 }}><WotsChains chain={66} seed="annalen" /></div><p className="dim small">One signature: 67 chains. Each is walked as far as its digit says, and the checker walks the rest.</p>
        <p>To withdraw, the key signs one digest that fixes everything: the program, the vault, who is paid, in what, how much, and which vault comes next.</p>
        <Code>{`
digest = SHA256( "planck.fun/hohlraum/withdraw/v1"
               || programId || vaultPda || recipient
               || mint            32 zero bytes for SOL
               || u64le(amount)
               || nextVaultId )
`}</Code>
        <p>Because every result is fixed by the digest, it does not matter who sends the transaction. To check a signature, walk every chain the rest of the way and compare:</p>
        <Code>{`
import { withdrawDigest, wotsVerify } from '@planck/crypto';

wotsVerify(sig, withdrawDigest(params), vaultId);   // true or false
`}</Code>
        <div>
          <table>
            <thead><tr><th scope="col">Instruction</th><th scope="col">What it does</th></tr></thead>
            <tbody>
              <tr><td><code>open</code></td><td>Creates the vault account. Anyone may call it.</td></tr>
              <tr><td><code>init_buffer</code></td><td>Opens a place for the signature and its parameters.</td></tr>
              <tr><td><code>write_chunk</code></td><td>Writes the next part of the signature. A buffer can only be appended to.</td></tr>
              <tr><td><code>withdraw_sol</code><br /><code>withdraw_token</code></td><td>Checks the signature, pays the recipient, moves the rest to the next vault, and closes this one for good. The closed account stays as a tombstone.</td></tr>
              <tr><td><code>skip</code></td><td>For a signed withdrawal that can never go through, for example because of a hostile token. Anyone may call it 7 days after the signature was fully written. Nobody is paid. Everything moves to the next vault.</td></tr>
              <tr><td><code>forward_sol</code><br /><code>forward_token</code></td><td>Moves whatever reaches a tombstone later on to its next vault.</td></tr>
              <tr><td><code>cancel_buffer</code></td><td>Closes a buffer and returns its rent, while nothing is written or once the vault is a tombstone.</td></tr>
            </tbody>
          </table>
        </div>
        <h3>5. One signature for each vault</h3>
        <p>A one-time signature shows part of every chain. Two different signatures from one vault show enough for a stranger to make a third. So each vault signs once, names its successor, and is closed. The browser looks for an earlier signature on chain and in its own journal before it signs. If one exists, it will only repeat that exact withdrawal. Repeating is safe: the same withdrawal always gives the same bytes.</p>
        <p className="dim small">Never use one phrase in two browsers at the same time.</p>

        <h2 id="limits">What this does not protect</h2>
        <ul>
          <li>The vault program has not been audited, unless this site says otherwise.</li>
          <li>The mint, all trading, and everything else in your wallet still depend on ed25519, the elliptic-curve signature of Solana. A machine that breaks it could take those. It could not open a vault.</li>
          <li>pump.fun is outside this protocol. Its rules, its program and its fees are its own.</li>
          <li>A signature shows that a key approved a coin. It does not show that the coin is worth anything, or that the person is honest.</li>
        </ul>
      </div>
        <aside aria-label="On this page"><a href="#sign">Sign a coin</a><a href="#vault">Use the vault</a><a href="#source">Read the source</a><a href="#get">Two things you get</a><a href="#questions">Questions</a><a href="#protocol">Protocol</a><a href="#limits">What this does not protect</a><Dot n="prism" size={220} /></aside>
      </div>
    </div>
  );
}
