import { limiter } from "./limits.js";
import { signingKey } from "./security.js";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2idAsync } from "@noble/hashes/argon2";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import type { Database } from "./db.js";
import { login, signup } from "./identity.js";
const issuer = "krikbuzz-live",
  audience = "krikbuzz-api";
export const profile = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: z.enum(["fan", "admin"]),
  version: z.int(),
});
export const fields =
  "id,email,display_name as name,role,token_version as version";
const prefix = "$argon2id$v=19$m=19456,t=2,p=1$";
export async function hash(password: string, salt: Buffer) {
  const derived = await argon2idAsync(password, salt, {
    m: 19456,
    t: 2,
    p: 1,
    dkLen: 32,
    asyncTick: 8,
  });
  return (
    prefix +
    salt.toString("base64").replace(/=+$/, "") +
    "$" +
    Buffer.from(derived).toString("base64").replace(/=+$/, "")
  );
}
export function identity(db: Database) {
  const secret = signingKey();
  const fallback = randomBytes(16);
  const allowed = limiter(db, secret);
  let active = 0;
  async function authenticate(register: boolean, body: unknown, ip: string) {
    if (!(await allowed("ip:" + ip, 10))) return 429;
    const data = register ? signup.safeParse(body) : login.safeParse(body);
    if (!data.success) return 422;
    const { email, password } = data.data;
    if (!(await allowed("mail:" + email, 10)) || active >= 2) return 429;
    active++;
    try {
      let row: unknown;
      if (register) {
        const { name } = signup.parse(body);
        const encoded = await hash(password, randomBytes(16));
        row = (
          await db.query(
            "insert into users(email,display_name,password_hash) values($1,$2,$3) on conflict(email) do nothing returning " +
              fields,
            [email, name, encoded],
          )
        ).rows[0];
        if (!row) return 409;
      } else {
        const record = (
          await db.query<{ password_hash: string }>(
            "select " + fields + ",password_hash from users where email=$1",
            [email],
          )
        ).rows[0];
        const stored = record?.password_hash ?? "";
        const salt = stored.startsWith(prefix)
          ? Buffer.from(stored.slice(prefix.length).split("$")[0]!, "base64")
          : fallback;
        const actual = await hash(password, salt);
        if (
          stored.length !== actual.length ||
          !timingSafeEqual(Buffer.from(stored), Buffer.from(actual))
        )
          return 401;
        row = record;
      }
      const { version, ...user } = profile.parse(row);
      const token = await new SignJWT({ version })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(user.id)
        .setIssuedAt()
        .setExpirationTime("15m")
        .sign(secret);
      return { token, user };
    } finally {
      active--;
    }
  }
  async function current(header?: string, cookie?: string) {
    if (!header && cookie) {
      const key = cookie.match(
        /(?:^|; )krik_session=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      if (!key) return null;
      const row = (
        await db.query(
          "select " +
            fields +
            " from users where exists(select 1 from browser_sessions s where s.user_id=users.id and s.version=users.token_version and s.digest=$1 and s.expires>clock_timestamp())",
          [createHash("sha256").update(key).digest("hex")],
        )
      ).rows[0];
      return row ? profile.parse(row) : null;
    }
    if (!header?.startsWith("Bearer ") || header.length > 2048) return null;
    const verified = await jwtVerify(header.slice(7), secret, {
      algorithms: ["HS256"],
      issuer,
      audience,
      requiredClaims: ["sub", "exp", "iat"],
      maxTokenAge: "15m",
    }).catch(() => null);
    if (!verified || !z.uuid().safeParse(verified.payload.sub).success)
      return null;
    const row = (
      await db.query("select " + fields + " from users where id=$1", [
        verified.payload.sub,
      ])
    ).rows[0];
    if (!row) return null;
    const user = profile.parse(row);
    return user.version === verified.payload.version ? user : null;
  }
  return { authenticate, current, allowed };
}
