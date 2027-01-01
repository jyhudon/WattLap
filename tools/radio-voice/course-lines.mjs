// node course-lines.mjs course.json
// Prints the lines that only this course file needs, for record-course.py. What WattLap has recorded already is left out.
import { readFileSync } from "node:fs";
import { allRadioLines } from "@wattlap/course-model";
import { parseCourseFile } from "@wattlap/course-files";
import { courseLines } from "@wattlap/zwift-routes";
import { directed } from "./mood.mjs";

const parsed = parseCourseFile(readFileSync(process.argv[2], "utf8"));
if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
const { type, course } = parsed.file;
const known = JSON.parse(readFileSync(new URL("../../apps/web/src/modules/course-view/radio-clips.json", import.meta.url)));
const all = type === "race" ? allRadioLines(course) : courseLines(course).map((text) => ({ voice: "director", text }));
const lines = all.filter(({ voice, text }) => !(text in known[voice]));
console.log(JSON.stringify(lines.map(({ voice, text }) => ({ voice, ...directed(text) }))));
