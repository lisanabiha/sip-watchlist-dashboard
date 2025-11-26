// /mnt/data/route.ts
import { NextResponse } from "next/server"
import { GoogleGenerativeAI } from "@google/generative-ai"

export async function POST(request: Request) {
    try {
        const { entityName, entityType, country } = await request.json()
        if (!entityName) return NextResponse.json({ error: "Entity name is required" }, { status: 400 })

        const geminiKey = process.env.GOOGLE_API_KEY
        if (!geminiKey) return NextResponse.json({ error: "Gemini API key not configured" }, { status: 500 })

        // Quick guard for placeholder names
        const lower = entityName.toLowerCase()
        const placeholders = ["unknown", "n/a", "test", "sample", "placeholder"]
        if (placeholders.some(p => lower.includes(p))) return NextResponse.json({ relationships: [] })

        const genAI = new GoogleGenerativeAI(geminiKey)
        const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" })

        // STRICT prompt: require URLs and refuse to invent anything.
        const prompt = `You are a Senior AML Analyst.

Target Subject: "${entityName}"
Type: ${entityType || "Person/Entity"}
Context Country: ${country || "Global"}

Task: Identify *verifiable* relationships for AML link analysis. For each relationship you return, you MUST include a public source URL (news article, company registry, court docs, or trusted database). If no verifiable public information exists, return exactly an empty JSON array: []

Return JSON ONLY in this exact format:
[
  {
    "name": "Name of Person/Company",
    "type": "Person" | "Entity",
    "relationship": "Role (e.g., Spouse, Director, Associate)",
    "riskLevel": "High" | "Medium",
    "details": "Short explanation of the link",
    "sourceUrl": "https://..."
  }
]

ABSOLUTELY DO NOT GUESS OR INVENT PEOPLE OR COMPANIES. If you cannot find a URL-backed source for an item, do NOT return it.
JSON ONLY.`

        const result = await model.generateContent(prompt)
        const response = await result.response
        const text = response.text()

        // Clean code fences then parse
        const clean = text.replace(/```json\\n?/g, "").replace(/```/g, "").trim()
        let relationships = []
        try {
            relationships = JSON.parse(clean)
        } catch (e) {
            console.error("JSON parse error from AI:", e)
            // safe fallback
            return NextResponse.json({ relationships: [] })
        }

        if (!Array.isArray(relationships)) return NextResponse.json({ relationships: [] })
        // Extra server-side filter: ensure every item contains a plausible sourceUrl
        const filtered = relationships.filter((r: any) => r && r.name && r.sourceUrl && r.sourceUrl.startsWith("http"))
        return NextResponse.json({ relationships: filtered })
    } catch (err: any) {
        console.error("Discovery error:", err)
        return NextResponse.json({ error: err.message }, { status: 500 })
    }
}
