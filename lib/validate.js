import mongoose from "mongoose";
import Folder from "../models/Folder.js";

export const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

export function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// True only if the folder exists and belongs to the user.
export async function userOwnsFolder(userId, folderId) {
  if (!isValidId(folderId)) return false;
  return !!(await Folder.exists({ _id: folderId, userId }));
}

export const LIMITS = {
  title: 200,
  content: 5_000_000, // dropped images are embedded as base64, so this must be generous
  tag: 50,
  maxTags: 30,
  summaryItem: 2000,
  maxSummary: 10,
  folderName: 100,
  profileImageUrl: 500,
};

const isStr = (v) => typeof v === "string";

// Validates note fields from a request body. Returns { error } or { value } with only the fields present.
export function validateNoteFields({ title, content, tags, summary }, { requireAll = false } = {}) {
  const value = {};

  if (title !== undefined || requireAll) {
    if (!isStr(title) || !title.trim()) return { error: "Title is required" };
    if (title.length > LIMITS.title) return { error: `Title must be at most ${LIMITS.title} characters` };
    value.title = title;
  }
  if (content !== undefined || requireAll) {
    if (!isStr(content) || !content) return { error: "Content is required" };
    if (content.length > LIMITS.content) return { error: "Content is too large" };
    value.content = content;
  }
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.length > LIMITS.maxTags || !tags.every((t) => isStr(t) && t.trim() && t.length <= LIMITS.tag)) {
      return { error: `Tags must be up to ${LIMITS.maxTags} non-empty strings of at most ${LIMITS.tag} characters` };
    }
    value.tags = tags.map((t) => t.trim());
  }
  if (summary !== undefined) {
    if (!Array.isArray(summary) || summary.length > LIMITS.maxSummary || !summary.every((s) => isStr(s) && s.length <= LIMITS.summaryItem)) {
      return { error: "Invalid summary" };
    }
    value.summary = summary;
  }
  return { value };
}

export function validateFolderName(name) {
  if (!isStr(name) || !name.trim()) return { error: "Folder name is required" };
  if (name.trim().length > LIMITS.folderName) return { error: `Folder name must be at most ${LIMITS.folderName} characters` };
  return { value: name.trim() };
}

// Empty string clears the image; otherwise it must be a short https URL.
export function validateProfileImage(url) {
  if (!isStr(url)) return { error: "Invalid profile image" };
  if (url === "") return { value: "" };
  if (url.length > LIMITS.profileImageUrl) return { error: "Profile image URL is too long" };
  try {
    if (new URL(url).protocol !== "https:") throw new Error();
  } catch {
    return { error: "Profile image must be an https URL" };
  }
  return { value: url };
}

const PREFERENCE_RULES = {
  theme: (v) => ["light", "dark", "system"].includes(v),
  defaultView: (v) => ["grid", "list"].includes(v),
  aiAutoTagging: (v) => typeof v === "boolean",
  showAISuggestions: (v) => typeof v === "boolean",
  spellCheck: (v) => typeof v === "boolean",
  includeSummariesInExport: (v) => typeof v === "boolean",
};

// Keeps only known preference keys with valid values.
export function validatePreferences(prefs) {
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) return { error: "Invalid preferences" };
  const value = {};
  for (const [key, val] of Object.entries(prefs)) {
    if (!(key in PREFERENCE_RULES)) continue;
    if (!PREFERENCE_RULES[key](val)) return { error: `Invalid value for preference "${key}"` };
    value[key] = val;
  }
  return { value };
}
