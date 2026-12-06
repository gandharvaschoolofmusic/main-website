"use client";

import { useEffect, useId, useRef, useState } from "react";

/** Fetch on opening so an old directory snapshot cannot hide recent messages. */
export function useChatLogPreview() {
  const [url, setUrl] = useState<string | null>(null);
  return {
    openChatLog: setUrl,
    chatLogPreview: url ? <ChatLogPreview key={url} url={url} onClose={() => setUrl(null)} /> : null,
  };
}

export function ChatLogPreview({ url, onClose }: { url: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (!response.ok) throw new Error("Chat log unavailable");
        const content = await response.text();
        if (!controller.signal.aborted) setText(content || "No messages recorded in this conversation.");
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [url, attempt]);

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={onClose} onClose={onClose}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-4xl max-h-[85dvh] rounded-2xl border-0 bg-white p-0 text-primary shadow-xl backdrop:bg-black/40">
      <div className="sticky top-0 flex items-center justify-between gap-4 bg-white px-6 py-4 shadow-sm">
        <h2 id={titleId} className="text-lg font-semibold">Chat log preview</h2>
        <button type="button" onClick={onClose} className="rounded-lg bg-primary/10 px-4 py-2 text-sm font-semibold hover:bg-primary/20">Close</button>
      </div>
      <div className="p-6">
        {error ? <div role="alert">
          <p>Could not load the chat log. Please try again.</p>
          <button type="button" className="mt-3 rounded-lg bg-primary/10 px-4 py-2" onClick={() => { setError(false); setText(null); setAttempt(value => value + 1); }}>Retry</button>
        </div> : text === null ? <p role="status">Loading chat log…</p> :
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7">{text}</pre>}
      </div>
    </dialog>
  );
}
