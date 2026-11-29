const teacherInstructions = [
  "Join 5 minutes early, with camera on, in a quiet, well-lit place with a good internet connection.",
  "Do NOT share any personal details in the class: no personal phone number, WhatsApp, email, social media, address or bank details. Do not ask for the student's or parent's details either.",
  "If the student asks for your number or wants to continue privately, politely say the Gandharva team will assist, and inform us.",
  "Do not discuss fees, discounts or packages. Please refer all such questions to the School team.",
  "Do not make promises about results, exam marks or timelines.",
  "Use the 30 minutes well: quick level check (5 min), teach a short exercise or song (15-20 min), explain the learning path in general terms (5 min).",
  "Do not record, screenshot or share the class.",
  "For students under 18, keep all conversation strictly professional and about music only.",
  "If the student does not join, wait 10 minutes and mark it as a no-show on the portal.",
  "Submit the trial feedback form on the portal within 24 hours of the class.",
];

const studentInstructions = [
  "Join 5 minutes early, with camera on, in a quiet, well-lit place with a good internet connection.",
  "Do NOT share any personal details in the class: no phone number, WhatsApp, email, social media or address. Do not ask the teacher for theirs either.",
  "If you wish to continue after the trial, please speak to the Gandharva team. The teacher cannot share personal contact details or arrange private classes.",
  "Do not discuss fees, discounts or packages with the teacher. Please ask the School team.",
  "Keep your instrument (or a tanpura app for vocal) and a notebook and pen ready.",
  "Use the 30 minutes well: a quick level check, a short exercise or song, and an overview of the learning path.",
  "Do not record, screenshot or share the class.",
  "Students under 18 should have a parent/guardian nearby.",
  "If you cannot attend, inform us at least 4 hours before so that we can reschedule. If you do not join within 10 minutes, the trial will be marked as a no-show.",
];

export function TrialInstructions({ role }: { role: "teacher" | "student" }) {
  const instructions = role === "teacher" ? teacherInstructions : studentInstructions;
  return (
    <section aria-label="Important trial instructions" className="rounded-xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
      <h4 className="font-bold">Important instructions</h4>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        {instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}
      </ol>
      {role === "student" && (
        <p className="mt-4 font-medium">
          Note: A trial class does not guarantee admission. Enrolment is confirmed only after the first payment is received and the School sends a written confirmation email with your teacher and slot details.
        </p>
      )}
    </section>
  );
}
