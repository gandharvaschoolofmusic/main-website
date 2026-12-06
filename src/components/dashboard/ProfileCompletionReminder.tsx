import { db } from "@/lib/db";
import { ProfileCompletionPopup, type ProfileCompletionPopupProps } from "./ProfileCompletionPopup";

/** Optional profile checks stream separately from the lesson/dashboard content. */
export async function ProfileCompletionReminder({ userId, role }: { userId: string; role: "student" | "teacher" }) {
  let user: ProfileCompletionPopupProps["user"] | null = null;
  try {
    if (role === "teacher") {
      const profile = await db.teacherProfile.findUnique({
        where: { userId }, select: { bio: true, instruments: true, languages: true, upiId: true },
      });
      user = { id: userId, ...profile };
    } else {
      user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, country: true, age: true, gender: true, guardianName: true, guardianPhone: true, address: true },
      });
    }
  } catch (error) {
    console.warn("Could not load profile completion reminder", error);
    return null;
  }
  return user ? <ProfileCompletionPopup role={role} user={user} /> : null;
}
