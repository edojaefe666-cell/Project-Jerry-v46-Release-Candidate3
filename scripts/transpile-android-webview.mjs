import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { transform } from "esbuild";

const assetsDirectory = path.resolve("dist/assets");
const entries = await readdir(assetsDirectory, { withFileTypes: true });
const javascriptFiles = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
  .map((entry) => path.join(assetsDirectory, entry.name));

if (javascriptFiles.length === 0) {
  throw new Error("Android WebView compatibility pass found no bundled JavaScript assets.");
}

for (const filePath of javascriptFiles) {
  const source = await readFile(filePath, "utf8");
  const result = await transform(source, {
    loader: "js",
    // ES2017 forces optional chaining/nullish coalescing downleveling for Android 10 WebView 74.
    target: "es2017",
    format: "esm",
    minify: true,
    legalComments: "none",
  });
  await writeFile(filePath, result.code, "utf8");
  console.log(`Transpiled ${path.basename(filePath)} for Android 10 WebView (Chrome 74).`);
}
