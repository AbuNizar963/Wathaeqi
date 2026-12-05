import { createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import DocumentEditor from "./DocumentEditor";

type HarnessContent = {
  type: "legacy-text";
  text: string;
};

/** Test-only mount helper for reproducing asynchronously hydrated editor text. */
export function mountDocumentEditorResizeHarness(container: HTMLElement) {
  let updateContent: (content: HarnessContent) => void = () => undefined;

  function Harness() {
    const [content, setContent] = useState<HarnessContent>({
      type: "legacy-text",
      text: "",
    });
    updateContent = setContent;
    return createElement(DocumentEditor, {
      content,
      onChange: () => undefined,
      editable: true,
      textStyle: {
        fontFamily: "Amiri",
        fontSize: "16px",
        lineHeight: "32px",
      },
    });
  }

  const root = createRoot(container);
  root.render(createElement(Harness));
  return {
    setContent: (content: HarnessContent) => updateContent(content),
    unmount: () => root.unmount(),
  };
}
