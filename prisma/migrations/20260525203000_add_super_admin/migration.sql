ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'admin_promoted';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'admin_demoted';

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "is_super_admin" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "users_is_super_admin_idx" ON "users"("is_super_admin");
