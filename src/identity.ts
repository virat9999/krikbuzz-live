import { z } from "zod";
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(12).max(128),
});
export const signup = credentials.extend({
  name: z
    .string()
    .normalize("NFKC")
    .trim()
    .min(1)
    .max(48)
    .regex(/^[\p{L}\p{M}\p{N} .'’-]+$/u),
});
export const login = credentials;
export function maySimulate(currentRole: unknown) {
  return currentRole === "admin";
}
