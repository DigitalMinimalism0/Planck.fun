import type { Metadata } from 'next';
import { AdminIsland } from '@/components/islands';
import './admin.css';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

/** Not in the menu. The page itself is public; everything it does is checked on the server against the admin wallets. */
export default function AdminPage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>Admin</h1><p>Claim fees, list platform coins, and choose what the board shows.</p></div>
      <AdminIsland />
    </div>
  );
}
