import { timingSafeEqual, createHash } from "node:crypto";
import { UnauthorizedException, ForbiddenException } from "@nestjs/common";
const hash = (value) => createHash("sha256").update(value).digest();
const permissions = {
  admin: ["read", "manage", "move"],
  operator: ["read", "move"],
  viewer: ["read"],
};
export function accessPolicy(accounts) {
  const credentials = accounts.map(({ id, key, role }) => ({
    id,
    digest: hash(key),
    role,
  }));
  return (key, permission) => {
    const token = hash(key ?? "");
    const account = credentials.find((a) => timingSafeEqual(a.digest, token));
    if (!account) throw new UnauthorizedException();
    if (!permissions[account.role].includes(permission))
      throw new ForbiddenException();
    return account.id;
  };
}
