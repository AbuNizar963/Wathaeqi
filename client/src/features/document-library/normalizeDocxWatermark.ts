import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

type UnzippedFiles = Record<string, Uint8Array>;

/**
 * Word stores its Design > Watermark as a VML shape inside a header part:
 * either a bare <w:pict> with <v:textpath> (older Word) or an
 * <mc:AlternateContent> whose Choice is a DrawingML WordArt shape and whose
 * Fallback is that same VML shape (current Word). Neither renderer this app
 * uses draws that text: the embedded editor renders the DrawingML choice as
 * flat horizontal text, and docx-preview drops <v:textpath> entirely, so the
 * watermark vanished from preview, print and export.
 *
 * This module rewrites such a shape, before any rendering, into the one form
 * every renderer already draws correctly: an anchored picture watermark
 * (<v:imagedata> pointing at a PNG part we add), centred on the page behind
 * the text — the same representation Word itself uses for picture watermarks.
 * Files without a text watermark are returned byte-identical.
 */

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const V_NS = "urn:schemas-microsoft-com:vml";
const O_NS = "urn:schemas-microsoft-com:office:office";
const MC_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types";

export type HeaderWatermarkSpec = {
  text: string;
  fontFamily: string;
  bold: boolean;
  color: string;
  opacity: number;
  rotationDeg: number;
  widthPt: number;
  heightPt: number;
};

const escapeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Parse a CSS-ish style attribute into a lower-cased property map. */
export function parseStyleMap(style: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of style.split(";")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    map.set(
      part.slice(0, idx).trim().toLowerCase(),
      part.slice(idx + 1).trim()
    );
  }
  return map;
}

/** Convert a Word length token (pt/in/px/cm/mm) to points. */
export function lengthToPt(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /(-?[\d.]+)\s*(pt|in|px|cm|mm)?/i.exec(raw.trim());
  if (!m) return null;
  const value = Number.parseFloat(m[1] ?? "");
  if (!Number.isFinite(value)) return null;
  switch ((m[2] ?? "pt").toLowerCase()) {
    case "in":
      return value * 72;
    case "px":
      return (value * 72) / 96;
    case "cm":
      return (value * 72) / 2.54;
    case "mm":
      return (value * 72) / 25.4;
    default:
      return value;
  }
}

/** VML opacity fraction: "0.5", "50%" or the legacy fixed-point "32768f". */
export function parseVmlOpacity(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const value = raw.trim();
  if (/f$/i.test(value)) {
    const n = Number.parseInt(value.slice(0, -1), 10);
    return Number.isFinite(n) ? n / 65536 : null;
  }
  if (value.endsWith("%")) {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n / 100 : null;
  }
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function childByLocalName(parent: Element, localName: string): Element | null {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 1 && (child as Element).localName === localName) {
      return child as Element;
    }
  }
  return null;
}

function descendantsByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 1) {
        const el = child as Element;
        if (el.localName === localName) out.push(el);
        walk(el);
      }
    }
  };
  walk(parent);
  return out;
}

function firstDescendantByLocalName(
  parent: Element,
  localName: string
): Element | null {
  return descendantsByLocalName(parent, localName)[0] ?? null;
}

function textContentOf(el: Element | null): string {
  return el ? (el.textContent ?? "").trim() : "";
}

/**
 * Read the text-watermark spec from a VML <v:shape> (the classic form and
 * the AlternateContent Fallback form share it). Returns null when the shape
 * is not a centred, absolutely-positioned watermark shape.
 */
export function readVmlWatermarkSpec(
  shape: Element
): HeaderWatermarkSpec | null {
  const style = parseStyleMap(shape.getAttribute("style") ?? "");
  if (!/(^|\s)absolute/.test(style.get("position") ?? "")) return null;
  const textpath = firstDescendantByLocalName(shape, "textpath");
  const text = textpath?.getAttribute("string") ?? "";
  if (!text.trim()) return null;
  const widthPt = lengthToPt(style.get("width"));
  const heightPt = lengthToPt(style.get("height"));
  if (widthPt == null || heightPt == null || widthPt <= 0 || heightPt <= 0) {
    return null;
  }
  const textStyle = parseStyleMap(textpath?.getAttribute("style") ?? "");
  const fontFamily =
    (textStyle.get("font-family") ?? "").replaceAll('"', "").trim() ||
    "Calibri";
  const fill = firstDescendantByLocalName(shape, "fill");
  const opacity =
    parseVmlOpacity(fill?.getAttribute("opacity")) ??
    parseVmlOpacity(shape.getAttribute("opacity")) ??
    0.5;
  const rotation = Number.parseFloat(style.get("rotation") ?? "0");
  return {
    text,
    fontFamily,
    bold: /bold/i.test(textStyle.get("font-weight") ?? ""),
    color: (shape.getAttribute("fillcolor") ?? "silver").trim() || "silver",
    opacity: Math.min(1, Math.max(0, opacity)),
    rotationDeg: Number.isFinite(rotation) ? rotation : 0,
    widthPt,
    heightPt,
  };
}

/**
 * Read the spec from the DrawingML Choice of an AlternateContent watermark:
 * WordArt text in a textNoShape shape, rotated via bodyPr, coloured via the
 * run colour. Used when no usable VML fallback exists.
 */
export function readDrawingWatermarkSpec(
  root: Element
): HeaderWatermarkSpec | null {
  const text = textContentOf(firstDescendantByLocalName(root, "t"));
  if (!text) return null;
  const extent = firstDescendantByLocalName(root, "extent");
  const cx = Number.parseFloat(extent?.getAttribute("cx") ?? "");
  const cy = Number.parseFloat(extent?.getAttribute("cy") ?? "");
  const widthPt = Number.isFinite(cx) && cx > 0 ? cx / 12700 : 500;
  const heightPt = Number.isFinite(cy) && cy > 0 ? cy / 12700 : 100;
  const bodyPr = firstDescendantByLocalName(root, "bodyPr");
  const rot60000 = Number.parseFloat(bodyPr?.getAttribute("rot") ?? "0");
  const run = firstDescendantByLocalName(root, "r");
  const rPr = run ? childByLocalName(run, "rPr") : null;
  const colorEl = rPr ? childByLocalName(rPr, "color") : null;
  const fontsEl = rPr ? childByLocalName(rPr, "rFonts") : null;
  const fillEl = firstDescendantByLocalName(root, "solidFill");
  const srgb = fillEl ? childByLocalName(fillEl, "srgbClr") : null;
  const alphaEl = srgb ? childByLocalName(srgb, "alpha") : null;
  const alphaVal = Number.parseFloat(alphaEl?.getAttribute("val") ?? "");
  return {
    text,
    fontFamily: fontsEl?.getAttribute("ascii") || "Calibri",
    bold: rPr ? childByLocalName(rPr, "b") !== null : false,
    color:
      colorEl?.getAttribute("val") || srgb?.getAttribute("val") || "C0C0C0",
    opacity:
      Number.isFinite(alphaVal) && alphaVal > 0 ? alphaVal / 100000 : 0.5,
    rotationDeg: Number.isFinite(rot60000) ? rot60000 / 60000 : 0,
    widthPt,
    heightPt,
  };
}

export type WatermarkReplacement = {
  /** XML of the replacement <w:pict> element (without the <w:r> wrapper). */
  pictXml: string;
  /** Relationship id the new <v:imagedata> must reference. */
  relId: string;
};

function buildReplacementPict(
  spec: HeaderWatermarkSpec,
  relId: string
): string {
  const rotation = spec.rotationDeg
    ? `rotation:${Math.round(spec.rotationDeg * 100) / 100};`
    : "";
  const style = [
    "position:absolute",
    "left:0",
    "text-align:left",
    "margin-left:0",
    "margin-top:0",
    `width:${spec.widthPt}pt`,
    `height:${spec.heightPt}pt`,
    rotation,
    "z-index:-251657216",
    "mso-position-horizontal:center",
    "mso-position-horizontal-relative:margin",
    "mso-position-vertical:center",
    "mso-position-vertical-relative:margin",
  ].join(";");
  return (
    `<w:pict><v:shape id="PowerPlusWaterMarkObject" type="#_x0000_t75" ` +
    `style="${escapeXml(style)}" fillcolor="#${escapeXml(spec.color.replace(/^#/, ""))}" stroked="f">` +
    `<v:imagedata r:id="${relId}" o:title="${escapeXml(spec.text)}"/>` +
    `<w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict>`
  );
}

export type HeaderRewriteResult = {
  /** Specs found in this header, in document order. */
  specs: HeaderWatermarkSpec[];
  /** Header XML with watermark shapes replaced, or null when unchanged. */
  xml: string | null;
};

/**
 * Replace every text-watermark shape in one header part with a picture
 * watermark referencing `relIdFor(index)`. Non-watermark content (including
 * picture watermarks, which already render) is left untouched.
 */
export function rewriteHeaderWatermarks(
  headerXml: string,
  relIdFor: (index: number) => string
): HeaderRewriteResult {
  const doc = new DOMParser().parseFromString(headerXml, "application/xml");
  const root = doc.documentElement;
  if (!root || root.tagName === "parsererror") return { specs: [], xml: null };

  const specs: HeaderWatermarkSpec[] = [];
  const replacements: Array<{ node: Element; spec: HeaderWatermarkSpec }> = [];

  // A watermark inside AlternateContent must replace the whole block: the
  // DrawingML Choice would otherwise keep rendering as flat text in front
  // of the picture we install in the Fallback.
  for (const alt of descendantsByLocalName(root, "AlternateContent")) {
    const fallback = childByLocalName(alt, "Fallback");
    const fallbackShape = fallback
      ? descendantsByLocalName(fallback, "shape")[0]
      : undefined;
    const spec =
      (fallbackShape && readVmlWatermarkSpec(fallbackShape)) ||
      readDrawingWatermarkSpec(alt);
    if (!spec) continue;
    replacements.push({ node: alt, spec });
  }

  const shapes = descendantsByLocalName(root, "shape").filter(
    el => el.namespaceURI === V_NS || el.tagName.startsWith("v:")
  );
  const handledShapes = new Set<Element>();
  for (const shape of shapes) {
    if (replacements.some(r => r.node.contains(shape))) continue;
    const spec = readVmlWatermarkSpec(shape);
    if (!spec) continue;
    // Replace the nearest w:pict ancestor so the whole shape goes away.
    let host: Element | null = shape;
    while (host && host.localName !== "pict") host = host.parentElement;
    if (!host || handledShapes.has(host)) continue;
    handledShapes.add(host);
    replacements.push({ node: host, spec });
  }

  if (replacements.length === 0) return { specs: [], xml: null };

  replacements.forEach(({ node, spec }, index) => {
    const pict = new DOMParser().parseFromString(
      `<root xmlns:w="${W_NS}" xmlns:r="${R_NS}" xmlns:v="${V_NS}" xmlns:o="${O_NS}" xmlns:w10="urn:schemas-microsoft-com:office:word">${buildReplacementPict(spec, relIdFor(index))}</root>`,
      "application/xml"
    ).documentElement.firstElementChild;
    if (pict) node.replaceWith(doc.importNode(pict, true));
    specs.push(spec);
  });
  let xml = new XMLSerializer().serializeToString(doc);
  // DOM serialization may rename the r: prefix on the imported imagedata
  // (r:id -> ns1:id); restore the canonical prefix every renderer expects.
  xml = xml.replaceAll("ns1:id=", "r:id=").replaceAll("xmlns:ns1=", "xmlns:r=");
  return { specs, xml };
}

/** Render watermark text to a PNG the way Word fits it: stretched to the
 * shape box, centred, in its colour at its opacity. */
export function renderWatermarkPng(
  spec: HeaderWatermarkSpec
): Uint8Array | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = `${spec.bold ? "bold " : ""}200px "${spec.fontFamily}", sans-serif`;
  ctx.font = font;
  const metrics = ctx.measureText(spec.text);
  const advance = metrics.width;
  const ascent =
    metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent;
  const descent =
    metrics.fontBoundingBoxDescent || metrics.actualBoundingBoxDescent;
  if (!(advance > 0) || !(ascent + descent > 0)) return null;

  const scale = Math.min(2, 2000 / Math.max(spec.widthPt, spec.heightPt));
  const cssW = Math.max(1, Math.round(spec.widthPt * scale));
  const cssH = Math.max(1, Math.round(spec.heightPt * scale));
  canvas.width = cssW * 2;
  canvas.height = cssH * 2;
  ctx.setTransform(
    canvas.width / advance,
    0,
    0,
    canvas.height / (ascent + descent),
    0,
    0
  );
  ctx.font = font;
  ctx.fillStyle =
    spec.color.startsWith("#") || /^[a-z]+$/i.test(spec.color)
      ? spec.color
      : `#${spec.color}`;
  ctx.globalAlpha = spec.opacity;
  ctx.fillText(spec.text, 0, ascent);

  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function nextRelId(relsXml: string): string {
  let max = 0;
  for (const m of relsXml.matchAll(/Id="rId(\d+)"/g)) {
    max = Math.max(max, Number.parseInt(m[1] ?? "0", 10));
  }
  return `rId${max + 1}`;
}

function ensurePngContentType(contentTypesXml: string): string {
  if (/Extension="png"/i.test(contentTypesXml)) return contentTypesXml;
  const withDefault = contentTypesXml.replace(
    /<Types([^>]*)>/,
    `<Types$1><Default Extension="png" ContentType="image/png"/>`
  );
  return withDefault === contentTypesXml ? contentTypesXml : withDefault;
}

function addRels(
  files: UnzippedFiles,
  relsPath: string,
  relId: string,
  target: string
): void {
  const existing = files[relsPath] ? strFromU8(files[relsPath]) : null;
  const rel = `<Relationship Id="${relId}" Type="${R_NS}/image" Target="${escapeXml(target)}"/>`;
  if (!existing) {
    files[relsPath] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}">${rel}</Relationships>`
    );
    return;
  }
  files[relsPath] = strToU8(
    existing.replace("</Relationships>", `${rel}</Relationships>`)
  );
}

/**
 * Normalize every header text-watermark in a DOCX buffer into a picture
 * watermark. Returns the original bytes unchanged when the document has no
 * text watermark (the common case), so untouched files keep their exact
 * original rendering everywhere.
 */
export async function normalizeDocxWatermark(
  buffer: ArrayBuffer
): Promise<ArrayBuffer> {
  let files: UnzippedFiles;
  try {
    files = unzipSync(new Uint8Array(buffer));
  } catch {
    return buffer;
  }

  const headerPaths = Object.keys(files).filter(
    p =>
      /^word\/(?:[^/]+\/)*headers?[^/]*\.xml$/i.test(p) ||
      /^word\/header[^/]*\.xml$/i.test(p)
  );
  if (headerPaths.length === 0) return buffer;

  let changed = false;
  let mediaIndex = 0;
  const usedMediaNames = new Set(Object.keys(files));

  for (const headerPath of headerPaths) {
    const xml = strFromU8(files[headerPath]!);
    if (!/textpath|PowerPlusWaterMark|WaterMark/i.test(xml)) continue;

    const dir = headerPath.includes("/")
      ? headerPath.slice(0, headerPath.lastIndexOf("/") + 1)
      : "";
    const relsPath = `${dir}_rels/${headerPath.slice(dir.length)}.rels`;
    const relsXml = files[relsPath] ? strFromU8(files[relsPath]) : "";
    let relCounter = relsXml
      ? Number.parseInt(/Id="rId(\d+)"/g.exec(relsXml)?.[1] ?? "0", 10)
      : 0;
    for (const m of relsXml.matchAll(/Id="rId(\d+)"/g)) {
      relCounter = Math.max(relCounter, Number.parseInt(m[1] ?? "0", 10));
    }
    const relIds: string[] = [];
    const result = rewriteHeaderWatermarks(xml, index => {
      relCounter += 1;
      relIds[index] = `rId${relCounter}`;
      return relIds[index]!;
    });
    if (!result.xml || result.specs.length === 0) continue;

    const pngs = result.specs.map(spec => renderWatermarkPng(spec));
    if (pngs.some(png => !png)) continue;

    files[headerPath] = strToU8(result.xml);
    pngs.forEach((png, index) => {
      let mediaName = `word/media/watermark-${mediaIndex}.png`;
      while (usedMediaNames.has(mediaName)) {
        mediaIndex += 1;
        mediaName = `word/media/watermark-${mediaIndex}.png`;
      }
      usedMediaNames.add(mediaName);
      mediaIndex += 1;
      files[mediaName] = png!;
      const target = mediaName.startsWith(dir)
        ? mediaName.slice(dir.length)
        : `../${mediaName}`;
      addRels(files, relsPath, relIds[index]!, target);
    });
    changed = true;
  }

  if (!changed) return buffer;

  const contentTypes = files["[Content_Types].xml"];
  if (contentTypes) {
    files["[Content_Types].xml"] = strToU8(
      ensurePngContentType(strFromU8(contentTypes))
    );
  }
  const zipped = zipSync(files, { level: 6 });
  return zipped.buffer.slice(
    zipped.byteOffset,
    zipped.byteOffset + zipped.byteLength
  ) as ArrayBuffer;
}
