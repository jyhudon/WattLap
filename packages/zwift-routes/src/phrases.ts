/**
 * What the director says on a Zwift route. Every sentence is recorded once and
 * works on every route, so nothing has to be recorded for a new workout.
 * A list is used up before one of its messages returns.
 */
import { RACE_LINES, RIVALS, SHOUTS, splitSentences } from "@wattlap/course-model";
import type { RouteCourse } from "./types.js";

export const PHRASES = {
  start: ["Here we go! Find your legs, and find a wheel.", "And we're rolling. Easy in the legs to begin with.", "We're off. Long road ahead, so start gently.", "Okay, that's the start. Relax, breathe, turn the legs."],

  // The road
  climbReady: ["Get ready for it.", "Move up a little before the bottom.", "Save your legs for it.", "Shift early, and stay smooth.", "Last chance to drink before it goes up.", "Take a good position now."],
  unnamedClimb: ["There's a climb coming up.", "The road goes up soon.", "Uphill in a moment."],
  climbStart: ["It starts here.", "Now it goes up.", "Here's the climb. Settle in.", "And up we go. Find the rhythm.", "This is the bottom. Don't rush it.", "Here we are, the bottom. Smooth and steady.", "Up it goes! Small gear, quick legs."],
  steep: ["It kicks up here! Stay on top of the gear.", "Steep now. Stay calm, keep turning.", "This is the hard part of the climb.", "Ooh, it bites here. Hold your power.", "It gets steeper. Don't fight it, just ride.", "Here's the steep bit. Breathe.", "That's a wall! Short, but it hurts.", "Out of the saddle if you need it. It's steep."],
  eases: ["It gets easier here. Keep the pressure on.", "The road eases off. Don't ease off with it.", "A little flatter now. Use it."],
  halfway: ["Halfway up. You look good.", "That's half of it done.", "Halfway. Same again, nothing more."],
  nearTop: ["Two hundred metres to the top!", "You can see the top! Keep going!", "Nearly there! Over the top with it!", "The top is right there! Don't let go!", "A few more seconds and it's done!", "I can see the top from here! Push on!", "Last bit of climbing! Stay strong!"],
  top: ["That's the top. Well done.", "Over the top! Now breathe.", "And that one is done.", "You're up. Shake out the legs.", "Good climb. Get your breath back.", "Top of the climb. Keep the legs turning.", "Done! Now roll, and breathe.", "That's the top behind us. Good work.", "We're over. Roll it out.", "No more up for now. Good job."],
  sprintSoon: ["Get ready to sprint.", "Get on a good wheel for this one.", "Wait for it. Wait.", "Hands in the drops.", "Big gear ready. Not too early."],
  unnamedSprint: ["There's a sprint coming up."],
  sprintGo: ["Sprint! Go, go!", "Now! Everything!", "Open it up! Go!", "This is your sprint! Kick!", "Everything you have! Now!", "Out of the saddle! Go, go!"],
  sprintDone: ["Nice sprint. Recover now.", "Good kick! Breathe.", "That woke them up. Easy now.", "Legs still work, I see. Recover."],
  descent: ["Downhill now. Get small, and recover.", "Here comes the descent. Drink something.", "Free speed here. Let it roll.", "Down we go. Rest the legs.", "Tuck in, and let the road do the work.", "This is a descent. Take all the rest you can.", "Gravity does the work now. Enjoy it.", "Going down. Loosen the legs.", "The road drops away here. Enjoy the speed.", "Easy metres now. Let the heart slow down.", "Good moment to drink. It's all downhill."],
  longDescent: ["It's a long way down. Use all of it.", "Plenty of time to recover here.", "Long descent. Eat something while it's easy."],
  bottom: ["That's the bottom. Back to work.", "End of the descent. Get the legs going again.", "Free ride is over. Pick it up gently.", "Descent's over. Find the power again.", "Right, back on the pedals.", "The fun is over. Pressure on again.", "Down at the bottom. Build it up slowly."],
  flat: ["Flat road for a while. Keep it steady.", "Nothing but flat now. Find your rhythm.", "It's flat here. Stay low, stay smooth.", "Long flat part. Hide in the wheels.", "Straight and flat. Just you and the rhythm."],
  rolling: ["Up and down for a while now. Keep the rhythm.", "The road rolls a bit here. Stay smooth over the bumps."],
  gravelSoon: ["Gravel coming up.", "Dirt road ahead.", "We leave the tarmac in a moment."],
  gravel: ["This is the gravel. Loose hands, steady power.", "On the dirt now. Keep the legs turning.", "Dust everywhere. Stay near the front.", "It rolls slowly here. Don't panic about the speed."],
  gravelMid: ["Still on the gravel. Keep pushing through it.", "Smooth on the dirt. That's how you save your legs."],
  gravelEnd: ["Back on the tarmac. Feel how it rolls!", "End of the gravel. Nicely done.", "Smooth road again. Get the speed back."],
  cobbles: ["Cobbles! Keep the speed up.", "On the cobbles now. Big gear, relaxed arms.", "It shakes a bit here. Stay loose."],
  wood: ["Over the wooden boards now.", "Wooden road here. Listen to that rumble."],
  brick: ["Bricks under the wheels now. Keep it rolling."],
  grass: ["On the grass! It's slow, so keep pushing."],
  snow: ["Snow on the road! Stay smooth."],
  roughEnd: ["Smooth road again."],
  lastClimb: ["This is the last climb of the day.", "Last climb. Leave nothing for later."],
  lap: ["New lap. Same road, tired legs.", "That's one more lap done."],
  lastLap: ["Last lap! Now it counts."],

  // The workout
  attackNow: ["Attack! Now!", "This is where we hit them! Go!", "Go now! Make it hurt!", "Here! Attack here!"],
  harder: ["Pick it up now.", "A bit more now.", "Time to work.", "Up we go with the power.", "Put some pressure on.", "Now we ride harder.", "Here we go again. More power.", "Lift it now.", "Time to put something in the pedals.", "Give me a little more."],
  recover: ["You can back off now.", "Take the pressure off.", "Easy now. That's recovery.", "Let the legs come back.", "Spin it out. You earned this.", "Now we rest a little.", "Soft pedals now. Get your breath."],
  easier: ["Ease off a little.", "Lighter now.", "A little less now.", "Bring it down a bit.", "Just a touch easier."],
  getReady: ["Big effort coming. Get ready.", "It gets hard in a moment.", "Take a deep breath. Here it comes.", "Get ready. This one counts.", "Here comes a hard one.", "Get your breath now. You'll need it."],
  midEffort: ["Hold it right there.", "That's it. Just like that.", "Keep it steady. Don't go crazy.", "Breathe. Hold the power.", "Stay with it. It's supposed to hurt.", "One pedal stroke at a time.", "You're strong today. Hold it.", "Don't look at the clock. Look at the road.", "Nice and smooth. Don't fight the bike.", "You know this feeling. Stay in it.", "It's only legs. Keep turning them.", "Everybody hurts now. You just hide it better.", "Keep the rhythm. Same gear, same legs.", "Strong. Really strong.", "Don't chase the number. Let it come to you.", "Relax the face. Push with the legs.", "Good. Don't add anything. Just hold.", "Settle into it. You can do this a long time.", "Little by little. We eat this climb.", "The others want to stop too. Don't be the first.", "Keep the chest open. Breathe into it.", "This part is for the brave. Stay there.", "Good rhythm. Lock it in.", "Halfway in your head, halfway in your legs. Keep going.", "Keep the hips still and push.", "The pain is the same for everyone. Hold on."],

  // How the rider rides
  steady: ["Right on target. Beautiful.", "Perfect power. Don't change anything.", "I like what I see. Keep it there.", "That's very smooth riding.", "Your numbers look great from the car.", "Exactly the right pace.", "That's how you do it. Nice and even.", "You make it look easy.", "Good discipline. Keep that up.", "Spot on. Just keep doing that.", "That's the pace. I have nothing to add.", "Like a metronome. Lovely.", "This is exactly the plan.", "Steady as a train. Keep rolling.", "You're riding like a professional today.", "That's clean riding. I'm a happy man.", "No waste, no panic. Perfect.", "Good legs, good head. Keep going.", "The number is right, the rhythm is right. Carry on.", "Smooth, smooth, smooth. I love it.", "If you ride like this all day, I can go to sleep.", "Very good. The others can't read you at all.", "Nobody can teach you this. Very nice.", "Keep that exact feeling.", "I could set my watch by you.", "Right in the middle of the target. Good.", "This is how races are won. Quietly.", "I have a good feeling today.", "All the numbers are where I want them."],
  fading: ["You're dropping under. Bring it back up.", "A little more! We're losing time here.", "Come on, don't let it drop.", "The power is fading. Lift it.", "I need more from you here. Come on!", "Don't go to sleep on me! Push!", "We're giving away seconds. Get back on it.", "Where did the legs go? Come back to me!", "Up, up, up! Don't let that number fall."],
  fadingEasy: ["You can push a little more here.", "Don't let the legs go cold. Bring it up a bit.", "A touch more power, please."],
  backOn: ["There you go! That's better.", "Yes, that's the power I want.", "Good, you're back on it.", "That's it! Hold it there."],
  tooHard: ["Easy! That's too much.", "Calm down, calm down. Save something.", "You're over the target. You'll pay for that later.", "Too hard. Come back to the number.", "I love the fire, but not yet. Ease down."],
  lowTank: ["Your tank is getting low. Ride smart.", "You've gone deep. Careful now.", "Not much left in the legs. Be careful with it."],
  fullTank: ["Your legs are fresh again. Good.", "You've recovered well. Ready for the next one."],
  lowered: ["I've lowered the target. Save your legs and finish the climb.", "New target, a bit lower. Just get to the top."],

  // In the quiet
  coach: [
    "Have a drink. Small sips.", "Eat something now, not when you're hungry.", "Relax your shoulders.", "Check your cadence. Keep it comfortable.", "Loose hands, quiet upper body.",
    "Breathe deep. All the way down.", "Sit up for a second and stretch the back.", "Smooth circles. No stamping.", "Towel, drink, back to work.", "Don't grip the bars so hard.",
    "Keep the knees quiet.", "Another sip. You're sweating more than you think.", "Chin up. Look where you're going.", "Stay relaxed. Tense riders get tired.", "Half a bottle before the next hard part.", "Don't forget to eat. I know you forget.", "Wipe your face. Long way still.", "Drop the heels a little. Feel the difference?", "Let the shoulders fall. Yes, like that.", "Find a gear that feels good, and stay there.", "Move around on the saddle a bit. Wake everything up.", "One deep breath in, and a long one out.", "Is the fan on? You will want it.", "Hands on the tops for a moment. Open the chest.", "Something sweet now, if you have it.", "Hips still, legs fast.", "Drink before you're thirsty. Old trick, still works.", "Light on the pedals. Let them come around."],
  groupTalk: [
    "Nobody is talking any more. That's a good sign.", "They're all watching you.", "The pace is honest. Good riders only here.", "Somebody in this group is bluffing.", "I can see some tired faces here.",
    "No gifts to anyone today.", "Stay in the first five wheels.", "They're drinking. That means they're hurting.", "Nobody wants to go to the front now.", "Who pulls next? Not you.", "Everybody waits for somebody else. Classic.", "Watch the shoulders. Shoulders don't lie.", "One rider is opening and closing the gap. He won't last.", "They're counting each other now.", "Nobody wants to show weakness. So they all look strong.", "Keep one eye on the wheel, and one on the road."],
  bunchTalk: [
    "Everybody is fresh. Let them play.", "No stress. Just roll along.", "The bunch is taking it easy. So do we.", "Look around you. Who looks good today?", "Nice speed. Nobody is working too hard.", "The team is around you. All good.", "They're telling jokes in the bunch. Not for long.", "Save every watt you can now.", "No need to be first here. Just be near."],
  chaseTalk: [
    "The bunch is riding well. Stay hidden.", "We share the work. Nobody pulls alone.", "They can't stay out there all day.", "Patience. We pick the moment.", "Every climb hurts them more than us.", "We do this with our heads, not just the legs.",
    "I have the break on the other radio. They sound tired.", "Two of them have stopped pulling.", "They're looking over their shoulder now.", "Two teams are working in front now. Good for us.", "A break is like a fire. You let it burn, then you put it out.", "They don't all want the same thing up there. That helps us.", "I have seen their faces on the screen. Not pretty.", "The longer they're out there, the more it costs them.", "We don't need to hurry. We need to be steady.", "Good, the chase is organised now."],
  behindTalk: ["I can see them from the car. So can you.", "They're not riding away. Keep going.", "One wheel at a time. We get back.", "Don't think about the gap. Think about the power.", "They will slow down. They always do.", "Keep the gap where you can see it."],
  awayTalk: ["Nobody in front of you. What a feeling!", "They have to work together now, and they won't.", "Just you and the road.", "Think about the finish line. It's yours.", "Don't look back. I do that for you.", "Let them argue behind. You just ride."],
  legsTalk: ["The legs are good today. I can see it.", "This is why we train.", "I've seen riders win from worse positions.", "We have a plan, and it's working.", "You ride, I talk. Good deal, no?", "Trust your legs.", "My coffee is cold, but the race is hot.", "I was a rider too. I know how this feels. Worse, I think.", "You do the easy part. I have to park this car.", "Good day for a bike race, no?", "The mechanic says your bike sounds fast.", "I told everyone in the car: watch this one.", "Today we don't ride for second.", "You earned this form. Use it."],

  // The race
  breakGoes: ["Let them go for now.", "We don't chase yet.", "That's fine. We bring them back later.", "No panic. They have a long way to go."],
  trendUp: ["They're riding well up there.", "We need to hold the power to get them back.", "Don't let it grow any more.", "We can't give them much more.", "They still believe in it."],
  trendDown: ["We're getting closer.", "That's your work. Keep it up.", "It's working. Don't stop now.", "They feel us coming.", "The rope is getting shorter.", "Good work. Turn the screw."],
  trendFlat: ["It's not moving much.", "Same gap. Someone has to push.", "They hold, we hold. Who gets tired first?", "Nobody is winning this one yet."],
  catchNear: ["We can see them! Bring them back!", "They're right there! Close it!", "Almost on them! One more push!"],
  caught: ["We have them! Everything back together!", "Caught! Now the real race starts.", "That's the break done. And you did the work."],
  notCaught: ["They're still out there. We keep chasing.", "Not yet. They won't give up easily. Hold the power.", "So close. Keep the pressure on and they come back."],
  held: ["You held the wheel! Good.", "Still there. That's a strong ride.", "They tried. You didn't move.", "Good answer. Now recover.", "You answered that one well.", "No cracks. I like it."],
  lostGroup: ["A gap! There's a gap! Close it!", "You've lost the wheel. Don't panic, ride back.", "They've got a few metres. Get back on!"],
  backIn: ["You're back with them! Great work.", "That's the gap closed. Take a breath.", "Back in the group. Now stay there."],
  clear: ["You've dropped them! Go, go, go!", "You're away! Nobody can follow!", "Look behind you. They're gone! Keep riding!"],
  reeled: ["They're back on your wheel. It's okay, we try again.", "They caught you. Stay calm, and think about the sprint."],
  winAlone: ["You win! All alone! What a ride!", "It's yours! Nobody even close! Bravo!"],
  winSprint: ["You win it! You win the sprint! Incredible!", "Yes! Right on the line! That's your race!"],
  secondPlace: ["Second place! So close. I'm proud of you.", "Second! What a fight that was."],
  thirdPlace: ["Third! You're on the podium. Well done.", "Third place. That was a hard race, and you stayed in it."],
  behindFinish: ["They were too strong today. But you never gave up.", "Not today. But you rode all the way to the line, and that counts."],
  breakWins: ["The break stayed away. Next time we catch them earlier.", "They held on, those guys. We'll be back."],
} satisfies Record<string, string[]>;

export type PhraseList = keyof typeof PHRASES;

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function words(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : "");
  return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${words(n % 100)}` : ""}`;
}
const sentence = (s: string) => s[0]!.toUpperCase() + s.slice(1) + ".";
const nearest = (list: number[], n: number) => list.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

const [LOWEST_W, HIGHEST_W, STEP_W] = [80, 700, 5];
const SECONDS = [20, 30, 45];
const MINUTES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50];
const METRES = [200, 300, 400, 500, 600, 800];
const HALF_KM = Array.from({ length: 30 }, (_, i) => (i + 2) / 2);
const TO_GO = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];
const GRADES = Array.from({ length: 13 }, (_, i) => i + 2);

export const wattsLine = (w: number) => sentence(`${words(Math.min(HIGHEST_W, Math.max(LOWEST_W, Math.round(w / STEP_W) * STEP_W)))} watts`);

export function lastsLine(s: number): string {
  if (s < 55) return sentence(`${words(nearest(SECONDS, s))} seconds`);
  const m = nearest(MINUTES, s / 60);
  return sentence(m === 1 ? "about a minute" : `about ${words(m)} minutes`);
}

const halfKm = (km: number) => {
  const whole = Math.floor(km);
  if (km === 1) return "one kilometre";
  return `${words(whole)}${km > whole ? " and a half" : ""} kilometres`;
};
/** "Two and a half kilometres." */
export const lengthLine = (km: number) =>
  sentence(km < 0.9 ? `${words(nearest(METRES, km * 1000))} metres` : halfKm(nearest(HALF_KM, km)));
export const gradeLine = (pct: number) => sentence(`${words(nearest(GRADES, pct))} percent on average`);
export const steepLine = (pct: number) => sentence(`${words(nearest(GRADES, pct))} percent here`);

export const KM_TO_GO = TO_GO;
export const toGoLine = (km: number) => sentence(km === 1 ? "last kilometre" : `${words(km)} kilometres to go`);

/** "Volcano KOM Rev." is said as "Volcano", and "Zwift KOM" as "the Zwift climb" */
export function sayName(name: string): string {
  const short = name.replace(/\s*\bRev\b\.?/gi, "").replace(/\s*\bKOM\b/g, "").replace(/\bSt\./g, "Saint").replace(/\bTT\b/g, "time trial").replace(/[.!?]/g, "").trim();
  return /^(Zwift|Epic)$/.test(short) ? `the ${short} climb` : short;
}

const named = {
  climbSoon: [(n: string) => `${n} is coming up.`, (n: string) => `Next climb, ${n}.`],
  sprintSoon: [(n: string) => `${n} is next.`],
};
export type NamedList = keyof typeof named;
export const namedWays = (list: NamedList, name: string): string[] => named[list].map((say) => say(sayName(name))).map((text) => text[0]!.toUpperCase() + text.slice(1));

const RIVAL_WAYS = {
  attack: [(r: string) => `${r} attacks!`, (r: string) => `${r} goes! ${r} goes!`],
  dropped: [(r: string) => `${r} is dropped.`, (r: string) => `${r} is gone. Out the back.`],
  strong: [(r: string) => `${r} looks strong today.`, (r: string) => `${r} isn't even breathing hard.`],
  tired: [(r: string) => `${r} is suffering.`, (r: string) => `${r} is in trouble.`],
  hiding: [(r: string) => `${r} is hiding at the back.`, (r: string) => `${r} hasn't done one pull all day.`],
  pace: [(r: string) => `${r} is lifting the pace.`, (r: string) => `${r} is on the front, and it hurts.`],
  sprinter: [(r: string) => `${r} is fast in a sprint.`, (r: string) => `${r} will wait for the sprint.`],
};
export type RivalList = keyof typeof RIVAL_WAYS;
export const rivalWays = (list: RivalList, rival: string): string[] => RIVAL_WAYS[list].map((say) => say(rival));

const SIZES: Record<number, string> = { 3: "Three", 4: "Four", 5: "Five", 6: "Six", 8: "Eight", 10: "Ten", 12: "Twelve", 15: "Fifteen" };
export const breakWays = (n: number) => [`${SIZES[n]} riders have gone clear.`, `${SIZES[n]} riders up the road.`];
export const groupWays = (n: number) => [`${SIZES[n]} of you left in front.`, `Only ${SIZES[n]} in this group now.`];
const GAP_WORDS = [
  "five seconds", "ten seconds", "fifteen seconds", "twenty seconds", "thirty seconds", "forty seconds", "fifty seconds", "one minute",
  "one fifteen", "one thirty", "two minutes", "two thirty", "three minutes", "three thirty", "four minutes",
];
export const gapWays = {
  up: (g: string) => [`The gap is ${g} and growing.`, `They have ${g} now, and it's going up.`],
  down: (g: string) => [`The gap is down to ${g}.`, /minute|one|two|three|four/.test(g) ? `It was more. Now it's ${g}.` : `They have only ${g} left.`],
  hold: (g: string) => [`The gap is ${g}.`, `I have ${g} on the clock.`],
  lead: (g: string) => [`You have ${g}.`, `They are ${g} behind you.`],
};

/** The sentences only this course needs: its own lines and the names of its climbs and sprints */
export function courseLines({ features = [], story, radio }: Pick<RouteCourse, "features" | "story" | "radio">): string[] {
  const own = [story?.premise ?? "", ...(story?.lines ?? []).map((l) => l.text)].flatMap((text) => [text, ...(radio?.other_ways?.[text] ?? [])]);
  const names = features.flatMap((f) => namedWays(f.type === "climb" ? "climbSoon" : "sprintSoon", f.name));
  return [...new Set([...own, ...names].flatMap(splitSentences))];
}

/** Every sentence the radio can say on any route, names left out */
export function allRouteLines(): string[] {
  const range = (from: number, to: number, step: number) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
  return [
    ...new Set(
      [
        ...SHOUTS,
        ...[
          ...Object.values(PHRASES).flat(),
          ...RACE_LINES.breakColour,
          ...RACE_LINES.groupColour,
          ...range(LOWEST_W, HIGHEST_W, STEP_W).map(wattsLine),
          ...SECONDS.map(lastsLine),
          ...MINUTES.map((m) => lastsLine(m * 60)),
          ...METRES.map((m) => lengthLine(m / 1000)),
          ...HALF_KM.map(lengthLine),
          ...TO_GO.map(toGoLine),
          ...GRADES.flatMap((g) => [gradeLine(g), steepLine(g)]),
          ...RIVALS.flatMap((r) => (Object.keys(RIVAL_WAYS) as RivalList[]).flatMap((k) => rivalWays(k, r))),
          ...[3, 4, 5, 6].flatMap(breakWays),
          ...[15, 12, 10, 8, 6, 5, 4, 3].flatMap(groupWays),
          ...GAP_WORDS.flatMap((g) => [...gapWays.up(g), ...gapWays.down(g), ...gapWays.hold(g), ...gapWays.lead(g)]),
        ].flatMap(splitSentences),
      ],
    ),
  ];
}
