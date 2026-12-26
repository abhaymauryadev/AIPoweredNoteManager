import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db.js";
import Folder from "@/models/Folder.js";
import Note from "@/models/Note.js";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route.js";
import { isValidId } from "@/lib/validate.js";

const notFound = () => NextResponse.json({ message: "Folder not found" }, { status: 404 });
const serverError = () => NextResponse.json({ message: "Internal Server Error" }, { status: 500 });

export async function GET(req, { params: paramsPromise }) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { id } = await paramsPromise;
    if (!isValidId(id)) return notFound();

    try {
        await connectDB();
        const folder = await Folder.findOne({ _id: id, userId: session.user.id });
        if (!folder) return notFound();
        return NextResponse.json({ folder }, { status: 200 });
    } catch (error) {
        console.error("Get folder failed:", error);
        return serverError();
    }
}

export async function DELETE(req, { params: paramsPromise }) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { id } = await paramsPromise;
    if (!isValidId(id)) return notFound();

    try {
        await connectDB();
        const folder = await Folder.findOne({ _id: id, userId: session.user.id });
        if (!folder) return notFound();

        if (folder.name === "General") {
            return NextResponse.json({ message: "The General folder can't be deleted" }, { status: 400 });
        }

        // Move the folder's notes (including trashed ones) into General so they aren't orphaned.
        let general = await Folder.findOne({ userId: session.user.id, name: "General" });
        if (!general) general = await Folder.create({ userId: session.user.id, name: "General" });

        const moved = await Note.updateMany(
            { userId: session.user.id, folderId: folder._id },
            { folderId: general._id }
        );
        await folder.deleteOne();

        return NextResponse.json({ message: "Folder deleted", movedNotes: moved.modifiedCount }, { status: 200 });
    } catch (error) {
        console.error("Delete folder failed:", error);
        return serverError();
    }
}
