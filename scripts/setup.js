import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
const password = secret();
const keys = ["admin", "operator", "viewer"].map((role) => ({
  id: "local-" + role,
  role,
  key: secret(),
}));
writeFileSync(
  ".env",
  readFileSync(".env.example", "utf8")
    .replace("POSTGRES_PASSWORD=", "POSTGRES_PASSWORD=" + password)
    .replace(
      "DATABASE_URL=",
      "DATABASE_URL=postgresql://inventory:" +
        password +
        "@127.0.0.1:55447/inventory",
    )
    .replace("API_KEYS=[]", "API_KEYS='" + JSON.stringify(keys) + "'"),
  { flag: "wx", mode: 0o600 },
);
