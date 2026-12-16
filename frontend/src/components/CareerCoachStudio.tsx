"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot,
  User,
  Send,
  Sparkles,
  BookOpen,
  RotateCcw,
  Copy,
  Check,
  Target,
  FileEdit,
  HelpCircle,
  Layers,
  MapPin,
  ArrowUpRight,
} from "lucide-react";

export interface ChatMessage {
  role: "ai" | "user";
  text: string;
  timestamp?: string;
}

interface CareerCoachStudioProps {
  analysis: any | null;
  chatMessages: ChatMessage[];
  chatInput: string;
  setChatInput: (val: string) => void;
  coachLoading: boolean;
  askCoach: (question: string) => Promise<void>;
  onResetChat: () => void;
  onOpenRoadmap: () => void;
}

const SUGGESTED_PROMPTS = [
  {
    icon: Target,
    category: "Skill-Gap Strategy",
    title: "Explain my missing skills & study order",
    description: "Break down high-weight gaps and what to learn first",
    prompt: "Explain my missing skills & how to learn them",
  },
  {
    icon: Layers,
    category: "Portfolio Capstone",
    title: "Design a standout project for my role",
    description: "Get an end-to-end project idea tailored to target JDs",
    prompt: "Give me a capstone project idea for my target role",
  },
  {
    icon: FileEdit,
    category: "Resume Impact",
    title: "Rewrite my project bullets with metrics",
    description: "Turn passive descriptions into quantified achievements",
    prompt: "Rewrite my resume bullets with metrics",
  },
  {
    icon: HelpCircle,
    category: "Mock Interview",
    title: "Run 3 technical interview questions",
    description: "Practice role-specific questions based on my profile",
    prompt: "Ask me 3 mock technical interview questions",
  },
];

function FormattedAIMessage({ text }: { text: string }) {
  const lines = text.split("\n");

  const renderInlineTokens = (str: string) => {
    const parts = str.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={idx} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded-md bg-[#F3F1FE] text-[#7C69EF] font-mono text-[12px]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-2.5 text-[14px] leading-relaxed text-slate-700">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        if (trimmed.startsWith("### ") || trimmed.startsWith("## ")) {
          return (
            <h4
              key={i}
              className="text-xs font-bold uppercase tracking-wider text-[#7C69EF] pt-1.5"
            >
              {trimmed.replace(/^#{2,3}\s+/, "")}
            </h4>
          );
        }

        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#7C69EF] mt-2 shrink-0" />
              <span className="flex-1">
                {renderInlineTokens(trimmed.replace(/^[-*•]\s+/, ""))}
              </span>
            </div>
          );
        }

        if (/^\d+\.\s+/.test(trimmed)) {
          const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1">
              <span className="text-xs font-bold text-[#7C69EF] mt-0.5 shrink-0 min-w-[1.25rem]">
                {match?.[1]}
              </span>
              <span className="flex-1">{renderInlineTokens(match?.[2] || trimmed)}</span>
            </div>
          );
        }

        return <p key={i}>{renderInlineTokens(trimmed)}</p>;
      })}
    </div>
  );
}

export default function CareerCoachStudio({
  analysis,
  chatMessages,
  chatInput,
  setChatInput,
  coachLoading,
  askCoach,
  onResetChat,
  onOpenRoadmap,
}: CareerCoachStudioProps) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const candidateProfile = analysis?.profile || analysis?.candidate_profile;
  const hasRoadmap = (analysis?.readiness_report?.actionable_roadmap?.length || 0) > 0;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, coachLoading]);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  const isFreshWelcome = chatMessages.length <= 1;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="w-full saas-card flex flex-col h-[calc(100vh-148px)] min-h-[680px] overflow-hidden"
    >
      {/* Top Studio Header Bar */}
      <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-[#F3F1FE]/75 via-white to-white flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#7C69EF] text-white flex items-center justify-center shadow-sm shadow-[#7C69EF]/25 shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">AI Placement &amp; Career Mentor</h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200/70">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Mentor Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {analysis
                ? `Active Profile: ${candidateProfile?.candidate_name || "Candidate"} • ${
                    analysis.skill_match.target_job_title
                  } (${analysis.readiness_report.readiness_score}/100 Readiness)`
                : "General Career Mode • Upload a resume on the right to unlock personalized skill-gap coaching"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasRoadmap && (
            <button
              onClick={onOpenRoadmap}
              className="px-3.5 py-1.5 rounded-xl bg-[#F3F1FE] hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white border border-[#7C69EF]/20 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>View Suggested Roadmap</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={onResetChat}
            title="Start a fresh coaching conversation"
            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#F3F1FE] text-slate-500 hover:text-[#7C69EF] border border-slate-200/80 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" /> New Session
          </button>
        </div>
      </div>

      {/* Centered Full-Width Chat Stream */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sleek-scroll bg-gradient-to-b from-[#FCFCFE] to-[#F8F9FB]/60">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Welcoming AI Mentor Hero & Suggested Prompts */}
          {isFreshWelcome && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="rounded-3xl bg-white border border-[#7C69EF]/15 shadow-2xs p-6 sm:p-7 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C69EF] to-[#9B8AFB] text-white flex items-center justify-center shadow-sm shadow-[#7C69EF]/25 shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      Welcome to Your AI Career &amp; Upskilling Studio
                    </h3>
                    {analysis && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F3F1FE] text-[#7C69EF]">
                        <MapPin className="w-3 h-3" /> {analysis.skill_match.target_job_title}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
                    {analysis
                      ? `I've analyzed your resume (${analysis.readiness_report.readiness_score}/100 readiness). Pick a suggested prompt below or open the Suggested Roadmap tab to track your weekly study plan.`
                      : "Ask anything about career paths, technical concepts, project ideas, or interview prep—or upload your resume in the right panel to unlock your Suggested Roadmap."}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {SUGGESTED_PROMPTS.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <motion.button
                      key={idx}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: idx * 0.05 }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.99 }}
                      onClick={() => askCoach(item.prompt)}
                      disabled={coachLoading}
                      className="text-left p-4 rounded-2xl bg-[#F8F9FB]/80 hover:bg-[#F3F1FE]/60 border border-slate-200/80 hover:border-[#7C69EF]/40 transition group disabled:opacity-50"
                    >
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#7C69EF] mb-1">
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.category}</span>
                      </div>
                      <p className="text-xs sm:text-[13px] font-bold text-slate-800 group-hover:text-[#7C69EF] transition">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{item.description}</p>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* Conversation Messages Feed */}
          <AnimatePresence initial={false}>
            {chatMessages.map((m, idx) => {
              const isUser = m.role === "user";
              return (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                  className={`flex items-start gap-3.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                >
                  <div
                    className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isUser
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-[#F3F1FE] text-[#7C69EF] border border-[#7C69EF]/20"
                    }`}
                  >
                    {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>

                  <div
                    className={`max-w-[84%] sm:max-w-[78%] rounded-3xl px-5 py-4 ${
                      isUser
                        ? "bg-[#7C69EF] text-white shadow-sm shadow-[#7C69EF]/20 rounded-tr-md"
                        : "bg-white text-slate-700 border border-slate-200/80 shadow-2xs rounded-tl-md"
                    }`}
                  >
                    {isUser ? (
                      <p className="text-[14px] leading-relaxed whitespace-pre-wrap">{m.text}</p>
                    ) : (
                      <>
                        <FormattedAIMessage text={m.text} />
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                          <span>AI Career Coach</span>
                          <button
                            onClick={() => handleCopy(m.text, idx)}
                            className="inline-flex items-center gap-1 hover:text-[#7C69EF] transition"
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copy response
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* Typing Indicator */}
          {coachLoading && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-3.5"
            >
              <div className="w-9 h-9 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] border border-[#7C69EF]/20 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-white border border-slate-200/80 rounded-3xl rounded-tl-md px-5 py-3.5 shadow-2xs flex items-center gap-3">
                <div className="flex gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#7C69EF] animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-2 h-2 rounded-full bg-[#7C69EF] animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-2 h-2 rounded-full bg-[#7C69EF] animate-bounce" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  AI Career Coach is crafting your personalized guidance...
                </span>
              </div>
            </motion.div>
          )}

          <div ref={chatEndRef} />
        </div>
      </div>

      {/* Bottom Full-Width Composer Dock */}
      <div className="px-4 sm:px-8 py-4 bg-white border-t border-slate-100 shrink-0">
        <div className="max-w-4xl mx-auto space-y-2.5">
          {!isFreshWelcome && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sleek-scroll">
              {SUGGESTED_PROMPTS.map((chip, idx) => (
                <button
                  key={idx}
                  onClick={() => askCoach(chip.prompt)}
                  disabled={coachLoading}
                  className="text-xs px-3.5 py-1.5 rounded-full bg-[#F3F1FE]/80 hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white font-medium whitespace-nowrap transition disabled:opacity-50"
                >
                  {chip.title}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2.5 bg-[#F8F9FB] border border-slate-200/90 focus-within:border-[#7C69EF] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#7C69EF]/10 rounded-2xl px-4 py-2.5 transition">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && askCoach(chatInput)}
              placeholder="Ask your AI Career Coach anything about missing skills, study plans, resume bullets, or mock interviews..."
              className="flex-1 bg-transparent text-xs sm:text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => askCoach(chatInput)}
              disabled={coachLoading || !chatInput.trim()}
              className="px-4 py-2 rounded-xl bg-[#7C69EF] hover:bg-[#6854E3] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition"
            >
              Send <Send className="w-3.5 h-3.5" />
            </motion.button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}