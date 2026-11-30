import { readFileSync } from "node:fs";
import { createConnection } from "mysql2/promise";

const envText = readFileSync(".env", "utf8");
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (m) {
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

const u = new URL(process.env.DATABASE_URL!);
const conn = await createConnection({
  host: u.hostname,
  port: Number(u.port || 4000),
  user: decodeURIComponent(u.username),
  password: decodeURIComponent(u.password),
  database: decodeURIComponent(u.pathname.slice(1)),
  ssl: { minVersion: "TLSv1.2" },
});

try {
  await conn.query(
    "UPDATE `StaffUser` SET `role` = 'ADMIN' WHERE `phoneNumber` = '+917666244173'"
  );
  const [rows] = await conn.query(
    "SELECT id, fullName, authEmail, phoneNumber, phoneNumberVerified, role, isActive FROM `StaffUser` WHERE `phoneNumber` = '+917666244173'"
  );
  console.log(rows);
} finally {
  await conn.end();
}
