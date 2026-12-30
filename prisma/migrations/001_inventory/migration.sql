-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Product" (
    "sku" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "reorderPoint" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("sku")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "Balance" (
    "sku" VARCHAR(40) NOT NULL,
    "warehouse" VARCHAR(40) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Balance_pkey" PRIMARY KEY ("sku","warehouse")
);

-- CreateTable
CREATE TABLE "Movement" (
    "id" SERIAL NOT NULL,
    "requestId" UUID NOT NULL,
    "actor" TEXT NOT NULL,
    "sku" VARCHAR(40) NOT NULL,
    "source" VARCHAR(40),
    "destination" VARCHAR(40),
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Movement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Balance_warehouse_sku_idx" ON "Balance"("warehouse", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "Movement_requestId_key" ON "Movement"("requestId");

-- CreateIndex
CREATE INDEX "Movement_sku_id_idx" ON "Movement"("sku", "id");

-- CreateIndex
CREATE INDEX "Movement_source_id_idx" ON "Movement"("source", "id");

-- CreateIndex
CREATE INDEX "Movement_destination_id_idx" ON "Movement"("destination", "id");

-- AddForeignKey
ALTER TABLE "Balance" ADD CONSTRAINT "Balance_sku_fkey" FOREIGN KEY ("sku") REFERENCES "Product"("sku") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Balance" ADD CONSTRAINT "Balance_warehouse_fkey" FOREIGN KEY ("warehouse") REFERENCES "Warehouse"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_sku_fkey" FOREIGN KEY ("sku") REFERENCES "Product"("sku") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_source_fkey" FOREIGN KEY ("source") REFERENCES "Warehouse"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_destination_fkey" FOREIGN KEY ("destination") REFERENCES "Warehouse"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Product" ADD CONSTRAINT valid_threshold CHECK ("reorderPoint" >= 0);
ALTER TABLE "Balance" ADD CONSTRAINT nonnegative CHECK (quantity >= 0);
ALTER TABLE "Movement" ADD CONSTRAINT valid_movement CHECK (
  quantity > 0 AND source IS DISTINCT FROM destination
);
