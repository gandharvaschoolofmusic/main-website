import { Metadata } from "next";
import ContactUsClient from "./contact-usClient";

export const metadata: Metadata = {
  title: "Contact us | Gandharva School Of Music",
  description: "Contact Gandharva School of Music for help with online music and dance classes, trial bookings, enrolment, schedules and student support.",
  alternates: {
    canonical: "/contact-us/",
  },
};
export default function Page() {
  return <ContactUsClient />;
}
