import { type NextRequest, NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"
import crypto from "crypto"

const searchCache = new Map<string, any>()
const CACHE_DURATION = 5 * 60 * 1000 // 5 minutes

// Utility: create stable hash for caching
function hashKey(query: string, entities: any[]) {
    const ids = entities.map((e) => e.id || e.entityName).join("|")
    return crypto.createHash("sha1").update(query + ids).digest("hex")
}

export async function POST(request: NextRequest) {
    const { query, entities } = await request.json()

    if (!query || !entities) {
        return NextResponse.json({ error: "Query and entities are required" }, { status: 400 })
    }

    // Handle very small datasets
    if (entities.length === 1) {
        return NextResponse.json({ rankedEntities: entities })
    }

    // Create cache key
    const cacheKey = hashKey(query, entities)
    const cached = searchCache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        return NextResponse.json({ rankedEntities: cached.data })
    }

    // Load key
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY
    if (!GEMINI_API_KEY) {
        return NextResponse.json({ error: "GEMINI_API_KEY missing" }, { status: 500 })
    }

    try {
        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY)
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-pro",
        })

        // Build compact entity list for prompt
        const entitiesText = entities
            .slice(0, 200)
            .map(
                (e: any, i: number) =>
                    `${i + 1}. ${e.entityName} (${e.entityType}, ${e.country || "Unknown"} — ${e.highRisk ? "HighRisk" : "Normal"
                    }, ${e.blacklisted ? "Blacklisted" : "Clear"})`
            )
            .join("\n")

        const prompt = `
You are an AI ranking assistant for a negative watchlist system.
Rank ALL entities by relevance to the query and return STRICT JSON ONLY.

Search Query: "${query}"

Entities:
${entitiesText}

Return ONLY valid JSON in this format:
{ "ranked": [3,1,5,2,...] }
`

        const result = await model.generateContent({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { response_mime_type: "application/json" },
        })

        let rankedIndices: number[] = []
        try {
            const parsed = JSON.parse(result.response.text())
            rankedIndices = parsed.ranked || []
        } catch {
            rankedIndices = []
        }

        // Convert to 0-based index, validate
        rankedIndices = rankedIndices
            .map((n) => Number(n) - 1)
            .filter((n) => n >= 0 && n < entities.length)
            .slice(0, entities.length)

        // Fallback to original ordering
        if (rankedIndices.length === 0) {
            rankedIndices = entities.map((_, i) => i)
        }

        const rankedEntities = rankedIndices.map((i) => entities[i])

        searchCache.set(cacheKey, {
            data: rankedEntities,
            timestamp: Date.now(),
        })

        if (searchCache.size > 100) {
            searchCache.delete(Array.from(searchCache.keys())[0])
        }

        return NextResponse.json({ rankedEntities })
    } catch (err) {
        return NextResponse.json({ rankedEntities: entities, fallback: true })
    }
}
