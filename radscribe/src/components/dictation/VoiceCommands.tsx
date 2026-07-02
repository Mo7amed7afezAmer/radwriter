"use client";

// Voice command chips (§7).
const COMMANDS = ["next finding", "new paragraph", "delete that", "impression"];

export default function VoiceCommands() {
  return (
    <div className="flex flex-wrap gap-1.5">
      {COMMANDS.map((c) => (
        <span
          key={c}
          className="rounded-full px-2.5 py-1 text-[11px]"
          style={{ background: "var(--canvas)", color: "var(--text-muted)" }}
        >
          “{c}”
        </span>
      ))}
    </div>
  );
}
