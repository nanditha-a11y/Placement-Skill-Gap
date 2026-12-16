"use client";

import React, { useEffect, useState, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Bot,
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
} from "recharts";
import CareerCoachStudio, { ChatMessage } from "@/components/CareerCoachStudio";
import UpskillingRoadmapView from "@/components/UpskillingRoadmapView";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

interface RoleItem {
  job_title: string;
  domain_cluster: string;
  min_projects_required: number;
  core_must_have_skills: string;
  core_preferred_skills: string;
}

const DEFAULT_WELCOME_MSG: ChatMessage = {
  role: "ai",
  text: "Hi! I'm your AI Placement & Career Coach. Upload your resume on the right (or pick a prompt above) and I'll build a personalized skill-gap roadmap, rewrite weak resume bullets, or run mock interview prep!",
};

export default function PlacementDashboard() {
  const [activeView, setActiveView] = useState<"analyzer" | "coach" | "roadmap">("analyzer");
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRole, setSelectedRole] = useState<string>("Data Analyst");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<any | null>(null);
  const [chatInput, setChatInput] = useState<string>("");
  const [coachLoading, setCoachLoading] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([DEFAULT_WELCOME_MSG]);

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
  }, []);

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
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("target_job_title", selectedRole);

      const res = await fetch(`${API_BASE}/api/analyze-resume`, {
        method: "POST",
        body: formData,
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
          text:
            data.readiness_report?.ai_coach_summary ||
            `Analysis complete for **${data.skill_match?.target_job_title || selectedRole}** (${data.readiness_report?.readiness_score}/100)! Ask me about any missing skill, capstone project idea, or check the **Suggested Roadmap** tab for your full study plan.`,
        },
      ]);
    } catch (e: any) {
      setError(e.message || "Resume analysis failed.");
    } finally {
      setLoading(false);
    }
  };

  const askCoach = async (question: string) => {
    const q = question.trim();
    if (!q || coachLoading) return;
    const nextMsgs: ChatMessage[] = [...chatMessages, { role: "user", text: q }];
    setChatMessages(nextMsgs);
    setChatInput("");
    setCoachLoading(true);
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: q,
          history: nextMsgs.slice(-8).map((m) => ({
            role: m.role === "ai" ? "assistant" : "user",
            content: m.text,
          })),
          analysisContext: analysis,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatMessages([
          ...nextMsgs,
          { role: "ai", text: data.error || "Local AI service error." },
        ]);
      } else {
        setChatMessages([
          ...nextMsgs,
          { role: "ai", text: data.reply || "Let's review your roadmap steps!" },
        ]);
      }
    } catch {
      setChatMessages([
        ...nextMsgs,
        {
          role: "ai",
          text: "Could not reach local AI service. Make sure Ollama is running.",
        },
      ]);
    } finally {
      setCoachLoading(false);
    }
  };

  const handleAskCoachFromRoadmap = (prompt: string) => {
    setActiveView("coach");
    askCoach(prompt);
  };

  const resetChat = () => {
    setChatMessages([
      analysis?.readiness_report?.ai_coach_summary
        ? { role: "ai", text: analysis.readiness_report.ai_coach_summary }
        : DEFAULT_WELCOME_MSG,
    ]);
  };

  const pairedRubricData = useMemo(() => {
    if (!analysis) return [];
    return analysis.readiness_report.shap_component_attribution.map((c: any) => ({
      name: c.feature.replace(/\s*\(\d+%\)/, ""),
      Earned: c.earned_pts,
      Benchmark: Number((c.max_pts * 0.8).toFixed(1)),
    }));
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
      skill: s.required_skill.length > 12 ? s.required_skill.slice(0, 12) + "…" : s.required_skill,
      fullSkill: s.required_skill,
      closest: s.closest_resume_skill || "None",
      similarity: Number(s.cosine_similarity.toFixed(2)),
    }));
  }, [analysis]);

  const candidateProfile = analysis?.profile || analysis?.candidate_profile;
  const quantifiedBullets =
    analysis?.resume_audit?.quantified_bullets_count ??
    analysis?.resume_audit?.quantified_metrics_count ??
    0;

  const navItems = [
    { id: "analyzer" as const, label: "Analytics Dashboard", icon: LayoutDashboard },
    { id: "coach" as const, label: "AI Career Coach", icon: Bot, badge: true },
    {
      id: "roadmap" as const,
      label: "Suggested Roadmap",
      icon: BookOpen,
      badge: Boolean(analysis),
    },
  ];

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-slate-800">
      {/* Slim Left SaaS Navigation Rail */}
      <aside className="w-20 bg-white border-r border-slate-100 flex flex-col items-center py-6 justify-between shrink-0 no-print sticky top-0 h-screen">
        <div className="flex flex-col items-center gap-8">
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="w-11 h-11 rounded-2xl bg-[#1E1E2D] flex items-center justify-center shadow-sm cursor-pointer"
            onClick={() => setActiveView("analyzer")}
          >
            <div className="w-4 h-4 rounded-full bg-[#7C69EF] -mr-1" />
            <div className="w-3.5 h-3.5 rounded-full bg-[#F6B5B8]" />
          </motion.div>

          <nav className="flex flex-col gap-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  title={item.label}
                  className={`relative w-11 h-11 rounded-2xl flex items-center justify-center transition ${
                    isActive
                      ? "bg-[#F3F1FE] text-[#7C69EF] shadow-2xs ring-1 ring-[#7C69EF]/20"
                      : "text-slate-400 hover:text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.badge && (
                    <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          onClick={() => window.print()}
          title="Export PDF Report"
          className="w-11 h-11 rounded-2xl text-slate-400 hover:text-[#7C69EF] hover:bg-[#F3F1FE] flex items-center justify-center transition"
        >
          <Download className="w-5 h-5" />
        </button>
      </aside>

      {/* Main Content + Right Contextual Resume Analysis Panel */}
      <div className="flex-1 flex flex-col xl:flex-row min-w-0">
        {/* Center Workspace */}
        <main className="flex-1 p-6 lg:p-8 space-y-6 min-w-0">
          {/* Top Header Bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 no-print">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {activeView === "analyzer" && "Readiness Dashboard"}
                {activeView === "coach" && "AI Career Coach & Upskilling Studio"}
                {activeView === "roadmap" && "Suggested Learning Roadmap"}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeView === "analyzer" &&
                  "Semantic BGE-Base Skill Matching • SHAP Career-Readiness Attribution"}
                {activeView === "coach" &&
                  "Interactive AI Career Mentor • Personalized Skill-Gap Diagnosis & Guidance"}
                {activeView === "roadmap" &&
                  "SHAP-Prioritized 4–8 Week Upskilling Milestones • Curated Courses & Capstones"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {activeView === "analyzer" && (
                <div className="relative hidden sm:block">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter 16 roles or domains..."
                    className="bg-white border border-slate-200/80 rounded-full pl-10 pr-4 py-2 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#7C69EF] w-56 shadow-2xs transition"
                  />
                </div>
              )}

              {/* Pill Navigation Switcher */}
              <div className="bg-white border border-slate-200/80 rounded-full p-1 flex items-center gap-1 shadow-2xs">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveView(item.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition ${
                        isActive
                          ? "bg-[#7C69EF] text-white shadow-xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {analysis && (
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-full bg-white border border-slate-200/80 hover:border-[#7C69EF] text-xs font-semibold text-slate-700 flex items-center gap-1.5 shadow-2xs transition"
                >
                  <Download className="w-3.5 h-3.5 text-[#7C69EF]" /> Export PDF
                </button>
              )}
            </div>
          </header>

          {/* Error Banner */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* View Switcher */}
          <AnimatePresence mode="wait">
            {activeView === "coach" ? (
              <motion.div
                key="coach-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <CareerCoachStudio
                  analysis={analysis}
                  chatMessages={chatMessages}
                  chatInput={chatInput}
                  setChatInput={setChatInput}
                  coachLoading={coachLoading}
                  askCoach={askCoach}
                  onResetChat={resetChat}
                  onOpenRoadmap={() => setActiveView("roadmap")}
                />
              </motion.div>
            ) : activeView === "roadmap" ? (
              <motion.div
                key="roadmap-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <UpskillingRoadmapView
                  analysis={analysis}
                  onAskCoachAboutSkill={handleAskCoachFromRoadmap}
                />
              </motion.div>
            ) : (
              <motion.div
                key="analyzer-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* 4 Top KPI Stat Cards */}
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    {
                      label: "Readiness Score",
                      value: analysis ? `${analysis.readiness_report.readiness_score}` : "—",
                      suffix: analysis ? " /100" : "",
                      icon: Award,
                      bg: "bg-[#F3F1FE]",
                      fg: "text-[#7C69EF]",
                    },
                    {
                      label: "Must-Have Match",
                      value: analysis ? `${analysis.skill_match.must_have_score_100}%` : "—",
                      suffix: "",
                      icon: Briefcase,
                      bg: "bg-[#FDEEEF]",
                      fg: "text-[#E67A80]",
                    },
                    {
                      label: "Resume Quality",
                      value: analysis ? `${analysis.resume_audit.quality_score_100}` : "—",
                      suffix: analysis ? " /100" : "",
                      icon: FileText,
                      bg: "bg-[#EEF6FF]",
                      fg: "text-[#4B89DC]",
                    },
                    {
                      label: "Vs. Batch Avg",
                      value: analysis
                        ? `${analysis.readiness_report.delta_vs_batch_mean >= 0 ? "+" : ""}${
                            analysis.readiness_report.delta_vs_batch_mean
                          }`
                        : "—",
                      suffix: "",
                      icon: Sparkles,
                      bg: "bg-[#ECFDF5]",
                      fg: "text-[#10B981]",
                      delta: analysis?.readiness_report?.delta_vs_batch_mean,
                    },
                  ].map((kpi, idx) => {
                    const Icon = kpi.icon;
                    return (
                      <motion.div
                        key={kpi.label}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: idx * 0.04 }}
                        whileHover={{ y: -2 }}
                        className="saas-card saas-card-interactive p-5 flex items-center gap-4"
                      >
                        <div
                          className={`w-11 h-11 rounded-2xl ${kpi.bg} ${kpi.fg} flex items-center justify-center shrink-0`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-400 font-medium">{kpi.label}</p>
                          <p className="text-2xl font-bold text-slate-900 mt-0.5 flex items-center gap-1">
                            {kpi.value}
                            {kpi.suffix && (
                              <span className="text-xs font-normal text-slate-400">
                                {kpi.suffix}
                              </span>
                            )}
                            {typeof kpi.delta === "number" &&
                              (kpi.delta >= 0 ? (
                                <ArrowUpRight className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4 text-rose-500" />
                              ))}
                          </p>
                        </div>
                      </motion.div>
                    );
                  })}
                </section>

                {/* Primary Wide Card: Paired Bar Chart */}
                <section className="saas-card p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Readiness Component Attribution
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Earned points vs. Placement-Ready target across weighted rubric pillars
                      </p>
                    </div>
                    {analysis && (
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F3F1FE] text-[#7C69EF]">
                          {analysis.readiness_report.readiness_tier}
                        </span>
                        <button
                          onClick={() => setActiveView("roadmap")}
                          className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F3F1FE] hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white flex items-center gap-1 transition"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> Roadmap
                        </button>
                        <button
                          onClick={() => setActiveView("coach")}
                          className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-900 hover:bg-[#7C69EF] text-white flex items-center gap-1 transition"
                        >
                          <Bot className="w-3.5 h-3.5" /> Coach Me
                        </button>
                      </div>
                    )}
                  </div>

                  {analysis ? (
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-center">
                      <div className="space-y-4">
                        <div>
                          <p className="text-xs text-slate-400">Candidate Profile</p>
                          <p className="text-lg font-bold text-slate-900 mt-0.5">
                            {candidateProfile?.candidate_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {candidateProfile?.degree_branch}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2 text-slate-500">
                              <span className="w-2.5 h-2.5 rounded-full bg-[#7C69EF]" /> Earned Points
                            </span>
                            <span className="font-bold text-slate-800">
                              {analysis.readiness_report.readiness_score} pts
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2 text-slate-500">
                              <span className="w-2.5 h-2.5 rounded-full bg-[#F6B5B8]" /> Benchmark (80%)
                            </span>
                            <span className="font-bold text-slate-800">80.0 pts</span>
                          </div>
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
                                boxShadow: "0 10px 25px -5px rgba(15,23,42,0.08)",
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
                    <div className="h-56 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-2xl bg-gradient-to-b from-[#F3F1FE]/30 to-slate-50/40 px-4">
                      <div className="w-11 h-11 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] flex items-center justify-center mb-2.5">
                        <UploadCloud className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">
                        Upload a resume and select a target role on the right panel to generate live charts
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Sample resumes are available in data/raw/sample_resumes/
                      </p>
                    </div>
                  )}
                </section>

                {/* Middle Row: Donut Skill Coverage + Dual-Area Roadmap Growth Trajectory */}
                {analysis && (
                  <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="saas-card p-6 flex flex-col justify-between">
                      <h3 className="text-base font-bold text-slate-900">Skill Coverage</h3>
                      <div className="h-48 relative">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={donutSkillData}
                              innerRadius={52}
                              outerRadius={74}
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
                          <span className="text-xl font-bold text-slate-900">
                            {analysis.skill_match.must_have_score_100}%
                          </span>
                          <span className="text-[11px] text-slate-400">Core Fit</span>
                        </div>
                      </div>

                      <div className="space-y-2 text-xs">
                        {donutSkillData.map((d) => (
                          <div key={d.name} className="flex items-center justify-between">
                            <span className="flex items-center gap-2 text-slate-500">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: d.color }}
                              />
                              {d.name}
                            </span>
                            <span className="font-bold text-slate-800">{d.value} skills</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-2 saas-card p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            Upskilling Readiness Trajectory
                          </h3>
                          <p className="text-xs text-slate-400">
                            Projected score gain across prioritized 4-to-8-week milestones
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
                          Target: {roadmapTrajectoryData[roadmapTrajectoryData.length - 1]?.Projected}/100
                        </span>
                      </div>

                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={roadmapTrajectoryData}>
                            <defs>
                              <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#7C69EF" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#7C69EF" stopOpacity={0.0} />
                              </linearGradient>
                              <linearGradient id="baseGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#F6B5B8" stopOpacity={0.25} />
                                <stop offset="95%" stopColor="#F6B5B8" stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                            <XAxis
                              dataKey="step"
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: "#64748B", fontSize: 11 }}
                            />
                            <YAxis
                              domain={[0, 100]}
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
                              fillOpacity={1}
                              fill="url(#baseGrad)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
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
                          Matched &gt;= 0.82 | Partial 0.60–0.81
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
                            <tr key={i} className="hover:bg-slate-50/70 transition">
                              <td className="py-2.5 pr-3 font-semibold text-slate-800">
                                {row.required_skill}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-500">
                                {row.closest_resume_skill || "—"}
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
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Right-Side Resume Analysis Section */}
        <aside className="w-full xl:w-96 bg-gradient-to-b from-[#F4F1FD]/70 via-white to-white border-l border-slate-100 p-6 space-y-6 shrink-0">
          <div className="space-y-4 no-print">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Analyze Resume</h2>
              <SlidersHorizontal className="w-4 h-4 text-slate-400" />
            </div>

            <motion.div
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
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
            </motion.div>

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

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              onClick={runAnalysis}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[#7C69EF] hover:bg-[#6854E3] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm shadow-[#7C69EF]/25 transition"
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
            </motion.button>
          </div>

          {analysis && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-3 pt-2 border-t border-slate-100"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Resume Quality Audit</h3>
                <span className="text-xs font-bold text-[#7C69EF]">
                  {analysis.resume_audit.quality_score_100}/100
                </span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-2xs space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Quantified Bullets</span>
                  <span className="font-semibold text-slate-800">
                    {quantifiedBullets} / 3 target
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Spelling Flags</span>
                  <span className="font-semibold text-slate-800">
                    {analysis.resume_audit.spelling_issues_count} issues
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Missing Sections</span>
                  <span className="font-semibold text-slate-800">
                    {analysis.resume_audit.missing_sections?.length
                      ? analysis.resume_audit.missing_sections.join(", ")
                      : "None"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
                  {analysis.resume_audit.recommendations}
                </p>
              </div>
            </motion.div>
          )}

          {analysis && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-3 pt-2 border-t border-slate-100"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#7C69EF]" /> 4–8 Week Roadmap
                </h3>
                <button
                  onClick={() => setActiveView("roadmap")}
                  className="text-[11px] font-semibold text-[#7C69EF] hover:underline flex items-center gap-1"
                >
                  Open Full Roadmap <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>

              <div className="space-y-2.5">
                {analysis.readiness_report.actionable_roadmap.slice(0, 3).map((step: any, i: number) => (
                  <motion.div
                    key={i}
                    whileHover={{ x: 2 }}
                    onClick={() => setActiveView("roadmap")}
                    className="bg-white rounded-2xl p-3 border border-slate-100 hover:border-[#7C69EF]/40 cursor-pointer shadow-2xs transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-[#7C69EF]">{step.timeline}</span>
                      <span className="text-[10px] font-bold text-emerald-600">
                        {step.estimated_readiness_gain}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 mt-0.5">{step.target_skill}</p>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </aside>
      </div>
    </div>
  );
}