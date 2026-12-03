import { bigint, index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

/** Coins confirmed on chain. A cache and an index: everything here can be rebuilt from Solana and IPFS. */
export const coins = pgTable('coins', {
  mint: text('mint').primaryKey(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  description: text('description').notNull().default(''),
  image: text('image').notNull(),
  metadataUri: text('metadata_uri').notNull(),
  creator: text('creator').notNull(),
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
