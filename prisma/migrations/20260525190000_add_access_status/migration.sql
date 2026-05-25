ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_inside" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "users_is_inside_idx" ON "users"("is_inside");
