CREATE TABLE "guest_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guest_receipt_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"quantity" numeric(8, 3) DEFAULT '1' NOT NULL,
	"unit" text DEFAULT 'each' NOT NULL,
	"unit_price_cents" integer,
	"price_cents" integer NOT NULL,
	"ondevai_request_code" text,
	"ondevai_item_id" integer,
	"match_state" text,
	CONSTRAINT "guest_lines_quantity_positive" CHECK ("guest_lines"."quantity" > 0),
	CONSTRAINT "guest_lines_ondevai_pair" CHECK (("guest_lines"."ondevai_request_code" is null) = ("guest_lines"."ondevai_item_id" is null))
);
--> statement-breakpoint
CREATE TABLE "guest_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" text NOT NULL,
	"store_name" text,
	"purchase_date" date,
	"purchase_time" time,
	"total_cents" integer,
	"photo_path" text,
	"status" text DEFAULT 'reading' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"delete_after" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "guest_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"helper_email" text NOT NULL,
	"requests" jsonb NOT NULL,
	"return_url" text NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"link_expires_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	CONSTRAINT "guest_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "guest_sessions_expiry_when_opened" CHECK (("guest_sessions"."opened_at" is null) = ("guest_sessions"."expires_at" is null))
);
--> statement-breakpoint
CREATE TABLE "ondevai_connections" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"ondevai_email" text NOT NULL,
	"first_name" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ondevai_connections_connection_id_unique" UNIQUE("connection_id"),
	CONSTRAINT "ondevai_connections_ondevai_email_unique" UNIQUE("ondevai_email")
);
--> statement-breakpoint
CREATE TABLE "ondevai_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"send_id" text NOT NULL,
	"receipt_id" uuid,
	"guest_receipt_id" uuid,
	"request_code" text NOT NULL,
	"status" text DEFAULT 'sending' NOT NULL,
	"last_error_code" text,
	"last_error_message" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ondevai_sends_one_receipt" CHECK (("ondevai_sends"."receipt_id" is null) <> ("ondevai_sends"."guest_receipt_id" is null))
);
--> statement-breakpoint
CREATE TABLE "receipt_ondevai_requests" (
	"receipt_id" uuid NOT NULL,
	"request_code" text NOT NULL,
	"request" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_ondevai_requests_receipt_id_request_code_pk" PRIMARY KEY("receipt_id","request_code")
);
--> statement-breakpoint
ALTER TABLE "readings" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "quantity" numeric(8, 3) DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "unit" text DEFAULT 'each' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "unit_price_cents" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "brand" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "split_from_item_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "ondevai_request_code" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "ondevai_item_id" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "match_state" text;--> statement-breakpoint
ALTER TABLE "readings" ADD COLUMN "helper_email" text;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "purchase_time" time;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "time_unclear" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_lines" ADD CONSTRAINT "guest_lines_guest_receipt_id_guest_receipts_id_fk" FOREIGN KEY ("guest_receipt_id") REFERENCES "public"."guest_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_receipts" ADD CONSTRAINT "guest_receipts_session_id_guest_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."guest_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ondevai_connections" ADD CONSTRAINT "ondevai_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ondevai_sends" ADD CONSTRAINT "ondevai_sends_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ondevai_sends" ADD CONSTRAINT "ondevai_sends_guest_receipt_id_guest_receipts_id_fk" FOREIGN KEY ("guest_receipt_id") REFERENCES "public"."guest_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_ondevai_requests" ADD CONSTRAINT "receipt_ondevai_requests_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_lines_receipt" ON "guest_lines" USING btree ("guest_receipt_id");--> statement-breakpoint
CREATE INDEX "guest_sessions_helper" ON "guest_sessions" USING btree ("helper_email","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ondevai_sends_send_request" ON "ondevai_sends" USING btree ("send_id","request_code");--> statement-breakpoint
CREATE INDEX "ondevai_sends_request" ON "ondevai_sends" USING btree ("request_code");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_split_from_item_id_items_id_fk" FOREIGN KEY ("split_from_item_id") REFERENCES "public"."items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_ondevai_request" ON "items" USING btree ("ondevai_request_code");--> statement-breakpoint
CREATE INDEX "readings_helper_started" ON "readings" USING btree ("helper_email","started_at");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_quantity_positive" CHECK ("items"."quantity" > 0);--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_split_each_only" CHECK ("items"."split_from_item_id" is null or "items"."unit" = 'each');--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_ondevai_pair" CHECK (("items"."ondevai_request_code" is null) = ("items"."ondevai_item_id" is null));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_ondevai_no_category" CHECK ("items"."ondevai_request_code" is null or ("items"."category_id" is null and "items"."proposed_category" is null));--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_one_reader" CHECK (("readings"."user_id" is null) <> ("readings"."helper_email" is null));--> statement-breakpoint
ALTER TABLE "ondevai_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "receipt_ondevai_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ondevai_sends" ENABLE ROW LEVEL SECURITY;
