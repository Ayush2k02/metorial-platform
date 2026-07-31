import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads the datasource URL from the schema's env()
// reference when running CLI commands; it must be provided via a
// prisma.config.ts. migrate.ts passes --schema explicitly, so only the
// datasource URL is needed here.
export default defineConfig({
  datasource: {
    url: process.env.DATABASE_URL
  }
});
