/** A dot drawing from /art. Decorative: the words next to it say the same. */
export const Dot = ({ n, size = 56 }: { n: 'coin' | 'vault' | 'key' | 'verify' | 'prism' | 'wave' | 'wallet' | 'atom' | 'time'; size?: number }) => <img className="dotart" src={`/art/i-${n}.webp`} width={size} height={size} alt="" loading={size > 150 ? 'eager' : 'lazy'} />;
/** A black ink plate printed on the paper. */
export const Ink = ({ n, w, h, alt = '', className = '', eager }: { n: string; w: number; h: number; alt?: string; className?: string; eager?: boolean }) => <img className={`ink ${className}`} src={`/art/${n}.webp`} width={w} height={h} alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} />;
