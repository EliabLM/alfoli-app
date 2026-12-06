import { defineConfig } from 'prisma/config';

// Migrations run as the owner of the tables (DATABASE_URL). The app connects
// with DATABASE_URL_APP, a role that does not own them (see src/server/db.ts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
