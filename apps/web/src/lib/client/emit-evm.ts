'use client';
import { useCallback, useState } from 'react';
import { decodeFunctionData, formatEther, type Address, type Hex } from 'viem';
import { CHAINS, isEvmChain, type EvmChain } from '../chains';
import { FLAP, flapLaunch } from '../evm/flap';
import { PONS, ponsLaunch, ponsTerms } from '../evm/pons';
import { flapPortal, ponsFactory } from '../evm/abi';
import { readLaunch } from '../evm/proof';
import { quoteFirst } from '../evm/first';
import type { EmitForm, EmitProgress } from '../types';
import { post, retry } from './api';
import { onChain, reader, readableEvm, send, useEvmWallet } from './evm';
import type { Signed } from './presign';
import { rawOf } from './units';

const IDLE: EmitProgress = { stage: 'idle', message: '' };
export const weiOf = (text: string) => rawOf(text, 18);

export function useEmitEvm(signed: () => Promise<Signed>) {
  const w = useEvmWallet(), me = w.address;
  const [progress, set] = useState<EmitProgress>(IDLE);

  const quote = useCallback(async (chain: EvmChain, text: string, taxBps: number) => {
    const wei = weiOf(text);
    return wei ? { tokens: (quoteFirst(chain, wei, taxBps) / 10n ** 12n).toString() } : null;
  }, []);

  const emit = useCallback(async (form: EmitForm): Promise<{ mint: string } | null> => {
    let stage: EmitProgress = IDLE;
    const step = (p: EmitProgress) => { stage = p; set(p); };
    const chain = form.chain;
    try {
      if (!isEvmChain(chain)) throw new Error('Wrong chain.');
      if (!me) throw new Error('Connect a wallet first.');
      const i = CHAINS[chain], firstBuy = weiOf(form.firstBuy), name = form.name.trim(), symbol = form.symbol.trim();
      if (firstBuy === null) throw new Error(`The first buy is not a plain number of ${i.coin}.`);
      const c = reader(chain);
      const terms = chain === 'robinhood' ? await ponsTerms(c) : null;
      const have = await c.getBalance({ address: me }).catch(() => null), need = firstBuy + (terms?.fee ?? 0n);
      if (have !== null && have <= need) throw new Error(`You need more than ${Number(Number(formatEther(need)).toPrecision(4))} ${i.coin} on ${i.name}, and a little for the network. This wallet has ${Number(Number(formatEther(have)).toPrecision(4))} ${i.coin}.`);

      step({ stage: 'signing', message: 'Signing your coin.' });
      const s = await signed();
      if (!s.salt) throw new Error('The signature is for another chain. Try again.');

      step({ stage: 'pinning', message: chain === 'bsc' ? 'Handing the picture to Flap.' : 'Saving the proof.' });
      const prep = await post<{ proof: string; image: string; website: string; meta: string }>('/api/emit/prepare-evm', {
        chain, creator: me, name, symbol, description: form.description.trim(), twitter: form.twitter.trim(), imageCid: s.imageCid, slhPk: s.slhPk, sig: s.sig, salt: s.salt,
      });

      step({ stage: 'building', message: 'Preparing the transaction.' });
      await onChain(chain);
      const salt = `0x${s.salt}` as Hex;
      const call = chain === 'bsc'
        ? flapLaunch({ name, symbol, meta: prep.meta, salt, creator: me, firstBuy, taxBps: form.taxBps })
        : ponsLaunch({ name, symbol, logo: prep.image, description: form.description.trim(), twitter: form.twitter.trim(), website: prep.website, creator: me, salt, taxBps: form.taxBps, firstBuy, ...terms! });
      // Try it without sending, so that a refusal has a reason.
      await c.simulateContract(simulation(chain, call.data, call.value, me));

      step({ stage: 'wallet', message: 'Approve in your wallet.' });
      const hash = await send(chain, call, (h) => step({ stage: 'sending', message: 'Creating the coin.', signature: h }));
      const l = await retry(async () => { const x = await readLaunch(c, chain, hash); if (!x) throw new Error('Not visible yet.'); return x; }, 8, 1500);

      step({ stage: 'confirming', message: 'Adding the coin to the board.', mint: l.token, signature: hash });
      const listed = await retry(() => post('/api/emit/confirm-evm', { chain, hash, proof: prep.proof }), 6, 3000).then(() => true, () => false);
      step({ stage: 'done', mint: l.token, signature: hash, message: listed ? 'Your coin is live.' : `Your coin is live on ${i.name}, but it could not be added to the board. Keep the address.` });
      return { mint: l.token };
    } catch (e) {
      set({ ...stage, stage: 'failed', message: 'The launch stopped.', error: readableEvm(e) });
      return null;
    }
  }, [me, signed]);

  return { progress, emit, quote, reset: useCallback(() => set(IDLE), []) };
}

/** The same call as a simulation, with the launchpad's own error names. */
function simulation(chain: EvmChain, data: Hex, value: bigint, account: Address): any {
  const abi: any = chain === 'bsc' ? flapPortal : ponsFactory, f: any = decodeFunctionData({ abi, data });
  return { address: chain === 'bsc' ? FLAP : PONS, abi, functionName: f.functionName, args: f.args, value, account };
}
