"use client";

import { useState } from "react";
import { TRIAL_INTEREST_LEVELS } from "@/lib/trial-feedback";

export type AdminTrialFeedbackItem = {
  id: string;
  teacherName: string;
  teacherCode: string | null;
  studentName: string;
  studentCode: string | null;
  instrument: string;
  trackingCode: string | null;
  sessionTime: string;
  submittedTime: string;
  studentLevel: string;
  suggestedCourseTitle: string;
  classesPerWeek: number;
  interest: string;
  note: string | null;
};

export function AdminTrialFeedbackList({ feedback }: { feedback: AdminTrialFeedbackItem[] }) {
  const [search, setSearch] = useState("");
  const [interest, setInterest] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = feedback.filter((item) =>
    (!interest || item.interest === interest) &&
    [item.teacherName, item.teacherCode, item.studentName, item.studentCode, item.instrument, item.trackingCode, item.suggestedCourseTitle]
      .some((value) => value?.toLowerCase().includes(query)),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 sm:flex-row sm:items-end">
        <label className="flex-1 text-sm font-semibold text-heading">Search feedback
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Teacher, student, course or trial reference"
            className="mt-1 block w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm font-normal" />
        </label>
        <label className="text-sm font-semibold text-heading">Interest in continuing
          <select value={interest} onChange={(event) => setInterest(event.target.value)} className="mt-1 block w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm font-normal">
            <option value="">All interest levels</option>
            {TRIAL_INTEREST_LEVELS.map((level) => <option key={level}>{level}</option>)}
          </select>
        </label>
      </div>
      <p role="status" className="text-sm text-body">{filtered.length} of {feedback.length} submissions</p>
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-body">
          {feedback.length === 0 ? "No trial feedback yet. Teacher submissions will appear here after their trial sessions." : "No feedback matches these filters."}
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {filtered.map((item) => (
            <article key={item.id} id={`feedback-${item.id}`} className="scroll-mt-6 rounded-2xl border border-neutral-200 bg-white p-5 target:ring-2 target:ring-primary">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-bold text-heading">{item.studentName} {item.studentCode && <span className="text-xs font-normal text-body">({item.studentCode})</span>}</h2>
                  <p className="mt-1 break-words text-sm text-body">Teacher: <strong>{item.teacherName}</strong> {item.teacherCode && `(${item.teacherCode})`}</p>
                  <p className="mt-1 text-xs text-body">{item.instrument} · {item.sessionTime}{item.trackingCode && ` · ${item.trackingCode}`}</p>
                </div>
                <span className="rounded-lg bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-900">{item.interest} interest</span>
              </div>
              <dl className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-neutral-50 p-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-body">Student level</dt><dd className="mt-1 font-semibold text-heading">{item.studentLevel}</dd></div>
                <div><dt className="text-xs text-body">Suggested package</dt><dd className="mt-1 font-semibold text-heading">{item.classesPerWeek} {item.classesPerWeek === 1 ? "class" : "classes"} per week</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-body">Suggested course</dt><dd className="mt-1 break-words font-semibold text-heading">{item.suggestedCourseTitle}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-body">Quick note</dt><dd className="mt-1 whitespace-pre-wrap break-words text-heading">{item.note || "No note added."}</dd></div>
              </dl>
              <p className="mt-4 text-xs text-body-muted">Submitted {item.submittedTime}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
