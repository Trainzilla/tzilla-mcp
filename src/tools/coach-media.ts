import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readTool, writeTool } from "../kit.js";

const COACH_MEDIA = "id kind scope name exerciseId imageUrl linkUrl editable updatedAt";
const kind = z.enum(["EXERCISE", "FOOD"]);

const setInput = z.object({
  kind: kind.describe("EXERCISE for a workout exercise, FOOD for a meal / food item"),
  name: z
    .string()
    .min(1)
    .max(200)
    .describe("The exercise or food name exactly as it appears in plans (e.g. \"Push Up\", \"Paneer Bhurji & Chapati\"). Matching ignores case and extra spaces"),
  exerciseId: z.string().optional().describe("For EXERCISE: the catalog exercise id from search_exercises, when known"),
  imageKey: z
    .string()
    .optional()
    .describe("S3 key of the coach's photo from upload_file (JPEG, PNG or WebP, at most 5 MB). Omit to keep the current photo"),
  removeImage: z.boolean().optional().describe("true = drop the current photo and go back to the standard one"),
  linkUrl: z
    .string()
    .max(500)
    .regex(/^(https:\/\/|$)/i, "Links must start with https://")
    .optional()
    .describe("The coach's own demo video / recipe link (https). Send an empty string to remove it. Omit to keep the current link"),
  forGym: z
    .boolean()
    .optional()
    .describe("Gym owners/admins only: set it for every coach's clients in the gym. A coach's own photo/link still wins over the gym's"),
});

export function registerCoachMediaTools(server: McpServer): void {
  readTool(server, {
    name: "list_coach_media",
    desc:
      "The coach's own photos and links for exercises and foods (Coach Pro / gym), plus any the coach's gym set. " +
      "Clients see these instead of the standard image and the auto-found video wherever that item appears in this coach's plans. " +
      "scope COACH = the coach's own, GYM = set by the gym; editable says whether this coach can change it.",
    field: "myCoachMedia",
    args: "kind: CoachMediaKind",
    select: COACH_MEDIA,
    shape: { kind: kind.optional().describe("Only EXERCISE or only FOOD; omit for both") },
  });
  writeTool(server, {
    name: "set_coach_media",
    desc:
      "Give an exercise or food the coach's own photo and/or link (demo video, recipe). Coach Pro and gyms only. " +
      "Applies to every plan this coach gives, past and future, wherever an item with that name appears; clients see " +
      "\"Photo by your coach\". Upload the photo first with upload_file and pass its key. Partial update: omitted fields keep their value; " +
      "clearing both photo and link removes the entry.",
    field: "setCoachMedia",
    args: "input: SetCoachMediaInput!",
    select: COACH_MEDIA,
    shape: { input: setInput },
  });
  writeTool(server, {
    name: "delete_coach_media",
    desc:
      "Remove the coach's own photo and link for one item (id from list_coach_media); clients see the standard photo and video again " +
      "(or the gym's, if the gym set one).",
    field: "deleteCoachMedia",
    args: "id: ID!",
    shape: { id: z.string().min(1) },
    destructive: true,
  });
}
