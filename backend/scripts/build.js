import fs from "fs";
import path from "path";
import esbuild from "esbuild";

function getSourceFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);

  for (const file of list) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);

    if (stat && stat.isDirectory()) {
      if (
        file !== "node_modules" &&
        file !== "dist" &&
        file !== "tests" &&
        file !== "scripts" &&
        file !== "__tests__"
      ) {
        results = results.concat(getSourceFiles(filePath));
      }
    } else if (
      file.endsWith(".ts") &&
      !file.endsWith(".d.ts") &&
      !file.endsWith(".test.ts") &&
      !file.endsWith(".spec.ts")
    ) {
      results.push(filePath);
    }
  }

  return results;
}

const entryPoints = getSourceFiles("src");
console.log(`[BUILD] Transpiling ${entryPoints.length} TypeScript backend files via esbuild...`);

const start = Date.now();
esbuild.buildSync({
  entryPoints,
  outdir: "dist",
  format: "esm",
  target: "node20",
  platform: "node",
  loader: { ".ts": "ts" },
});

console.log(`[SUCCESS] Backend production build completed in ${Date.now() - start}ms.`);

const harnessSrc = path.join("src", "services", "classroomStudio", "pptxRenderHarness.html");
const harnessDestDir = path.join("dist", "services", "classroomStudio");
if (fs.existsSync(harnessSrc)) {
  fs.mkdirSync(harnessDestDir, { recursive: true });
  fs.copyFileSync(harnessSrc, path.join(harnessDestDir, "pptxRenderHarness.html"));
  console.log("[BUILD] Copied pptxRenderHarness.html");
}

const certTemplateSrc = path.join("src", "templates", "certificateTemplate.html");
const certTemplateDestDir = path.join("dist", "templates");
if (fs.existsSync(certTemplateSrc)) {
  fs.mkdirSync(certTemplateDestDir, { recursive: true });
  fs.copyFileSync(certTemplateSrc, path.join(certTemplateDestDir, "certificateTemplate.html"));
  console.log("[BUILD] Copied certificateTemplate.html");
}

const bannersSrcDir = path.join("src", "assets", "banners", "categories");
const bannersDestDir = path.join("dist", "assets", "banners", "categories");
const uploadsDestDir = path.join("uploads", "banners", "categories");
if (fs.existsSync(bannersSrcDir)) {
  fs.mkdirSync(bannersDestDir, { recursive: true });
  fs.mkdirSync(uploadsDestDir, { recursive: true });
  const svgs = fs.readdirSync(bannersSrcDir);
  for (const svg of svgs) {
    fs.copyFileSync(path.join(bannersSrcDir, svg), path.join(bannersDestDir, svg));
    fs.copyFileSync(path.join(bannersSrcDir, svg), path.join(uploadsDestDir, svg));
  }
  console.log(`[BUILD] Seeded ${svgs.length} category banner SVGs to dist and uploads.`);
}
