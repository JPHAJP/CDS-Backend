CREATE TYPE "RequiredDocumentKey" AS ENUM ('manual_voluntariado', 'aviso_privacidad_qr', 'reglamento_qr');

CREATE TABLE "user_document_acceptances" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "document_key" "RequiredDocumentKey" NOT NULL,
  "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_document_acceptances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_document_acceptances_user_id_document_key_key"
ON "user_document_acceptances"("user_id", "document_key");

CREATE INDEX "user_document_acceptances_user_id_idx"
ON "user_document_acceptances"("user_id");

ALTER TABLE "user_document_acceptances"
ADD CONSTRAINT "user_document_acceptances_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
