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
