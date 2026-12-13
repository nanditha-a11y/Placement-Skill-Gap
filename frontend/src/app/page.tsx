"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import {
  LayoutDashboard,
  BarChart2,
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Search,
  Download,
  Briefcase,
  Award,
  Sparkles,
  BookOpen,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Compass,
  ExternalLink,
  MessageSquare,
  Send,
  Bot,
  LayoutGrid,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  LineChart,
  Line,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from "recharts";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

interface RoleItem {
  job_title: string;
  domain_cluster: string;
  min_projects_required: number;
  core_must_have_skills: string;
  core_preferred_skills: string;
}

export default function PlacementDashboard() {
  const [view, setView] = useState<"analyzer" | "cohort">("analyzer");
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>("Data Analyst");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<any | null>(null);
  const [trends, setTrends] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<"dashboard" | "coach">("dashboard");
  const [chatInput, setChatInput] = useState<string>("");
  const [coachLoading, setCoachLoading] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<{ role: "ai" | "user"; text: string }[]>([
    {
      role: "ai",
      text: "Hi! I'm your AI Placement & Career Coach. Upload your resume on the right (or ask me anything right now) and I'll build a personalized skill-gap roadmap, rewrite weak resume bullets, or run mock interview prep!",
    },
  ]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/roles`)
      .then((r) => r.json())
      .then((d) => {
        if (d.roles?.length) {
          setRoles(d.roles);
          setSelectedRole(d.roles[0].job_title);
        }
      })
      .catch(() =>
        setError("FastAPI backend unreachable on http://127.0.0.1:8000. Start Uvicorn first.")
      );

    fetch(`${API_BASE}/api/analytics/trends`)
      .then((r) => r.json())
      .then((d) => setTrends(d))
      .catch(() => {});

    fetchHistory();
  }, []);

  const fetchHistory = () => {
    fetch(`${API_BASE}/api/history?limit=12`)
      .then((r) => r.json())
      .then((d) => setHistory(d.runs || []))
      .catch(() => {});
  };

  const filteredRoles = useMemo(() => {
    if (!searchQuery.trim()) return roles;
    const q = searchQuery.toLowerCase();
    return roles.filter(
      (r) =>
        r.job_title.toLowerCase().includes(q) ||
        r.domain_cluster.toLowerCase().includes(q)
    );
  }, [roles, searchQuery]);

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    const lower = f.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setError("Only .pdf or .docx resumes are supported.");
      return;
    }
    setError(null);
    setFile(f);
  };

  const runAnalysis = async () => {
    if (!file) {
      setError("Upload or drop a .pdf / .docx resume on the right panel first.");
      return;
    }
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("target_job_title", selectedRole);

      const res = await fetch(`${API_BASE}/api/analyze-resume`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setAnalysis(data);
      setChatMessages([
        {
          role: "ai",
          text: data.readiness_report.ai_coach_summary || "Analysis complete! Ask me about any missing skill, project idea, or how to reach 85+ readiness.",
        },
      ]);
      fetchHistory();
    } catch (e: any) {
      if (e.name === "AbortError") {
        setError("Analysis timed out after 25s. Check the Uvicorn terminal for OCR or API logs.");
      } else {
        setError(e.message || "Resume analysis failed.");
      }
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  };

  const askCoach = async (question: string) => {
    const q = question.trim();
    if (!q || coachLoading) return;
    const nextMsgs = [...chatMessages, { role: "user" as const, text: q }];
    setChatMessages(nextMsgs);
    setChatInput("");
    setCoachLoading(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: q,
          chat_history: nextMsgs.slice(-6),
          analysis_context: analysis,
        }),
      });
      const data = await res.json();
      setChatMessages([...nextMsgs, { role: "ai" as const, text: data.reply || "Let's review your roadmap steps!" }]);
    } catch {
      setChatMessages([
        ...nextMsgs,
        { role: "ai" as const, text: "Could not reach the AI Coach backend. Check that FastAPI is running on port 8000." },
      ]);
    } finally {
      setCoachLoading(false);
    }
  };

  const pairedRubricData = useMemo(() => {
    if (!analysis) return [];
    return analysis.readiness_report.shap_component_attribution.map((c: any) => ({
      name: c.feature.replace(/\s*\(\d+%\)/, ""),
      Earned: c.earned_pts,
      Benchmark: Number((c.max_pts * 0.8).toFixed(1)),
    }));
  }, [analysis]);

  const radarData = useMemo(() => {
    if (!analysis) return [];
    const all = [
      ...analysis.skill_match.must_have_breakdown,
      ...analysis.skill_match.preferred_breakdown,
    ].slice(0, 7);
    return all.map((s: any) => ({
      subject: s.required_skill.length > 14 ? s.required_skill.slice(0, 14) + ".." : s.required_skill,
      Candidate: Math.round(s.cosine_similarity * 100),
      Target: 85,
    }));
  }, [analysis]);

  const gaugeData = useMemo(() => {
    const score = analysis ? Number(analysis.readiness_report.readiness_score) : 0;
    return [
      { name: "Score", value: score, color: score >= 75 ? "#10B981" : score >= 55 ? "#7C69EF" : "#F6B5B8" },
      { name: "Remaining", value: Math.max(0, 100 - score), color: "#E2E8F0" },
    ];
  }, [analysis]);

  const donutSkillData = useMemo(() => {
    if (!analysis) return [];
    const all = [
      ...analysis.skill_match.must_have_breakdown,
      ...analysis.skill_match.preferred_breakdown,
    ];
    const matched = all.filter((s: any) => s.status === "Matched").length;
    const partial = all.filter((s: any) => s.status === "Partially Matched").length;
    const missing = all.filter((s: any) => s.status === "Missing").length;
    return [
      { name: "Matched", value: matched, color: "#7C69EF" },
      { name: "Partial (0.5x)", value: partial, color: "#F6B5B8" },
      { name: "Missing", value: missing, color: "#E2E8F0" },
    ];
  }, [analysis]);

  const roadmapTrajectoryData = useMemo(() => {
    if (!analysis) return [];
    const base = analysis.readiness_report.readiness_score;
    let cumulative = base;
    const points = [{ step: "Current", Baseline: base, Projected: base }];
    analysis.readiness_report.actionable_roadmap.forEach((item: any, idx: number) => {
      const gain = parseFloat(String(item.estimated_readiness_gain).replace(/[^\d.]/g, "")) || 0;
      cumulative = Math.min(100, Number((cumulative + gain).toFixed(2)));
      points.push({
        step: item.timeline || `Step ${idx + 1}`,
        Baseline: base,
        Projected: cumulative,
      });
    });
    return points;
  }, [analysis]);

  const similarityLineData = useMemo(() => {
    if (!analysis) return [];
    return [
      ...analysis.skill_match.must_have_breakdown,
      ...analysis.skill_match.preferred_breakdown,
    ].map((s: any) => ({
      skill: s.required_skill.length > 12 ? s.required_skill.slice(0, 12) + "..." : s.required_skill,
      fullSkill: s.required_skill,
      closest: s.closest_resume_skill || "None",
      similarity: Number(s.cosine_similarity.toFixed(2)),
    }));
  }, [analysis]);

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-slate-800">
      {/* Slim Left Navigation Rail */}
      <aside className="w-20 bg-white border-r border-slate-100 flex flex-col items-center py-6 justify-between shrink-0 no-print">
        <div className="flex flex-col items-center gap-8">
          <div className="w-11 h-11 rounded-2xl bg-[#1E1E2D] flex items-center justify-center shadow-sm">
            <div className="w-4 h-4 rounded-full bg-[#7C69EF] -mr-1" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#F6B5B8]" />
          </div>

          <nav className="flex flex-col gap-3 flex-1">
          <button
            onClick={() => setActiveTab("dashboard")}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition ${
              activeTab === "dashboard"
                ? "bg-[#F3F1FE] text-[#7C69EF] shadow-2xs"
                : "text-slate-400 hover:bg-slate-50 hover:text-slate-600"
            }`}
            title="Readiness Analytics Dashboard"
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
          <button
            onClick={() => setActiveTab("coach")}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition relative ${
              activeTab === "coach"
                ? "bg-[#F3F1FE] text-[#7C69EF] shadow-2xs"
                : "text-slate-400 hover:bg-slate-50 hover:text-slate-600"
            }`}
            title="AI Career Coach & Interactive Roadmap"
          >
            <Bot className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500" />
          </button>
        </nav>
        </div>

        <button
          onClick={() => window.print()}
          title="Export PDF Report"
          className="w-11 h-11 rounded-xl text-slate-400 hover:text-[#7C69EF] hover:bg-[#F3F1FE] flex items-center justify-center transition"
        >
          <Download className="w-5 h-5" />
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col xl:flex-row min-w-0">
        {/* Center Analytics Canvas */}
        <main className="flex-1 p-6 lg:p-8 space-y-6 min-w-0">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {activeTab === "dashboard" ? "Readiness Dashboard" : "AI Career Coach & Upskilling Studio"}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeTab === "dashboard"
                  ? "Semantic BGE-Base Skill Matching | SHAP Attribution | PCA Nearest-Neighbor Jobs"
                  : "Live Gemini Career Mentor | Personalized Skill-Gap Diagnosis | Curated Course Links"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="bg-white border border-slate-200/80 rounded-full p-1 flex items-center gap-1 shadow-2xs">
                <button
                  onClick={() => setActiveTab("dashboard")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                    activeTab === "dashboard"
                      ? "bg-[#7C69EF] text-white"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Analytics Dashboard
                </button>
                <button
                  onClick={() => setActiveTab("coach")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition ${
                    activeTab === "coach"
                      ? "bg-[#7C69EF] text-white"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" /> AI Career Coach
                </button>
              </div>
            </div>
          </header>
          {activeTab === "coach" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left 7 Cols: Live Interactive AI Career Coach Chat */}
              <div className="lg:col-span-7 bg-white rounded-3xl p-6 border border-slate-100 shadow-2xs flex flex-col h-[740px]">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] flex items-center justify-center">
                      <Bot className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Gemini AI Placement Mentor</h2>
                      <p className="text-[11px] text-slate-400">
                        {analysis?.candidate_profile
                          ? `Context loaded: ${analysis.candidate_profile?.candidate_name ?? "Candidate"} -> ${analysis.skill_match?.target_job_title ?? "Target Role"} (${analysis.readiness_report?.readiness_score ?? "N/A"}/100)`
                          : "Upload a resume on the right panel for personalized skill-gap coaching"}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-600 font-semibold">
                    Live AI
                  </span>
                </div>

                {/* Chat Message Stream */}
                <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
                  {chatMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                          m.role === "ai"
                            ? "bg-[#F8F9FB] text-slate-700 border border-slate-200/70"
                            : "bg-[#7C69EF] text-white shadow-2xs"
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  ))}
                  {coachLoading && (
                    <div className="flex justify-start">
                      <div className="bg-[#F3F1FE] text-[#7C69EF] rounded-2xl px-4 py-2.5 text-xs font-medium animate-pulse">
                        AI Coach is analyzing your profile &amp; drafting recommendations...
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Prompt Chips & Input */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Explain my missing skills & how to learn them",
                      "Give me a capstone project idea for my target role",
                      "Rewrite my resume bullets with metrics",
                      "Ask me 3 mock technical interview questions",
                    ].map((chip) => (
                      <button
                        key={chip}
                        onClick={() => askCoach(chip)}
                        disabled={coachLoading}
                        className="text-[11px] px-3 py-1.5 rounded-xl bg-[#F3F1FE]/70 hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white font-medium transition disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && askCoach(chatInput)}
                      placeholder="Ask your AI Career Coach anything about skills, projects, interviews, or resume..."
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs text-slate-700 focus:outline-none focus:border-[#7C69EF]"
                    />
                    <button
                      onClick={() => askCoach(chatInput)}
                      disabled={coachLoading}
                      className="px-4 py-2.5 rounded-2xl bg-[#7C69EF] hover:bg-[#6A56E5] text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      Send <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right 5 Cols: Descriptive Roadmap & Clickable Course Links */}
              <div className="lg:col-span-5 space-y-4 max-h-[740px] overflow-y-auto pr-1">
                <div className="bg-white rounded-3xl p-5 border border-slate-100 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#7C69EF]" /> Descriptive 4-8 Week Upskilling Roadmap
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Prioritized by SHAP point recovery with curated courses &amp; capstone projects
                  </p>
                </div>

                {!analysis ? (
                  <div className="bg-white rounded-3xl p-8 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                    Upload a resume and click <strong>Run Skill-Gap Analysis</strong> on the right panel to unlock your personalized roadmap and course links.
                  </div>
                ) : (
                  analysis.readiness_report.actionable_roadmap.map((step: any, i: number) => (
                    <div
                      key={i}
                      className="bg-white rounded-3xl p-5 border border-slate-100 shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3F1FE] text-[#7C69EF]">
                          {step.timeline}
                        </span>
                        <span className="text-xs font-bold text-emerald-600">
                          {step.estimated_readiness_gain}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-slate-900">{step.target_skill}</h4>
                        <p className="text-[11px] text-slate-400">{step.priority_rank}</p>
                      </div>

                      {step.coach_explanation && (
                        <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-2xl">
                          {step.coach_explanation}
                        </p>
                      )}

                      {step.study_milestones?.length > 0 && (
                        <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                          {step.study_milestones.map((ms: string, mIdx: number) => (
                            <li key={mIdx}>{ms}</li>
                          ))}
                        </ul>
                      )}

                      {step.deliverable_project && (
                        <div className="text-xs text-slate-700 bg-amber-50/70 border border-amber-200/70 rounded-2xl p-3">
                          <span className="font-semibold text-amber-800">Capstone Project: </span>
                          {step.deliverable_project}
                        </div>
                      )}

                      {step.resource_links?.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-2">
                          {step.resource_links.map((lnk: any, lIdx: number) => (
                            <a
                              key={lIdx}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-xl bg-[#F3F1FE] hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white transition"
                            >
                              {lnk.label} <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>


          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {view === "analyzer" ? (
            <>
              {/* 4 Top KPI Stat Cards */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="saas-card p-5 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] flex items-center justify-center shrink-0">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Readiness Score</p>
                    <p className="text-2xl font-bold text-slate-900 mt-0.5">
                      {analysis ? `${analysis.readiness_report.readiness_score}` : "--"}
                      <span className="text-xs font-normal text-slate-400"> /100</span>
                    </p>
                  </div>
                </div>

                <div className="saas-card p-5 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-[#FDEEEF] text-[#E67A80] flex items-center justify-center shrink-0">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Must-Have Match</p>
                    <p className="text-2xl font-bold text-slate-900 mt-0.5">
                      {analysis ? `${analysis.skill_match.must_have_score_100}%` : "--"}
                    </p>
                  </div>
                </div>

                <div className="saas-card p-5 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-[#EEF6FF] text-[#4B89DC] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Resume Quality</p>
                    <p className="text-2xl font-bold text-slate-900 mt-0.5">
                      {analysis ? `${analysis.resume_audit.quality_score_100}` : "--"}
                      <span className="text-xs font-normal text-slate-400"> /100</span>
                    </p>
                  </div>
                </div>

                <div className="saas-card p-5 flex items-center gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] text-[#10B981] flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Vs. Batch Avg</p>
                    <p className="text-2xl font-bold text-slate-900 mt-0.5 flex items-center gap-1">
                      {analysis ? (
                        <>
                          {analysis.readiness_report.delta_vs_batch_mean >= 0 ? "+" : ""}
                          {analysis.readiness_report.delta_vs_batch_mean}
                          {analysis.readiness_report.delta_vs_batch_mean >= 0 ? (
                            <ArrowUpRight className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <ArrowDownRight className="w-4 h-4 text-rose-500" />
                          )}
                        </>
                      ) : (
                        "--"
                      )}
                    </p>
                  </div>
                </div>
              </section>

              {/* Primary Wide Card: Interactive Readiness Gauge + Paired Bar Chart */}
              <section className="saas-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Career-Readiness Gauge &amp; Component Attribution
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Interactive readiness gauge + earned points vs. Placement-Ready target
                    </p>
                  </div>
                  {analysis && (
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F3F1FE] text-[#7C69EF]">
                      {analysis.readiness_report.readiness_tier}
                    </span>
                  )}
                </div>

                {analysis ? (
                  <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-center">
                    {/* Interactive Semi-Circle Readiness Gauge */}
                    <div className="flex flex-col items-center">
                      <div className="w-full h-36 relative">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={gaugeData}
                              startAngle={180}
                              endAngle={0}
                              innerRadius={52}
                              outerRadius={72}
                              cy="82%"
                              dataKey="value"
                              stroke="none"
                            >
                              {gaugeData.map((entry, idx) => (
                                <Cell key={idx} fill={entry.color} />
                              ))}
                            </Pie>
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-x-0 bottom-3 flex flex-col items-center pointer-events-none">
                          <span className="text-2xl font-bold text-slate-900">
                            {analysis.readiness_report.readiness_score}
                          </span>
                          <span className="text-[11px] text-slate-400">Readiness Index</span>
                        </div>
                      </div>

                      <div className="w-full space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                        <p className="font-bold text-slate-900 truncate">
                          {analysis.profile.candidate_name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {analysis.profile.degree_branch}
                        </p>
                      </div>
                    </div>

                    <div className="lg:col-span-3 h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={pairedRubricData} barGap={8} barSize={18}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                          <XAxis
                            dataKey="name"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748B", fontSize: 12 }}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#94A3B8", fontSize: 11 }}
                          />
                          <Tooltip
                            cursor={{ fill: "#F8FAFC" }}
                            contentStyle={{
                              backgroundColor: "#FFFFFF",
                              borderRadius: "12px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                          <Bar dataKey="Earned" fill="#7C69EF" radius={[8, 8, 8, 8]} />
                          <Bar dataKey="Benchmark" fill="#F6B5B8" radius={[8, 8, 8, 8]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                ) : (
                  <div className="h-52 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-2xl bg-slate-50/50">
                    <p className="text-sm font-medium text-slate-600">
                      Upload a resume and select a target role on the right panel to generate live charts
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Sample resumes are available in data/raw/sample_resumes/
                    </p>
                  </div>
                )}
              </section>

              {/* Middle Row: Skill-Gap Radar Chart + Donut Skill Coverage + Upskilling Area Chart */}
              {analysis && (
                <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Skill-Gap Radar Chart */}
                  <div className="saas-card p-6 flex flex-col justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">Skill-Gap Radar</h3>
                      <p className="text-xs text-slate-400">Candidate match % vs. 85% role benchmark</p>
                    </div>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={radarData}>
                          <PolarGrid stroke="#E2E8F0" />
                          <PolarAngleAxis dataKey="subject" tick={{ fill: "#64748B", fontSize: 10 }} />
                          <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                          <Radar
                            name="Target"
                            dataKey="Target"
                            stroke="#F6B5B8"
                            fill="#F6B5B8"
                            fillOpacity={0.2}
                          />
                          <Radar
                            name="Candidate"
                            dataKey="Candidate"
                            stroke="#7C69EF"
                            fill="#7C69EF"
                            fillOpacity={0.4}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Donut Skill Coverage */}
                  <div className="saas-card p-6 flex flex-col justify-between">
                    <h3 className="text-base font-bold text-slate-900">Skill Coverage</h3>
                    <div className="h-44 relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={donutSkillData}
                            innerRadius={48}
                            outerRadius={68}
                            paddingAngle={4}
                            dataKey="value"
                            stroke="none"
                          >
                            {donutSkillData.map((entry, i) => (
                              <Cell key={i} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-lg font-bold text-slate-900">
                          {analysis.skill_match.must_have_score_100}%
                        </span>
                        <span className="text-[10px] text-slate-400">Core Fit</span>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      {donutSkillData.map((d) => (
                        <div key={d.name} className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-slate-500">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: d.color }}
                            />
                            {d.name}
                          </span>
                          <span className="font-bold text-slate-800">{d.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Upskilling Readiness Trajectory */}
                  <div className="saas-card p-6">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          4-8 Week Trajectory
                        </h3>
                        <p className="text-xs text-slate-400">Projected readiness gain</p>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                        {roadmapTrajectoryData[roadmapTrajectoryData.length - 1]?.Projected}/100
                      </span>
                    </div>

                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={roadmapTrajectoryData}>
                          <defs>
                            <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#7C69EF" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#7C69EF" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                          <XAxis
                            dataKey="step"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748B", fontSize: 10 }}
                          />
                          <YAxis
                            domain={[0, 100]}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#94A3B8", fontSize: 10 }}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="Projected"
                            stroke="#7C69EF"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#projGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="Baseline"
                            stroke="#F6B5B8"
                            strokeWidth={2}
                            fill="none"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </section>
              )}

              {/* PCA/K-Means Nearest-Neighbor Job Matches (JOB0001-JOB0100) */}
              {analysis && analysis.nearest_pca_jobs?.length > 0 && (
                <section className="saas-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Compass className="w-4 h-4 text-[#7C69EF]" /> PCA / K-Means Nearest-Neighbor Job Clusters (k = 5)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Matched against latent PC1?PC8 benchmark job records (JOB0001?JOB0100)
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {analysis.nearest_pca_jobs.map((job: any) => (
                      <div key={job.job_id} className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#7C69EF]">{job.job_id}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            Cluster #{job.kmeans_cluster_id}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 mt-1">{job.job_title}</p>
                        <p className="text-xs text-slate-500">{job.domain_cluster}</p>
                        <p className="text-[11px] font-mono text-slate-400 mt-2">
                          PC1: {job.pc1} | PC2: {job.pc2} | Dist: {job.pca_distance}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Bottom Row: Cosine Similarity Node Chart + Semantic Skill Matrix */}
              {analysis && (
                <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                  <div className="lg:col-span-2 saas-card p-6 flex flex-col justify-between">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        BGE Cosine Similarity
                      </h3>
                      <p className="text-xs text-slate-400">
                        Matched &gt;= 0.82 | Partial 0.60 - 0.81
                      </p>
                    </div>

                    <div className="h-52 mt-4">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={similarityLineData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                          <XAxis
                            dataKey="skill"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#64748B", fontSize: 10 }}
                          />
                          <YAxis
                            domain={[0, 1]}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: "#94A3B8", fontSize: 10 }}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid #E2E8F0",
                              fontSize: "12px",
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="similarity"
                            stroke="#F6B5B8"
                            strokeWidth={2}
                            dot={{ r: 5, fill: "#FFFFFF", stroke: "#7C69EF", strokeWidth: 2.5 }}
                            activeDot={{ r: 7, fill: "#7C69EF" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="lg:col-span-3 saas-card p-6 overflow-x-auto">
                    <h3 className="text-base font-bold text-slate-900 mb-3">
                      Role Skill-Gap Breakdown
                    </h3>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Required Skill</th>
                          <th className="py-2 pr-3 font-medium">Resume Match</th>
                          <th className="py-2 pr-3 font-medium">Sim</th>
                          <th className="py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[
                          ...analysis.skill_match.must_have_breakdown,
                          ...analysis.skill_match.preferred_breakdown,
                        ].map((row: any, i: number) => (
                          <tr key={i} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3 font-semibold text-slate-800">
                              {row.required_skill}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-500">
                              {row.closest_resume_skill || "--"}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-slate-600">
                              {row.cosine_similarity.toFixed(2)}
                            </td>
                            <td className="py-2.5">
                              {row.status === "Matched" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-600 font-medium">
                                  <CheckCircle2 className="w-3 h-3" /> Matched
                                </span>
                              )}
                              {row.status === "Partially Matched" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-600 font-medium">
                                  <AlertCircle className="w-3 h-3" /> Partial
                                </span>
                              )}
                              {row.status === "Missing" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-600 font-medium">
                                  <XCircle className="w-3 h-3" /> Missing
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          ) : (
            /* Placement Cell Cohort Analytics View */
            <div className="space-y-6">
              {trends && (
                <>
                  <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="saas-card p-5">
                      <p className="text-xs text-slate-400">Benchmark Students</p>
                      <p className="text-2xl font-bold text-slate-900 mt-1">
                        {trends.cohort_summary.total_students}
                      </p>
                    </div>
                    <div className="saas-card p-5">
                      <p className="text-xs text-slate-400">Cohort Mean Readiness</p>
                      <p className="text-2xl font-bold text-[#7C69EF] mt-1">
                        {trends.cohort_summary.mean_readiness} / 100
                      </p>
                    </div>
                    <div className="saas-card p-5">
                      <p className="text-xs text-slate-400">Placement Ready (&gt;=75)</p>
                      <p className="text-2xl font-bold text-emerald-600 mt-1">
                        {trends.cohort_summary.tier_distribution["Placement Ready (>=75)"] || 0}
                      </p>
                    </div>
                    <div className="saas-card p-5">
                      <p className="text-xs text-slate-400">High Skill Gap (&lt;55)</p>
                      <p className="text-2xl font-bold text-rose-500 mt-1">
                        {trends.cohort_summary.tier_distribution["High Skill Gap (<55)"] || 0}
                      </p>
                    </div>
                  </section>

                  <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="saas-card p-6">
                      <h3 className="text-base font-bold text-slate-900 mb-4">
                        Top Market-Demanded Skills (320 JDs)
                      </h3>
                      <div className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={trends.top_technical_skills.slice(0, 8)} barSize={20}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                            <XAxis
                              dataKey="skill"
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: "#64748B", fontSize: 11 }}
                            />
                            <YAxis
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: "#94A3B8", fontSize: 11 }}
                            />
                            <Tooltip
                              contentStyle={{
                                borderRadius: "12px",
                                border: "1px solid #E2E8F0",
                                fontSize: "12px",
                              }}
                            />
                            <Bar
                              dataKey="weighted_demand_score"
                              name="Demand Score"
                              fill="#7C69EF"
                              radius={[8, 8, 8, 8]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="saas-card p-6">
                      <h3 className="text-base font-bold text-slate-900 mb-4">
                        Domain Cluster Readiness (k = 5)
                      </h3>
                      <div className="space-y-4">
                        {trends.cohort_summary.domain_breakdown.map((d: any) => (
                          <div key={d.domain_cluster}>
                            <div className="flex justify-between text-xs font-semibold mb-1.5">
                              <span className="text-slate-700">{d.domain_cluster}</span>
                              <span className="text-[#7C69EF]">
                                Mean {d.mean} | Median {d.median}
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#7C69EF] rounded-full"
                                style={{ width: `${d.mean}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {/* Live Neon PostgreSQL History */}
              <section className="saas-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-slate-900">
                    Neon PostgreSQL Persisted Runs
                  </h3>
                  <button
                    onClick={fetchHistory}
                    className="text-xs px-3 py-1.5 rounded-xl bg-[#F3F1FE] text-[#7C69EF] font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No runs persisted yet. Analyze a resume to store results in Neon PostgreSQL.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Candidate</th>
                          <th className="py-2 pr-3 font-medium">Target Role</th>
                          <th className="py-2 pr-3 font-medium">Score</th>
                          <th className="py-2 pr-3 font-medium">Tier</th>
                          <th className="py-2 font-medium">Resume File</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {history.map((h: any) => (
                          <tr key={h.run_id}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-800">
                              {h.candidate_name}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600">{h.target_job_title}</td>
                            <td className="py-2.5 pr-3 font-bold text-[#7C69EF]">
                              {h.readiness_score}/100
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600">{h.readiness_tier}</td>
                            <td className="py-2.5 text-slate-400">{h.file_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        
            </>
          )}
        </main>

        {/* Right Contextual Panel */}
        <aside className="w-full xl:w-96 bg-gradient-to-b from-[#F4F1FD]/70 via-white to-white border-l border-slate-100 p-6 space-y-6 shrink-0">
          <div className="space-y-4 no-print">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Analyze Resume</h2>
              <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition bg-white ${
                dragActive
                  ? "border-[#7C69EF] bg-[#F3F1FE]/50"
                  : "border-slate-200 hover:border-[#7C69EF]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <div className="w-10 h-10 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] flex items-center justify-center mx-auto mb-2">
                <UploadCloud className="w-5 h-5" />
              </div>
              {file ? (
                <div>
                  <p className="text-xs font-bold text-slate-800 truncate">{file.name}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {(file.size / 1024).toFixed(1)} KB | Click to replace
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Drop PDF or DOCX resume here
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Supports native &amp; scanned OCR files
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">
                Target Role ({filteredRoles.length} available)
              </label>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#7C69EF] shadow-2xs"
              >
                {filteredRoles.map((r) => (
                  <option key={r.job_title} value={r.job_title}>
                    {r.job_title} | {r.domain_cluster}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={runAnalysis}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#7C69EF] hover:bg-[#6A56E5] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Running Semantic Engine...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> Run Skill-Gap Analysis
                </>
              )}
            </button>
          </div>

          {/* Resume Quality Audit + Inline Error Highlighter */}
          {analysis && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#7C69EF]" /> 4-8 Week Roadmap
                </h3>
                <button
                  onClick={() => setActiveTab("coach")}
                  className="text-[11px] font-semibold text-[#7C69EF] hover:underline flex items-center gap-1"
                >
                  Open AI Coach <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>

              <div className="space-y-2.5">
                {analysis.readiness_report.actionable_roadmap.slice(0, 3).map((step: any, i: number) => (
                  <div
                    key={i}
                    onClick={() => setActiveTab("coach")}
                    className="bg-white rounded-2xl p-3 border border-slate-100 hover:border-[#7C69EF]/40 cursor-pointer shadow-2xs transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-[#7C69EF]">{step.timeline}</span>
                      <span className="text-[10px] font-bold text-emerald-600">{step.estimated_readiness_gain}</span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 mt-0.5">{step.target_skill}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
