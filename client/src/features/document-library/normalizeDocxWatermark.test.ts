// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { unzipSync, zipSync } from "fflate";
import {
  lengthToPt,
  normalizeDocxWatermark,
  parseStyleMap,
  parseVmlOpacity,
  readDrawingWatermarkSpec,
  readVmlWatermarkSpec,
  rewriteHeaderWatermarks,
} from "./normalizeDocxWatermark";

const VML_HEADER = `<?xml version="1.0" encoding="UTF-8"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"><w:p><w:r><w:pict><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75"/><v:shape id="PowerPlusWaterMarkObject1" type="#_x0000_t75" style="position:absolute;left:0;margin-left:0;margin-top:0;width:500pt;height:100pt;rotation:-45;z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" fillcolor="#C0C0C0" stroked="f"><v:fill opacity="0.5"/><v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="سري للغاية"/></v:shape></w:pict></w:r></w:p></w:hdr>`;

const MC_HEADER = `<?xml version="1.0" encoding="UTF-8"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor relativeHeight="251657216" behindDoc="1"><wp:extent cx="6350000" cy="1270000"/><a:graphic><a:graphicData><wps:wsp><wps:txbx><w:txbxContent><w:p><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="C0C0C0"/></w:rPr><w:t>مسودة</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr rot="-2700000"/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape id="PowerPlusWaterMarkObject2" style="position:absolute;left:0;width:500pt;height:100pt;rotation:-45" fillcolor="#C0C0C0" stroked="f"><v:fill opacity="0.5"/><v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="مسودة"/></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p></w:hdr>`;

const PICTURE_HEADER = `<?xml version="1.0" encoding="UTF-8"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w10="urn:schemas-microsoft-com:office:word"><w:p><w:r><w:pict><v:shape id="WordPictureWatermark" style="position:absolute;left:0;margin-left:0;margin-top:0;width:523.1pt;height:393.35pt;z-index:-251658240;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin"><v:imagedata r:id="rId1" gain="19661f"/><w10:wrap anchorx="margin" anchory="margin"/></v:shape></w:pict></w:r></w:p></w:hdr>`;

function parse(xml: string): Document {
  return new DOMParser().parseFromString(xml, "application/xml");
}

function byLocal(parent: Element, local: string): Element[] {
  const out: Element[] = [];
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 1) {
        if ((c as Element).localName === local) out.push(c as Element);
        walk(c);
      }
    }
  };
  walk(parent);
  return out;
}

describe("docx watermark helpers", () => {
  it("parses style maps and lengths", () => {
    const map = parseStyleMap("position:absolute; width:500pt; rotation:-45");
    expect(map.get("width")).toBe("500pt");
    expect(lengthToPt("500pt")).toBe(500);
    expect(lengthToPt("2in")).toBe(144);
    expect(lengthToPt("96px")).toBe(72);
    expect(lengthToPt(undefined)).toBeNull();
  });

  it("parses VML opacity forms", () => {
    expect(parseVmlOpacity("0.5")).toBeCloseTo(0.5);
    expect(parseVmlOpacity("50%")).toBeCloseTo(0.5);
    expect(parseVmlOpacity("32768f")).toBeCloseTo(0.5);
    expect(parseVmlOpacity(null)).toBeNull();
  });

  it("reads the classic VML text watermark spec", () => {
    const doc = parse(VML_HEADER);
    const shape = byLocal(doc.documentElement, "shape").find(s =>
      s.getAttribute("id")?.includes("PowerPlus")
    )!;
    const spec = readVmlWatermarkSpec(shape);
    expect(spec).toMatchObject({
      text: "سري للغاية",
      fontFamily: "Calibri",
      color: "#C0C0C0",
      rotationDeg: -45,
      widthPt: 500,
      heightPt: 100,
    });
    expect(spec?.opacity).toBeCloseTo(0.5);
  });

  it("reads the DrawingML WordArt spec from AlternateContent", () => {
    const doc = parse(MC_HEADER);
    const spec = readDrawingWatermarkSpec(doc.documentElement);
    expect(spec?.text).toBe("مسودة");
    expect(spec?.rotationDeg).toBeCloseTo(-45);
    expect(spec?.widthPt).toBeCloseTo(500);
  });

  it("rewrites VML text watermarks into centred picture watermarks", () => {
    const result = rewriteHeaderWatermarks(VML_HEADER, () => "rId9");
    expect(result.specs).toHaveLength(1);
    expect(result.xml).toContain("v:imagedata");
    expect(result.xml).toContain('r:id="rId9"');
    expect(result.xml).toContain("mso-position-horizontal:center");
    expect(result.xml).not.toContain("v:textpath");
  });

  it("rewrites AlternateContent watermarks via their VML fallback shape", () => {
    const result = rewriteHeaderWatermarks(MC_HEADER, () => "rId3");
    expect(result.specs).toHaveLength(1);
    expect(result.xml).toContain("v:imagedata");
    expect(result.xml).not.toContain("AlternateContent");
    expect(result.xml).not.toContain("v:textpath");
  });

  it("leaves picture watermarks untouched", () => {
    const result = rewriteHeaderWatermarks(PICTURE_HEADER, () => "rId2");
    expect(result.specs).toHaveLength(0);
    expect(result.xml).toBeNull();
  });
});

function makeDocx(headerXml: string): Buffer {
  return Buffer.from(
    zipSync({
      "[Content_Types].xml": Buffer.from(
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'
      ),
      "_rels/.rels": Buffer.from(
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
      ),
      "word/document.xml": Buffer.from(
        '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="rId7"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>'
      ),
      "word/_rels/document.xml.rels": Buffer.from(
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>'
      ),
      "word/header1.xml": Buffer.from(headerXml),
    })
  );
}

describe("normalizeDocxWatermark (zip level)", () => {
  it("adds a PNG part and relationship for a text watermark", async () => {
    const input = makeDocx(VML_HEADER);
    const out = await normalizeDocxWatermark(
      input.buffer.slice(
        input.byteOffset,
        input.byteOffset + input.byteLength
      ) as ArrayBuffer
    );
    const files = unzipSync(new Uint8Array(out));
    const pngName = Object.keys(files).find(n => n.includes("watermark-"));
    expect(pngName).toBeDefined();
    const png = files[pngName!]!;
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    const header = new TextDecoder().decode(files["word/header1.xml"]);
    expect(header).toContain("v:imagedata");
    expect(header).not.toContain("v:textpath");
    const rels = new TextDecoder().decode(
      files["word/_rels/header1.xml.rels"] ?? new Uint8Array()
    );
    expect(rels).toContain("relationships/image");
    expect(rels).toContain(pngName!.replace("word/", ""));
  });

  it("returns files without a text watermark byte-identical", async () => {
    const input = makeDocx(PICTURE_HEADER);
    const out = await normalizeDocxWatermark(
      input.buffer.slice(
        input.byteOffset,
        input.byteOffset + input.byteLength
      ) as ArrayBuffer
    );
    expect(new Uint8Array(out)).toEqual(new Uint8Array(input));
  });
});
