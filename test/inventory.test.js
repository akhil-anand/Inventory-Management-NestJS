import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { build } from "../src/app.js";
import { config } from "../src/config.js";
import { matches } from "../src/service.js";
import { errorResponse } from "../src/http.js";
import { movement } from "../src/schemas.js";

const accounts = ["admin", "operator", "viewer"].map((role) => ({
  id: role,
  role,
  key: randomUUID(),
}));
const env = {
  DATABASE_URL: process.env.DATABASE_URL,
  API_KEYS: JSON.stringify(accounts),
  LOG_LEVEL: "silent",
};
test("credentials must be unique and errors are sanitized", () => {
  assert.throws(
    () => config({ ...env, API_KEYS: "invalid" }),
    /Invalid API_KEYS/,
  );
  assert.throws(
    () =>
      config({ ...env, API_KEYS: JSON.stringify([accounts[0], accounts[0]]) }),
    /Duplicate/,
  );
  assert.deepEqual(errorResponse(new Error("private")), [
    503,
    "Service unavailable",
  ]);
});
test("movement rules and replay identity", () => {
  const input = { sku: "A", requestId: randomUUID(), quantity: 2 };
  for (const invalid of [
    {},
    { source: "A", destination: "A" },
    { source: "X", quantity: 0 },
    { destination: "X", quantity: 1.5 },
  ])
    assert.equal(movement.safeParse({ ...input, ...invalid }).success, false);
  assert.equal(
    matches(
      { ...input, actor: "one", source: null, destination: "X" },
      { ...input, actor: "two", destination: "X" },
    ),
    false,
  );
});
test(
  "inventory API and PostgreSQL transactions",
  { timeout: 30000 },
  async (t) => {
    const { app, db } = await build(config(env));
    await app.init();
    const api = request(app.getHttpServer());
    const [sku, a, b] = Array.from({ length: 3 }, () =>
      randomUUID().toUpperCase(),
    );
    const call = (method, path, index = 0) =>
      api[method]("/" + path).set("X-API-Key", accounts[index].key);
    const move = (body, status = 201, role = 1) =>
      call("post", "movements", role)
        .send({ sku, requestId: randomUUID(), quantity: 1, ...body })
        .expect(status);
    const stock = async () =>
      (await call("get", "stock?sku=" + sku, 2).expect(200)).body;
    t.after(async () => {
      try {
        await db.$transaction([
          db.movement.deleteMany({ where: { sku } }),
          db.balance.deleteMany({ where: { sku } }),
          db.product.deleteMany({ where: { sku } }),
          db.warehouse.deleteMany({ where: { code: { in: [a, b] } } }),
        ]);
      } finally {
        await app.close();
      }
    });
    await t.test("readiness, documentation and authorization", async () => {
      await api
        .get("/health")
        .expect("x-request-id", /.+/)
        .expect(200, { status: "ok" });
      const spec = await api.get("/api-json").expect(200);
      assert.ok(spec.body.paths["/movements"].post.requestBody);
      await api.get("/stock").expect(401);
      await call("post", "products", 1).send({ sku, name: "Demo" }).expect(403);
      await move({ destination: a }, 403, 2);
      await call("get", "products?limit=101").expect(400);
      await call("get", "products?limit=1", 2).expect(200);
      await call("get", "warehouses", 1).expect(200);
    });
    await t.test("catalog uniqueness and validation", async () => {
      for (const code of [a, b])
        await call("post", "warehouses")
          .send({ code, name: "Depot" })
          .expect(201);
      await call("post", "products").send({ sku, name: "Demo" }).expect(201);
      await call("post", "products")
        .send({ sku, name: "Duplicate" })
        .expect(409);
      await call("patch", "products/" + sku)
        .send({})
        .expect(400);
      await call("patch", "products/" + sku)
        .send({ reorderPoint: 2 })
        .expect(200);
      await move({ destination: "MISSING-" + sku.slice(0, 12) }, 404);
      await move({ source: a, destination: a }, 400);
    });
    await t.test("simultaneous retries credit once", async () => {
      const data = { destination: a, requestId: randomUUID(), quantity: 10 };
      const replies = await Promise.all([move(data), move(data)]);
      assert.deepEqual(replies[0].body, replies[1].body);
      await move({ ...data, quantity: 11 }, 409);
      await move(data, 409, 0);
      assert.equal((await stock())[0].quantity, 10);
    });
    await t.test("concurrent issues cannot oversell", async () => {
      const results = await Promise.all(
        [1, 2].map(() =>
          call("post", "movements", 1).send({
            sku,
            requestId: randomUUID(),
            source: a,
            quantity: 7,
          }),
        ),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert.equal((await stock())[0].quantity, 3);
    });
    await t.test(
      "transfer conserves units and rolls back both sides on failure",
      async () => {
        await move({ source: a, destination: b, quantity: 2 });
        await move({ source: a, destination: b, quantity: 2 }, 409);
        const page = await call(
          "get",
          "stock?warehouse=" + a + "&low=true&sku=" + sku,
        ).expect(200);
        assert.equal(page.body[0].quantity, 1);
        assert.equal(
          (await stock()).reduce((sum, x) => sum + x.quantity, 0),
          3,
        );
        await move({ destination: b, quantity: 2147483645 });
        await move({ source: a, destination: b }, 409);
        assert.equal(
          (await stock()).find((x) => x.warehouse === a).quantity,
          1,
        );
        const history = await call(
          "get",
          "movements?sku=" + sku + "&warehouse=" + b,
        ).expect(200);
        assert.equal(history.body.length, 2);
        assert.equal(
          (await call("get", "movements?sku=" + sku)).body.length,
          4,
        );
      },
    );
  },
);
