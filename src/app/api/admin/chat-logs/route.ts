import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/** Admin-only fresh transcripts, including conversations beyond the directory's recent ten. */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const params = request.nextUrl.searchParams;
  const conversationId = params.get("conversationId");
  const studentId = params.get("studentId");
  const teacherId = params.get("teacherId");
  if ([conversationId, studentId, teacherId].filter(Boolean).length !== 1) {
    return NextResponse.json({ error: "Select one conversation, student or teacher." }, { status: 400 });
  }
  try {
    const conversations = await db.conversation.findMany({
      where: conversationId ? { id: conversationId } : studentId ? { studentId } : { teacherId: teacherId! },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      select: {
        instrument: true,
        teacher: { select: { name: true } },
        student: { select: { name: true } },
        messages: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            body: true, createdAt: true, fileName: true, fileUrl: true,
            sender: { select: { name: true, role: true } },
          },
        },
      },
    });
    if (conversationId && !conversations.length) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    const text = conversations.map(c => [
      `Teacher: ${c.teacher.name || "Teacher"}`,
      `Student: ${c.student.name || "Student"}`,
      `Instrument: ${c.instrument || "Music"}`,
      `Messages: ${c.messages.length} · Times in IST`,
      "",
      c.messages.length ? c.messages.map(m => {
        const time = m.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Kolkata" });
        return `[${time} IST] ${m.sender.name || m.sender.role} (${m.sender.role})\n${m.body || ""}${m.fileName ? `\n[Attachment: ${m.fileName}${m.fileUrl ? ` — ${m.fileUrl}` : ""}]` : ""}`;
      }).join("\n\n") : "No messages recorded in this conversation.",
    ].join("\n")).join("\n\n────────────────────────────────────────\n\n");
    return new NextResponse(text || "No chat conversations recorded.", {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": "inline", "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    logger.error({ error }, "Failed to load admin chat preview");
    return NextResponse.json({ error: "Could not load chat log" }, { status: 500 });
  }
}
