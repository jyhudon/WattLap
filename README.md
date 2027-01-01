# WattLap

**Race-specific cycling workout generator for smart trainers.**

WattLap generates structured workouts that replicate the physiological demands of real-world competitive events. Instead of generic interval blocks, it models an actual race course — sector by sector — and produces a second-by-second power profile that mirrors the climbs, cobbled sectors, attacks, and recovery windows of that event.

---

## How It Works

WattLap is built on a three-parameter fitness signature: Peak Power, High Intensity Energy, and Critical Power. These three values define how your body produces and sustains effort across all energy systems, from a 10-second sprint to an hour at threshold. Enter your numbers and WattLap calibrates every workout to your physiology.

A two-stage pipeline drives generation. The **Architect** takes a race blueprint and difficulty level and builds a structured course skeleton — which sectors get which event types, intensity ranges, and how long recovery must last. The **Optimizer** fills that skeleton with a concrete power timeline, adjusting events until the physiological targets for that race and difficulty are met.

---

## Race Library

Three classics ship out of the box:

- **Tour of Flanders** — short explosive climbs, long cobbled sectors, repeated accelerations
- **Strade Bianche** — sustained gravel climbs, technical terrain, late race attrition
- **Paris-Roubaix** — prolonged cobbled sectors, flat high-speed efforts, endurance over explosivity
- **Amstel Gold Race** — repeated short climbs with little recovery, building to the Keutenberg and Cauberg

Each race is available at three difficulty levels: **Endurance**, **Race Prep**, and **Full Gas**.

---

## Custom Races

New race simulations can be built using the **included Claude skill** (`references/blueprints/wattlap_race_blueprint___Claude_Skill_v1_1.md`). The skill guides you through defining sectors, terrain features, intensity targets, and difficulty levels in the blueprint JSON format that WattLap ingests directly.

---

## Export Formats

| Format | Target |
|--------|--------|
| `.zwo` | Zwift |
| `.mrc` | TrainerRoad |
| `.erg` | Any ERG-compatible app |
| `.fit` | Garmin / Wahoo |

---

## Tech Stack

- **Monorepo**: Turborepo with npm workspaces
- **Core engine**: TypeScript, pure ES modules (`packages/core`)
- **Web UI**: Next.js 16, React 19, Tailwind CSS, shadcn/ui (`apps/web`)
- **Tests**: Vitest — 111 tests across physics, architect, and optimizer

---

## Getting Started

```bash
npm install
npm run dev
```

`npm run dev` first builds the packages that the app needs, then starts it.

Open [http://localhost:3000](http://localhost:3000), enter your fitness signature, select a race and difficulty, and generate.
