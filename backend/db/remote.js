import { createClient } from "@libsql/client/http";

export function remoteClient(env = process.env) {
  if (!env.TURSO_AUTH_TOKEN || !/^(libsql|https):\/\//.test(env.TURSO_DATABASE_URL || "")) {
    throw new Error("Both a secure Turso URL and an authentication token are required.");
  }
  return createClient({
    url: env.TURSO_DATABASE_URL.replace(/^libsql:/, "https:"),
    authToken: env.TURSO_AUTH_TOKEN,
  });
}

// Use the same parameterized SQL as SQLite. Each write transaction owns
// its own remote connection, including when requests overlap.
export function remoteDatabase(client) {
  return {
    client,
    prepare(sql) {
      const query = (args) => client.execute({ sql, args });
      return {
        async get(...args) { return (await query(args)).rows[0]; },
        async all(...args) { return (await query(args)).rows; },
        async run(...args) {
          const result = await query(args);
          return { changes: result.rowsAffected };
        },
      };
    },
    close() { client.close(); },
  };
}

export async function writeTransaction(db, work) {
  const tx = db.client ? await db.client.transaction("write") : null;
  if (!tx) db.exec("BEGIN IMMEDIATE");
  try {
    const result = await work(tx ? remoteDatabase(tx) : db);
    if (tx) await tx.commit();
    else db.exec("COMMIT");
    return result;
  } catch (err) {
    if (tx) {
      if (!tx.closed) await tx.rollback();
    } else db.exec("ROLLBACK");
    throw err;
  } finally {
    tx?.close();
  }
}
