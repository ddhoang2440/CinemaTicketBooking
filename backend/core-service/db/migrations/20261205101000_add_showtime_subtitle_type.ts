import type { Knex } from 'knex';

/**
 * SH-01 Extension: Add subtitle_type to core.showtimes ('subtitled' | 'dubbed' | 'original')
 * Owner: TV3
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE core.showtimes
      ADD COLUMN IF NOT EXISTS subtitle_type VARCHAR(30) NULL
  `);

  await knex.raw(`
    ALTER TABLE core.showtimes
      DROP CONSTRAINT IF EXISTS chk_showtimes_subtitle_type
  `);

  await knex.raw(`
    ALTER TABLE core.showtimes
      ADD CONSTRAINT chk_showtimes_subtitle_type
      CHECK (subtitle_type IS NULL OR subtitle_type IN ('subtitled', 'dubbed', 'original'))
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE core.showtimes
      DROP CONSTRAINT IF EXISTS chk_showtimes_subtitle_type
  `);

  await knex.raw(`
    ALTER TABLE core.showtimes
      DROP COLUMN IF EXISTS subtitle_type
  `);
}

