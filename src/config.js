import { z } from "zod";
const account = z.strictObject({
  id: z.string().regex(/^[\w-]{1,64}$/),
  role: z.enum(["admin", "operator", "viewer"]),
  key: z.string().min(32).max(256),
});
export function config(env) {
  let accounts;
  try {
    accounts = z.array(account).min(1).parse(JSON.parse(env.API_KEYS));
  } catch {
    throw Error("Invalid API_KEYS");
  }
  for (const field of ["id", "key"])
    if (new Set(accounts.map((a) => a[field])).size !== accounts.length)
      throw Error("Duplicate API account");
  return {
    ...z
      .object({
        DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
        PUBLIC_PORT: z.coerce.number().int().min(1).max(65535).optional(),
        PORT: z.coerce.number().int().min(1).max(65535).default(3400),
        ORIGIN: z
          .url({ protocol: /^https?$/ })
          .default("http://localhost:5173"),
        LOG_LEVEL: z
          .enum(["silent", "debug", "info", "warn", "error"])
          .default("info"),
      })
      .parse(env),
    accounts,
  };
}
