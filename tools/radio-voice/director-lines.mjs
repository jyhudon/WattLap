// Prints the director's lines with the mood and language to record them in, for record-director.py.
// What a rider hears most comes first.
import { getRawBlueprint, listRaces } from "@wattlap/core";
import { allRadioLines, SHOUTS } from "@wattlap/course-model";
import { allRouteLines } from "@wattlap/zwift-routes";
import { directed } from "./mood.mjs";

const races = listRaces().map(({ id }) => allRadioLines(getRawBlueprint(id)).filter((l) => l.voice === "director").map((l) => l.text));
const common = races[0].filter((t) => races.every((r) => r.includes(t)));
const names = new Set(listRaces().filter(({ id }) => id === "paris-roubaix").flatMap(() => races.flat().filter((t) => / à |^(Troisvilles|Gruson|Orchies\.|Carrefour|Vélodrome|Mons-en|Camphin-en|Trouée|Les Plaines)/.test(t) && t.length < 50)));
const lines = [...new Set([...SHOUTS, ...common, ...races.flat(), ...allRouteLines()])];
console.log(JSON.stringify(lines.map((text) => directed(text, names.has(text) ? "French" : undefined))));
