import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WotsChains } from '@/viz/Trees';

export const metadata: Metadata = { title: 'Annalen', description: 'A constant its author did not quite believe in, and the public protocol that borrows its name.' };

const Code = ({ children }: { children: string }) => <pre tabIndex={0}><code>{children.trim()}</code></pre>;
const Note = ({ children }: { children: ReactNode }) => <aside>{children}</aside>;

export default function Annalen() {
  return (
    <article>
      <header className="ann-open">
        <h1 className="fraktur" lang="de">Annalen</h1>
        <p className="through" style={{ maxWidth: '12em', paddingBottom: 'clamp(30px, 4vw, 70px)' }}>A constant he did not quite believe in became the measure of everything.</p>
      </header>

      <section className="read" aria-label="The story">
        <p className="drop-cap">In 1874 a student of sixteen asked a professor in Munich, Philipp von Jolly, whether he should study physics. Jolly advised against it. The subject, he said, was nearly complete: a few gaps to fill, a little dust to wipe away. The student was Max Planck. He answered that he had no wish to discover anything new. He only wanted to understand what was already known.</p>
        <Note>1874. Philipp von Jolly, Munich.</Note>
        <p>He could have chosen otherwise. He was an excellent pianist and had thought seriously of a life in music. He chose the finished science, and spent his middle years on one of its gaps.</p>
        <p>The gap was a hollow box. Heat a closed cavity, make a small hole in its wall, and light comes out. That light depends on nothing but the temperature. It does not matter whether the box is iron or clay. Physicists called it a <em>Hohlraum</em>, a hollow space, and they wanted the law of its light.</p>
        <p>The physics of the day gave an answer, and the answer was absurd. Follow it toward short wavelengths and the energy grows without limit. Every warm oven should blaze with infinite ultraviolet. None does.</p>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/plates/plate-apparatus-ink.webp" width={1200} height={1200} loading="lazy" alt="Engraving of a discharge tube, a thermometer and an induction coil on a laboratory bench" style={{ display: 'block', width: '100%', margin: '-3% 0 -9%' }} />
          <figcaption className="figcap"><b>Fig. 5 —</b>Heat, a vacuum and a coil of wire: enough to contradict a century.</figcaption>
        </figure>
        <h2>An act of desperation</h2>
        <p>On 14 December 1900 Planck stood before the German Physical Society in Berlin and gave a law that fitted. To reach it he had to suppose something strange: that the walls of the cavity exchange energy only in whole portions. The size of a portion is a fixed number, multiplied by the frequency. He called the number <em>h</em>. That date is often called the birthday of quantum theory.</p>
        <Note>14 December 1900, Berlin. Printed as Annalen der Physik 4, 553 (1901).</Note>
        <p>He did not celebrate. He had no wish to overthrow classical physics, and hoped for years that the portions could be explained away. In 1931 he wrote to R. W. Wood that the step had been &ldquo;an act of desperation&rdquo;. A theory had to be found, whatever it cost.</p>
        <Note>Letter to R. W. Wood, 1931.</Note>
        <p>The portions could not be explained away. They turned out to be how nature counts. The Nobel Prize of 1918 went to him for it.</p>
        <p className="dim" style={{ fontStyle: 'italic', maxWidth: '30em', margin: '1.4em 0 2.2em' }}>Those years took nearly everything else. His eldest son Karl was killed at Verdun in 1916. His twin daughters, Grete and Emma, died in childbirth, in 1917 and 1919. His son Erwin was involved in the plot of 20 July 1944, and was executed in January 1945.</p>
        <h2>The measure of everything</h2>
        <p>Since 20 May 2019 the kilogram is no longer a piece of metal in a vault. It is defined by the exact value of <em>h</em>. A number that its author had introduced against his will, and did not quite believe in, now weighs the world.</p>
        <Note>h = 6.626 070 15 × 10⁻³⁴ J·s, exact.</Note>
        <p>We borrow two ideas from him. A quantum is the smallest portion there is. It cannot be divided, and it can be counted. Each coin emitted here is one: a single signed event, whole or not at all. A Hohlraum is a cavity that gives away nothing but what its one opening lets through. Ours is a vault, and its opening admits one hash-based signature, once.</p>
      </section>

      <div className="wrap" id="protocol" style={{ paddingTop: 'var(--gap)' }}>
        <div className="taf"><span className="taf-no">Taf. II</span><h2>Protocol</h2><span className="it dim">Version 1</span></div>
      </div>
      <section className="read" aria-label="Protocol specification" style={{ paddingTop: 'clamp(24px, 3vw, 50px)' }}>
        <p className="lead">Everything needed to check a coin, or to open a vault without this website. All hashes are SHA-256. The sign ‖ means that bytes are joined. Text is UTF-8 with no ending byte.</p>

        <h3>1. The Planck key</h3>
        <p>Start from 32 random bytes, called the entropy. Written as a BIP-39 phrase they give 24 words. HKDF-SHA256 turns them into every other secret, with the salt <code>planck.fun/v1</code>:</p>
        <Code>{`
slh seed    = HKDF(entropy, salt, info = "slh",                        L = 48)
vault sk_i  = HKDF(entropy, salt, info = "hohlraum/sk/"  ‖ u32be(i),   L = 32)
vault pub_i = HKDF(entropy, salt, info = "hohlraum/pub/" ‖ u32be(i),   L = 32)
`}</Code>
        <p>The slh seed makes an SLH-DSA-SHA2-128s key pair (FIPS 205). Its public key is 32 bytes, written <code>slhPk</code>. The Planck address is the short form people can read:</p>
        <Code>{`address = "h1" + base58( SHA256("planck.fun/addr/v1" ‖ slhPk)[0..20] )`}</Code>
        <p>In the browser the entropy is stored encrypted. The password goes through argon2id (64 MiB of memory, t = 3, p = 1). The result is the key for AES-256-GCM. The password protects this one copy. The phrase is the only way to recover the key.</p>
        <Note>A forgotten password is replaced by importing the 24 words again.</Note>

        <h3>2. Emission</h3>
        <p>Before a coin is created, the key signs a digest of what makes it this coin and no other. Text fields carry their length first, as two bytes, so that no two coins can share a digest by moving letters between fields.</p>
        <Code>{`
digest = SHA256( "planck.fun/emit/v1\\n"
               ‖ creator            32 bytes
               ‖ mint               32 bytes
               ‖ u16be(len) ‖ name
               ‖ u16be(len) ‖ symbol
               ‖ u16be(len) ‖ image )

sig    = SLH-DSA-SHA2-128s.sign(digest)      7,856 bytes
`}</Code>
        <p>The signature, the public key, the digest and the address of the registration document are pinned to IPFS inside the coin&rsquo;s metadata, under <code>planck</code>. To check it:</p>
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
        <p>The coloured strip on every plate is drawn from this digest. It is a picture, not a proof: two strips that look alike prove nothing.</p>

        <h3>3. Registration</h3>
        <p>Wallet and key point at each other. The key signs a statement that names the wallet; the document is pinned to IPFS. The wallet then signs a Solana memo that names the key and the document.</p>
        <Code>{`
statement = "planck.fun/register/v1\\n" ‖ wallet ‖ slhPk
memo      = planck:v1:key:<slhPkHex>:<cid>
`}</Code>
        <p>A memo counts only if the wallet itself signed the transaction. If a wallet has written several, the earliest one counts.</p>

        <h3>4. The Hohlraum</h3>
        <p>A vault is guarded by a Winternitz one-time signature, WOTS, with w = 16. A 32-byte digest is read as 64 digits from 0 to 15. Three more digits hold a checksum. That makes 67 chains of 15 steps. One step is:</p>
        <Code>{`F(pub, i, j, x) = SHA256( pub ‖ u8(i) ‖ u8(j) ‖ x )      chain i, step j`}</Code>
        <p>The start of chain <em>i</em> is <code>SHA256(sk ‖ u8(i))</code>. Walk each chain to its end and you have the public key. The vault is named after it:</p>
        <Code>{`
vaultId   = SHA256( pub ‖ pk_0 ‖ … ‖ pk_66 )
vault PDA = find_program_address( ["hohlraum", vaultId], program )
signature = pub ‖ x_0 ‖ … ‖ x_66                        2,176 bytes
`}</Code>
        <figure className="dark" style={{ padding: 'clamp(16px, 2vw, 30px)' }}><div className="wots" style={{ padding: 0 }}><WotsChains chain={66} seed="annalen" /></div><figcaption className="figcap"><b>Fig. 6 —</b>One signature. Each chain is walked as far as its digit says. The checker walks the rest.</figcaption></figure>
        <p>To withdraw, the key signs one digest that fixes everything: the program, the vault, who is paid, in what, how much, and which vault comes next.</p>
        <Code>{`
digest = SHA256( "planck.fun/hohlraum/withdraw/v1"
               ‖ programId ‖ vaultPda ‖ recipient
               ‖ mint            32 zero bytes for SOL
               ‖ u64le(amount)
               ‖ nextVaultId )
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
        <Note>Never use one phrase in two browsers at the same time.</Note>

        <h2 id="limits">What it does not protect</h2>
        <p>The program has not been audited, unless this site says otherwise.</p>
        <p>The mint, all trading, and everything else in your wallet still depend on ed25519, the elliptic-curve signature of Solana. A machine that breaks it could take those. It could not open a vault.</p>
        <p>pump.fun is outside this protocol. Its rules, its program and its fees are its own.</p>
        <p>A signature shows that a key approved a coin. It does not show that the coin is worth anything, or that the person is honest.</p>
      </section>
      <div className="wrap" style={{ paddingTop: 'var(--gap)' }}><p className="through" style={{ padding: 0 }}>Nature counts. So do we.</p></div>
    </article>
  );
}
