import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createConnection } from "mysql2/promise";

const envText = readFileSync(".env", "utf8");
for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (match) {
    let val = match[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[match[1]] = val;
  }
}

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  throw new Error("DATABASE_URL is missing in .env");
}

const parsed = new URL(dbUrl);
const conn = await createConnection({
  host: parsed.hostname,
  port: Number(parsed.port || 4000),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.slice(1)),
  ssl: { minVersion: "TLSv1.2" },
  multipleStatements: true,
});

try {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`_prisma_migrations\` (
      \`id\` VARCHAR(36) NOT NULL,
      \`checksum\` VARCHAR(64) NOT NULL,
      \`finished_at\` DATETIME(3) NULL,
      \`migration_name\` VARCHAR(255) NOT NULL,
      \`logs\` TEXT NULL,
      \`rolled_back_at\` DATETIME(3) NULL,
      \`started_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`applied_steps_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);

  const [appliedRows] = await conn.query(
    `SELECT migration_name, finished_at, rolled_back_at FROM \`_prisma_migrations\` ORDER BY migration_name ASC`
  );
  const appliedMap = new Map<string, { finished_at: unknown; rolled_back_at: unknown }>();
  for (const row of appliedRows as Array<{ migration_name: string; finished_at: unknown; rolled_back_at: unknown }>) {
    appliedMap.set(row.migration_name, row);
  }

  const migrationsDir = join(process.cwd(), "prisma", "migrations");
  const dirs = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const dirName of dirs) {
    const existing = appliedMap.get(dirName);
    if (existing && existing.finished_at && !existing.rolled_back_at) {
      continue;
    }

    const sqlPath = join(migrationsDir, dirName, "migration.sql");
    const sqlText = readFileSync(sqlPath, "utf8");
    const statements = sqlText
      .split(/;\s*(?:\r?\n|$)/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.split(/\r?\n/).every((l) => l.trim().startsWith("--") || l.trim() === ""));

    console.log(`Applying ${dirName} (${statements.length} statements)...`);
    for (let i = 0; i < statements.length; i++) {
      try {
        await conn.query(statements[i]);
      } catch (err) {
        const mysqlErr = err as { code?: string; errno?: number; sqlMessage?: string; message?: string };
        const ignorableErrnos = new Set([1050, 1060, 1061, 1068, 1091, 1826]);
        if (mysqlErr.errno && ignorableErrnos.has(mysqlErr.errno)) {
          console.warn(`Skipping already-applied DDL in ${dirName} statement #${i + 1} (errno=${mysqlErr.errno}: ${mysqlErr.sqlMessage ?? mysqlErr.message})`);
          continue;
        }
        console.error(`Failed ${dirName} statement #${i + 1}: code=${mysqlErr.code} errno=${mysqlErr.errno} msg=${mysqlErr.sqlMessage ?? mysqlErr.message}`);
        console.error(`SQL:\n${statements[i]}`);
        throw err;
      }
    }

    const migrationId = crypto.randomUUID();
    const checksum = "tidb-applied";
    if (existing) {
      await conn.query(
        `UPDATE \`_prisma_migrations\` SET \`finished_at\` = NOW(3), \`rolled_back_at\` = NULL, \`logs\` = NULL, \`applied_steps_count\` = ? WHERE \`migration_name\` = ?`,
        [statements.length, dirName]
      );
    } else {
      await conn.query(
        `INSERT INTO \`_prisma_migrations\` (\`id\`, \`checksum\`, \`finished_at\`, \`migration_name\`, \`applied_steps_count\`) VALUES (?, ?, NOW(3), ?, ?)`,
        [migrationId, checksum, dirName, statements.length]
      );
    }
    console.log(`Recorded ${dirName} as applied.`);
  }

  const [tables] = await conn.query(`SHOW TABLES`);
  console.log("Total tables in database:", (tables as Array<Record<string, string>>).length);
} finally {
  await conn.end();
}
