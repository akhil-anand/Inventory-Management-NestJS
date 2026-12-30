import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
try {
  await db.$transaction([
    db.product.createMany({
      data: [{ sku: "BOLT-08", name: "M8 bolt", reorderPoint: 20 }],
      skipDuplicates: true,
    }),
    db.warehouse.createMany({
      data: [
        { code: "NORTH", name: "North depot" },
        { code: "SOUTH", name: "South depot" },
      ],
      skipDuplicates: true,
    }),
  ]);
} finally {
  await db.$disconnect();
}
