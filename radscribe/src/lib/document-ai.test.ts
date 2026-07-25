import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { applyDocumentEdits, getDocumentTree } from "./document-ai";
import { REPORT_EXTENSIONS } from "./report-doc";

const text = (value: string, bold = false): JSONContent => ({
  type: "text",
  text: value,
  ...(bold ? { marks: [{ type: "bold" }] } : {}),
});

function makeEditor() {
  return new Editor({
    extensions: REPORT_EXTENSIONS,
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [text("FINDINGS")] },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [text("Lungs:", true), text(" Clear bilaterally.")],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [text("Pleura:", true), text(" No pleural effusion.")],
                },
              ],
            },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [text("IMPRESSION")] },
        { type: "paragraph", content: [text("No acute abnormality.")] },
      ],
    },
  });
}

function nodesOfType(node: ReturnType<typeof getDocumentTree>, type: string): typeof node[] {
  const result: typeof node[] = [];
  if (node.type === type) result.push(node);
  node.children?.forEach((child) => result.push(...nodesOfType(child, type)));
  return result;
}

describe("document-native AI mapping and insertion", () => {
  let editor: Editor | null = null;
  afterEach(() => editor?.destroy());

  it("maps the complete ordered tree with stable ids, text, marks, and list hierarchy", () => {
    editor = makeEditor();
    const first = getDocumentTree(editor);
    const second = getDocumentTree(editor);

    expect(second).toEqual(first);
    expect(nodesOfType(first, "heading").map((node) => node.children?.[0].text)).toEqual([
      "FINDINGS",
      "IMPRESSION",
    ]);
    expect(nodesOfType(first, "paragraph")).toHaveLength(3);
    expect(nodesOfType(first, "paragraph").every((node) => !!node.id)).toBe(true);
    expect(nodesOfType(first, "bulletList")[0].children).toHaveLength(2);
    expect(nodesOfType(first, "paragraph")[0].children?.[0]).toMatchObject({
      text: "Lungs:",
      marks: ["bold"],
    });
  });

  it("replaces only the exact paragraph id and preserves its bold label and neighbors", () => {
    editor = makeEditor();
    const tree = getDocumentTree(editor);
    const paragraphs = nodesOfType(tree, "paragraph");
    const beforePleura = paragraphs[1];
    const beforeImpression = paragraphs[2];

    expect(
      applyDocumentEdits(editor, [
        {
          targetNodeId: paragraphs[0].id!,
          operation: "replace",
          text: "A 7 mm right upper lobe pulmonary nodule is present.",
        },
      ])
    ).toBe(1);

    const after = getDocumentTree(editor);
    const afterParagraphs = nodesOfType(after, "paragraph");
    expect(afterParagraphs[0].children?.map((node) => node.text).join(""))
      .toBe("Lungs: A 7 mm right upper lobe pulmonary nodule is present.");
    expect(afterParagraphs[1]).toEqual(beforePleura);
    expect(afterParagraphs[2]).toEqual(beforeImpression);
  });

  it("inserts a genuinely new list finding as a sibling after the targeted item", () => {
    editor = makeEditor();
    const tree = getDocumentTree(editor);
    const paragraphs = nodesOfType(tree, "paragraph");

    expect(
      applyDocumentEdits(editor, [
        {
          targetNodeId: paragraphs[0].id!,
          operation: "insertAfter",
          text: "Mediastinum: No lymphadenopathy.",
        },
      ])
    ).toBe(1);

    const after = getDocumentTree(editor);
    const list = nodesOfType(after, "bulletList")[0];
    expect(list.children).toHaveLength(3);
    expect(nodesOfType(list.children![1], "paragraph")[0].children?.[0].text).toBe(
      "Mediastinum: No lymphadenopathy."
    );
  });

  it("fails closed for stale ids", () => {
    editor = makeEditor();
    getDocumentTree(editor);
    const before = editor.getJSON();
    expect(
      applyDocumentEdits(editor, [
        { targetNodeId: "missing", operation: "replace", text: "Unsafe." },
      ])
    ).toBe(0);
    expect(editor.getJSON()).toEqual(before);
  });
});
