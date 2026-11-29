"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getTrialFeedbackCourses, submitTrialFeedback } from "@/actions/trial-feedback";
import { TRIAL_INTEREST_LEVELS, TRIAL_STUDENT_LEVELS } from "@/lib/trial-feedback";

export function TrialFeedbackButton({ lessonId, studentName, submitted }: {
  lessonId: string;
  studentName: string;
  submitted: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [open]);

  async function openForm() {
    setError("");
    setLoading(true);
    setOpen(true);
    try {
      const result = await getTrialFeedbackCourses();
      if (result.success) setCourses(result.courses);
      else setError(result.error);
    } catch {
      setError("Could not load courses. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const result = await submitTrialFeedback({
        lessonId,
        studentLevel: form.get("studentLevel"),
        suggestedCourseId: form.get("suggestedCourseId"),
        classesPerWeek: Number(form.get("classesPerWeek")),
        interest: form.get("interest"),
        note,
      });
      if (!result.success) {
        setError(result.error || "Could not submit feedback. Please try again.");
        return;
      }
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Could not submit feedback. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (submitted || saved) {
    return <span role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Feedback sent to admin</span>;
  }

  const fieldClass = "mt-1.5 w-full rounded-xl border border-neutral-200 bg-white p-3 text-sm text-heading focus:outline-2 focus:outline-primary";
  return (
    <>
      <button type="button" onClick={openForm} className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90">
        Add trial feedback
      </button>
      {open && (
        <dialog ref={dialog} aria-labelledby={`feedback-title-${lessonId}`} aria-describedby={`feedback-description-${lessonId}`}
          onCancel={(event) => { if (saving) event.preventDefault(); }} onClose={() => setOpen(false)}
          className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-heading shadow-xl backdrop:bg-black/45 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={`feedback-title-${lessonId}`} className="text-xl font-bold">Trial Feedback</h2>
              <p className="mt-1 text-sm text-body">{studentName} · 2-minute form</p>
            </div>
            <button type="button" disabled={saving} onClick={() => setOpen(false)} aria-label="Close feedback form"
              className="rounded-lg bg-neutral-100 px-3 py-1.5 text-sm hover:bg-neutral-200 disabled:opacity-50">✕</button>
          </div>
          <p id={`feedback-description-${lessonId}`} className="mt-4 rounded-xl bg-purple-50 p-3 text-sm text-purple-900">
            Only the admin team receives this feedback. Please submit within 24 hours of the class.
          </p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {loading ? <p role="status" className="py-8 text-sm">Loading courses…</p> : (
            <form onSubmit={onSubmit} className="mt-5 space-y-4">
              <fieldset disabled={saving} className="space-y-4 disabled:opacity-60">
                <label className="block text-sm font-semibold">Student level
                  <select name="studentLevel" required defaultValue="" className={fieldClass}>
                    <option value="" disabled>Select level</option>
                    {TRIAL_STUDENT_LEVELS.map((level) => <option key={level}>{level}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-semibold">Suggested course
                  <select name="suggestedCourseId" required defaultValue="" className={fieldClass}>
                    <option value="" disabled>Select a course</option>
                    {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
                  </select>
                </label>
                {courses.length === 0 && <p className="text-sm text-body">No courses are available. Please contact the admin team or <button type="button" onClick={openForm} className="font-semibold text-primary underline">try again</button>.</p>}
                <label className="block text-sm font-semibold">Suggested package
                  <select name="classesPerWeek" required defaultValue="" className={fieldClass}>
                    <option value="" disabled>Select a package</option>
                    <option value="1">1 class per week</option>
                    <option value="2">2 classes per week</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold">Interest in continuing
                  <select name="interest" required defaultValue="" className={fieldClass}>
                    <option value="" disabled>Select interest</option>
                    {TRIAL_INTEREST_LEVELS.map((interest) => <option key={interest}>{interest}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-semibold">Quick note <span className="font-normal text-body">(optional, max 150 characters)</span>
                  <textarea name="note" rows={3} maxLength={150} value={note} onChange={(event) => setNote(event.target.value)} className={fieldClass} />
                  <span className="mt-1 block text-right text-xs font-normal text-body">{note.length}/150</span>
                </label>
              </fieldset>
              <button type="submit" disabled={saving || courses.length === 0} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? "Submitting…" : "Submit feedback to admin"}
              </button>
            </form>
          )}
        </dialog>
      )}
    </>
  );
}
