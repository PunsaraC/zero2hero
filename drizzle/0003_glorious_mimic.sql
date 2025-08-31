ALTER TABLE "collectors" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "collectors" CASCADE;--> statement-breakpoint
ALTER TABLE "collected_wastes" DROP CONSTRAINT "collected_wastes_collector_id_collectors_id_fk";
--> statement-breakpoint
ALTER TABLE "reports" DROP CONSTRAINT "reports_collector_id_collectors_id_fk";
--> statement-breakpoint
ALTER TABLE "collected_wastes" ADD CONSTRAINT "collected_wastes_collector_id_users_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_collector_id_users_id_fk" FOREIGN KEY ("collector_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;