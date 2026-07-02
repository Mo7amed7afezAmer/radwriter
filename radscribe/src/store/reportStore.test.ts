import { beforeEach, describe, expect, it } from "vitest";
import { useReportStore } from "@/store/reportStore";
import type { StructureResult, Template } from "@/types";

// Behavior locked in across builds (see RADSCRIBE-REBUILD-PROMPT-v2 §11/§12):
// region routing, abnormal-replaces-normal, one consolidated paragraph per
// region, subpoint-id in-place updates, combined findings+conclusion, and
// idempotent replace mode.

const TPL: Template = {
  id: "tpl-test",
  name: "CT Test",
  modality: "CT",
  bodyPart: "Chest",
  sections: [
    {
      id: "sec-technique",
      name: "Technique",
      kind: "prose",
      grouped: false,
      defaultProse: "<p>Default technique.</p>",
    },
    {
      id: "sec-findings",
      name: "Findings",
      kind: "findings",
      grouped: true,
      findings: [
        { region: "Liver", normalText: "The liver is normal." },
        { region: "Heart and Vessels", normalText: "Heart size is normal." },
        {
          region: "Cardiac Function",
          normalText: "Normal function.",
          subpoints: ["EF:", "LV size:"],
        },
      ],
    },
    {
      id: "sec-impression",
      name: "Impression",
      kind: "prose",
      grouped: false,
      isConclusion: true,
      normalImpression: "No acute abnormality.",
      defaultProse: "<p>No acute abnormality.</p>",
    },
  ],
};

// Same template but WITHOUT any conclusion-like section → "combined" mode
const TPL_NO_CONCLUSION: Template = {
  ...TPL,
  id: "tpl-combined",
  sections: TPL.sections.filter((s) => s.id !== "sec-impression"),
};

function loadFresh(tpl: Template) {
  useReportStore.setState({ templates: [TPL, TPL_NO_CONCLUSION] });
  useReportStore.getState().loadTemplate(tpl.id);
}

function findings() {
  const sec = useReportStore.getState().sections.find((s) => s.id === "sec-findings")!;
  return sec.findings!;
}

function byRegion(region: string) {
  return findings().find((f) => f.region === region)!;
}

const R = (over: Partial<StructureResult>): StructureResult => ({
  sectionId: "sec-findings",
  sectionName: "Findings",
  kind: "findings",
  region: "",
  findingId: "",
  subpointId: "",
  text: "",
  impression: "",
  abnormal: false,
  ...over,
});

describe("insertStructured", () => {
  beforeEach(() => loadFresh(TPL));

  it("routes prose narration to the named prose section", () => {
    useReportStore.getState().insertStructured([
      R({ kind: "prose", sectionId: "sec-technique", sectionName: "Technique", text: "CT with contrast was performed." }),
    ]);
    const sec = useReportStore.getState().sections.find((s) => s.id === "sec-technique")!;
    expect(sec.html).toContain("CT with contrast was performed.");
    // pristine default is replaced, not appended
    expect(sec.html).not.toContain("Default technique.");
  });

  it("abnormal finding replaces the region's normal default (exact region)", () => {
    useReportStore.getState().insertStructured([
      R({ region: "Liver", text: "A 2.1 cm hypodense lesion in segment VII.", abnormal: true }),
    ]);
    const liver = byRegion("Liver");
    expect(liver.abnormal).toBe(true);
    expect(liver.items).toHaveLength(1); // replaced, not appended
    expect(liver.items[0].text).toContain("2.1 cm hypodense lesion");
  });

  it("matches multi-word regions by containment (Heart -> Heart and Vessels)", () => {
    useReportStore.getState().insertStructured([
      R({ region: "Heart", text: "Cardiomegaly is noted.", abnormal: true }),
    ]);
    const heart = byRegion("Heart and Vessels");
    expect(heart.abnormal).toBe(true);
    expect(heart.items[0].text).toContain("Cardiomegaly");
    expect(findings()).toHaveLength(3); // no duplicate region created
  });

  it("re-dictation with findingId updates the finding in place (one consolidated paragraph)", () => {
    const store = useReportStore.getState();
    store.insertStructured([R({ region: "Liver", text: "A lesion in the liver.", abnormal: true })]);
    const itemId = byRegion("Liver").items[0].id;
    store.insertStructured([
      R({ findingId: itemId, region: "Liver", text: "A lesion in the liver measuring 2.4 cm with rim enhancement.", abnormal: true }),
    ]);
    const liver = byRegion("Liver");
    expect(liver.items).toHaveLength(1);
    expect(liver.items[0].text).toContain("rim enhancement");
  });

  it("subpointId updates the parameter in place and never touches items", () => {
    const cardiac = byRegion("Cardiac Function");
    const ef = cardiac.subpoints!.find((sp) => sp.text.startsWith("EF"))!;
    useReportStore.getState().insertStructured([
      R({ subpointId: ef.id, region: "Cardiac Function", text: "EF: 55%" }),
    ]);
    const after = byRegion("Cardiac Function");
    expect(after.subpoints!.find((sp) => sp.id === ef.id)!.text).toBe("EF: 55%");
    expect(after.items[0].text).toBe("Normal function."); // untouched
    expect(after.abnormal).toBe(false);
  });

  it("unmatched region creates a new finding instead of dropping it", () => {
    useReportStore.getState().insertStructured([
      R({ region: "Adrenals", text: "Left adrenal nodule.", abnormal: true }),
    ]);
    expect(findings()).toHaveLength(4);
    const created = findings()[3];
    expect(created.region).toBe("Adrenals");
    expect(created.abnormal).toBe(true);
  });

  it("keeps a separate impression line when a conclusion section exists", () => {
    useReportStore.getState().insertStructured([
      R({ region: "Liver", text: "Liver lesion.", impression: "Suspicious for metastasis.", abnormal: true }),
    ]);
    const item = byRegion("Liver").items[0];
    expect(item.text).not.toContain("Suspicious for metastasis.");
    expect(item.impression).toBe("Suspicious for metastasis.");
  });

  it("folds impression into the bullet when there is no conclusion section (combined)", () => {
    loadFresh(TPL_NO_CONCLUSION);
    useReportStore.getState().insertStructured([
      R({ region: "Liver", text: "Liver lesion.", impression: "Suspicious for metastasis.", abnormal: true }),
    ]);
    const item = byRegion("Liver").items[0];
    expect(item.text).toContain("Suspicious for metastasis.");
    expect(item.impression).toBeUndefined();
  });

  it("replace mode is idempotent: re-applying a transcript yields one paragraph per region", () => {
    const store = useReportStore.getState();
    const results = [
      R({ region: "Liver", text: "A hepatic lesion.", abnormal: true }),
      R({ region: "Heart", text: "Cardiomegaly.", abnormal: true }),
    ];
    store.insertStructured(results, { replace: true });
    store.insertStructured(results, { replace: true });
    expect(findings()).toHaveLength(3);
    expect(byRegion("Liver").items).toHaveLength(1);
    expect(byRegion("Heart and Vessels").items).toHaveLength(1);
  });

  it("auto-derives the flagged conclusion from abnormal impressions", () => {
    useReportStore.getState().insertStructured([
      R({ region: "Liver", text: "Liver lesion.", impression: "Suspicious lesion.", abnormal: true }),
    ]);
    const impression = useReportStore.getState().sections.find((s) => s.id === "sec-impression")!;
    expect(impression.html).toContain("Suspicious lesion.");
  });
});
