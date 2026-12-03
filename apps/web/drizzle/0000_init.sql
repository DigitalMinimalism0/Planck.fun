CREATE TABLE "coins" (
	"mint" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"symbol" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image" text NOT NULL,
	"metadata_uri" text NOT NULL,
	"creator" text NOT NULL,
	"planck_address" text NOT NULL,
	"slh_pk" text NOT NULL,
	"digest" text NOT NULL,
	"twitter" text,
	"signature" text NOT NULL,
	"slot" bigint NOT NULL,
	"vault_pda" text,
	"sealed_amount" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identities" (
	"wallet" text PRIMARY KEY NOT NULL,
	"slh_pk" text NOT NULL,
	"address" text NOT NULL,
	"cid" text NOT NULL,
	"signature" text NOT NULL,
	"slot" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "coins_created_at_idx" ON "coins" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "coins_creator_idx" ON "coins" USING btree ("creator");--> statement-breakpoint
CREATE INDEX "coins_planck_address_idx" ON "coins" USING btree ("planck_address");--> statement-breakpoint
CREATE UNIQUE INDEX "coins_signature_idx" ON "coins" USING btree ("signature");--> statement-breakpoint
CREATE INDEX "identities_address_idx" ON "identities" USING btree ("address");