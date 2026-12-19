import knex from 'knex';
import config from '../../knexfile.js';
import { seed as seedDemoUsers } from './02_demo_users.js';
import { seed as seedDemoShowtimes } from './03_showtimes_demo.js';

const db = knex(config);

try {
  await seedDemoUsers(db);
  await seedDemoShowtimes(db);
  console.log('Demo seeds (02_demo_users, 03_showtimes_demo) completed successfully.');
} finally {
  await db.destroy();
}
