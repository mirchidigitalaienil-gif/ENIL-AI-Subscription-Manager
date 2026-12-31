// Synchronous PostgreSQL access. The server checks and then writes (seat limits,
// approvals, permissions) and relies on nothing else running in between, so each
// query blocks until it is answered, as it did with SQLite.
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

const TIMEOUT = 30_000;

// Turns `?` into $1, $2… and quotes camelCase names, which PostgreSQL would
// otherwise fold to lower case. Text inside quotes is left alone.
export function toPostgres(sql) {
  let index = 0;
  return sql.replace(/'(?:[^']|'')*'|"[^"]*"|\?|\b[a-z]+[A-Z][A-Za-z]*\b/g, token => {
    if (token === '?') return '$' + ++index;
    return token[0] === "'" || token[0] === '"' ? token : `"${token}"`;
  });
}

export function connect(url) {
  if (!url) throw new Error('Set DATABASE_URL, for example postgresql://enil:password@127.0.0.1:5432/enil');
  const { port1, port2 } = new MessageChannel();
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL('./db-worker.mjs', import.meta.url), {
    workerData: { url, port: port2, signal }, transferList: [port2]
  });
  worker.unref();
  let closed = false;

  // The process exits on a lost or silent database so that it restarts cleanly.
  function abandon(reason) {
    console.error('Database connection failed:', reason);
    process.exit(1);
  }
  function send(message) {
    Atomics.store(signal, 0, 0);
    port1.postMessage(message);
    if (Atomics.wait(signal, 0, 0, TIMEOUT) === 'timed-out') abandon('no reply in time');
    const reply = receiveMessageOnPort(port1).message;
    if (reply.fatal) abandon(reply.error.message);
    if (reply.error) throw Object.assign(new Error(reply.error.message), { code: reply.error.code });
    return reply;
  }
  // NaN (a missing or malformed id) matches no row.
  const value = item => item === undefined || Number.isNaN(item) ? null : item;

  return {
    query: (sql, params = []) => send({ sql: toPostgres(sql), params: params.map(value) }),
    close() {
      if (closed) return;
      closed = true;
      send({ end: true });
      worker.terminate();
    }
  };
}
