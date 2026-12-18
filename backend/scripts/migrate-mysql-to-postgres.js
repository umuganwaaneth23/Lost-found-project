require('../src/config');
const mysql = require('mysql2/promise');
const { createPostgresPool } = require('../src/db');

const TABLES = [
  {
    name: 'users',
    id: 'user_id',
    columns: ['user_id', 'full_name', 'email', 'phone', 'password', 'role', 'account_status', 'created_at', 'updated_at'],
  },
  {
    name: 'items',
    id: 'item_id',
    columns: ['item_id', 'user_id', 'item_name', 'category', 'report_type', 'description', 'location', 'item_date', 'image_path', 'status', 'created_at', 'updated_at'],
  },
  {
    name: 'matches',
    id: 'match_id',
    columns: ['match_id', 'lost_item_id', 'found_item_id', 'match_score', 'finder_response', 'admin_status', 'created_at', 'updated_at'],
  },
  {
    name: 'notifications',
    id: 'notification_id',
    columns: ['notification_id', 'user_id', 'title', 'message', 'is_read', 'created_at'],
  },
  {
    name: 'activity_logs',
    id: 'log_id',
    columns: ['log_id', 'user_id', 'action', 'description', 'created_at'],
  },
  {
    name: 'admin_actions',
    id: 'action_id',
    columns: ['action_id', 'admin_id', 'target_user_id', 'target_item_id', 'action_type', 'reason', 'created_at'],
  },
];

async function copyMySqlData(source, target) {
  await target.query('LOCK TABLE users, items, matches, notifications, activity_logs, admin_actions IN ACCESS EXCLUSIVE MODE');

  for (const table of TABLES) {
    const { rows } = await target.query(`SELECT EXISTS (SELECT 1 FROM "${table.name}") AS has_rows`);
    if (rows[0].has_rows) {
      throw new Error(`Target PostgreSQL table "${table.name}" is not empty; migration stopped without copying data.`);
    }
  }

  const migrated = {};
  for (const table of TABLES) {
    const [rows] = await source.query(`SELECT * FROM \`${table.name}\` ORDER BY \`${table.id}\``);
    migrated[table.name] = rows.length;
    if (rows.length === 0) continue;

    const columns = table.columns.map((column) => `"${column}"`).join(', ');
    const placeholders = table.columns.map((_, index) => `$${index + 1}`).join(', ');
    const insert = `INSERT INTO "${table.name}" (${columns}) VALUES (${placeholders})`;

    for (const row of rows) {
      const values = table.columns.map((column) => (
        column === 'is_read' ? Boolean(row[column]) : row[column]
      ));
      await target.query(insert, values);
    }

    await target.query(
      `SELECT setval(pg_get_serial_sequence('${table.name}', '${table.id}'), COALESCE(MAX("${table.id}"), 1), COALESCE(MAX("${table.id}"), 0) > 0) FROM "${table.name}"`,
    );
  }
  return migrated;
}

async function migrate() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must point to the new PostgreSQL database.');
  }
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_DATABASE || !process.env.MYSQL_USER) {
    throw new Error('Set MYSQL_HOST, MYSQL_DATABASE, and MYSQL_USER for the existing MySQL database.');
  }

  let source;
  let targetPool;
  let target;
  let transactionStarted = false;
  let sourceTransactionStarted = false;
  try {
    source = await mysql.createConnection({
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT || 3306),
      database: process.env.MYSQL_DATABASE,
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || '',
      charset: 'utf8mb4',
      dateStrings: true,
    });
    await source.beginTransaction();
    sourceTransactionStarted = true;
    targetPool = createPostgresPool();
    target = await targetPool.connect();

    await target.query('BEGIN');
    transactionStarted = true;
    const migrated = await copyMySqlData(source, target);
    await source.commit();
    sourceTransactionStarted = false;
    await target.query('COMMIT');
    transactionStarted = false;
    process.stdout.write(`MySQL data copied to PostgreSQL: ${JSON.stringify(migrated)}\n`);
  } catch (error) {
    if (transactionStarted && target) await target.query('ROLLBACK');
    if (sourceTransactionStarted && source) await source.rollback();
    throw error;
  } finally {
    if (target) target.release();
    if (targetPool) await targetPool.end();
    if (source) await source.end();
  }
}

if (require.main === module) {
  migrate().catch((error) => {
    process.stderr.write(`MySQL-to-PostgreSQL migration failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { copyMySqlData, migrate };
