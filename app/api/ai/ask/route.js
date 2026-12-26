import { guardedAI } from "@/lib/ai/guard.js";
import { askAI } from "@/services/ai.service.js";

export const dynamic = 'force-dynamic';

export async function POST(req) {
    return guardedAI(req, { required: ["prompt"], optional: ["context"] }, async ({ prompt, context }) => ({
        answer: await askAI(prompt, context),
    }));
}
