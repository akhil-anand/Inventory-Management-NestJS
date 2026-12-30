import { ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
const windowFor = ({ offset, limit }) => ({ skip: offset, take: limit });
export class InventoryRepository {
  constructor(db) {
    this.db = db;
  }
  createProduct(data) {
    return this.db.product.create({ data });
  }
  updateProduct(sku, data) {
    return this.db.product.update({ where: { sku }, data });
  }
  products(page) {
    return this.db.product.findMany({
      ...windowFor(page),
      orderBy: { sku: "asc" },
    });
  }
  createWarehouse(data) {
    return this.db.warehouse.create({ data });
  }
  warehouses(page) {
    return this.db.warehouse.findMany({
      ...windowFor(page),
      orderBy: { code: "asc" },
    });
  }
  history({ sku, warehouse, ...page }) {
    return this.db.movement.findMany({
      where: {
        sku,
        ...(warehouse && {
          OR: [{ source: warehouse }, { destination: warehouse }],
        }),
      },
      ...windowFor(page),
      orderBy: { id: "desc" },
    });
  }
  stock({ sku, warehouse, low, limit, offset }) {
    return this.db
      .$queryRaw`SELECT b.*,p."reorderPoint",b.quantity<=p."reorderPoint" AS low
FROM "Balance" b JOIN "Product" p USING (sku)
WHERE TRUE
${sku ? Prisma.sql`AND b.sku=${sku}` : Prisma.empty}
${warehouse ? Prisma.sql`AND b.warehouse=${warehouse}` : Prisma.empty}
${low ? Prisma.sql`AND (b.quantity<=p."reorderPoint")=${low === "true"}` : Prisma.empty}
ORDER BY b.sku,b.warehouse LIMIT ${limit} OFFSET ${offset}`;
  }
  async record(data) {
    return this.db.$transaction(async (tx) => {
      // Claim the request ID first. A concurrent replay waits here for commit or rollback.
      const entry = await tx.movement.create({ data });
      const { sku, source, destination, quantity } = data;
      // Opposing transfers lock the same product before modifying either balance.
      await tx.$queryRaw`SELECT sku FROM "Product" WHERE sku=${sku} FOR NO KEY UPDATE`;
      if (source) {
        const debit = await tx.balance.updateMany({
          where: { sku, warehouse: source, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity } },
        });
        if (!debit.count) throw new ConflictException("Insufficient stock");
      }
      if (destination) {
        const changed =
          await tx.$executeRaw`INSERT INTO "Balance" (sku,warehouse,quantity) VALUES (${sku},${destination},${quantity})
ON CONFLICT (sku,warehouse) DO UPDATE SET quantity="Balance".quantity+EXCLUDED.quantity
WHERE "Balance".quantity<=2147483647-EXCLUDED.quantity`;
        if (!changed) throw new ConflictException("Stock capacity exceeded");
      }
      return entry;
    });
  }
  async previous(requestId) {
    const row = await this.db.movement.findUnique({ where: { requestId } });
    if (!row) throw new NotFoundException();
    return row;
  }
}
