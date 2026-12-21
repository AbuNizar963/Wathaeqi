import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Streamdown } from "streamdown";

describe("Streamdown HTML parser security", () => {
  it("handles consecutive unpaired low surrogates in raw HTML", () => {
    const malformedText = String.fromCharCode(0xdc00, 0xdc00);
    const markdown = `<div>${malformedText}</div>`;

    expect(() =>
      renderToStaticMarkup(createElement(Streamdown, null, markdown))
    ).not.toThrow();
  });
});
