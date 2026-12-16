import { NextRequest, NextResponse } from "next/server";

const OLLAMA_URL = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434/api/chat";
const FAST_CHAT_MODEL = process.env.OLLAMA_CHAT_MODEL || "qwen2.5:1.5b";
const FALLBACK_COACH_MODEL = "placement-coach:latest";

function summarizeContext(ctx: any): string {
  if (!ctx || typeof ctx !== "object") return "";
  const prof = ctx.profile || ctx.candidate_profile || {};
  const match = ctx.skill_match || {};
  const rep = ctx.readiness_report || {};
  const audit = ctx.resume_audit || {};

  const missingMust = (match.must_have_breakdown || [])
    .filter((s: any) => s.status === "Missing")
    .map((s: any) => s.required_skill);
  const partialMust = (match.must_have_breakdown || [])
    .filter((s: any) => s.status === "Partially Matched")
    .map((s: any) => s.required_skill);

  return [
    `Candidate: ${prof.candidate_name || "Student"} (${prof.degree_branch || "Engineering"})`,
    `Target Role: ${match.target_job_title || "N/A"} | Readiness Score: ${rep.readiness_score ?? "N/A"}/100 (${rep.readiness_tier || ""})`,
    `Current Skills: ${(prof.technical_skills || []).join(", ") || "None"}`,
    `Missing Must-Have Skills: ${missingMust.join(", ") || "None"}`,
    `Partial Skills: ${partialMust.join(", ") || "None"}`,
    `Resume Audit: ${audit.recommendations || "None"}`,
  ].join("\n");
}

async function queryOllama(model: string, messages: Array<{ role: string; content: string }>) {
  return fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      keep_alive: "30m",
      options: {
        temperature: 0.35,
        num_ctx: 2048,
        num_predict: 400,
      },
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    const history = Array.isArray(body?.history) ? body.history : [];
    const contextSummary = summarizeContext(body?.analysisContext);

    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    let systemPrompt =
      "You are an expert AI Placement & Career Coach for engineering students. " +
      "Give concise, practical, encouraging advice using bullet points and bold highlights.";

    if (contextSummary) {
      systemPrompt += `\n\nActive Student Resume Context:\n${contextSummary}`;
    }

    const messages = [
      { role: "system", content: systemPrompt },
      ...history.slice(-6).map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || ""),
      })),
      { role: "user", content: message },
    ];

    let usedModel = FAST_CHAT_MODEL;
    let res = await queryOllama(FAST_CHAT_MODEL, messages);

    // Automatic fallback to fine-tuned placement-coach if qwen2.5:1.5b is unavailable
    if (!res.ok) {
      usedModel = FALLBACK_COACH_MODEL;
      res = await queryOllama(FALLBACK_COACH_MODEL, messages);
    }

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Ollama returned ${res.status}: ${errText}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const reply = data?.message?.content?.trim() || "No response generated.";
    return NextResponse.json({ reply, model: usedModel });
  } catch (err: any) {
    return NextResponse.json(
      { error: `Ollama connection error: ${err?.message || String(err)}` },
      { status: 500 }
    );
  }
}