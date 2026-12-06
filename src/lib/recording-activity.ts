import { formatInViewerTimezone } from "@/lib/timezone";

type Presence = {
  teacherJoinedAt?: Date | null; teacherLeftAt?: Date | null;
  studentJoinedAt?: Date | null; studentLeftAt?: Date | null;
};

/** Preserve the same per-part timestamps displayed in the vault, without media URLs. */
export function recordingActivitySnapshot(recording: Presence & { id: string; lessonId: string; createdAt: Date }, lesson: Presence) {
  const teacherJoinedAt = recording.teacherJoinedAt || lesson.teacherJoinedAt || null;
  const studentJoinedAt = recording.studentJoinedAt || lesson.studentJoinedAt || null;
  return {
    id: recording.id, lessonId: recording.lessonId, createdAt: recording.createdAt,
    teacherJoinedAt,
    teacherLeftAt: recording.teacherLeftAt || lesson.teacherLeftAt || (teacherJoinedAt ? recording.createdAt : null),
    studentJoinedAt,
    studentLeftAt: recording.studentLeftAt || lesson.studentLeftAt || (studentJoinedAt ? recording.createdAt : null),
  };
}

export function formatRetainedRecordingActivity(record: ReturnType<typeof recordingActivitySnapshot>, timezone: string) {
  const duration = (start: Date | null, end: Date | null) => start && end ? Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)) : null;
  const formatTime = (value: Date | null) => value ? formatInViewerTimezone(value, timezone, "h:mm:ss a") : null;
  const { teacherJoinedAt, teacherLeftAt, studentJoinedAt, studentLeftAt } = record;
  return {
    id: record.id, lessonId: record.lessonId, isDeleted: true,
    fileName: "Recording deleted", fileUrl: "", fileId: null, fileSizeBytes: 0,
    durationSeconds: null, storageBackend: "DELETED",
    createdAt: record.createdAt.toISOString(),
    formattedDate: formatInViewerTimezone(record.createdAt, timezone, "MMM d, yyyy 'at' h:mm a zzz"),
    teacherJoinedAt: teacherJoinedAt?.toISOString() || null,
    teacherLeftAt: teacherLeftAt?.toISOString() || null,
    studentJoinedAt: studentJoinedAt?.toISOString() || null,
    studentLeftAt: studentLeftAt?.toISOString() || null,
    formattedTeacherJoined: formatTime(teacherJoinedAt), formattedTeacherLeft: formatTime(teacherLeftAt),
    formattedStudentJoined: formatTime(studentJoinedAt), formattedStudentLeft: formatTime(studentLeftAt),
    teacherDurationSeconds: duration(teacherJoinedAt, teacherLeftAt),
    studentDurationSeconds: duration(studentJoinedAt, studentLeftAt),
    overlapDurationSeconds: teacherJoinedAt && teacherLeftAt && studentJoinedAt && studentLeftAt
      ? duration(new Date(Math.max(teacherJoinedAt.getTime(), studentJoinedAt.getTime())), new Date(Math.min(teacherLeftAt.getTime(), studentLeftAt.getTime()))) : null,
  };
}
