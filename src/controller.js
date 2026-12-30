import { Controller, Get, Post, Patch, Req } from "@nestjs/common";
import {
  ApiSecurity,
  ApiBody,
  ApiParam,
  ApiQuery,
  ApiOperation,
} from "@nestjs/swagger";
import { z } from "zod";
import * as schema from "./schemas.js";
import { accessPolicy } from "./auth.js";
export function controller(service, accounts) {
  const authorize = accessPolicy(accounts);
  const repo = service.repo;
  class InventoryController {
    async health() {
      await repo.db.$queryRaw`SELECT 1`;
      return { status: "ok" };
    }
    products(query) {
      return repo.products(query);
    }
    warehouses(query) {
      return repo.warehouses(query);
    }
    createProduct(body) {
      return repo.createProduct(body);
    }
    createWarehouse(body) {
      return repo.createWarehouse(body);
    }
    updateProduct(body, req) {
      return repo.updateProduct(schema.skuParams.parse(req.params).sku, body);
    }
    stock(query) {
      return repo.stock(query);
    }
    history(query) {
      return repo.history(query);
    }
    move(body, req, actor) {
      return service.move(actor, body, req.log);
    }
  }
  Controller()(InventoryController);
  // Apply Nest metadata in native ESM, keeping the permission and schema with each route.
  function route(method, path, name, permission, validator) {
    const proto = InventoryController.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    const handler = descriptor.value;
    descriptor.value = function (req) {
      const actor = permission && authorize(req.get("x-api-key"), permission);
      const data = validator?.parse(method === Get ? req.query : req.body);
      return handler.call(this, data, req, actor);
    };
    Object.defineProperty(descriptor.value, "name", { value: name });
    Object.defineProperty(proto, name, descriptor);
    Req()(proto, name, 0);
    const apply = (decorator) => decorator(proto, name, descriptor);
    apply(method(path));
    apply(
      ApiOperation({ summary: name + " (" + (permission ?? "public") + ")" }),
    );
    if (permission) apply(ApiSecurity("apiKey"));
    if (method === Patch) apply(ApiParam({ name: "sku", type: String }));
    if (validator) {
      const json = z.toJSONSchema(validator, { io: "input" });
      if (method === Get) {
        for (const [key, value] of Object.entries(json.properties))
          apply(ApiQuery({ name: key, required: false, schema: value }));
      } else apply(ApiBody({ schema: json }));
    }
  }
  route(Get, "health", "health");
  route(Get, "products", "products", "read", schema.page);
  route(Post, "products", "createProduct", "manage", schema.product);
  route(Patch, "products/:sku", "updateProduct", "manage", schema.update);
  route(Get, "warehouses", "warehouses", "read", schema.page);
  route(Post, "warehouses", "createWarehouse", "manage", schema.warehouse);
  route(Get, "stock", "stock", "read", schema.stockFilters);
  route(Get, "movements", "history", "read", schema.filters);
  route(Post, "movements", "move", "move", schema.movement);
  return InventoryController;
}
