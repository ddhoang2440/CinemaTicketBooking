import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.withSchema('core').alterTable('users', (table) => {
    table.string('google_sub', 255).nullable().unique({ indexName: 'uq_users_google_sub' });
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.withSchema('core').alterTable('users', (table) => {
    table.dropUnique(['google_sub'], 'uq_users_google_sub');
    table.dropColumn('google_sub');
  });
}
