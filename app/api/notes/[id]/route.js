import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db.js";
import Note from "@/models/Note.js";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route.js";
import { sanitizeNoteContent } from "@/lib/sanitize.js";
import { isValidId, userOwnsFolder, validateNoteFields } from "@/lib/validate.js";

const notFound = () => NextResponse.json({ message: "Note not found" }, { status: 404 });
const serverError = () => NextResponse.json({ message: "Internal Server Error" }, { status: 500 });

export async function GET(req, { params: paramsPromise }) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const params = await paramsPromise;
    if (!isValidId(params.id)) return notFound();

    try {
        await connectDB();
        const note = await Note.findOne({ _id: params.id, userId: session.user.id });
        if (!note) return notFound();

        // Sanitise on read too, so notes saved before sanitising existed are safe to render.
        const safe = note.toObject();
        safe.content = sanitizeNoteContent(safe.content);
        return NextResponse.json({ note: safe }, { status: 200 });
    } catch (error) {
        console.error("Get note failed:", error);
        return serverError();
    }
}

export async function PUT(req, { params: paramsPromise }) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    let body;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const params = await paramsPromise;
    if (!isValidId(params.id)) return notFound();

    // Whitelist editable fields — never let the client overwrite userId, isDeleted, etc.
    const checked = validateNoteFields(body ?? {});
    if (checked.error) return NextResponse.json({ message: checked.error }, { status: 400 });
    const patch = { ...checked.value };
    if (patch.content !== undefined) patch.content = sanitizeNoteContent(patch.content);

    try {
        await connectDB();

        if (body.folderId !== undefined) {
            if (!(await userOwnsFolder(session.user.id, body.folderId))) {
                return NextResponse.json({ message: "Folder not found" }, { status: 404 });
            }
            patch.folderId = body.folderId;
        }

        const updated = await Note.findOneAndUpdate(
            { _id: params.id, userId: session.user.id },
            patch,
            { new: true }
        );
        if (!updated) return notFound();

        return NextResponse.json({ updated }, { status: 200 });
    } catch (error) {
        console.error("Update note failed:", error);
        return serverError();
    }
}

export async function DELETE(req, { params: paramsPromise }) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const params = await paramsPromise;
    if (!isValidId(params.id)) return notFound();

    try {
        await connectDB();
        const deleted = await Note.findOneAndUpdate(
            { _id: params.id, userId: session.user.id },
            { isDeleted: true, deletedAt: new Date() },
            { new: true }
        );
        if (!deleted) return notFound();

        return NextResponse.json({ deleted }, { status: 200 });
    } catch (error) {
        console.error("Delete note failed:", error);
        return serverError();
    }
}
