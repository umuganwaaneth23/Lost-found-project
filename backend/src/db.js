const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');

function createPostgresSslOptions(env = process.env) {
  if (env.PG_SSL !== 'true') return undefined;

  const options = { rejectUnauthorized: true };
  if (env.PG_SSL_CA) options.ca = env.PG_SSL_CA.replace(/\\n/g, '\n');
  return options;
}

function createPostgresPoolConfig(env = process.env) {
  let connectionString = env.DATABASE_URL;
  let enableChannelBinding = false;
  if (connectionString) {
    const url = new URL(connectionString);
    enableChannelBinding = url.searchParams.get('channel_binding') === 'require';
    url.searchParams.delete('channel_binding');
    // Let the explicit TLS settings below control verification and the trusted CA.
    if (env.PG_SSL === 'true' && url.searchParams.get('sslmode') === 'require') {
      url.searchParams.delete('sslmode');
    }
    connectionString = url.toString();
  }

  const connectionConfig = connectionString
    ? { connectionString, enableChannelBinding }
    : {
      host: env.DB_HOST || '127.0.0.1',
      port: Number(env.DB_PORT || 5432),
      database: env.DB_NAME || 'claimback',
      user: env.DB_USER || 'postgres',
      password: env.DB_PASSWORD || '',
    };

  const config = {
    ...connectionConfig,
    max: Number(env.DB_CONNECTION_LIMIT || 10),
  };
  const ssl = createPostgresSslOptions(env);
  if (ssl) config.ssl = ssl;
  return config;
}

function createPostgresPool(env = process.env) {
  return new Pool(createPostgresPoolConfig(env));
}

function postgresPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizePrismaRows(rows) {
  return rows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      if (typeof value === 'bigint') return [key, Number(value)];
      if (value instanceof Date) {
        const formatted = /(^|_)date$/i.test(key)
          ? value.toISOString().slice(0, 10)
          : value.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
        return [key, formatted];
      }
      return [key, value];
    }),
  ));
}

function createPrismaAdapter(prisma) {
  async function queryRows(sql, parameters) {
    const rows = await prisma.$queryRawUnsafe(postgresPlaceholders(sql), ...parameters);
    return normalizePrismaRows(rows);
  }

  return {
    async query(sql, parameters = []) {
      return [await queryRows(sql, parameters), []];
    },
    async execute(sql, parameters = []) {
      if (/^\s*SELECT\b|\bRETURNING\b/i.test(sql)) {
        const rows = await queryRows(sql, parameters);
        return [rows, { affectedRows: rows.length }];
      }
      const affectedRows = await prisma.$executeRawUnsafe(postgresPlaceholders(sql), ...parameters);
      return [[], { affectedRows }];
    },
    end: () => prisma.$disconnect(),
  };
}

function createPool(env = process.env) {
  const postgresPool = createPostgresPool(env);
  const prisma = new PrismaClient({ adapter: new PrismaPg(postgresPool) });
  return createPrismaAdapter(prisma);
}

async function checkDatabaseConnection(pool) {
  for (const table of ['users', 'items', 'matches', 'notifications', 'activity_logs', 'admin_actions']) {
    await pool.query(`SELECT 1 FROM "${table}" LIMIT 0`);
  }
}

module.exports = {
  createPrismaAdapter,
  checkDatabaseConnection,
  createPool,
  createPostgresPool,
  createPostgresPoolConfig,
  createPostgresSslOptions,
  normalizePrismaRows,
  postgresPlaceholders,
};
