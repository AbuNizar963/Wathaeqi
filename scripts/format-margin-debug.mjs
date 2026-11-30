import { readFile } from "node:fs/promises";
import * as prettier from "prettier";

const paths = [
  "client/src/features/document-library/PrintSettingsPanel.tsx",
  "client/src/features/document-studio/DocumentStudioPrintDialog.tsx",
];

for (const path of paths) {
  const source = await readFile(path, "utf8");
  const formatted = await prettier.format(source, { filepath: path });
  process.stdout.write(`\n--- FORMATTED: ${path} ---\n${formatted}\n--- END: ${path} ---\n`);
}
