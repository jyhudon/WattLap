// Prints every line the radio can say, per race, for make-clips.py
import { getRawBlueprint, listRaces } from "@wattlap/core";
import { allRadioLines } from "@wattlap/course-model";

const out = {};
for (const { id } of listRaces()) out[id] = allRadioLines(getRawBlueprint(id));
console.log(JSON.stringify(out, null, 1));
