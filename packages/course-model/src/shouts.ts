/** What the director shouts in the last seconds of a hard effort. One recording each. */

/** For any hard effort */
const PUSH = [
  "Allez, allez, allez!",
  "Dig deep! Dig deep!",
  "Ten seconds! Hold it, hold it!",
  "Don't you let go now! Come on!",
  "Almost there! Keep pushing!",
  "Come on, come on, come on!",
  "Stay on it! Stay on it! Nearly done!",
  "Allez, courage! Courage!",
  "All the way to the top! Don't stop!",
  "It hurts them too! Push!",
  "Hang on! Just hang on! You've got this!",
  "Yes! Like that! Keep going!",
  "Encore, encore! Don't give up!",
  "Squeeze it out! Everything you have!",
  "One last push! Come on!",
  "Oh, this is beautiful! Keep it going!",
  "Head down! Drive it! Drive it!",
  "Finish it off! Finish it!",
];
/** For the very hard ones */
const FULL = [
  "Go, go, go!",
  "Allez, allez! À bloc! À bloc!",
  "Full gas! Full gas! Go!",
  "Everything! Give me everything!",
  "Go on! Go on! Empty it!",
  "Push, push, push, push!",
  "Vas-y! Vas-y! Allez!",
  "Now, now, now! All of it!",
  "Kill it! Come on, kill it!",
  "Rip it! Go! Go! Go!",
  "Yes! Yes! Yes! Don't stop!",
  "Allez, allez, allez, allez! Go!",
];
/** Above this share of threshold */
const VERY_HARD = 1.35;

export const SHOUTS = [...PUSH, ...FULL];

/** Picks a shout. None comes back in a ride before its list is used up. */
export class ShoutDeck {
  private decks = new Map<string[], string[]>();

  constructor(private readonly random: () => number = Math.random) {}

  next(intensity: number): string {
    const list = intensity >= VERY_HARD ? FULL : PUSH;
    let deck = this.decks.get(list);
    if (!deck?.length) {
      deck = list.map((x) => [this.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      this.decks.set(list, deck);
    }
    return deck.pop()!;
  }
}
