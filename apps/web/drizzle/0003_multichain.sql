ALTER TABLE "coins" ADD COLUMN "chain" text DEFAULT 'solana' NOT NULL;--> statement-breakpoint
ALTER TABLE "coins" ADD COLUMN "salt" text;--> statement-breakpoint
CREATE INDEX "coins_salt_idx" ON "coins" USING btree ("salt");