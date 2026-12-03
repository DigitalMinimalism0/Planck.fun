'use client';
import { Component, Suspense, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppProviders } from '@/lib/client/providers';
import { Failed } from '@/components/ui/bits';
import { useSlots, type Slot } from './registry';

function Ready({ slot, children }: { slot: Slot; children: ReactNode }) { const { ready } = slot; useEffect(() => ready(), [ready]); return children; }

class Boundary extends Component<{ slot: Slot; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message || 'Unknown error.' }; }
  componentDidCatch() { this.props.slot.ready(); }
  render() { return this.state.error ? <Failed detail={this.state.error} retry={() => this.setState({ error: null })} /> : this.props.children; }
}

export default function WalletRoot() {
  const slots = useSlots();
  return (
    <AppProviders>
      {slots.map((s) => createPortal(
        <Boundary slot={s}><Suspense fallback={null}><Ready slot={s}><s.Comp {...s.props} /></Ready></Suspense></Boundary>, s.el, String(s.id),
      ))}
    </AppProviders>
  );
}
