import { NextResponse } from "next/server";
import {connectDB} from "@/lib/db.js"
import Note from "@/models/Note.js"
import { sanitizeNoteContent } from "@/lib/sanitize.js";
import { isValidId, userOwnsFolder } from "@/lib/validate.js";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route.js";


export async function GET(req, {params: paramsPromise}){
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({message: "Unauthorized"}, {status: 401});

    await connectDB();
    const params = await paramsPromise;

    if (!isValidId(params.id)) {
        return NextResponse.json({message: "Note not found"}, {status: 404});
    }

    const note = await Note.findOne({ _id: params.id, userId: session.user.id });

    if(!note) {
        return NextResponse.json({message: "Note not found"}, {status: 404});
    }

    // Sanitise on read too, so notes saved before sanitising existed are safe to render.
    const safe = note.toObject();
    safe.content = sanitizeNoteContent(safe.content);
    return NextResponse.json({note: safe}, {status: 200});
}


export async function PUT(req, {params: paramsPromise}){
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({message: "Unauthorized"}, {status: 401});

    const body = await req.json();
    await connectDB();
    const params = await paramsPromise;

    // Whitelist editable fields — never let the client overwrite userId, isDeleted, etc.
    const { title, content, tags, folderId, summary } = body;
    const patch = {};
    if (title !== undefined) patch.title = title;
    if (content !== undefined) patch.content = sanitizeNoteContent(content);
    if (tags !== undefined) patch.tags = tags;
    if (folderId !== undefined) {
        if (!(await userOwnsFolder(session.user.id, folderId))) {
            return NextResponse.json({message: "Folder not found"}, {status: 404});
        }
        patch.folderId = folderId;
    }
    if (summary !== undefined) patch.summary = summary;

    const updated = await Note.findOneAndUpdate(
        { _id: params.id, userId: session.user.id },
        patch,
        { new: true }
    );

    if (!updated) {
        return NextResponse.json({message: "Note not found"}, {status: 404});
    }

    return NextResponse.json({updated}, {status: 200});
}

export async function DELETE(req, {params: paramsPromise}){
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({message: "Unauthorized"}, {status: 401});

    await connectDB();
    const params = await paramsPromise;

    const deleted = await Note.findOneAndUpdate(
        { _id: params.id, userId: session.user.id },
        { isDeleted: true, deletedAt: new Date() },
        { new: true }
    );

    if (!deleted) {
        return NextResponse.json({message: "Note not found"}, {status: 404});
    }

    return NextResponse.json({deleted}, {status: 200});
}
