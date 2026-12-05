import { afterEach, describe, expect, it, vi } from "vitest";
import { measureDocumentExportPage } from "./documentExportLayout";

describe("document export layout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preserves fractional A4 dimensions instead of rounded offset metrics", () => {
    const style = {
      boxSizing: "border-box",
      width: "793.6875px",
      height: "1122.52px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      borderTopWidth: "0px",
      borderBottomWidth: "0px",
    } as CSSStyleDeclaration;
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => style),
    });

    const page = {
      offsetWidth: 794,
      clientWidth: 794,
      offsetHeight: 1123,
      clientHeight: 1123,
      scrollHeight: 1123,
    } as HTMLElement;

    expect(measureDocumentExportPage(page)).toEqual({
      width: 793.6875,
      height: 1122.52,
    });
  });

  it("keeps real content overflow and requested extra height", () => {
    const style = {
      boxSizing: "border-box",
      width: "793.6875px",
      height: "1122.52px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      borderTopWidth: "0px",
      borderBottomWidth: "0px",
    } as CSSStyleDeclaration;
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => style),
    });

    const page = {
      offsetWidth: 794,
      clientWidth: 794,
      offsetHeight: 1123,
      clientHeight: 1123,
      scrollHeight: 1140,
    } as HTMLElement;

    expect(measureDocumentExportPage(page, 20)).toEqual({
      width: 793.6875,
      height: 1160,
    });
  });

  it("preserves subpixel content overflow at the rounded page boundary", () => {
    const pageStyle = {
      boxSizing: "border-box",
      width: "793.6875px",
      height: "1122.52px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      borderTopWidth: "0px",
      borderBottomWidth: "0px",
      transform: "none",
    } as CSSStyleDeclaration;
    const childStyle = { position: "relative" } as CSSStyleDeclaration;
    const child = {
      getBoundingClientRect: () => ({ bottom: 1122.75 }),
    } as HTMLElement;
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(element =>
        element === child ? childStyle : pageStyle
      ),
    });

    const page = {
      offsetWidth: 794,
      clientWidth: 794,
      offsetHeight: 1123,
      clientHeight: 1123,
      scrollHeight: 1123,
      children: [child],
      getBoundingClientRect: () => ({ top: 0 }),
    } as unknown as HTMLElement;

    expect(measureDocumentExportPage(page).height).toBe(1122.75);
  });

  it("keeps the precise final child edge when rounded scrollHeight also overflows", () => {
    const pageStyle = {
      boxSizing: "border-box",
      width: "793.6875px",
      height: "1122.52px",
      borderLeftWidth: "0px",
      borderRightWidth: "0px",
      borderTopWidth: "0px",
      borderBottomWidth: "0px",
      transform: "none",
    } as CSSStyleDeclaration;
    const childStyle = { position: "relative" } as CSSStyleDeclaration;
    const child = {
      getBoundingClientRect: () => ({ bottom: 1124.75 }),
    } as HTMLElement;
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(element =>
        element === child ? childStyle : pageStyle
      ),
    });

    const page = {
      offsetWidth: 794,
      clientWidth: 794,
      offsetHeight: 1123,
      clientHeight: 1123,
      scrollHeight: 1124,
      children: [child],
      getBoundingClientRect: () => ({ top: 0 }),
    } as unknown as HTMLElement;

    expect(measureDocumentExportPage(page).height).toBe(1124.75);
  });

  it("adds padding and borders to content-box dimensions", () => {
    const style = {
      boxSizing: "content-box",
      width: "760px",
      height: "1100px",
      paddingLeft: "10px",
      paddingRight: "10px",
      paddingTop: "15px",
      paddingBottom: "15px",
      borderLeftWidth: "2px",
      borderRightWidth: "2px",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
    } as CSSStyleDeclaration;
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => style),
    });

    const page = {
      offsetWidth: 784,
      clientWidth: 780,
      offsetHeight: 1132,
      clientHeight: 1130,
      scrollHeight: 1130,
    } as HTMLElement;

    expect(measureDocumentExportPage(page, 8)).toEqual({
      width: 784,
      height: 1140,
    });
  });
});
