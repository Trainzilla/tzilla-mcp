import { test } from "node:test";
import assert from "node:assert/strict";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerAll } from "../src/index.js";

async function connect() {
  process.env.TZ_ACCESS_TOKEN = "x";
  const server = new McpServer({ name: "t", version: "0" });
  registerAll(server);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "c", version: "0" });
  await Promise.all([server.connect(b), client.connect(a)]);
  return client;
}

function capture(data: Record<string, unknown>) {
  const sent: { query: string; variables: Record<string, unknown> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    sent.push(body);
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { sent, restore: () => { globalThis.fetch = realFetch; } };
}

test("coach media tools are registered, writes are confirm-gated and delete is destructive", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const n of ["list_coach_media", "set_coach_media", "delete_coach_media"]) assert.ok(byName[n], n);
  assert.equal(byName.list_coach_media.annotations?.readOnlyHint, true);
  assert.match(byName.set_coach_media.description ?? "", /upload_file/);
  assert.match(byName.set_coach_media.description ?? "", /confirm-gated/);
  assert.equal(byName.delete_coach_media.annotations?.destructiveHint, true);
});

test("list_coach_media passes the kind filter through", async () => {
  const client = await connect();
  const cap = capture({ myCoachMedia: [] });
  try {
    await client.callTool({ name: "list_coach_media", arguments: { kind: "FOOD" } });
  } finally {
    cap.restore();
  }
  const q = cap.sent.find((s) => s.query.includes("myCoachMedia"));
  assert.ok(q);
  assert.match(q!.query, /myCoachMedia\(kind: \$kind\)/);
  assert.deepEqual(q!.variables, { kind: "FOOD" });
});

test("set_coach_media previews without confirm and sends the input with confirm", async () => {
  const client = await connect();
  const input = { kind: "EXERCISE", name: "Push Up", imageKey: "trainer/u1/images/abc", linkUrl: "https://vimeo.com/1" };
  const cap = capture({ setCoachMedia: { id: "m1" } });
  try {
    const preview = await client.callTool({ name: "set_coach_media", arguments: { input } });
    assert.equal(cap.sent.length, 0, "preview must not call the API");
    assert.match(JSON.stringify(preview.content), /preview/);
    await client.callTool({ name: "set_coach_media", arguments: { input, confirm: true } });
  } finally {
    cap.restore();
  }
  const m = cap.sent.find((s) => s.query.includes("setCoachMedia"));
  assert.ok(m);
  assert.deepEqual(m!.variables, { input });
});

test("set_coach_media rejects a plain-http link but allows an empty one (clears it)", async () => {
  const client = await connect();
  const bad = await client.callTool({ name: "set_coach_media", arguments: { input: { kind: "FOOD", name: "Oats", linkUrl: "http://x.y" }, confirm: true } });
  assert.equal(bad.isError, true);
  assert.match(JSON.stringify(bad.content), /https/);
  const cap = capture({ setCoachMedia: null });
  try {
    const ok = await client.callTool({ name: "set_coach_media", arguments: { input: { kind: "FOOD", name: "Oats", linkUrl: "" }, confirm: true } });
    assert.notEqual(ok.isError, true);
  } finally {
    cap.restore();
  }
});
