/**
 * database.js
 * ─────────────────────────────────────────────────
 * PostgreSQL connection pool with:
 * - Environment-aware pool sizing
 * - statement_timeout to prevent runaway queries
 * - Graceful shutdown on SIGTERM
 * ─────────────────────────────────────────────────
 */

const { Pool } = require('pg');

const IS_PROD = process.env.NODE_ENV === 'production';

const poolConfig = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      host:     process.env.DB_HOST     || 'localhost',
      port:     parseInt(process.env.DB_PORT || '5432'),
      database: process.env.DB_NAME     || 'dormitory_db',
      user:     process.env.DB_USER     || 'postgres',
      password: process.env.DB_PASSWORD || '',
    };

const pool = new Pool({
  ...poolConfig,

  // Scale pool based on environment
  max:                    IS_PROD ? 25 : 10,
  min:                    IS_PROD ? 5  : 1,
  idleTimeoutMillis:      30_000,          // release idle clients after 30s
  connectionTimeoutMillis: 5_000,          // fail fast if DB is unreachable
  statement_timeout:      IS_PROD ? 10000 : 30000, // Prevent any single query from running indefinitely (10s in prod, 30s in dev)

  // SSL for hosted PostgreSQL (Supabase / Render / Railway)
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

// ── Error listener ────────────────────────────────
pool.on('error', (err) => {
  console.error('[DB] Unexpected error on idle client:', err.message);
});

// ── Helpers ───────────────────────────────────────

/** Run a single parameterised query */
const query = (text, params) => pool.query(text, params);

/** Run multiple queries inside a single transaction */
const withTransaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

/** Quick connectivity check (used by /health) */
const ping = async () => {
  const { rows } = await pool.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
};

// ── Graceful shutdown ─────────────────────────────
process.on('SIGTERM', async () => {
  console.log('[DB] SIGTERM received — draining pool...');
  await pool.end();
  console.log('[DB] Pool drained. Goodbye.');
  process.exit(0);
});

module.exports = { query, withTransaction, ping, pool };
