import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build } from "esbuild";

const supplied = JSON.parse(readFileSync("src/content/course-page-metadata.json", "utf8"));
const state = globalThis.courseMetadataCheck = { queries: 0, course: null };
const mocks = {
  "@/lib/db": `export const db={course:{findUnique:async()=>{const s=globalThis.courseMetadataCheck;s.queries++;return s.course;}}};`,
  "@/lib/auth-helpers": `export const getCurrentUser=async()=>null;`,
  "./Client": `export default function CoursePage(){return null;}`,
};
const result = await build({
  stdin: { contents: `export {generateMetadata} from './src/app/courses/[course]/page';`, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, platform: "node", format: "cjs", packages: "external", write: false,
  plugins: [{ name: "metadata-boundaries", setup(b) {
    b.onResolve({ filter: /.*/ }, a => {
      if (a.path in mocks) return { path: a.path, namespace: "mock" };
      if (a.path.startsWith("@/components/")) return { path: a.path, namespace: "component" };
    });
    b.onLoad({ filter: /.*/, namespace: "mock" }, a => ({ contents: mocks[a.path], loader: "js" }));
    b.onLoad({ filter: /.*/, namespace: "component" }, a => ({ contents: `export const ${a.path.split('/').at(-1)}=()=>null;`, loader: "js" }));
  } }],
});
const mod = { exports: {} };
new Function("require", "module", "exports", result.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const metadata = course => mod.exports.generateMetadata({ params: Promise.resolve({ course }) });
assert.equal(Object.keys(supplied).length, 19);
for (const [slug, row] of Object.entries(supplied)) {
  const actual = await metadata(slug);
  assert.deepEqual(actual.title, { absolute: row.title }, `${slug}: exact title without inherited suffix`);
  assert.equal(actual.description, row.description);
  assert.equal(actual.alternates.canonical, row.url);
  assert.equal(actual.openGraph.title, row.title);
  assert.equal(actual.openGraph.description, row.description);
  assert.equal(actual.openGraph.url, row.url);
  assert.equal(actual.twitter.title, row.title);
  assert.equal(actual.twitter.description, row.description);
}
assert.equal(state.queries, 0, "Every spreadsheet URL resolves to an existing static course");
state.course = { title: "Additional course", description: "Another course description" };
assert.equal((await metadata("additional-course")).description, state.course.description);
state.course = null;
assert.equal((await metadata("missing-course")).title, "Course Not Found");
console.log("PASS: all 19 route metadata exports, exact titles, descriptions, canonicals, social previews, and database/missing-course fallbacks");
