"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  ExternalLink,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  Award,
  Sparkles,
  UploadCloud,
  Target,
  Bot,
} from "lucide-react";

interface UpskillingRoadmapViewProps {
  analysis: any | null;
  onAskCoachAboutSkill: (prompt: string) => void;
}

export default function UpskillingRoadmapView({
  analysis,
  onAskCoachAboutSkill,
}: UpskillingRoadmapViewProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>({
    0: true,
    1: true,
  });
  const [completedMilestones, setCompletedMilestones] = useState<Record<string, boolean>>({});

  const candidateProfile = analysis?.profile || analysis?.candidate_profile;
  const roadmap: any[] = analysis?.readiness_report?.actionable_roadmap || [];

  const toggleStep = (idx: number) => {
    setExpandedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleMilestone = (key: string) => {
    setCompletedMilestones((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalMilestonesCount = roadmap.reduce(
    (acc, step) => acc + (step.study_milestones?.length || 1),
    0
  );
  const completedCount = Object.values(completedMilestones).filter(Boolean).length;
  const roadmapProgressPct =
    totalMilestonesCount > 0 ? Math.round((completedCount / totalMilestonesCount) * 100) : 0;

  if (!analysis) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="saas-card p-12 border-dashed border-2 border-slate-200/90 flex flex-col items-center justify-center text-center min-h-[520px] space-y-4"
      >
        <div className="w-14 h-14 rounded-2xl bg-[#F3F1FE] text-[#7C69EF] flex items-center justify-center shadow-2xs">
          <UploadCloud className="w-7 h-7" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900">
            Upload a Resume to Generate Your Suggested Roadmap
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
            Drop your <strong className="text-slate-700">.pdf</strong> or{" "}
            <strong className="text-slate-700">.docx</strong> resume in the{" "}
            <span className="text-[#7C69EF] font-semibold">Analyze Resume</span> panel on the
            right, select your target role, and run the skill-gap analysis to unlock your
            personalized 4–8 week study plan.
          </p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Top Roadmap Summary & Progress Card */}
      <div className="saas-card p-6 bg-gradient-to-r from-[#F3F1FE]/75 via-white to-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#7C69EF] text-white flex items-center justify-center shadow-sm shadow-[#7C69EF]/25 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Suggested 4–8 Week Upskilling Roadmap
                </h2>
                <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-white text-[#7C69EF] border border-[#7C69EF]/20">
                  {roadmapProgressPct}% Complete
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Tailored for{" "}
                <strong className="text-slate-700">
                  {candidateProfile?.candidate_name || "Candidate"}
                </strong>{" "}
                • Target Role:{" "}
                <strong className="text-[#7C69EF]">
                  {analysis.skill_match.target_job_title}
                </strong>{" "}
                ({roadmap.length} SHAP-prioritized milestones)
              </p>
            </div>
          </div>

          <button
            onClick={() =>
              onAskCoachAboutSkill(
                `Review my ${analysis.skill_match.target_job_title} upskilling roadmap and give me a weekly study schedule.`
              )
            }
            className="px-4 py-2 rounded-xl bg-[#7C69EF] hover:bg-[#6854E3] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition"
          >
            <Bot className="w-4 h-4" /> Discuss Roadmap with AI Coach
          </button>
        </div>

        {/* Interactive Progress Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-[#7C69EF] to-[#9B8AFB] rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${roadmapProgressPct}%` }}
              transition={{ duration: 0.4 }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Check off study milestones below as you complete each module</span>
            <span className="font-semibold text-slate-600">
              {completedCount} of {totalMilestonesCount} milestones completed
            </span>
          </div>
        </div>
      </div>

      {/* Roadmap Milestone Cards */}
      <div className="space-y-4">
        {roadmap.map((step: any, i: number) => {
          const isStepOpen = !!expandedSteps[i];
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: i * 0.05 }}
              className="saas-card saas-card-interactive overflow-hidden"
            >
              {/* Accordion Header */}
              <button
                onClick={() => toggleStep(i)}
                className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/60 transition"
              >
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#F3F1FE] text-[#7C69EF]">
                    {step.timeline}
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    {step.target_skill}
                  </h3>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-600">
                    {step.estimated_readiness_gain}
                  </span>
                  {step.priority_rank && (
                    <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Target className="w-3 h-3 text-[#7C69EF]" /> {step.priority_rank}
                    </span>
                  )}
                </div>

                <div className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                  {isStepOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {/* Expandable Details */}
              <AnimatePresence initial={false}>
                {isStepOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22 }}
                    className="overflow-hidden"
                  >
                    <div className="px-6 pb-6 pt-2 space-y-4 border-t border-slate-100">
                      {step.coach_explanation && (
                        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed bg-[#F8F9FB] p-4 rounded-2xl border border-slate-100">
                          {step.coach_explanation}
                        </p>
                      )}

                      {/* Study Milestones Checklist */}
                      {step.study_milestones?.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Study Milestones
                          </p>
                          <div className="space-y-1.5">
                            {step.study_milestones.map((ms: string, mIdx: number) => {
                              const mKey = `${i}-${mIdx}`;
                              const checked = !!completedMilestones[mKey];
                              return (
                                <button
                                  key={mIdx}
                                  onClick={() => toggleMilestone(mKey)}
                                  className={`w-full text-left flex items-start gap-2.5 p-2.5 rounded-xl text-xs sm:text-[13px] transition ${
                                    checked
                                      ? "bg-emerald-50/60 text-slate-400 line-through"
                                      : "hover:bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  {checked ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                                  )}
                                  <span>{ms}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Capstone Deliverable */}
                      {step.deliverable_project && (
                        <div className="text-xs sm:text-[13px] text-slate-700 bg-amber-50/70 border border-amber-200/70 rounded-2xl p-3.5 flex items-start gap-2.5">
                          <Award className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-semibold text-amber-900">
                              Capstone Deliverable:{" "}
                            </span>
                            {step.deliverable_project}
                          </div>
                        </div>
                      )}

                      {/* External Course Links & AI Coach Deep-Dive */}
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-2">
                          {step.resource_links?.map((lnk: any, lIdx: number) => (
                            <a
                              key={lIdx}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-[#F3F1FE] hover:bg-[#7C69EF] text-[#7C69EF] hover:text-white transition"
                            >
                              {lnk.label} <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ))}
                        </div>

                        <button
                          onClick={() =>
                            onAskCoachAboutSkill(
                              `Give me a detailed day-by-day study plan and practice exercises for ${step.target_skill}`
                            )
                          }
                          className="text-xs font-semibold text-[#7C69EF] hover:underline inline-flex items-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Deep-dive with AI Coach
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}