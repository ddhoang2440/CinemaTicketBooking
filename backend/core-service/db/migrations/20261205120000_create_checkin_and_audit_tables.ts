import type { Knex } from 'knex';

/**
 * OP-01 — Migration: core.ticket_checkins & core.audit_logs
 * Owner: TV5 (Võ Minh Huy)
 *
 * ERD §2.1:
 *   ticket_checkins { id UUID PK, ticket_id UUID UNIQUE FK, staff_id UUID FK, showtime_id UUID FK, checked_in_at TIMESTAMPTZ }
 *   audit_logs { id UUID PK, actor_id UUID nullable FK, action VARCHAR, target_id UUID nullable, metadata_redacted JSONB, at TIMESTAMPTZ }
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.withSchema('core').createTable('ticket_checkins', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('ticket_id').notNullable();
    table.uuid('staff_id').notNullable();
    table.uuid('showtime_id').notNullable();
    table.timestamp('checked_in_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table
      .foreign('ticket_id', 'fk_ticket_checkins_ticket')
      .references('id')
      .inTable('core.tickets')
      .onDelete('RESTRICT');
    table
      .foreign('staff_id', 'fk_ticket_checkins_staff')
      .references('id')
      .inTable('core.users')
      .onDelete('RESTRICT');
    table
      .foreign('showtime_id', 'fk_ticket_checkins_showtime')
      .references('id')
      .inTable('core.showtimes')
      .onDelete('RESTRICT');

    table.unique(['ticket_id'], { indexName: 'uq_ticket_checkins_ticket_id' });
    table.index(['showtime_id'], 'idx_ticket_checkins_showtime_id');
    table.index(['staff_id'], 'idx_ticket_checkins_staff_id');
    table.index(['checked_in_at'], 'idx_ticket_checkins_checked_in_at');
  });

  await knex.schema.withSchema('core').createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('actor_id').nullable();
    table.string('action', 100).notNullable();
    table.uuid('target_id').nullable();
    table.jsonb('metadata_redacted').notNullable().defaultTo('{}');
    table.timestamp('at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table
      .foreign('actor_id', 'fk_audit_logs_actor')
      .references('id')
      .inTable('core.users')
      .onDelete('SET NULL');

    table.index(['actor_id'], 'idx_audit_logs_actor_id');
    table.index(['action'], 'idx_audit_logs_action');
    table.index(['at'], 'idx_audit_logs_at');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.withSchema('core').dropTableIfExists('audit_logs');
  await knex.schema.withSchema('core').dropTableIfExists('ticket_checkins');
}
