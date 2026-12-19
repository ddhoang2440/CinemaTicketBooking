import type { Knex } from 'knex';

/**
 * CA-03 Extension (W3 UI/API Sync):
 *   - core.movies: backdrop_url, genre, director, cast_list, trailer_url, formats, is_hot
 *   - core.cinemas: latitude, longitude (both NULL or both valid WGS-84 coordinates)
 * Note: core.users.phone already exists in 20261119153918_create_users_table.ts.
 * Owner: TV2 (Nguyễn Bá Quốc Học)
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE core.movies
      ADD COLUMN IF NOT EXISTS backdrop_url VARCHAR(500) NULL,
      ADD COLUMN IF NOT EXISTS genre VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS director VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS cast_list TEXT NULL,
      ADD COLUMN IF NOT EXISTS trailer_url VARCHAR(500) NULL,
      ADD COLUMN IF NOT EXISTS formats TEXT[] NOT NULL DEFAULT ARRAY['2D']::text[],
      ADD COLUMN IF NOT EXISTS is_hot BOOLEAN NOT NULL DEFAULT FALSE
  `);

  await knex.raw(`
    ALTER TABLE core.movies
      DROP CONSTRAINT IF EXISTS chk_movies_formats
  `);

  await knex.raw(`
    ALTER TABLE core.movies
      ADD CONSTRAINT chk_movies_formats
        CHECK (
          cardinality(formats) >= 1
          AND formats <@ ARRAY['2D', '3D', 'IMAX', '4DX']::text[]
        )
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_movies_is_hot ON core.movies (is_hot)
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_movies_genre ON core.movies (genre)
  `);

  await knex.raw(`
    ALTER TABLE core.cinemas
      ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL,
      ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL
  `);

  await knex.raw(`
    ALTER TABLE core.cinemas
      DROP CONSTRAINT IF EXISTS chk_cinemas_coordinates_pair
  `);

  await knex.raw(`
    ALTER TABLE core.cinemas
      ADD CONSTRAINT chk_cinemas_coordinates_pair
        CHECK (
          (latitude IS NULL AND longitude IS NULL)
          OR (
            latitude IS NOT NULL
            AND longitude IS NOT NULL
            AND latitude BETWEEN -90 AND 90
            AND longitude BETWEEN -180 AND 180
          )
        )
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE core.cinemas
      DROP CONSTRAINT IF EXISTS chk_cinemas_coordinates_pair
  `);

  await knex.raw(`
    ALTER TABLE core.cinemas
      DROP COLUMN IF EXISTS latitude,
      DROP COLUMN IF EXISTS longitude
  `);

  await knex.raw(`DROP INDEX IF EXISTS core.idx_movies_genre`);
  await knex.raw(`DROP INDEX IF EXISTS core.idx_movies_is_hot`);

  await knex.raw(`
    ALTER TABLE core.movies
      DROP CONSTRAINT IF EXISTS chk_movies_formats
  `);

  await knex.raw(`
    ALTER TABLE core.movies
      DROP COLUMN IF EXISTS backdrop_url,
      DROP COLUMN IF EXISTS genre,
      DROP COLUMN IF EXISTS director,
      DROP COLUMN IF EXISTS cast_list,
      DROP COLUMN IF EXISTS trailer_url,
      DROP COLUMN IF EXISTS formats,
      DROP COLUMN IF EXISTS is_hot
  `);
}
