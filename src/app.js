import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { PrismaClient } from "@prisma/client";
import pino from "pino";
import { controller } from "./controller.js";
import { InventoryRepository } from "./repository.js";
import { InventoryService } from "./service.js";
import { middleware } from "./http.js";
export async function build(options) {
  const db = new PrismaClient({ datasourceUrl: options.DATABASE_URL });
  const log = pino({ level: options.LOG_LEVEL });
  const service = new InventoryService(new InventoryRepository(db));
  class InventoryModule {
    async onModuleDestroy() {
      await db.$disconnect();
      log.info("Database disconnected");
    }
  }
  Module({ controllers: [controller(service, options.accounts)] })(
    InventoryModule,
  );
  const app = await NestFactory.create(InventoryModule, {
    logger: false,
    abortOnError: false,
  });
  middleware(app, options, log);
  const spec = new DocumentBuilder()
    .setTitle("Inventory API")
    .setVersion("1")
    .setDescription(
      "Admins manage catalogs. Operators and admins move stock. All roles can read. Supply destination for receipts, source for issues, both for transfers. Reuse requestId only for identical retries.",
    )
    .addApiKey({ type: "apiKey", in: "header", name: "X-API-Key" }, "apiKey")
    .build();
  SwaggerModule.setup("api", app, SwaggerModule.createDocument(app, spec));
  await db.$connect();
  log.info("Database connected");
  return { app, db, log };
}
