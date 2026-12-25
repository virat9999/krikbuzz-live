import { randomBytes } from "node:crypto";
import type { Express } from "express";
export function signingKey(
  secret = process.env.JWT_SECRET_HEX,
  required = process.env.NODE_ENV === "production" ||
    !!process.env.DATABASE_URL,
) {
  if (!secret && !required) return randomBytes(32);
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret))
    throw Error("Set JWT_SECRET_HEX to 32 random bytes encoded as hex");
  return Buffer.from(secret, "hex");
}
export function publicOrigin(
  origin = process.env.PUBLIC_ORIGIN,
  production = process.env.NODE_ENV === "production",
) {
  if (!origin && !production) return undefined;
  if (
    !origin ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin
  )
    throw Error("PUBLIC_ORIGIN must be an HTTPS origin");
  return origin;
}
export function frontendOrigins(raw = process.env.FRONTEND_ORIGIN): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((origin) => {
      if (!origin.startsWith("https://") || new URL(origin).origin !== origin)
        throw Error("FRONTEND_ORIGIN entries must be HTTPS origins");
      return origin;
    });
}
export function accepts(
  origin: string | undefined,
  host: string | undefined,
  expected = publicOrigin(),
  extra = frontendOrigins(),
) {
  if (!host) return false;
  if (expected) {
    const allowedOrigins = [expected, ...extra];
    return (
      host === new URL(expected).host &&
      (!origin || allowedOrigins.includes(origin))
    );
  }
  return (
    /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?$/.test(host) &&
    (!origin || origin === "http://" + host)
  );
}
export function secure(app: Express) {
  const expected = publicOrigin();
  const extra = frontendOrigins();
  const google = Boolean(process.env.GOOGLE_CLIENT_ID);
  const gsi = google ? " https://accounts.google.com" : "";
  if (expected) app.set("trust proxy", "loopback");
  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'" +
        gsi +
        "; style-src 'self'" +
        gsi +
        "; style-src-attr 'unsafe-inline'; frame-src 'self'" +
        gsi +
        "; img-src 'self' data: https://*.googleusercontent.com; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'; connect-src 'self'" +
        gsi +
        " " +
        (expected
          ? [expected, ...extra]
              .map((o) => o + " " + o.replace("https:", "wss:"))
              .join(" ")
          : "ws://127.0.0.1:* ws://localhost:*"),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": google
        ? "strict-origin-when-cross-origin"
        : "no-referrer",
      "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
      "X-Frame-Options": "SAMEORIGIN",
    });
    if (expected) res.set("Strict-Transport-Security", "max-age=31536000");
    if (req.path.toLowerCase().startsWith("/api/"))
      res.set("Cache-Control", "no-store");
    const foreignWrite =
      req.headers["sec-fetch-site"] === "cross-site" &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (
      foreignWrite ||
      !accepts(req.headers.origin, req.headers.host, expected)
    ) {
      res.status(403).json({ error: "Invalid origin" });
      return;
    }
    next();
  });
}
