'use client';
import { useCallback, useEffect, useState } from 'react';
import { encodeFunctionData, formatEther } from 'viem';
import { ponsEscrow } from '../evm/abi';
import { PONS_ESCROW } from '../evm/pons';
import { reader, readableEvm, send, useEvmWallet } from './evm';

/** What Pons holds for the creator. Flap pays a trade tax straight to the creator, so there is nothing to claim there. */
export function useEvmFees() {
  const { address: me } = useEvmWallet();
  const [wei, setWei] = useState<bigint | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setWei(null); setError(null);
    if (!me) return;
    try { setWei(await reader('robinhood').readContract({ address: PONS_ESCROW, abi: ponsEscrow, functionName: 'balanceOf', args: [me] })); } catch (e) { setError(readableEvm(e)); setWei(0n); }
  }, [me]);
  useEffect(() => { void refresh(); }, [refresh]);
  const claim = async () => {
    setBusy(true); setError(null);
    try { await send('robinhood', { to: PONS_ESCROW, value: 0n, data: encodeFunctionData({ abi: ponsEscrow, functionName: 'claim' }) }); await refresh(); } catch (e) { setError(readableEvm(e)); } finally { setBusy(false); }
  };
  return { wei, text: wei === null ? '' : formatEther(wei), busy, error, claim, refresh };
}
