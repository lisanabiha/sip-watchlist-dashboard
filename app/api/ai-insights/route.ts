// app/api/ai-insights/route.ts

import { NextResponse } from "next/server";

// ---------------------------------------
// Types & Helpers
// ---------------------------------------
type Article = {
    title: string;
    source: string;
    author: string | null;
    published: string | null;
    description: string | null;
    url: string;
    riskFlag?: string | null;
};

// Robust JSON extractor
function extractJson(text: string | null): any | null {
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch { }
    // Handle markdown code blocks if AI adds them
    const clean = text.replace(/```json/g, "").replace(/```/g, "").trim();
    try {
        return JSON.parse(clean);
    } catch { }
    return null;
}

// Internal Fetcher to avoid localhost DNS issues
async function fetchNewsInternal(entityName: string): Promise<Article[]> {
    const API_KEY = process.env.NEWSDATA_API_KEY;
    if (!API_KEY) return [];

    try {
        // Note: removed country=my to ensure global coverage
        const url = `https://newsdata.io/api/1/news?apikey=${API_KEY}&q=${encodeURIComponent(entityName)}&language=en`;
        const res = await fetch(url);
        if (!res.ok) return [];

        const data = await res.json();
        if (!Array.isArray(data.results)) return [];

        return data.results.map((a: any) => ({
            title: a.title || "Untitled",
            source: a.source_id || "Unknown Source",
            author: Array.isArray(a.creator) ? a.creator.join(", ") : a.creator || null,
            published: a.pubDate || null,
            description: a.description || a.content || null,
            url: a.link || "",
            riskFlag: null,
        })).filter((a: any) => a.url); // Filter out items without URLs
    } catch (e) {
        console.error("News fetch error:", e);
        return [];
    }
}

// ---------------------------------------
// Main Route Handler
// ---------------------------------------
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const entityName = String(body.entityName || "").trim();
        const page = Number(body.page || 1);
        const pageSize = Number(body.pageSize || 5);

        if (!entityName) {
            return NextResponse.json({ error: "entityName is required" }, { status: 400 });
        }

        const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;
        if (!GOOGLE_API_KEY) {
            return NextResponse.json({ error: "Missing GOOGLE_API_KEY" }, { status: 500 });
        }

        // 1. Fetch News Internally
        const localArticles = await fetchNewsInternal(entityName);

        // 2. Build Context
        const newsContext = localArticles.length > 0
            ? localArticles.map((a) => `- [${a.source}]: ${a.title}`).join("\n")
            : "No recent news found. Rely entirely on your internal historical database.";

        // 3. ENHANCED PROMPT (The Fix for Longer Summaries)
        const prompt = `
    You are a Senior Chief Compliance Officer and Risk Analyst. 
    Analyze the entity: "${entityName}".

    --- NEWS CONTEXT ---
    ${newsContext}

    --- INSTRUCTIONS ---
    Generate a JSON response. 
    
    For the "summary" field, write a **DETAILED, FACTUAL EXECUTIVE SUMMARY** (approx. 80-120 words).
    You MUST cover these 4 points if data exists in your internal knowledge:
    1. **Identity:** Who are they? (e.g., Former PM, CEO of X).
    2. **Scandal:** What specific case are they linked to? (e.g., 1MDB, Wirecard, FTX).
    3. **Financial Impact:** Mention specific amounts if known (e.g., "RM210 million fine", "$4.5 billion misappropriated").
    4. **Legal Status:** Current status (e.g., "Sentenced to 12 years", "Fugitive", "Acquitted").

    Do not use vague language like "issues were found." Be specific.

    --- REQUIRED OUTPUT JSON FORMAT ---
    {
      "summary": "The detailed paragraph described above...",
      "riskIndicators": ["Specific bullet point 1", "Specific bullet point 2"],
      "globalContext": [
        {
          "title": "Name of the major scandal/event",
          "source": "Official Agency (e.g., DOJ, FBI, High Court)",
          "description": "One sentence explaining the event.",
          "year": "YYYY"
        }
      ]
    }
    `;

        // 4. Call Gemini
        const genUrl = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

        const payload = {
            model: "gemini-2.0-flash", // Use 1.5-flash or 2.0-flash for speed/cost
            messages: [
                { role: "system", content: "You are a specialized JSON-only Compliance AI." },
                { role: "user", content: prompt },
            ],
            response_format: { type: "json_object" }, // CRITICAL: Forces strict JSON
            temperature: 0.1, // Low temp for factual consistency
        };

        const apiRes = await fetch(genUrl, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${GOOGLE_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });

        if (!apiRes.ok) {
            throw new Error(`Gemini API Error: ${apiRes.status}`);
        }

        const raw = await apiRes.json();
        const aiText = raw.choices?.[0]?.message?.content || "{}";
        const aiJson = extractJson(aiText);

        // 5. Defaults
        const summary = aiJson?.summary || `A risk profile for ${entityName} could not be generated due to insufficient data.`;

        // Check if riskIndicators came back, if not use a fallback based on the entity name implies risk
        const riskIndicators = Array.isArray(aiJson?.riskIndicators) && aiJson.riskIndicators.length > 0
            ? aiJson.riskIndicators
            : ["Risk assessment pending manual review"];

        const globalContext = Array.isArray(aiJson?.globalContext)
            ? aiJson.globalContext
            : [];

        // 6. Pagination & Return
        const total = localArticles.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const start = (page - 1) * pageSize;

        return NextResponse.json({
            disclaimer: "ℹ️ AI-generated analysis based on public data.",
            summary,
            riskIndicators,
            globalContext,
            articles: localArticles.slice(start, start + pageSize),
            page,
            total,
            totalPages
        });

    } catch (err: any) {
        console.error("AI-INSIGHTS ERROR:", err);
        return NextResponse.json(
            { error: "Server error", details: String(err) },
            { status: 500 }
        );
    }
}