import { z } from "zod";

export const FacultyApplicationSchema = z.object({
  name: z.string().trim().min(1, "Please enter your full name.").max(150),
  phone: z.string().trim().max(40).refine(value => value.replace(/\D/g, "").length >= 6, "Please enter a valid mobile phone number."),
  mail: z.string().trim().email("Please enter a valid email address.").max(254),
  gender: z.string().trim().max(80),
  qualification: z.string().trim().min(1, "Please select your highest qualification.").max(200),
  experience: z.string().trim().max(200),
  english: z.string().trim().max(200),
  certificate: z.array(z.string().trim().max(250)).max(30),
  setup: z.string().trim().max(4000),
  userIP: z.string().max(100).optional(),
});

export function escapeApplicationHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}
