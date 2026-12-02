import type { StudentSessionSlot } from "@/lib/student-session-schedule";

export function StudentScheduleSummary({ schedule }: { schedule: StudentSessionSlot[] }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-body/60 font-medium">Session schedule</div>
      {schedule.length ? (
        <div className="mt-1 space-y-3">
          {schedule.map((slot) => (
            <div key={`${slot.ist}-${slot.studentLocal}`} className="space-y-0.5 text-xs">
              <p className="font-bold text-heading">{slot.ist}</p>
              <p className="text-body">{slot.studentLocal ? `${slot.studentLocal} · Student time` : "Student timezone not set"}</p>
              <p className="text-[11px] text-body/60">Next: {slot.nextDateIst} (IST)</p>
            </div>
          ))}
        </div>
      ) : <p className="mt-0.5 text-xs text-body">No upcoming sessions booked</p>}
    </div>
  );
}
