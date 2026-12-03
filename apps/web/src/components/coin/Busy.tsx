'use client';
import { useLinkStatus } from 'next/link';

/** Shows that a click was taken while the coin page is on its way. */
export function Busy() {
  const { pending } = useLinkStatus();
  return <i className="busy" data-on={pending || undefined} aria-hidden="true" />;
}
