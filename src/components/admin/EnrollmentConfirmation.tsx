"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

/** No enrollment mutation runs until this second, explicit Yes action. */
export function useEnrollmentConfirmation() {
  const [studentName, setStudentName] = useState<string | null>(null);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);
  useEffect(() => () => {
    resolver.current?.(false);
    resolver.current = null;
  }, []);
  const confirmEnrollment = useCallback((name: string) => {
    if (resolver.current) return Promise.resolve(false);
    return new Promise<boolean>(resolve => {
      resolver.current = resolve;
      setStudentName(name);
    });
  }, []);
  const answer = useCallback((confirmed: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    setStudentName(null);
    resolve?.(confirmed);
  }, []);
  return {
    confirmEnrollment,
    enrollmentConfirmation: studentName === null ? null :
      <EnrollmentConfirmation studentName={studentName} onAnswer={answer} />,
  };
}

function EnrollmentConfirmation({ studentName, onAnswer }: {
  studentName: string;
  onAnswer: (confirmed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const trigger = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={() => onAnswer(false)}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border-0 bg-white p-6 text-heading shadow-xl backdrop:bg-black/40">
      <h2 id={titleId} className="text-lg font-semibold">Do you want to enroll {studentName}?</h2>
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={() => onAnswer(false)} className="rounded-xl bg-primary/10 px-5 py-2 text-sm font-semibold text-primary hover:bg-primary/20">No</button>
        <button type="button" onClick={() => onAnswer(true)} className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-primary/90">Yes</button>
      </div>
    </dialog>
  );
}
