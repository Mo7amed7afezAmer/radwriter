"use client";

import { X } from "lucide-react";
import { useReportStore } from "@/store/reportStore";
import type { Finding } from "@/types";

// Images live in a side rail, NOT in the report body (§9a). Each finding's
// thumbnails render in this fixed-width right gutter, aligned to that finding's
// row — never interleaved with the report prose.
export default function FindingImageRail({
  finding,
  sectionId,
}: {
  finding: Finding;
  sectionId: string;
}) {
  const removeFindingImage = useReportStore((s) => s.removeFindingImage);
  const images = finding.images || [];

  return (
    <div className="w-24 shrink-0 flex flex-col gap-1.5 pl-2" data-image-rail>
      {images.map((img) => (
        <div
          key={img.id}
          className="group/img relative overflow-hidden rounded-md border"
          style={{ borderColor: "var(--ring)" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.src} alt="finding attachment" className="block w-full h-auto" />
          <button
            type="button"
            onClick={() => removeFindingImage(sectionId, finding.id, img.id)}
            className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/55 text-white opacity-0 transition group-hover/img:opacity-100"
            aria-label="Remove image"
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
