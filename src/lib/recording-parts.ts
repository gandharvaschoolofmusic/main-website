type Part = {
  id: string;
  lessonId: string;
  fileName: string;
  fileUrl: string;
  storageBackend: string;
  durationSeconds: number | null;
  createdAt: Date | string;
};

function startTime(part: Part) {
  const stamp = part.fileName.match(/_Recorded-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z/);
  if (!stamp) return new Date(part.createdAt).getTime() - (part.durationSeconds ?? 0) * 1000;
  return Date.UTC(+stamp[1], +stamp[2] - 1, +stamp[3], +stamp[4], +stamp[5], +stamp[6], +stamp[7]);
}

function concurrent(a: Part, b: Part) {
  if (a.lessonId !== b.lessonId) return false;
  if (a.fileUrl && a.fileUrl === b.fileUrl) return true;
  if (a.storageBackend !== "LIVEKIT_EGRESS" || b.storageBackend !== "LIVEKIT_EGRESS") return false;
  if (!a.durationSeconds || !b.durationSeconds || Math.min(a.durationSeconds, b.durationSeconds) < 10) return false;
  return Math.abs(a.durationSeconds - b.durationSeconds) <= 2 &&
    Math.abs(startTime(a) - startTime(b)) <= 2000 &&
    Math.abs(new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) <= 5000;
}

// Group only for presentation and duration totals. A second encode can contain
// different frames, so keep distinct objects available for admin review.
export function recordingParts<T extends Part>(rows: T[]) {
  const groups: T[][] = [];
  for (const row of rows) {
    const group = groups.find(items => concurrent(items[0], row));
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups.map(group => {
    const [primary, ...rest] = group.sort((a, b) =>
      (b.durationSeconds ?? 0) - (a.durationSeconds ?? 0) || a.id.localeCompare(b.id));
    const seen = new Set([primary.fileUrl]);
    const copies = rest.filter(row => {
      if (seen.has(row.fileUrl)) return false;
      seen.add(row.fileUrl);
      return true;
    });
    return { primary, copies };
  });
}

export function recordingSummary<T extends Part & { fileId: string | null }>(rows: T[]) {
  const parts = recordingParts(rows);
  const latest = parts.at(-1)?.primary;
  return {
    recordingUrl: latest?.fileUrl ?? null,
    recordingFileId: latest?.fileId ?? null,
    recordingDurationSeconds: latest ? parts.reduce((sum, { primary }) => sum + (primary.durationSeconds || 0), 0) : null,
  };
}
