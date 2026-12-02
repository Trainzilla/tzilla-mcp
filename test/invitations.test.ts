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

test("list_invitations returns who each invite is for, so link/text invites (no email) can be told apart", async () => {
  const client = await connect();
  const queries: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    queries.push(body.query);
    const data = /trainer \{ userId/.test(body.query) ? { trainer: { userId: "u1" } } : { getInvitationsForTrainer: [] };
    return new Response(JSON.stringify({ data }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    await client.callTool({ name: "list_invitations", arguments: {} });
  } finally {
    globalThis.fetch = realFetch;
  }
  const q = queries.find((x) => x.includes("getInvitationsForTrainer"));
  assert.ok(q, "queried getInvitationsForTrainer");
  for (const f of ["invitedName", "invitedPhone", "channel", "joinCode"]) assert.match(q!, new RegExp(`\\b${f}\\b`), f);
});

test("respond_to_invitation says it also cancels the coach's own invite and declines a client's request", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  const t = tools.find((x) => x.name === "respond_to_invitation");
  assert.ok(t);
  assert.match(t!.description ?? "", /cancel/i);
  assert.match(t!.description ?? "", /client request|asked to work with/i);
  assert.match(t!.description ?? "", /list_invitations/);
});
