import { guardedAI } from "@/lib/ai/guard.js";
import { fixGrammar } from "@/services/ai.service.js";

export const dynamic = 'force-dynamic';

export async function POST(req) {
    return guardedAI(req, { required: ["content"] }, async ({ content }) => ({
        fixed: await fixGrammar(content),
    }));
}
