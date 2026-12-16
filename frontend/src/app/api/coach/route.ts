import { NextRequest, NextResponse } from "next/server";

const OLLAMA_URL = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:1.5b";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    const history = Array.isArray(body?.history) ? body.history : [];
    const ctx = body?.analysisContext;

    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    let systemPrompt =
      "You are an expert AI Placement & Career Coach for engineering students. " +
      "Give concise, structured advice with bullet points and bold highlights.";

    if (ctx && typeof ctx === "object") {
      const prof = ctx.profile || ctx.candidate_profile || {};
      const match = ctx.skill_match || {};
      const rep = ctx.readiness_report || {};
      systemPrompt += `\n\nStudent Context: Role=${match.target_job_title || "N/A"}, Score=${rep.readiness_score ?? "N/A"}/100, Skills=${(prof.technical_skills || []).join(", ")}`;
    }

    // 1. Try Local / Tunneled Ollama first
    try {
      const ollamaRes = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          stream: false,
          messages: [
            { role: "system", content: systemPrompt },
            ...history.slice(-6).map((m: any) => ({
              role: m.role === "assistant" ? "assistant" : "user",
              content: String(m.content || ""),
            })),
            { role: "user", content: message },
          ],
        }),
      });

      if (ollamaRes.ok) {
        const data = await ollamaRes.json();
        return NextResponse.json({
          reply: data?.message?.content?.trim() || "No response generated.",
          model: OLLAMA_MODEL,
        });
      }
    } catch {
      // Fall through to cloud Gemini API when deployed on Vercel
    }

    // 2. Cloud Fallback: Gemini API
    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "Neither local Ollama nor cloud GEMINI_API_KEY is available." },
        { status: 503 }
      );
    }

    const geminiRes = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [
            ...history.slice(-6).map((m: any) => ({
              role: m.role === "assistant" ? "model" : "user",
              parts: [{ text: String(m.content || "") }],
            })),
            { role: "user", parts: [{ text: message }] },
          ],
        }),
      }
    );

    const gData = await geminiRes.json();
    const reply =
      gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      "Could not generate a response.";
    return NextResponse.json({ reply, model: "gemini-2.5-flash" });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Unexpected server error" },
      { status: 500 }
    );
  }
}
