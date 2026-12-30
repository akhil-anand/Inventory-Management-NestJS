import { ConflictException } from "@nestjs/common";
export function matches(row, data) {
  return ["actor", "sku", "source", "destination", "quantity"].every(
    (key) => row[key] === (data[key] ?? null),
  );
}
export class InventoryService {
  constructor(repository) {
    this.repo = repository;
  }
  async move(actor, input, log) {
    const data = { ...input, actor };
    try {
      const entry = await this.repo.record(data);
      log.info(
        {
          actor,
          movementId: entry.id,
          sku: entry.sku,
          quantity: entry.quantity,
        },
        "Stock movement committed",
      );
      return entry;
    } catch (error) {
      if (error.code !== "P2002") throw error;
      const previous = await this.repo.previous(data.requestId);
      if (!matches(previous, data))
        throw new ConflictException("Request ID already used");
      log.info({ actor, movementId: previous.id }, "Stock movement replayed");
      return previous;
    }
  }
}
