// Runs one PostgreSQL connection for db.mjs. The main thread waits for each reply.
import { workerData } from 'node:worker_threads';
import pg from 'pg';

// count(), sum() and bigint columns arrive as numbers, as they did with SQLite.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

const { url, port, signal } = workerData;
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
let lost = false;
client.on('error', () => { lost = true; });
const connected = client.connect();
connected.catch(() => {});

function reply(message) {
  port.postMessage(message);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
}

port.on('message', async ({ sql, params, end }) => {
  try {
    await connected;
    if (end) {
      await client.end();
      return reply({ rows: [], rowCount: 0 });
    }
    const result = await client.query(sql, params);
    // A script with several statements returns one result per statement.
    const last = Array.isArray(result) ? result.at(-1) : result;
    reply({ rows: last.rows, rowCount: last.rowCount });
  } catch (error) {
    // Without a connection, an open transaction is gone: the caller must not carry on.
    reply({ error: { message: error.message, code: error.code }, fatal: lost });
  }
});
