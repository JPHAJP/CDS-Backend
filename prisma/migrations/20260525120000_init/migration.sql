CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE "Role" AS ENUM ('admin', 'voluntarios', 'personal', 'servicio_social', 'visitas', 'familiares', 'donantes', 'proveedores');
CREATE TYPE "AuthorizationStatus" AS ENUM ('pending', 'authorized', 'unauthorized');
CREATE TYPE "AccessType" AS ENUM ('entry', 'exit');
CREATE TYPE "AuditAction" AS ENUM ('login_success', 'login_failed', 'logout', 'refresh_reused', 'user_registered', 'user_authorized', 'user_rejected', 'user_unauthorized', 'user_reauthorized', 'identification_viewed', 'qr_scanned', 'manual_exit');

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "email" VARCHAR(320) NOT NULL,
  "password_hash" VARCHAR(255) NOT NULL,
  "nombre_completo" VARCHAR(100) NOT NULL,
  "apellidos" VARCHAR(100) NOT NULL,
  "direccion" VARCHAR(255) NOT NULL,
  "edad" INTEGER NOT NULL,
  "telefono" VARCHAR(20) NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'voluntarios',
  "is_authorized" BOOLEAN NOT NULL DEFAULT false,
  "authorization_status" "AuthorizationStatus" NOT NULL DEFAULT 'pending',
  "authorization_info" TEXT NOT NULL DEFAULT 'Pendiente de autorizacion',
  "foto_identificacion_path" VARCHAR(512),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "authorized_at" TIMESTAMPTZ(6),
  "unauthorized_at" TIMESTAMPTZ(6),
  "authorized_by_id" UUID,
  "unauthorized_by_id" UUID,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "users_edad_check" CHECK ("edad" >= 18 AND "edad" <= 120),
  CONSTRAINT "users_authorization_consistency_check" CHECK (
    ("authorization_status" = 'authorized' AND "is_authorized" = true)
    OR ("authorization_status" <> 'authorized' AND "is_authorized" = false)
  )
);

CREATE TABLE "refresh_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "family_id" UUID NOT NULL,
  "user_agent" VARCHAR(512),
  "ip_address" VARCHAR(64),
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  "replaced_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refresh_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "authorization_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "status" "AuthorizationStatus" NOT NULL,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "authorization_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "qr_codes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "qr_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "access_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "qr_code_id" UUID NOT NULL,
  "access_type" "AccessType" NOT NULL,
  "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes" TEXT,
  "is_manual" BOOLEAN NOT NULL DEFAULT false,
  "manual_by_admin_id" UUID,
  CONSTRAINT "access_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "action" "AuditAction" NOT NULL,
  "actor_user_id" UUID,
  "target_user_id" UUID,
  "ip_address" VARCHAR(64),
  "user_agent" VARCHAR(512),
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_role_idx" ON "users"("role");
CREATE INDEX "users_authorization_status_idx" ON "users"("authorization_status");
CREATE INDEX "users_created_at_idx" ON "users"("created_at");
CREATE INDEX "users_authorized_by_id_idx" ON "users"("authorized_by_id");
CREATE INDEX "users_unauthorized_by_id_idx" ON "users"("unauthorized_by_id");
CREATE INDEX "users_pending_created_at_idx" ON "users"("created_at") WHERE "authorization_status" = 'pending';

CREATE UNIQUE INDEX "refresh_sessions_token_hash_key" ON "refresh_sessions"("token_hash");
CREATE INDEX "refresh_sessions_user_id_idx" ON "refresh_sessions"("user_id");
CREATE INDEX "refresh_sessions_family_id_idx" ON "refresh_sessions"("family_id");
CREATE INDEX "refresh_sessions_expires_at_idx" ON "refresh_sessions"("expires_at");

CREATE INDEX "authorization_events_user_id_created_at_idx" ON "authorization_events"("user_id", "created_at");
CREATE INDEX "authorization_events_actor_id_idx" ON "authorization_events"("actor_id");

CREATE UNIQUE INDEX "qr_codes_code_key" ON "qr_codes"("code");
CREATE INDEX "qr_codes_expires_at_idx" ON "qr_codes"("expires_at");
CREATE INDEX "qr_codes_is_active_expires_at_idx" ON "qr_codes"("is_active", "expires_at");

CREATE INDEX "access_logs_user_id_idx" ON "access_logs"("user_id");
CREATE INDEX "access_logs_timestamp_idx" ON "access_logs"("timestamp");
CREATE INDEX "access_logs_user_id_timestamp_idx" ON "access_logs"("user_id", "timestamp");
CREATE INDEX "access_logs_access_type_idx" ON "access_logs"("access_type");

CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");
CREATE INDEX "audit_logs_actor_user_id_idx" ON "audit_logs"("actor_user_id");
CREATE INDEX "audit_logs_target_user_id_idx" ON "audit_logs"("target_user_id");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

ALTER TABLE "users" ADD CONSTRAINT "users_authorized_by_id_fkey" FOREIGN KEY ("authorized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_unauthorized_by_id_fkey" FOREIGN KEY ("unauthorized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "refresh_sessions" ADD CONSTRAINT "refresh_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "authorization_events" ADD CONSTRAINT "authorization_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "authorization_events" ADD CONSTRAINT "authorization_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_qr_code_id_fkey" FOREIGN KEY ("qr_code_id") REFERENCES "qr_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_manual_by_admin_id_fkey" FOREIGN KEY ("manual_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

