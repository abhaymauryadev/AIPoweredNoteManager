import { guardedAI } from "@/lib/ai/guard.js";
import { suggestTopics } from "@/services/ai.service.js";

export const dynamic = 'force-dynamic';

export async function POST(req) {
    return guardedAI(req, { required: ["content"] }, async ({ content }) => ({
        suggestions: await suggestTopics(content),
    }));
}
