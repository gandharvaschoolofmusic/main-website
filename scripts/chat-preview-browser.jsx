import React from "react";
import { createRoot } from "react-dom/client";
import { useChatLogPreview } from "../src/components/admin/ChatLogPreview";

const state = { mode: "success", requests: 0 };
window.fetch = async (_url, options) => {
  state.requests++;
  if (options.cache !== "no-store") throw Error("Expected fresh transcript");
  await new Promise(resolve => setTimeout(resolve, 40));
  return new Response(state.mode === "empty" ? "" : "[06/12/2026, 05:30:00 IST] Teacher\nनमस्ते <script>window.injected=true</script>\n" + "A long message ".repeat(200), { status: state.mode === "error" ? 500 : 200 });
};
function App() {
  const { openChatLog, chatLogPreview } = useChatLogPreview();
  return <><button id="preview" onClick={() => openChatLog("/api/admin/chat-logs?studentId=s")}>Preview All Chat Logs</button>{chatLogPreview}</>;
}
createRoot(document.querySelector("main")).render(<App />);
const wait = async predicate => { for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error("Timed out: " + predicate); };
const check = (value, message) => { if (!value) throw Error(message); checks.push(message); };
const checks = [];
const click = label => [...document.querySelectorAll("button")].find(b => b.textContent === label)?.click();
(async () => {
  await wait(() => document.querySelector("#preview"));
  const trigger = document.querySelector("#preview");
  trigger.focus(); trigger.click();
  await wait(() => document.querySelector("pre"));
  check(document.querySelector("dialog").open, "text preview opens in a modal");
  check(document.querySelector("pre").textContent.includes("नमस्ते <script>"), "Unicode and message text preserved");
  check(!window.injected && !document.querySelector("pre script"), "message markup is escaped");
  check(!document.querySelector("a[download]"), "preview does not trigger a file download");
  click("Close"); await wait(() => !document.querySelector("dialog"));
  check(document.activeElement === trigger, "closing restores focus to preview button");
  state.mode = "error"; trigger.click();
  await wait(() => document.querySelector('[role="alert"]'));
  check(true, "fetch failure offers retry");
  state.mode = "empty"; click("Retry");
  await wait(() => document.querySelector("pre"));
  check(document.querySelector("pre").textContent.includes("No messages"), "empty archive has readable feedback");
  document.querySelector("dialog").dispatchEvent(new Event("cancel"));
  await wait(() => !document.querySelector("dialog"));
  check(true, "Escape/cancel closes preview");
  state.mode = "success"; trigger.click(); await wait(() => document.querySelector("pre"));
  check(state.requests === 4, "reopening loads current messages");
  window.chatPreviewBrowserResult = { checks };
})().catch(error => { window.chatPreviewBrowserResult = { error: error.stack }; });
