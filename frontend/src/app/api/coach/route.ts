import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

function getGeminiApiKey(): string {
  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  if (envKey && envKey !== "YOUR_ACTUAL_API_KEY") return envKey;
  for (const envPath of [
    path.join(process.cwd(), ".env.local"),
    path.join(process.cwd(), ".env"),
    path.join(process.cwd(), "..", ".env"),
  ]) {
    try {
      if (fs.existsSync(envPath)) {
        const raw = fs.readFileSync(envPath, "utf-8").replace(/^\uFEFF/, "");
        for (const line of raw.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed.startsWith("GEMINI_API_KEY")) {
            const eqIdx = trimmed.indexOf("=");
            if (eqIdx !== -1) {
              const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
              if (val && val !== "YOUR_ACTUAL_API_KEY") return val;
            }
          }
        }
      }
    } catch {}
  }
  return "";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    const chatHistory = Array.isArray(body?.chat_history) ? body.chat_history : [];
    const analysis = body?.analysis || null;

    if (!message) {
      return NextResponse.json({ reply: "Please enter a question." });
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json({
        reply: "GEMINI_API_KEY not found in .env. Please add your key and try again.",
      });
    }

    let contextBlock = "No resume uploaded yet — answer as an expert AI Career Coach, Technical Mentor, and Placement Advisor.";
    if (analysis?.candidate_profile) {
      const prof = analysis.candidate_profile || {};
      const match = analysis.skill_match || {};
      const rep = analysis.readiness_report || {};
      contextBlock = [
        `Candidate: ${prof.candidate_name || "Candidate"} (${prof.degree_branch || "N/A"}, CGPA: ${prof.cgpa ?? "N/A"})`,
        `Target Role: ${match.target_job_title || "N/A"} (${match.domain_cluster || "N/A"})`,
        `Readiness Score: ${rep.readiness_score ?? "N/A"}/100`,
        `Technical Skills: ${(prof.technical_skills || []).join(", ") || "None"}`,
        `Soft Skills: ${(prof.soft_skills || []).join(", ") || "None"}`,
        `Projects: ${(prof.projects || []).join(" | ") || "None"}`,
        `Missing Must-Have: ${(match.missing_must_have || []).join(", ") || "None"}`,
        `Partial Must-Have: ${(match.partial_must_have || []).join(", ") || "None"}`,
      ].join("\n");
    }

    const historyText = chatHistory
      .slice(-6)
      .map((m: { role?: string; text?: string }) => `${m.role === "user" ? "User" : "Coach"}: ${m.text || ""}`)
      .join("\n");

    const prompt = `You are an expert, friendly AI Career Coach, Technical Mentor, and Placement Strategist.
Answer ANY question clearly, thoroughly, and concisely. If a resume is present in Candidate Context below, personalize your answer using their exact skills, projects, CGPA, and target role.

=== CANDIDATE CONTEXT ===
${contextBlock}

=== RECENT CONVERSATION ===
${historyText}

=== USER QUESTION ===
${message}`;

    for (const model of ["gemini-3-flash-preview", "gemini-2.5-flash-lite", "gemini-3.8-flash"]) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
            signal: controller.signal,
          }
        );
        clearTimeout(timer);
        if (gRes.ok) {
          const gData = await gRes.json();
          const text = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return NextResponse.json({ reply: text.trim() });
        }
      } catch {}
    }

    return NextResponse.json({
      reply: "Gemini is momentarily busy. Please click Send again in a few seconds.",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected error";
    return NextResponse.json({ reply: `Coach error: ${msg}` });
  }
}