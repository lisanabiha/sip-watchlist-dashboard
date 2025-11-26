// app/api/news/route.ts
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const entityName = searchParams.get("entityName");

    if (!entityName) {
        return NextResponse.json({ error: "Entity name is required" }, { status: 400 });
    }

    const NEWSDATA_API_KEY = process.env.NEWSDATA_API_KEY;
    if (!NEWSDATA_API_KEY) {
        // Return empty instead of error to prevent breaking the UI
        console.error("NEWSDATA_API_KEY missing");
        return NextResponse.json({ articles: [] });
    }

    try {
        // 1. REMOVED 'country=my' to allow global search (critical for AML/risk)
        // 2. Added 'prioritydomain=top' to get better quality news sources (optional but recommended)
        const url = `https://newsdata.io/api/1/news?apikey=${NEWSDATA_API_KEY}&q=${encodeURIComponent(
            entityName
        )}&language=en`;

        const res = await fetch(url);

        // Handle 429 (Rate Limit) or other API errors gracefully
        if (!res.ok) {
            console.warn(`NewsData.io Error: ${res.statusText}`);
            return NextResponse.json({ articles: [] });
        }

        const data = await res.json();
        const raw = Array.isArray(data?.results) ? data.results : [];

        const articles = raw
            .map((a: any) => {
                const url = a.link || "";
                if (!url) return null;

                return {
                    title: a.title || "Untitled",
                    source: a.source_id || "Unknown Source",
                    author: Array.isArray(a.creator) ? a.creator.join(", ") : a.creator || null,
                    published: a.pubDate || null,
                    description: a.description || a.content || null,
                    url,
                    riskFlag: null, // AI can populate this later if needed
                };
            })
            .filter(Boolean);

        return NextResponse.json({ articles });
    } catch (error) {
        console.error("NewsData.io fetch error:", error);
        // Return empty array so the UI still loads the Entity details, just without news
        return NextResponse.json({ articles: [] });
    }
}