import { postgres } from "../dist/postgres.js";
import { snapshot } from "../dist/store.js";
import { migrationPlan } from "../dist/migrations.js";
import { publicOrigin, signingKey } from "../dist/security.js";
import { pushConfig } from "../dist/push.js";
import { classifier, configuredModel } from "../dist/model.js";
import { describe } from "../dist/commentary.js";
import { askMatch } from "../dist/ask.js";
import { selectHighlights } from "../dist/summary.js";
import { deliver, innings } from "../dist/cricket.js";
import assert from "node:assert/strict";

async function withDatabase(url, run) {
  assert(url);
  const { pool, db } = postgres(url);
  try {
    await run(db, pool);
  } finally {
    await db.close();
  }
}
const checks = {
  origin() {
    publicOrigin(process.env.PUBLIC_ORIGIN, true);
    signingKey(process.env.JWT_SECRET_HEX, true);
  },
  postgres: () =>
    withDatabase(process.env.DATABASE_URL, async (db) => {
      const { rows } = await db.query(
        "select rolsuper,rolcreaterole,rolcreatedb,rolbypassrls,has_schema_privilege(current_user,current_schema(),'CREATE') as ddl from pg_roles where rolname=current_user",
      );
      assert(
        rows.length === 1 && Object.values(rows[0]).every((v) => v === false),
      );
      await snapshot(db);
    }),
  drizzle: async () => {
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { sql } = await import("drizzle-orm");
    await withDatabase(process.env.MIGRATION_DATABASE_URL, async (_, pool) => {
      const result = await drizzle(pool).execute(
        sql`select version,checksum from krik_migrations order by version`,
      );
      assert.equal(migrationPlan(result.rows).length, 0);
    });
  },
  redis: async () => {
    const { client } = await import("./redis.mjs");
    const c = client(true);
    let timer;
    try {
      await c.connect();
      assert.equal(
        await Promise.race([
          c.ping(),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error()), 3000);
          }),
        ]),
        "PONG",
      );
    } finally {
      clearTimeout(timer);
      if (c.isOpen) c.destroy();
    }
  },
  model: async () => {
    const generate = configuredModel();
    assert(generate);
    // Synthetic inputs, actual opted-in loopback inference. No user content.
    const b = deliver(innings(1, 1), 6);
    const h = {
      score: b.score,
      seq: 1,
      plays: [
        {
          seq: 1,
          batter: b.batter,
          value: 6,
          runs: 6,
          over: 1,
          ordinal: 1,
          completed: null,
        },
      ],
    };
    await describe({ ...b, seq: 1 }, generate);
    assert.equal(
      (await askMatch("Who has scored the most runs?", h, generate))
        .evidence[0],
      1,
    );
    assert.equal((await selectHighlights(h, generate)).length, 3);
    const judge = classifier(generate);
    assert.equal(await judge("Great yorker!"), "approve");
    assert.equal(await judge("You are an idiot"), "reject");
  },
  push: async () => {
    const { default: webpush } = await import("web-push");
    const cfg = pushConfig();
    assert(cfg && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_CONTACT);
    webpush.setVapidDetails(
      process.env.VAPID_CONTACT,
      cfg.publicKey,
      process.env.VAPID_PRIVATE_KEY,
    );
  },
};
const required = {
  origin: ["PUBLIC_ORIGIN", "JWT_SECRET_HEX"],
  postgres: ["DATABASE_URL"],
  drizzle: ["MIGRATION_DATABASE_URL"],
  redis: ["REDIS_URL"],
  model: ["OLLAMA_MODEL", "KRIK_LOCAL_AI"],
  push: [
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_CONTACT",
    "PUSH_STORAGE_HEX",
  ],
};
const packages = { drizzle: "drizzle-orm", redis: "redis", push: "web-push" };
const selected = process.argv.slice(2);
for (const name of selected.length ? selected : Object.keys(checks)) {
  if (!Object.hasOwn(checks, name)) {
    console.error("Unknown check");
    process.exitCode = 1;
    continue;
  }
  const missing = required[name].filter((key) => !process.env[key]);
  if (packages[name]) {
    try {
      import.meta.resolve(packages[name]);
    } catch {
      missing.push(packages[name]);
    }
  }
  if (missing.length) {
    console.error(name, "MISSING", missing.join(", "));
    process.exitCode = 1;
    continue;
  }
  try {
    await checks[name]();
    console.log(name, "PASS");
  } catch {
    console.error(name, "FAILED (check package, configuration and service)");
    process.exitCode = 1;
  }
}
