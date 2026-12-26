import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/route.js";
import { connectDB } from "@/lib/db.js";
import Note from "@/models/Note.js";
import { isValidId } from "@/lib/validate.js";

const TRASH_DAYS = 30;

// Get all soft-deleted notes for current user
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  try {
    await connectDB();

    // Notes sit in the trash for 30 days, then are permanently removed.
    await Note.deleteMany({
      userId: session.user.id,
      isDeleted: true,
      deletedAt: { $lt: new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000) },
    });

    const notes = await Note.find({
      userId: session.user.id,
      isDeleted: true,
    }).sort({ deletedAt: -1 });

    return NextResponse.json({ notes }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

// Empty trash: permanently delete all soft-deleted notes for current user
export async function DELETE() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  await connectDB();

  try {
    const result = await Note.deleteMany({
      userId: session.user.id,
      isDeleted: true,
    });

    return NextResponse.json({ deletedCount: result.deletedCount }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}

// Restore a note from the trash: PATCH /api/trash { id }
export async function PATCH(req) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
  }
  if (!isValidId(body?.id)) return NextResponse.json({ message: "Note not found" }, { status: 404 });

  try {
    await connectDB();
    const restored = await Note.findOneAndUpdate(
      { _id: body.id, userId: session.user.id, isDeleted: true },
      { isDeleted: false, $unset: { deletedAt: "" } },
      { new: true }
    );
    if (!restored) return NextResponse.json({ message: "Note not found" }, { status: 404 });
    return NextResponse.json({ note: restored }, { status: 200 });
  } catch (error) {
    console.error("Restore note failed:", error);
    return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
  }
}
