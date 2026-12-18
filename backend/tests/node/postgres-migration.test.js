const test = require('node:test');
const assert = require('node:assert/strict');
const { copyMySqlData } = require('../../scripts/migrate-mysql-to-postgres');

test('MySQL data copy preserves account hashes and converts notification flags', async () => {
  const sourceRows = {
    users: [{
      user_id: 17,
      full_name: 'Test Admin',
      email: 'admin@example.com',
      phone: '123',
      password: '$2y$existing-hash',
      role: 'ADMIN',
      account_status: 'ACTIVE',
      created_at: '2026-01-01 00:00:00',
      updated_at: '2026-01-01 00:00:00',
    }],
    notifications: [{
      notification_id: 23,
      user_id: 17,
      title: 'Test',
      message: 'Test message',
      is_read: 0,
      created_at: '2026-01-01 00:00:00',
    }],
  };
  const copied = [];
  const source = {
    query: async (sql) => {
      const table = sql.match(/FROM `(\w+)`/)[1];
      return [sourceRows[table] || [], []];
    },
  };
  const target = {
    query: async (sql, values) => {
      if (sql.startsWith('SELECT EXISTS')) return { rows: [{ has_rows: false }] };
      if (sql.startsWith('INSERT')) copied.push({ sql, values });
      return { rows: [] };
    },
  };

  const counts = await copyMySqlData(source, target);

  assert.equal(counts.users, 1);
  assert.equal(counts.notifications, 1);
  assert.equal(copied[0].values[0], 17);
  assert.equal(copied[0].values[4], '$2y$existing-hash');
  assert.equal(copied[1].values[4], false);
});

test('MySQL data copy stops before inserting when a target table already has rows', async () => {
  const source = { query: async () => { throw new Error('source should not be read'); } };
  const target = {
    query: async (sql) => {
      if (sql.startsWith('SELECT EXISTS')) return { rows: [{ has_rows: true }] };
      return { rows: [] };
    },
  };

  await assert.rejects(copyMySqlData(source, target), /is not empty/);
});
