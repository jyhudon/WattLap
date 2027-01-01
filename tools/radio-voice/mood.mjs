// How the director says a line: one of his four takes, and the language to read it in.
import { SHOUTS } from "@wattlap/course-model";

const place = /^(Côte|Col|Voie|Chemin|Avenue|Mur|Mont|Rue)\b[^,]{0,40}\.$/;
const french = /^(allez|encore|vas-y)|à bloc/i;
const shouts = new Set(SHOUTS.flatMap((s) => [s, ...(s.match(/[^.!?]+[.!?]+/g) ?? []).map((x) => x.trim())]));
const joy = /^(Yes(?!, like)|You win|You won|You got|You did it|You're across|You've got them|Arms in|First!|You're first|What a|Second!|Third!|Third place|Got them|Got the last|Beautiful|Bravo|That's it, you made|Perfect|I'm so proud|Incredible|That's your race|All alone|A podium|It's yours!|Nobody even close|Right on the line|We have them!|You've dropped them)/;
const mood = (t) => (shouts.has(t) ? "shout" : joy.test(t) ? "win" : t.includes("!") ? "attack" : "calm");

export const directed = (text, language) => ({ text, mood: mood(text), language: language ?? (french.test(text) || place.test(text) ? "French" : "English") });
