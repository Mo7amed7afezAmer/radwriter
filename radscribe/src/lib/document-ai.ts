import { Extension, type JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { uid } from "./utils";
import type { DocumentEditResult, DocumentTreeNode } from "@/types";

const ADDRESSABLE_TYPES = ["heading", "paragraph", "bulletList", "orderedList", "listItem"];

function nextNodeId() {
  return uid("node");
}

// Every addressable block in the live document carries an immutable AI id.
// The id is document metadata, not radiology semantics: section names, organ
// labels, list depth, and wording can all change without changing the target.
export const DocumentAiIds = Extension.create({
  name: "documentAiIds",

  addGlobalAttributes() {
    return [
      {
        types: ADDRESSABLE_TYPES,
        attributes: {
          aiId: {
            default: null,
            parseHTML: (element: HTMLElement) => element.getAttribute("data-ai-id"),
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes.aiId ? { "data-ai-id": String(attributes.aiId) } : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("documentAiIds"),
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null;
          let transaction = newState.tr;
          let changed = false;
          newState.doc.descendants((node, position) => {
            if (!ADDRESSABLE_TYPES.includes(node.type.name) || node.attrs.aiId) return true;
            transaction = transaction
              .setNodeMarkup(position, undefined, { ...node.attrs, aiId: nextNodeId() })
              .setMeta("addToHistory", false);
            changed = true;
            return true;
          });
          return changed ? transaction : null;
        },
      }),
    ];
  },
});

// Initial content exists before appendTransaction has seen a document change.
export function ensureDocumentNodeIds(editor: Editor) {
  let transaction = editor.state.tr;
  let changed = false;
  editor.state.doc.descendants((node, position) => {
    if (!ADDRESSABLE_TYPES.includes(node.type.name) || node.attrs.aiId) return true;
    transaction = transaction
      .setNodeMarkup(position, undefined, { ...node.attrs, aiId: nextNodeId() })
      .setMeta("addToHistory", false);
    changed = true;
    return true;
  });
  if (changed) editor.view.dispatch(transaction);
}

function toTree(node: JSONContent): DocumentTreeNode {
  const attrs = { ...(node.attrs || {}) };
  const id = typeof attrs.aiId === "string" ? attrs.aiId : undefined;
  delete attrs.aiId;
  return {
    ...(id ? { id } : {}),
    type: node.type || "unknown",
    ...(node.text ? { text: node.text } : {}),
    ...(node.marks?.length ? { marks: node.marks.map((mark) => mark.type) } : {}),
    ...(Object.keys(attrs).length ? { attrs } : {}),
    ...(node.content?.length ? { children: node.content.map(toTree) } : {}),
  };
}

export function getDocumentTree(editor: Editor): DocumentTreeNode {
  ensureDocumentNodeIds(editor);
  return toTree(editor.getJSON());
}

interface LocatedNode {
  node: ProseMirrorNode;
  position: number;
}

function findNode(document: ProseMirrorNode, id: string): LocatedNode | null {
  let found: LocatedNode | null = null;
  document.descendants((node, position) => {
    if (node.attrs.aiId === id) {
      found = { node, position };
      return false;
    }
    return !found;
  });
  return found;
}

// Preserve a leading bold "Region:" run. It is document content, not routing
// metadata, and replacing it would unnecessarily alter the surrounding report.
function protectedPrefixSize(node: ProseMirrorNode): number {
  if (!node.isTextblock || !node.childCount) return 0;
  const first = node.child(0);
  const firstText = first.isText ? first.text || "" : "";
  const colon = firstText.indexOf(":");
  const bold = first.marks.some((mark) => mark.type.name === "bold");
  if (!bold || colon < 1) return 0;
  const sameRunWhitespace = firstText.slice(colon + 1).match(/^\s*/)?.[0].length || 0;
  let size = colon + 1 + sameRunWhitespace;
  if (size < firstText.length) return size;
  for (let index = 1; index < node.childCount; index += 1) {
    const child = node.child(index);
    if (!child.isText) break;
    const leading = (child.text || "").match(/^\s+/)?.[0].length || 0;
    size += leading;
    if (leading < (child.text || "").length) break;
  }
  return size;
}

function insertedParagraph(editor: Editor, text: string) {
  const paragraph = editor.schema.nodes.paragraph;
  return paragraph.create(
    { inserted: true, aiId: nextNodeId() },
    text ? editor.schema.text(text) : undefined
  );
}

// Apply edits against the current transaction document, resolving the id again
// before every edit so earlier inserts cannot shift a later target.
export function applyDocumentEdits(editor: Editor, edits: DocumentEditResult[]): number {
  ensureDocumentNodeIds(editor);
  let transaction = editor.state.tr;
  let applied = 0;

  for (const edit of edits) {
    const target = findNode(transaction.doc, edit.targetNodeId);
    const text = edit.text.trim();
    if (!target || !text) continue;

    if (edit.operation === "replace") {
      if (!target.node.isTextblock || target.node.type.name !== "paragraph") continue;
      const prefix = protectedPrefixSize(target.node);
      const from = target.position + 1 + prefix;
      const to = target.position + 1 + target.node.content.size;
      transaction = transaction.insertText(text, from, to).setNodeMarkup(
        target.position,
        undefined,
        { ...target.node.attrs, inserted: true }
      );
      applied += 1;
      continue;
    }

    const paragraph = insertedParagraph(editor, text);
    if (target.node.type.name === "bulletList" || target.node.type.name === "orderedList") {
      const listItem = editor.schema.nodes.listItem.create(
        { aiId: nextNodeId() },
        paragraph
      );
      transaction = transaction.insert(target.position + target.node.nodeSize - 1, listItem);
      applied += 1;
      continue;
    }

    const resolved = transaction.doc.resolve(target.position + 1);
    let listItemDepth = -1;
    for (let depth = resolved.depth; depth > 0; depth -= 1) {
      if (resolved.node(depth).type.name === "listItem") {
        listItemDepth = depth;
        break;
      }
    }
    if (listItemDepth > 0) {
      const itemPosition = resolved.before(listItemDepth);
      const item = resolved.node(listItemDepth);
      const listItem = editor.schema.nodes.listItem.create(
        { aiId: nextNodeId() },
        paragraph
      );
      transaction = transaction.insert(itemPosition + item.nodeSize, listItem);
    } else {
      transaction = transaction.insert(target.position + target.node.nodeSize, paragraph);
    }
    applied += 1;
  }

  if (applied) editor.view.dispatch(transaction.scrollIntoView());
  return applied;
}
