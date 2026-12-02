export const MAX_RESOURCE_VIDEO_SIZE = 250 * 1024 * 1024;
const audioTypes: Record<string, string> = {
  mpga: "audio/mpeg", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg",
  aac: "audio/aac", flac: "audio/flac", opus: "audio/ogg",
  mp2: "audio/mpeg", mpa: "audio/mpeg", m4b: "audio/mp4", oga: "audio/ogg",
  wave: "audio/wav", aif: "audio/aiff", aiff: "audio/aiff", aifc: "audio/aiff",
  amr: "audio/amr", awb: "audio/amr-wb", wma: "audio/x-ms-wma", caf: "audio/x-caf",
  au: "audio/basic", snd: "audio/basic", mid: "audio/midi", midi: "audio/midi",
  ape: "audio/x-ape", wv: "audio/x-wavpack", ac3: "audio/ac3", dts: "audio/vnd.dts",
  adts: "audio/aac", "3ga": "audio/3gpp",
};
export const RESOURCE_AUDIO_EXTENSIONS = Object.keys(audioTypes);
export const RESOURCE_AUDIO_FORMATS = RESOURCE_AUDIO_EXTENSIONS.map(ext => ext.toUpperCase()).join(", ");
export const RESOURCE_FILE_ACCEPT = [...RESOURCE_AUDIO_EXTENSIONS.map(ext => `.${ext}`), ".pdf", ".doc", ".docx", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".zip", ".mp4", ".webm", ".mov", ".m4v", ".mpeg", ".mpg"].join(",");

const audioMimeAliases: Record<string, string[]> = {
  "audio/mp4": ["audio/mp4", "audio/x-m4a", "audio/m4a", "audio/m4b", "audio/x-mp4"],
  "audio/wav": ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
  "audio/mpeg": ["audio/mpeg", "audio/mp3", "audio/x-mp3", "audio/mpg"],
  "audio/aac": ["audio/aac", "audio/x-aac", "audio/aacp"],
  "audio/ogg": ["audio/ogg", "application/ogg", "audio/opus"],
  "audio/flac": ["audio/flac", "audio/x-flac"],
  "audio/aiff": ["audio/aiff", "audio/x-aiff"],
  "audio/midi": ["audio/midi", "audio/x-midi", "audio/mid"],
};
const normalizeMime = (mime: string) => mime.split(";")[0].trim().toLowerCase();

export function resourceMimeTypes(name: string, mimeType?: string) {
  const canonical = resourceFileType(name, mimeType);
  return canonical ? audioMimeAliases[canonical] || [canonical] : [];
}

export function resourceMimeMatches(name: string, expected: string, actual?: string | null) {
  return !!actual && resourceMimeTypes(name, expected).includes(normalizeMime(actual));
}

export function resourceStorageMime(name: string, mimeType?: string, allowed?: string[] | null) {
  const candidates = resourceMimeTypes(name, mimeType);
  if (!allowed?.length) return candidates[0];
  return candidates.find(candidate => allowed.some(rule => {
    const normalized = normalizeMime(rule);
    return normalized === candidate || normalized === "*/*" || normalized === `${candidate.split("/")[0]}/*`;
  }));
}

export function resourceAudioType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase() || "";
  return Object.hasOwn(audioTypes, extension) ? audioTypes[extension] : undefined;
}

export function isResourceAudio(name: string, mimeType?: string | null) {
  return !!resourceAudioType(name) || !!mimeType?.startsWith("audio/");
}

export function isResourceMedia(name: string, mimeType?: string | null) {
  return isResourceAudio(name, mimeType) || isResourceVideo(name, mimeType);
}

export function resourceMediaType(name: string, mimeType?: string) {
  if (/\.(mpeg|mpg)$/i.test(name) && mimeType === "audio/mpeg") return "audio/mpeg";
  return resourceAudioType(name) || resourceVideoType(name);
}

export function validateResourceMedia(name: string, size: number) {
  if (!resourceMediaType(name)) return `Choose a supported audio (${RESOURCE_AUDIO_FORMATS}) or video (MP4, WebM, MOV, M4V, MPEG, MPG) file.`;
  if (!Number.isSafeInteger(size) || size <= 0) return "Choose a file that is not empty.";
  if (size > MAX_RESOURCE_VIDEO_SIZE) return "Audio and video files can be up to 250 MB.";
  return null;
}
const videoTypes: Record<string, string> = {
  mpeg: "video/mpeg", mpg: "video/mpeg", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4",
};

export function resourceVideoType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase() || "";
  return Object.hasOwn(videoTypes, extension) ? videoTypes[extension] : undefined;
}

export function isResourceVideo(name: string, mimeType?: string | null) {
  if (resourceAudioType(name)) return false;
  if (mimeType?.startsWith("audio/")) return false;
  return !!resourceVideoType(name) || !!mimeType?.startsWith("video/");
}

export function validateResourceVideo(name: string, size: number) {
  if (!resourceVideoType(name)) return "Choose an MP4, WebM, MOV, M4V, MPEG, or MPG video.";
  if (!Number.isSafeInteger(size) || size <= 0) return "Choose a video that is not empty.";
  if (size > MAX_RESOURCE_VIDEO_SIZE) return "Videos can be up to 250 MB. Choose a smaller video.";
  return null;
}

const documentTypes: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  webp: "image/webp", zip: "application/zip",
};
export function resourceFileType(name: string, mimeType?: string) {
  const extension = name.split(".").pop()?.toLowerCase() || "";
  return resourceMediaType(name, mimeType) || (Object.hasOwn(documentTypes, extension) ? documentTypes[extension] : undefined);
}
export function validateResourceFile(name: string, size: number) {
  if (!resourceFileType(name)) return "This file format is not supported. Choose a document, image, audio, video, or ZIP file.";
  if (!Number.isSafeInteger(size) || size <= 0) return "Choose a file that is not empty.";
  const media = !!resourceMediaType(name);
  if (size > (media ? MAX_RESOURCE_VIDEO_SIZE : 25 * 1024 * 1024)) return media ? "Audio and video files can be up to 250 MB." : "Documents and other files can be up to 25 MB.";
  return null;
}
