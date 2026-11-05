import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.structured_document_conversions
    DROP CONSTRAINT structured_document_conversions_input_ck,
    ADD CONSTRAINT structured_document_conversions_input_ck CHECK (
      input_kind IN ('text-plain', 'docx', 'text-pdf', 'xlsx', 'csv', 'ocr-layout')
    )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM business.structured_document_conversions
      WHERE input_kind = 'text-plain'
    )
      THEN RAISE EXCEPTION 'plain text conversions require a compatible restore point';
    END IF;
  END $$`.execute(db);
  await sql`ALTER TABLE business.structured_document_conversions
    DROP CONSTRAINT structured_document_conversions_input_ck,
    ADD CONSTRAINT structured_document_conversions_input_ck CHECK (
      input_kind IN ('docx', 'text-pdf', 'xlsx', 'csv', 'ocr-layout')
    )
  `.execute(db);
}
