import type { Metadata } from 'next';
import Link from 'next/link';
import { Faq } from '@/components/how/Faq';
import { Spy, Tabs } from '@/components/how/parts';
import { Walkthrough } from '@/components/how/Walkthrough';
import { IconSign, IconVault, IconVerify } from '@/components/icons';
import { WotsChains } from '@/viz/Trees';

export const metadata: Metadata = { title: 'How it works', description: 'What a quantum-safe signature does for a coin, how the vault works, and what neither of them protects.' };

const PAGE: [string, string][] = [['get', 'What you get'], ['sign', 'Sign a coin'], ['vault', 'Use the vault'], ['source', 'Source'], ['questions', 'Questions'], ['protocol', 'Protocol'], ['limits', 'Limits']];
const PROTOCOL: [string, string][] = [['p-keys', '1. The keys'], ['p-emit', '2. Emission'], ['p-reg', '3. Registration'], ['p-vault', '4. The vault'], ['p-once', '5. One signature for each vault'], ['limits', 'What this does not protect']];

const Code = ({ children }: { children: string }) => <pre tabIndex={0}><code>{children.trim()}</code></pre>;

export default function HowItWorks() {
  return (
    <div className="wrap page how">
      <section className="lead"><h1>How it works</h1><p>Crypto wallets use a kind of signature that a large quantum computer could break one day. Planck.fun adds a second one, made from hashes. No known quantum attack breaks it.</p></section>
      <ol className="short" aria-label="The short version">
        <li><b className="num">01</b><h2>You connect a wallet</h2><p>That is all a launch needs. Pick a chain. Add a picture, a name and a ticker.</p></li>
        <li><b className="num">02</b><h2>Your browser signs</h2><p>It makes a quantum-safe signature of your coin while you type. There is nothing to save and nothing to pay for.</p></li>
        <li><b className="num">03</b><h2>The launchpad lists it</h2><p>You approve once. The coin goes live on pump.fun, Flap or Pons and trades like any other coin there.</p></li>
      </ol>
      <Spy bar label="On this page" links={PAGE} />

      <section className="walk" aria-labelledby="get">
        <div className="sec-h"><h2 id="get">Two things you get</h2><p>The signature comes with every launch. The vault is there if you want it.</p></div>
        <div className="get">
          <article>
            <h3><i><IconSign size={18} /></i>A signed coin</h3>
            <p>Before your coin is created, your browser signs its name, ticker, image and creator with a quantum-safe key. The signature belongs to this one coin and fits no other. A copycat cannot produce it.</p>
            <dl>
              <div><dt>Who gets it</dt><dd>Every coin launched here</dd></div>
              <div><dt>Chains</dt><dd>Solana, BNB Chain, Robinhood Chain</dd></div>
              <div><dt>The proof</dt><dd>A public file that Planck.fun keeps, named by the hash of its bytes, so a changed copy is noticed</dd></div>
              <div><dt>How the coin points to it</dt><dd>On Solana, your wallet puts that name into the transaction that creates the coin. On the other chains, the coin itself carries a hash of the signature.</dd></div>
            </dl>
            <Link href="/measure" className="btn btn--small"><IconVerify size={15} />Verify a coin</Link>
          </article>
          <article>
            <h3><i><IconVault size={18} /></i>A vault</h3>
            <p>A place on Solana for your own tokens, or SOL. It opens only to a one-time signature from your vault key. Someone who steals your wallet cannot open it.</p>
            <dl>
              <div><dt>Who gets it</dt><dd>Anyone who wants one. It is optional.</dd></div>
              <div><dt>Chains</dt><dd>Solana</dd></div>
              <div><dt>Run by</dt><dd>Nobody. No owner, no admin, no fee.</dd></div>
              <div><dt>Opens with</dt><dd>A vault key made from 24 words</dd></div>
            </dl>
            <Link href="/hohlraum" className="btn btn--small"><IconVault size={15} />Open the vault page</Link>
          </article>
        </div>
      </section>

      <Walkthrough />

      <section className="walk" aria-labelledby="questions">
        <div className="sec-h"><h2 id="questions">Questions</h2></div>
        <Faq />
      </section>

      <div className="docs"><div className="doc">
        <h2 id="protocol">Protocol</h2>
        <p>Everything needed to check a coin, or to open a vault without this website. All hashes are SHA-256. The sign || means that bytes are joined. Text is UTF-8 with no ending byte.</p>

        <h3 id="p-keys">1. The keys</h3>
        <p>A launch without a vault key uses a fresh random SLH-DSA key pair that the browser keeps, encrypted with a key it cannot export. A vault key works like this. Start from 32 random bytes, called the entropy. Written as a BIP-39 phrase they give 24 words. HKDF-SHA256 turns them into every other secret, with the salt <code>planck.fun/v1</code>:</p>
        <Code>{`
slh seed    = HKDF(entropy, salt, info = "slh",                         L = 48)
vault sk_i  = HKDF(entropy, salt, info = "hohlraum/sk/"  || u32be(i),   L = 32)
vault pub_i = HKDF(entropy, salt, info = "hohlraum/pub/" || u32be(i),   L = 32)
`}</Code>
        <p>The slh seed makes an SLH-DSA-SHA2-128s key pair (FIPS 205). Its public key is 32 bytes, written <code>slhPk</code>. The quantum address is the short form people can read:</p>
        <Code>{`address = "h1" + base58( SHA256("planck.fun/addr/v1" || slhPk)[0..20] )`}</Code>
        <p>In the browser the entropy is stored encrypted. The password goes through argon2id (64 MiB of memory, t = 3, p = 1). The result is the key for AES-256-GCM. The password protects this one copy. The phrase is the only way to recover the key.</p>
        <p className="note">A forgotten password is replaced by importing the 24 words again.</p>

        <h3 id="p-emit">2. Emission</h3>
        <Tabs label="Chain" names={['Solana', 'BNB Chain and Robinhood Chain']}><div>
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
        <p>The signature, the public key, the digest and, if there is one, the address of the registration document are inside the coin&rsquo;s metadata, a file named by its IPFS address (CID) and kept by Planck.fun, under <code>planck</code>. The create transaction, signed by the wallet, names that CID. So the wallet vouches for the key, and the key for the coin. To check it:</p>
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
        <p>The strip of cells on every coin is drawn from this digest. It is a picture, not a proof: two strips that look alike prove nothing.</p>

        </div><div>
        <p>On these two chains the address of a coin is made from a number called a salt, so it cannot be known before the signature. Planck.fun turns this around: the salt starts with a hash of the signature. The digest names the chain and the launchpad contract instead of the coin.</p>
        <Code>{`
digest = SHA256( "planck.fun/launch/v1\\n"
               || u32be(chain id)    56 or 4663
               || launchpad          20 bytes
               || creator            20 bytes
               || u16be(len) || name
               || u16be(len) || symbol
               || u16be(len) || image )

commit = SHA256( "planck.fun/commit/v1\\n" || slhPk || digest || sig )[0..24]
salt   = commit || 8 free bytes
`}</Code>
        <p>On Flap, the address of the coin is CREATE2 of the launchpad, this salt and Flap&rsquo;s published code. So anyone can build the address again from the signature. Flap wants a certain ending, and the 8 free bytes are used to find it. On Pons, the coin&rsquo;s website field, which is stored on chain, is <code>planck.fun/c/</code> and the commit. The creator is the wallet that the launchpad itself names in its launch event.</p>
        <p>To check it: read the launch event, rebuild the digest, verify the signature, rebuild the commit, and compare it with the salt and the coin.</p>
        </div></Tabs>

        <h3 id="p-reg">3. Registration</h3>
        <p>Optional, and only for a vault key on Solana. It says in public that one key stands behind all coins of a wallet. Wallet and key point at each other. The key signs a statement that names the wallet; the document is kept by Planck.fun under its CID. While the files are not on the IPFS network, a proof can only be read while this site, or a copy of the file, is online. The wallet then signs a Solana memo that names the key and the document.</p>
        <Code>{`
statement = "planck.fun/register/v1\\n" || wallet || slhPk
memo      = planck:v1:key:<slhPkHex>:<cid>
`}</Code>
        <p>A memo counts only if the wallet itself signed the transaction. If a wallet has written several, the earliest one counts.</p>

        <h3 id="p-vault">4. The vault (Hohlraum)</h3>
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
        <h3 id="p-once">5. One signature for each vault</h3>
        <p>A one-time signature shows part of every chain. Two different signatures from one vault show enough for a stranger to make a third. So each vault signs once, names its successor, and is closed. The browser looks for an earlier signature on chain and in its own journal before it signs. If one exists, it will only repeat that exact withdrawal. Repeating is safe: the same withdrawal always gives the same bytes.</p>
        <p className="note note--warn">Never use one phrase in two browsers at the same time.</p>

        <h2 id="limits">What this does not protect</h2>
        <ul>
          <li>The vault program has not been audited, unless this site says otherwise.</li>
          <li>The mint, all trading, and everything else in your wallet still depend on elliptic-curve signatures: ed25519 on Solana, secp256k1 on the other two chains. A machine that breaks them could take those. It could not open a vault.</li>
          <li>pump.fun, Flap and Pons are outside this protocol. Their rules, programs and fees are their own.</li>
          <li>A signature shows that a key approved a coin. It does not show that the coin is worth anything, or that the person is honest.</li>
        </ul>
      </div>
        <aside><p>Protocol</p><Spy label="Protocol" links={PROTOCOL} /></aside>
      </div>
    </div>
  );
}
