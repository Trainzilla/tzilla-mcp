// Coaches can fix or remove a client's logged food, and log food by amount + unit with the serving it came from.
// GraphQL documents are checked against the backend schema by scripts/validate-docs.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

process.env.TZ_ACCESS_TOKEN ||= "x";
const { registerAll } = await import("../src/index.js");
const { REGISTERED_DOCS } = await import("../src/kit.js");

type Reg = Record<string, { description?: string; annotations?: Record<string, unknown> }>;

test("update/delete diet log tools are registered, confirm-gated, and send the right mutations", () => {
  const server = new McpServer({ name: "t", version: "0" });
  registerAll(server);
  const tools = (server as unknown as { _registeredTools: Reg })._registeredTools;
  const docs = new Map(REGISTERED_DOCS.map((d) => [d.tool, d.doc]));
  for (const n of ["update_client_diet_log", "delete_client_diet_log"]) {
    assert.match(tools[n]?.description ?? "", /confirm-gated/, n);
  }
  assert.equal(tools.delete_client_diet_log.annotations?.destructiveHint, true);
  assert.match(docs.get("update_client_diet_log")!, /updateDietLog\(id: \$id, patch: \$patch\)/);
  assert.match(docs.get("delete_client_diet_log")!, /deleteDietLog\(id: \$id\)/);
  // Reads and the log tool return the structured amount and the serving basis.
  assert.match(docs.get("get_client_diet_logs")!, /amount unit\s+basis \{ servingAmount servingUnit gramsPerServing/);
  assert.match(tools.update_client_diet_log.description ?? "", /does NOT recalculate/);
});

test("update rejects an empty patch and an amount without a unit; previews without confirm", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const server = new McpServer({ name: "t", version: "0" });
  registerAll(server);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "c", version: "0" });
  await Promise.all([server.connect(b), client.connect(a)]);
  const text = (r: { content: unknown }) => (r.content as { text: string }[])[0].text;

  const empty = await client.callTool({ name: "update_client_diet_log", arguments: { id: "l1", patch: {} } });
  assert.equal(empty.isError, true);
  assert.match(text(empty), /Nothing to change/);

  const half = await client.callTool({ name: "update_client_diet_log", arguments: { id: "l1", patch: { amount: 250 } } });
  assert.equal(half.isError, true);
  assert.match(text(half), /amount and unit together/);

  const badUnit = await client.callTool({ name: "log_client_diet", arguments: { input: { clientId: "c1", date: "2026-11-30", name: "Rice", amount: 1, unit: "bowl" } } });
  assert.equal(badUnit.isError, true);

  const preview = await client.callTool({
    name: "update_client_diet_log",
    arguments: { id: "l1", patch: { amount: 250, unit: "g", quantity: "250 g", calories: 130, macros: { protein: 27.3, carbs: 1.9, fat: 0.4 } } },
  });
  assert.notEqual(preview.isError, true);
  assert.match(text(preview), /confirm/i);
  await client.close();
});
