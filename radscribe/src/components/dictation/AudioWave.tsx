"use client";

// Equalizer bars shown while listening (§7).
export default function AudioWave() {
  const bars = [0, 1, 2, 3, 4, 5, 6];
  return (
    <span className="inline-flex items-end gap-0.5" style={{ height: 16 }} aria-hidden>
      {bars.map((i) => (
        <span
          key={i}
          className="eq-bar"
          style={{ height: 16, animationDelay: `${i * 0.11}s` }}
        />
      ))}
    </span>
  );
}
