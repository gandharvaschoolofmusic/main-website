import QRCode from "qrcode";

export interface UpiPaymentDetails {
  upiId: string;
  payeeName?: string;
  amount?: number;
  trackingCode?: string;
  referenceId?: string;
  customNote?: string;
  includeAmount?: boolean;
  includeNote?: boolean;
  includePayeeName?: boolean;
}

/**
 * Use a short payment note consistently in the URI, preview and clipboard.
 * Keep decimal points so an amount such as 450.25 does not become 450 25.
 */
export function sanitizeUpiNote(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9.\s]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 45)
    .trim();
}

/**
 * Build a standard UPI payment request. tn is the human-readable note;
 * tr identifies the payment request, independently of the note.
 * App-specific rendering of a scanned note must be verified on the device.
 */
export function buildUpiPaymentUri({
  upiId,
  payeeName,
  amount,
  trackingCode,
  referenceId,
  customNote,
  includeAmount = true,
  includeNote = true,
  includePayeeName = true,
}: UpiPaymentDetails): string {
  // Strip any invisible zero-width unicode characters and leading/trailing whitespace
  const cleanUpi = upiId
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .toLowerCase();

  const cleanName = (payeeName || "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 45);

  const numAmount = Number(amount || 0);
  const formattedAmount = numAmount > 0 ? numAmount.toFixed(2) : "";

  // Note containing session ID and teacher name
  const noteContent =
    customNote ||
    (trackingCode
      ? `Session ${trackingCode.replace(/[^a-zA-Z0-9]/g, "")} ${cleanName}`
      : `${cleanName} Remuneration`);
  const cleanNote = sanitizeUpiNote(noteContent) || sanitizeUpiNote(`Session ${trackingCode || "payout"}`);

  // Encode values once; preserve the familiar literal @ in the VPA.
  const queryParts: string[] = [`pa=${encodeURIComponent(cleanUpi).replace(/%40/g, "@")}`];

  if (includePayeeName && cleanName) {
    queryParts.push(`pn=${encodeURIComponent(cleanName)}`);
  }

  const cleanReference = (referenceId || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 35);
  if (cleanReference) {
    queryParts.push(`tr=${cleanReference}`);
  }

  if (includeNote && cleanNote) {
    queryParts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }

  if (includeAmount && numAmount > 0) {
    queryParts.push(`am=${formattedAmount}`);
  }

  queryParts.push("cu=INR");

  return `upi://pay?${queryParts.join("&")}`;
}

/**
 * Returns API link to internal QR code generator endpoint
 */
export function getInternalQrApiUrl(upiUri: string, size = 360): string {
  return `/api/qr?data=${encodeURIComponent(upiUri)}&size=${size}`;
}

/**
 * Returns public external API link to qrserver.com as fallback/direct URL
 */
export function getPublicQrApiUrl(upiUri: string, size = 360): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(upiUri)}&margin=4`;
}

/**
 * Generate client-side base64 Data URL for instant rendering with pure black for maximum camera scanner readability
 */
export async function generateClientQrDataUrl(
  upiUri: string,
  size = 360,
): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: size,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#000000", // Pure black for standard camera binarization in GPay, PhonePe & Paytm
      light: "#ffffff",
    },
  });
}
