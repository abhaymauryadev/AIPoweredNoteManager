import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db.js";
import Folder from "@/models/Folder.js";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/route.js";
import { validateFolderName } from "@/lib/validate.js";

export async function GET() {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    try {
        await connectDB();
        const folders = await Folder.find({ userId: session.user.id });
        return NextResponse.json({ folders }, { status: 200 });
    } catch (error) {
        console.error("List folders failed:", error);
        return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
    }
}

export async function POST(req) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    let body;
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const checked = validateFolderName(body?.name);
    if (checked.error) return NextResponse.json({ message: checked.error }, { status: 400 });

    try {
        await connectDB();
        const folder = await Folder.create({ name: checked.value, userId: session.user.id });
        return NextResponse.json({ folder }, { status: 201 });
    } catch (error) {
        console.error("Create folder failed:", error);
        return NextResponse.json({ message: "Internal Server Error" }, { status: 500 });
    }
}
