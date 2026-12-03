import { bigint, doublePrecision, index, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

/** Coins confirmed on chain. A cache and an index: everything here can be rebuilt from Solana and IPFS. */
export const coins = pgTable('coins', {
  mint: text('mint').primaryKey(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  description: text('description').notNull().default(''),
  image: text('image').notNull(),
  metadataUri: text('metadata_uri').notNull(),
  creator: text('creator').notNull(),
  /** Empty, like slhPk, for a platform coin launched without a quantum signature. */
  planckAddress: text('planck_address').notNull(),
  slhPk: text('slh_pk').notNull(),
  digest: text('digest').notNull(),
  twitter: text('twitter'),
  signature: text('signature').notNull(),
  slot: bigint('slot', { mode: 'number' }).notNull(),
  vaultPda: text('vault_pda'),
  sealedAmount: text('sealed_amount'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (t) => [
  index('coins_created_at_idx').on(t.createdAt),
  index('coins_creator_idx').on(t.creator),
  index('coins_planck_address_idx').on(t.planckAddress),
  uniqueIndex('coins_signature_idx').on(t.signature),
]);

/** Earliest registration memo of a wallet, as found on chain. */
export const identities = pgTable('identities', {
  wallet: text('wallet').primaryKey(),
  slhPk: text('slh_pk').notNull(),
  address: text('address').notNull(),
  cid: text('cid').notNull(),
  signature: text('signature').notNull(),
  slot: bigint('slot', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (t) => [index('identities_address_idx').on(t.address)]);

/** How far the history of each platform wallet has been read: the newest transaction that is fully handled. */
export const cursors = pgTable('cursors', {
  wallet: text('wallet').primaryKey(),
  signature: text('signature').notNull(),
  slot: bigint('slot', { mode: 'number' }).notNull(),
});

/** Trades on the bonding curve, read from the chain. A cache for the chart and the trade list. */
export const trades = pgTable('trades', {
  signature: text('signature').primaryKey(),
  mint: text('mint').notNull(),
  slot: bigint('slot', { mode: 'number' }).notNull(),
  at: timestamp('at', { withTimezone: true }).notNull(),
  side: text('side').notNull(), // buy | sell
  trader: text('trader').notNull(),
  lamports: bigint('lamports', { mode: 'number' }).notNull(),
  tokens: bigint('tokens', { mode: 'number' }).notNull(), // raw, 6 decimals
}, (t) => [index('trades_mint_at_idx').on(t.mint, t.at)]);

/** Market cap over time, one point each time the list is refreshed and the value has moved. */
export const ticks = pgTable('ticks', {
  mint: text('mint').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull(),
  cap: doublePrecision('cap').notNull(), // SOL
}, (t) => [primaryKey({ columns: [t.mint, t.at] }), index('ticks_at_idx').on(t.at)]);
