import assert from "node:assert/strict";
import { test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerLeadSourceWhatsAppTools } from "../src/tools/lead-sources-whatsapp.js";

const READS = [
  "get_gym_whatsapp_connection", "get_prospect_whatsapp_thread", "list_prospect_whatsapp_templates",
  "get_gym_meta_lead_ads", "get_gym_lead_link", "get_my_meta_lead_ads", "get_my_lead_link",
];
const WRITES = [
  "connect_gym_whatsapp", "disconnect_gym_whatsapp", "send_prospect_whatsapp",
  "start_gym_meta_lead_ads_connect", "disconnect_gym_meta_page", "rotate_gym_lead_link",
  "start_my_meta_lead_ads_connect", "disconnect_my_meta_page", "rotate_my_lead_link",
];
const DESTRUCTIVE = ["disconnect_gym_whatsapp", "disconnect_gym_meta_page", "rotate_gym_lead_link", "disconnect_my_meta_page", "rotate_my_lead_link"];

type Reg = Record<string, { inputSchema?: { shape?: Record<string, unknown> }; annotations?: Record<string, unknown> }>;

test("all tools register; writes confirm-gated; disconnects and link rotation destructive", () => {
  const server = new McpServer({ name: "t", version: "0" });
  registerLeadSourceWhatsAppTools(server);
  const tools = (server as unknown as { _registeredTools: Reg })._registeredTools;
  assert.equal(Object.keys(tools).length, READS.length + WRITES.length);
  for (const n of READS) assert.equal(tools[n]?.annotations?.readOnlyHint, true, `${n} read-only`);
  for (const n of WRITES) {
    const shape = tools[n].inputSchema?.shape ?? (tools[n].inputSchema as unknown as { _def?: { shape?: () => Record<string, unknown> } })?._def?.shape?.();
    assert.ok(shape && "confirm" in shape, `${n} must expose confirm`);
  }
  for (const n of DESTRUCTIVE) assert.equal(tools[n].annotations?.destructiveHint, true, `${n} destructive`);
});

test("token and app secret never appear in previews; bad input is rejected before any call", async () => {
  process.env.TZ_ACCESS_TOKEN = "x";
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const server = new McpServer({ name: "t", version: "0" });
  registerLeadSourceWhatsAppTools(server);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "c", version: "0" });
  await Promise.all([server.connect(b), client.connect(a)]);
  const text = (r: { content: unknown }) => (r.content as { text: string }[])[0].text;

  const conn = await client.callTool({
    name: "connect_gym_whatsapp",
    arguments: { organizationId: "o1", input: { phoneNumberId: "123456789012", wabaId: "998877665544", accessToken: "EAAGsecrettoken1234567890", appSecret: "appsecret0123456789" } },
  });
  assert.equal(conn.isError, undefined);
  assert.doesNotMatch(text(conn), /EAAGsecrettoken|appsecret0123/);
  assert.match(text(conn), /hidden/);

  // The display phone number is not the Phone number ID.
  const phone = await client.callTool({
    name: "connect_gym_whatsapp",
    arguments: { organizationId: "o1", input: { phoneNumberId: "+91 98765 43210", wabaId: "998877665544", accessToken: "EAAGsecrettoken1234567890", appSecret: "appsecret0123456789" } },
  });
  assert.equal(phone.isError, true);

  const both = await client.callTool({ name: "send_prospect_whatsapp", arguments: { prospectId: "p1", input: { text: "Hi", templateName: "trial_invite", language: "en" } } });
  assert.equal(both.isError, true);
  const neither = await client.callTool({ name: "send_prospect_whatsapp", arguments: { prospectId: "p1", input: {} } });
  assert.equal(neither.isError, true);
  const noLang = await client.callTool({ name: "send_prospect_whatsapp", arguments: { prospectId: "p1", input: { templateName: "trial_invite" } } });
  assert.equal(noLang.isError, true);

  const draft = await client.callTool({ name: "send_prospect_whatsapp", arguments: { prospectId: "p1", input: { templateName: "trial_invite", language: "en", params: ["Asha", "Square Fitness"] } } });
  assert.match(text(draft), /"status": "preview"/);
  assert.match(text(draft), /trial_invite/);
  await client.close();
});
