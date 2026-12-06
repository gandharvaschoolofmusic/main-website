import { YoutubeCourseLibrary } from "@/components/dashboard/YoutubeCourseLibrary";
export const metadata = {
  description: "Watch the learning playlists assigned to you and revisit music lessons between your live sessions.", title: "YouTube | Student Dashboard | Gandharva" };
export default function StudentYoutubePage() { return <YoutubeCourseLibrary role="STUDENT" />; }
