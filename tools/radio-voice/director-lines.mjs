// Prints the director's lines with the mood and language to record them in, for record-director.py.
// What a rider hears most comes first.
import { getRawBlueprint, listRaces } from "@wattlap/core";
import { allRadioLines, SHOUTS } from "@wattlap/course-model";

const races = listRaces().map(({ id }) => allRadioLines(getRawBlueprint(id)).filter((l) => l.voice === "director").map((l) => l.text));
const common = races[0].filter((t) => races.every((r) => r.includes(t)));
const french = /^(allez|encore|vas-y)|à bloc/i;
const shouts = new Set(SHOUTS.flatMap((s) => [s, ...(s.match(/[^.!?]+[.!?]+/g) ?? []).map((x) => x.trim())]));
const joy = /^(Yes|You win|You won|You got|You did it|You're across|You've got them|Arms in|First!|You're first|What a|Second!|Third!|Third place|Got them|Got the last|Beautiful|Bravo|That's it, you made|Perfect|I'm so proud|Incredible|That's your race|All alone|A podium)/;
const mood = (t) => (shouts.has(t) ? "shout" : joy.test(t) ? "win" : t.includes("!") ? "attack" : "calm");
const names = new Set(listRaces().filter(({ id }) => id === "paris-roubaix").flatMap(() => races.flat().filter((t) => / à |^(Troisvilles|Gruson|Orchies\.|Carrefour|Vélodrome|Mons-en|Camphin-en|Trouée|Les Plaines)/.test(t) && t.length < 50)));
const lines = [...new Set([...SHOUTS, ...common, ...races.flat()])];
console.log(JSON.stringify(lines.map((text) => ({ text, mood: mood(text), language: french.test(text) || names.has(text) ? "French" : "English" }))));
