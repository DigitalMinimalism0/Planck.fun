CREATE TABLE "ticks" (
	"mint" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"cap" double precision NOT NULL,
	CONSTRAINT "ticks_mint_at_pk" PRIMARY KEY("mint","at")
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"signature" text PRIMARY KEY NOT NULL,
	"mint" text NOT NULL,
	"slot" bigint NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"side" text NOT NULL,
	"trader" text NOT NULL,
	"lamports" bigint NOT NULL,
	"tokens" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ticks_at_idx" ON "ticks" USING btree ("at");--> statement-breakpoint
CREATE INDEX "trades_mint_at_idx" ON "trades" USING btree ("mint","at");