"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Trash2, Upload, Zap } from "lucide-react";
import {
  DIFFICULTY_LEVELS,
  INPUT_RANGES,
  TIER_OPTIONS,
  RIDER_TYPES,
  FITNESS_LEVELS,
} from "@/lib/constants";
import { getAvailableRaces, getLapPlan } from "@/lib/workout-generator";
import { parseCourseFile, type CourseFile } from "@wattlap/course-files";
import { deleteCourse, saveCourse } from "@/lib/saved-courses";
import { useSavedCourses } from "@/hooks/use-saved-courses";
import { MAX_LAPS, type ZwiftSetup } from "@/modules/zwift-route/use-zwift-setup";
import { ImportReview } from "@/modules/course-import/import-review";
import type { AthleteProfile } from "@/hooks/use-athlete-profile";
import type { InputTier, FTPInputs, EstimateInputs, DerivedSignature } from "@/lib/signature-derivation";

interface InputPanelProps {
  profile: AthleteProfile;
  onUpdateField: (field: keyof AthleteProfile, value: string | number) => void;
  validationErrors: Record<string, string>;
  isValid: boolean;
  isGenerating: boolean;
  onGenerate: () => void;
  difficulty: "L1" | "L2" | "L3";
  onDifficultyChange: (d: "L1" | "L2" | "L3") => void;
  durationMin: number;
  onDurationChange: (d: number) => void;
  /** Settings of the chosen Zwift route, null for a race */
  zwift: ZwiftSetup | null;
  raceId: string;
  onRaceChange: (id: string) => void;
  // Tier system
  tier: InputTier;
  onTierChange: (t: InputTier) => void;
  ftpInputs: FTPInputs;
  onUpdateFtpField: (field: keyof FTPInputs, value: number | string | undefined) => void;
  estimateInputs: EstimateInputs;
  onUpdateEstimateField: (field: keyof EstimateInputs, value: number | string) => void;
  derivedSignature?: DerivedSignature;
}

export function InputPanel({
  profile,
  onUpdateField,
  validationErrors,
  isValid,
  isGenerating,
  onGenerate,
  difficulty,
  onDifficultyChange,
  durationMin,
  onDurationChange,
  zwift,
  raceId,
  onRaceChange,
  tier,
  onTierChange,
  ftpInputs,
  onUpdateFtpField,
  estimateInputs,
  onUpdateEstimateField,
  derivedSignature,
}: InputPanelProps) {
  const savedCourses = useSavedCourses();
  const availableRaces = getAvailableRaces();
  const builtInRaces = availableRaces.filter((r) => !savedCourses.some((c) => c.id === r.id));
  const savedRaces = savedCourses.filter((c) => c.file.type === "race");
  const zwiftRoutes = savedCourses.filter((c) => c.file.type === "zwift_route");
  const selectedCourse = savedCourses.find((c) => c.id === raceId);
  const isZwiftRoute = selectedCourse?.file.type === "zwift_route";

  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [reviewing, setReviewing] = React.useState<CourseFile | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const selectedRace = availableRaces.find((r) => r.id === raceId);
  const lapPlan = selectedRace && getLapPlan(raceId, durationMin);
  const durationRange = selectedRace?.durationRange ?? [60, 360];

  const handleCourseUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const parsed = parseCourseFile(await file.text());
      if (parsed.ok) setReviewing(parsed.file);
      else setUploadError(parsed.errors.join("\n"));
    } catch {
      setUploadError("This file could not be read.");
    }
    // Reset so the same file can be chosen again
    input.value = "";
  };

  const handleSave = (file: CourseFile) => {
    onRaceChange(saveCourse(file));
    setReviewing(null);
  };

  const handleDelete = () => {
    if (!selectedCourse) return;
    onRaceChange("tour-of-flanders");
    deleteCourse(selectedCourse.id);
    setDeletingId(null);
  };

  return (
    <aside className="flex w-full flex-col gap-5 lg:w-80 lg:min-w-[320px]">
      {/* Athlete Signature Card */}
      <div className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up"
           style={{ animationDelay: "0ms" }}>
        <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-4">
          Athlete Signature
        </h2>

        {/* Name */}
        <div className="mb-3">
          <Label htmlFor="name" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
            Name
          </Label>
          <Input
            id="name"
            type="text"
            value={profile.name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onUpdateField("name", e.currentTarget.value)}
            placeholder="Athlete name"
            className="font-body h-9 bg-background border-border text-sm text-foreground focus:border-[#C5BCA1] focus:ring-[#C5BCA1]/25"
          />
        </div>

        {/* Tier Selector */}
        <div className="mb-4">
          <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
            Do you know your 3 parameters fitness signature?
          </Label>
          <div className="grid grid-cols-3 gap-1 rounded border border-border bg-background p-1">
            {TIER_OPTIONS.map((option) => (
              <button
                key={option.value}
                onClick={() => onTierChange(option.value)}
                className={`rounded px-2 py-1.5 font-heading text-xs font-bold uppercase tracking-wider transition-all duration-150 ${
                  tier === option.value
                    ? "bg-[#C5BCA1] text-[#352D27] shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tier-specific inputs */}
        {tier === "direct" && (
          <DirectInputs
            profile={profile}
            onUpdateField={onUpdateField}
            validationErrors={validationErrors}
          />
        )}

        {tier === "ftp" && (
          <FTPTierInputs
            ftpInputs={ftpInputs}
            onUpdateFtpField={onUpdateFtpField}
            validationErrors={validationErrors}
          />
        )}

        {tier === "estimate" && (
          <EstimateTierInputs
            estimateInputs={estimateInputs}
            onUpdateEstimateField={onUpdateEstimateField}
            validationErrors={validationErrors}
          />
        )}

        {/* Derived signature preview (Tier 2 & 3 only) */}
        {derivedSignature && tier !== "direct" && (
          <div className="mt-3 rounded border border-border/50 bg-background/50 px-3 py-2">
            <p className="font-body text-[10px] uppercase tracking-[0.15em] text-muted-foreground mb-1.5">
              Derived Signature
            </p>
            <div className="grid grid-cols-3 gap-2">
              <div className="text-center">
                <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                  {derivedSignature.PP}
                </span>
                <span className="font-body text-[10px] text-muted-foreground ml-0.5">W</span>
                <p className="font-body text-[10px] uppercase tracking-wider text-muted-foreground">PP</p>
              </div>
              <div className="text-center">
                <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                  {derivedSignature.HIE}
                </span>
                <span className="font-body text-[10px] text-muted-foreground ml-0.5">kJ</span>
                <p className="font-body text-[10px] uppercase tracking-wider text-muted-foreground">HIE</p>
              </div>
              <div className="text-center">
                <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                  {derivedSignature.CP}
                </span>
                <span className="font-body text-[10px] text-muted-foreground ml-0.5">W</span>
                <p className="font-body text-[10px] uppercase tracking-wider text-muted-foreground">CP</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Workout Configuration Card */}
      <div className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up"
           style={{ animationDelay: "50ms" }}>
        <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-4">
          Workout Configuration
        </h2>

        {/* Race Selection */}
        <div className="mb-4">
          <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
            Course
          </Label>
          <Select value={raceId} onValueChange={onRaceChange}>
            <SelectTrigger className="h-9 bg-background border-border font-body text-sm text-foreground w-full">
              <SelectValue placeholder="Select race" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectGroup>
                {builtInRaces.map((race) => (
                  <CourseItem key={race.id} id={race.id} name={race.name} detail={race.raceType} />
                ))}
              </SelectGroup>
              {savedRaces.length > 0 && (
                <SelectGroup>
                  <SelectLabel>My races</SelectLabel>
                  {savedRaces.map((c) => (
                    <CourseItem key={c.id} id={c.id} name={c.file.name} />
                  ))}
                </SelectGroup>
              )}
              {zwiftRoutes.length > 0 && (
                <SelectGroup>
                  <SelectLabel>My Zwift routes</SelectLabel>
                  {zwiftRoutes.map((c) => (
                    <CourseItem key={c.id} id={c.id} name={c.file.name} />
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 items-center justify-center gap-2 rounded border border-border bg-background px-3 font-body text-sm text-foreground hover:border-[#C5BCA1] transition-colors flex-1"
            >
              <Upload aria-hidden className="h-4 w-4" />
              Add a course
            </button>
            {selectedCourse && (
              <button
                type="button"
                onClick={() => setDeletingId(selectedCourse.id)}
                aria-label="Delete this course"
                className="flex h-9 items-center justify-center gap-2 rounded border border-border bg-background px-3 font-body text-sm text-foreground hover:border-[#C5BCA1] transition-colors"
              >
                <Trash2 aria-hidden className="h-4 w-4" />
                Delete
              </button>
            )}
          </div>
          <p className="mt-1.5 font-body text-xs text-muted-foreground">
            Add a race or Zwift route file made by the Route architect skill.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleCourseUpload}
            className="hidden"
          />
          {uploadError && (
            <p role="alert" className="font-body text-xs whitespace-pre-line text-destructive-text mt-1.5">
              {uploadError}
            </p>
          )}
          {selectedCourse && deletingId === selectedCourse.id && (
            <div className="mt-2 rounded border border-border bg-background p-2.5 font-body text-xs text-foreground">
              Delete {selectedCourse.file.name} from this computer?
              <div className="mt-2 flex gap-4">
                <button type="button" onClick={handleDelete} className="font-semibold text-destructive-text hover:underline">
                  Delete
                </button>
                <button type="button" onClick={() => setDeletingId(null)} className="text-muted-foreground hover:underline">
                  Keep
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Difficulty */}
        <div className="mb-4">
          <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
            Difficulty
          </Label>
          <div className="grid grid-cols-3 gap-1 rounded border border-border bg-background p-1">
            {DIFFICULTY_LEVELS.map((level) => (
              <button
                key={level.value}
                onClick={() => onDifficultyChange(level.value)}
                className={`rounded px-1.5 py-1.5 font-heading text-[10px] font-bold uppercase tracking-wide transition-all duration-150 ${
                  difficulty === level.value
                    ? `${level.value === "L2" ? "text-[#352D27]" : "text-white"} shadow-sm`
                    : "text-muted-foreground hover:text-foreground"
                }`}
                style={
                  difficulty === level.value
                    ? { backgroundColor: level.color }
                    : undefined
                }
              >
                {level.label}
              </button>
            ))}
          </div>
        </div>

        {/* Laps and weight decide how long a Zwift route takes */}
        {zwift && (
          <div className="mb-4 grid grid-cols-2 gap-3">
            {zwift.isLap && (
              <div>
                <Label htmlFor="laps" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
                  Laps
                </Label>
                <Select value={String(zwift.laps)} onValueChange={(v) => zwift.setLaps(Number(v))}>
                  <SelectTrigger id="laps" className="h-9 w-full bg-background border-border font-body text-sm text-foreground">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {Array.from({ length: MAX_LAPS }, (_, i) => (
                      <SelectItem key={i} value={String(i + 1)} className="font-body text-sm">
                        {i + 1}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor="zwift-weight" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
                Weight <span className="text-[10px]">(kg)</span>
              </Label>
              <Input
                id="zwift-weight"
                inputMode="decimal"
                value={zwift.weight}
                aria-invalid={!zwift.weightOk}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => zwift.setWeight(e.currentTarget.value)}
                className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
              />
            </div>
            {!zwift.weightOk && (
              <p className="col-span-2 font-body text-xs text-destructive-text">Enter a weight between 30 and 200 kg.</p>
            )}
          </div>
        )}

        {/* Duration: a Zwift route is ridden whole, so its length decides */}
        <div className={`mb-1 ${isZwiftRoute ? "opacity-50" : ""}`}>
          <div className="flex items-center justify-between mb-2">
            <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1]">
              Duration
            </Label>
            <span className={isZwiftRoute ? "font-body text-sm text-foreground" : "font-mono text-sm font-medium text-foreground tabular-nums"}>
              {isZwiftRoute ? "Set by the route" : `${durationMin} min`}
            </span>
          </div>
          <Slider
            value={[durationMin]}
            onValueChange={([val]) => onDurationChange(val!)}
            min={durationRange[0]}
            max={durationRange[1]}
            step={5}
            disabled={isZwiftRoute}
            className="w-full"
          />
          {!isZwiftRoute && (
            <div className="flex justify-between mt-1">
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {durationRange[0]}min
              </span>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {durationRange[1]}min
              </span>
            </div>
          )}
          {lapPlan && (
            <p className="mt-2 font-body text-xs text-muted-foreground">
              {lapPlan.laps === 1 ? "1 lap" : `${lapPlan.laps} laps`}
              {lapPlan.lapKm ? ` of ${lapPlan.lapKm.toFixed(1)} km` : ""}, with every climb and sector of the lap.
            </p>
          )}
        </div>
      </div>

      {/* Generate Button — Ghost style */}
      <div className="animate-fade-in-up" style={{ animationDelay: "100ms" }}>
        <button
          onClick={onGenerate}
          disabled={!isValid || isGenerating || (isZwiftRoute && !zwift?.weightOk)}
          className="ghost-btn w-full justify-center h-11"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Zap className="h-4 w-4" />
              Generate Workout
            </>
          )}
        </button>
      </div>

      {reviewing && (
        <ImportReview file={reviewing} onSave={handleSave} onCancel={() => setReviewing(null)} />
      )}
    </aside>
  );
}

function CourseItem({ id, name, detail }: { id: string; name: string; detail?: string }) {
  return (
    <SelectItem value={id} className="font-body text-sm">
      <div className="flex items-center gap-2">
        <span>{name}</span>
        {detail && <span className="text-[10px] opacity-80">{detail}</span>}
      </div>
    </SelectItem>
  );
}

// ─── Tier Sub-components ────────────────────────────────────────────────────

/** Direct PP/HIE/CP inputs (Tier 1) */
function DirectInputs({
  profile,
  onUpdateField,
  validationErrors,
}: {
  profile: AthleteProfile;
  onUpdateField: (field: keyof AthleteProfile, value: string | number) => void;
  validationErrors: Record<string, string>;
}) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <div>
        <Label htmlFor="pp" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          PP <span className="text-[10px]">(W)</span>
        </Label>
        <Input
          id="pp"
          type="number"
          value={profile.PP || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onUpdateField("PP", Number(e.currentTarget.value))}
          placeholder="1024"
          min={INPUT_RANGES.PP.min}
          max={INPUT_RANGES.PP.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.PP && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.PP}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="hie" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          HIE <span className="text-[10px]">(kJ)</span>
        </Label>
        <Input
          id="hie"
          type="number"
          value={profile.HIE || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onUpdateField("HIE", Number(e.currentTarget.value))}
          placeholder="25"
          min={INPUT_RANGES.HIE.min}
          max={INPUT_RANGES.HIE.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.HIE && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.HIE}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="cp" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          CP <span className="text-[10px]">(W)</span>
        </Label>
        <Input
          id="cp"
          type="number"
          value={profile.CP || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onUpdateField("CP", Number(e.currentTarget.value))}
          placeholder="305"
          min={INPUT_RANGES.CP.min}
          max={INPUT_RANGES.CP.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.CP && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.CP}
          </p>
        )}
      </div>
    </div>
  );
}

/** FTP-based inputs (Tier 2) */
function FTPTierInputs({
  ftpInputs,
  onUpdateFtpField,
  validationErrors,
}: {
  ftpInputs: FTPInputs;
  onUpdateFtpField: (field: keyof FTPInputs, value: number | string | undefined) => void;
  validationErrors: Record<string, string>;
}) {
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="ftp" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          FTP <span className="text-[10px]">(W)</span>
        </Label>
        <Input
          id="ftp"
          type="number"
          value={ftpInputs.ftp || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onUpdateFtpField("ftp", Number(e.currentTarget.value))
          }
          placeholder="250"
          min={INPUT_RANGES.FTP.min}
          max={INPUT_RANGES.FTP.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.ftp && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.ftp}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="sprint" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          Max Sprint Power <span className="text-[10px]">(W, optional)</span>
        </Label>
        <Input
          id="sprint"
          type="number"
          value={ftpInputs.sprintPower || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const val = e.currentTarget.value;
            onUpdateFtpField("sprintPower", val ? Number(val) : undefined);
          }}
          placeholder="1200"
          min={INPUT_RANGES.sprintPower.min}
          max={INPUT_RANGES.sprintPower.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.sprintPower && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.sprintPower}
          </p>
        )}
      </div>
      <div>
        <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          Rider Type
        </Label>
        <Select
          value={ftpInputs.riderType}
          onValueChange={(v) => onUpdateFtpField("riderType", v)}
        >
          <SelectTrigger className="h-9 bg-background border-border font-body text-sm text-foreground">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            {RIDER_TYPES.map((rt) => (
              <SelectItem key={rt.value} value={rt.value} className="font-body text-sm">
                {rt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/** Body weight estimate inputs (Tier 3) */
function EstimateTierInputs({
  estimateInputs,
  onUpdateEstimateField,
  validationErrors,
}: {
  estimateInputs: EstimateInputs;
  onUpdateEstimateField: (field: keyof EstimateInputs, value: number | string) => void;
  validationErrors: Record<string, string>;
}) {
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="weight" className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          Body Weight <span className="text-[10px]">(kg)</span>
        </Label>
        <Input
          id="weight"
          type="number"
          value={estimateInputs.bodyWeightKg || ""}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onUpdateEstimateField("bodyWeightKg", Number(e.currentTarget.value))
          }
          placeholder="75"
          min={INPUT_RANGES.bodyWeight.min}
          max={INPUT_RANGES.bodyWeight.max}
          className="font-mono h-9 bg-background border-border text-sm tabular-nums text-foreground"
        />
        {validationErrors.bodyWeight && (
          <p className="font-body text-[10px] text-destructive-text mt-1">
            {validationErrors.bodyWeight}
          </p>
        )}
      </div>
      <div>
        <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          Fitness Level
        </Label>
        <Select
          value={estimateInputs.fitnessLevel}
          onValueChange={(v) => onUpdateEstimateField("fitnessLevel", v)}
        >
          <SelectTrigger className="h-9 bg-background border-border font-body text-sm text-foreground">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            {FITNESS_LEVELS.map((fl) => (
              <SelectItem key={fl.value} value={fl.value} className="font-body text-sm">
                {fl.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1] mb-1.5 block">
          Rider Type
        </Label>
        <Select
          value={estimateInputs.riderType}
          onValueChange={(v) => onUpdateEstimateField("riderType", v)}
        >
          <SelectTrigger className="h-9 bg-background border-border font-body text-sm text-foreground">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            {RIDER_TYPES.map((rt) => (
              <SelectItem key={rt.value} value={rt.value} className="font-body text-sm">
                {rt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
