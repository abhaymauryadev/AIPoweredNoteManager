import { NextResponse } from "next/server";
import {getServerSession} from "next-auth";
import {authOptions} from "../auth/[...nextauth]/route.js";
import {connectDB} from "@/lib/db.js";
import Note from "@/models/Note.js";
import Folder from "@/models/Folder.js";
import { sanitizeNoteContent } from "@/lib/sanitize.js";
import { userOwnsFolder, validateNoteFields } from "@/lib/validate.js";

const MAX_LIST = 1000; // hard cap when the client doesn't paginate

export async function GET(req) {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({message: "Unauthorized"}, {status: 401});

        try {
            await connectDB();

            // Pagination is opt-in (?page=1&limit=50) so existing clients that load everything keep working.
            const sp = new URL(req.url).searchParams;
            const paginated = sp.has("page") || sp.has("limit");
            const limit = paginated
                ? Math.min(Math.max(parseInt(sp.get("limit"), 10) || 20, 1), 100)
                : MAX_LIST;
            const page = Math.max(parseInt(sp.get("page"), 10) || 1, 1);

            const filter = { userId: session.user.id, isDeleted: { $ne: true } };
            const notes = await Note.find(filter)
                .sort({createdAt: -1})
                .skip(paginated ? (page - 1) * limit : 0)
                .limit(limit);

            // Sanitise on read so notes saved before sanitising existed are safe to render/export.
            const safeNotes = notes.map((n) => {
                const o = n.toObject();
                o.content = sanitizeNoteContent(o.content);
                return o;
            });

            if (!paginated) return NextResponse.json({notes: safeNotes}, {status: 200});

            const total = await Note.countDocuments(filter);
            return NextResponse.json({notes: safeNotes, page, limit, total, hasMore: page * limit < total}, {status: 200});
        } catch (error) {
            return NextResponse.json({message: "Internal Server Error"}, {status: 500});
        }
}


export async function POST(req){
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({message: "Unauthorized"}, {status: 401});

        let body;
        try { body = await req.json(); } catch { return NextResponse.json({message: "Invalid JSON body"}, {status: 400}); }

        const checked = validateNoteFields(body ?? {}, { requireAll: true });
        if (checked.error) return NextResponse.json({message: checked.error}, {status: 400});

        try {
            await connectDB();
            let folderId = body.folderId;
            if (folderId && !(await userOwnsFolder(session.user.id, folderId))) {
                return NextResponse.json({message: "Folder not found"}, {status: 404});
            }
            if (!folderId) {
                let folder = await Folder.findOne({ userId: session.user.id, name: "General" });
                if (!folder) {
                    folder = await Folder.create({ userId: session.user.id, name: "General" });
                }
                folderId = folder._id;
            }

            const note = await Note.create({
                title: checked.value.title,
                content: sanitizeNoteContent(checked.value.content),
                userId: session.user.id,
                folderId,
                tags: checked.value.tags ?? [],
            });
            return NextResponse.json({note}, {status: 201});
        
        } catch (error) {
            return NextResponse.json({message: "Internal Server Error"}, {status: 500});
        }
}