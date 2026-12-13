import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readTool, writeTool } from "../kit.js";

const id = z.string().min(1);
const organizationId = id.describe("Gym/organization _id (from list_my_organizations)");
const prospectId = id.describe("Prospect/lead _id (from list_prospects or list_organization_prospects)");

const CONNECTION = "displayNumber verifiedName webhookPath verifyToken connectedAt";
const MESSAGE = "_id direction text templateName status error byName createdAt";
const META = "available pages { pageId pageName connectedAt lastLeadAt }";
const LEAD_LINK = "path createdAt rotatedAt";
const META_MINE = `${META} proRequired`;

/**
 * Lead sources (Leads → Lead sources on the web) and WhatsApp on a lead, for gym owners/admins and their coaches.
 * The gym brings its own WhatsApp Business number (Meta WhatsApp Cloud API); without one, sends fail and the
 * coach should use the wa.me link in the web app instead.
 */
export function registerLeadSourceWhatsAppTools(server: McpServer): void {
  /* ── The gym's WhatsApp Business number (owner/admin) ── */
  readTool(server, {
    name: "get_gym_whatsapp_connection",
    desc:
      "The gym's connected WhatsApp Business number (null when none). webhookPath goes after the API address " +
      "(https://api.tzilla.live) to make the Callback URL; Callback URL + verifyToken go in the gym's Meta app under " +
      "WhatsApp → Configuration, subscribed to the 'messages' field. Owner/admin only.",
    field: "whatsAppConnection",
    args: "organizationId: ID!",
    select: CONNECTION,
    shape: { organizationId },
  });
  writeTool(server, {
    name: "connect_gym_whatsapp",
    desc:
      "Connect (or update the token of) the gym's own WhatsApp Business number. Needs, from the gym's Meta app: the " +
      "Phone number ID and WhatsApp Business Account ID (WhatsApp → API Setup), a permanent system-user access token " +
      "with whatsapp_business_messaging + whatsapp_business_management, and the App secret (App settings → Basic). " +
      "Trainzilla checks the token with Meta, stores token and secret encrypted and never echoes them back. Owner/admin only.",
    field: "connectWhatsApp",
    args: "organizationId: ID!, input: ConnectWhatsAppInput!",
    select: CONNECTION,
    shape: {
      organizationId,
      input: z.object({
        phoneNumberId: z.string().regex(/^\d{6,}$/, "The Phone number ID is a long number from API Setup, not the phone number"),
        wabaId: z.string().regex(/^\d{6,}$/, "The WhatsApp Business Account ID is a long number from API Setup"),
        accessToken: z.string().min(20),
        appSecret: z.string().min(16),
      }),
    },
    secrets: ["input"],
  });
  writeTool(server, {
    name: "disconnect_gym_whatsapp",
    desc: "Disconnect the gym's WhatsApp Business number: delete the stored token and secret; messages stop arriving in leads. Owner/admin only.",
    field: "disconnectWhatsApp",
    args: "organizationId: ID!",
    shape: { organizationId },
    destructive: true,
  });

  /* ── WhatsApp on a lead (owner/admin, or the coach the lead is assigned to) ── */
  readTool(server, {
    name: "get_prospect_whatsapp_thread",
    desc:
      "The WhatsApp conversation with a lead from the gym's number. connected:false = no gym number (use the wa.me link). " +
      "windowOpenUntil: free text allowed until then; null = only an approved template can be sent. " +
      "Message status: received, sent, delivered, read or failed (error says why).",
    field: "whatsAppThread",
    args: "prospectId: ID!",
    select: `connected windowOpenUntil messages { ${MESSAGE} }`,
    shape: { prospectId },
  });
  readTool(server, {
    name: "list_prospect_whatsapp_templates",
    desc: "The gym's Meta-approved, text-only WhatsApp templates usable for this lead. params = how many {{n}} values the body needs.",
    field: "whatsAppTemplates",
    args: "prospectId: ID!",
    select: "name language body params",
    shape: { prospectId },
  });
  writeTool(server, {
    name: "send_prospect_whatsapp",
    desc:
      "Send a WhatsApp message to a lead from the gym's own number; it is saved on the lead's timeline. Give either text " +
      "(only within 24 hours of the lead's last message — check windowOpenUntil with get_prospect_whatsapp_thread) or " +
      "templateName + language + params (an approved template from list_prospect_whatsapp_templates, one value per {{n}}). " +
      "Meta may charge the gym per template message.",
    field: "sendWhatsAppMessage",
    args: "prospectId: ID!, input: SendWhatsAppInput!",
    select: MESSAGE,
    shape: {
      prospectId,
      input: z
        .object({
          text: z.string().min(1).max(4096).optional(),
          templateName: z.string().min(1).optional(),
          language: z.string().min(2).optional().describe("Template language code, e.g. en or en_US"),
          params: z.array(z.string()).optional(),
        })
        .refine((v) => Boolean(v.text) !== Boolean(v.templateName), "Give either text or templateName, not both")
        .refine((v) => !v.templateName || Boolean(v.language), "A template also needs its language"),
    },
  });

  /* ── Facebook / Instagram lead ads and the Zapier/Make lead link (owner/admin) ── */
  readTool(server, {
    name: "get_gym_meta_lead_ads",
    desc:
      "Facebook Pages whose lead-ad form fills arrive as the gym's leads (with last lead time). available:false = " +
      "direct Facebook connection not switched on; use the Zapier/Make lead link instead.",
    field: "metaLeadsStatus",
    args: "organizationId: ID!",
    select: META,
    shape: { organizationId },
  });
  writeTool(server, {
    name: "start_gym_meta_lead_ads_connect",
    desc:
      "Get the Facebook link the gym owner must open in their browser to connect a Page; they then pick the Page in " +
      "Leads → Lead sources. Nothing is connected by this call alone.",
    field: "metaConnectUrl",
    args: "organizationId: ID!",
    shape: { organizationId },
  });
  writeTool(server, {
    name: "disconnect_gym_meta_page",
    desc: "Stop taking lead-ad leads from one Facebook Page (pageId from get_gym_meta_lead_ads).",
    field: "disconnectMetaPage",
    args: "organizationId: ID!, pageId: ID!",
    select: META,
    shape: { organizationId, pageId: id },
    destructive: true,
  });
  readTool(server, {
    name: "get_gym_lead_link",
    desc:
      "The gym's secret lead link for Zapier or Make (null until created). Put the API address (https://api.tzilla.live) " +
      "before path; a POST of name/phone/email there creates a lead. Treat it like a password.",
    field: "leadIntakeLink",
    args: "organizationId: ID!",
    select: LEAD_LINK,
    shape: { organizationId },
  });
  writeTool(server, {
    name: "rotate_gym_lead_link",
    desc: "Create the gym's Zapier/Make lead link, or replace it; an old link stops working at once, so it must be updated in Zapier or Make.",
    field: "rotateLeadIntakeLink",
    args: "organizationId: ID!",
    select: LEAD_LINK,
    shape: { organizationId },
    destructive: true,
  });

  /* ── A solo coach's own lead sources (not in a gym; connecting needs Coach Pro) ── */
  readTool(server, {
    name: "get_my_meta_lead_ads",
    desc:
      "The solo coach's own Facebook Pages whose lead-ad form fills arrive in their Leads. proRequired: true = the coach " +
      "needs Coach Pro to connect a Page (seeing and disconnecting stay open). Coaches in a gym use get_gym_meta_lead_ads.",
    field: "metaLeadsStatus",
    select: META_MINE,
  });
  writeTool(server, {
    name: "start_my_meta_lead_ads_connect",
    desc:
      "Get the Facebook link the solo coach must open in their browser to connect their own Page; they then pick the Page " +
      "in Leads → Lead sources. Coach Pro only. Nothing is connected by this call alone.",
    field: "metaConnectUrl",
  });
  writeTool(server, {
    name: "disconnect_my_meta_page",
    desc: "Stop taking lead-ad leads from one of the solo coach's own Facebook Pages (pageId from get_my_meta_lead_ads).",
    field: "disconnectMetaPage",
    args: "pageId: ID!",
    select: META_MINE,
    shape: { pageId: id },
    destructive: true,
  });
  readTool(server, {
    name: "get_my_lead_link",
    desc:
      "The solo coach's own secret lead link for Zapier or Make (null until created). Put the API address " +
      "(https://api.tzilla.live) before path; leads posted there land in the coach's Leads. Treat it like a password.",
    field: "leadIntakeLink",
    select: LEAD_LINK,
  });
  writeTool(server, {
    name: "rotate_my_lead_link",
    desc:
      "Create the solo coach's own Zapier/Make lead link, or replace it; an old link stops working at once, so it must be " +
      "updated in Zapier or Make. Coach Pro only.",
    field: "rotateLeadIntakeLink",
    select: LEAD_LINK,
    destructive: true,
  });
}
