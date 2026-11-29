import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readTool, writeTool } from "../kit.js";
import { CHECKIN_QUESTION_FIELDS, checkInQuestionShape } from "./checkin-question.js";

const id = z.string().min(1);
const TEMPLATE = `id name title updatedAt questions { ${CHECKIN_QUESTION_FIELDS} }`;
const templateInput = z.object({
  name: z.string().min(1).max(80).describe("For the coach's own list, e.g. Bi-weekly measurements"),
  title: z.string().max(120).optional().describe("What the client sees as the check-in's name"),
  questions: z.array(checkInQuestionShape).min(1).max(50),
});

/** The coach's saved check-in forms, reusable for any client outside programs. */
export function registerCheckInTemplateTools(server: McpServer): void {
  readTool(server, {
    name: "list_checkin_templates",
    desc: "The coach's own saved check-in forms (name, client-facing title, questions). To use one, pass its questions to create_checkin / schedule_checkin.",
    field: "myCheckInTemplates",
    select: TEMPLATE,
    shape: {},
  });
  writeTool(server, {
    name: "create_checkin_template",
    desc: "Save a check-in form (questions with types, help text, NUMBER metrics) to reuse for any client. Editing it later never changes check-ins already sent.",
    field: "createCheckInTemplate",
    args: "input: CheckInTemplateInput!",
    select: TEMPLATE,
    shape: { input: templateInput },
  });
  writeTool(server, {
    name: "update_checkin_template",
    desc: "Replace a saved check-in form's name, title and questions (send the full list).",
    field: "updateCheckInTemplate",
    args: "id: ID!, input: CheckInTemplateInput!",
    select: TEMPLATE,
    shape: { id, input: templateInput },
  });
  writeTool(server, {
    name: "delete_checkin_template",
    desc: "Delete a saved check-in form. Check-ins already sent keep their questions.",
    field: "deleteCheckInTemplate",
    args: "id: ID!",
    shape: { id },
    destructive: true,
  });
}
