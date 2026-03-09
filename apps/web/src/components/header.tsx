"use client";

import { Activity } from "lucide-react";

interface HeaderProps {
  athleteName: string;
}

export function Header({ athleteName }: HeaderProps) {
  return (
    <header className="flex h-14 items-center justify-between border-b border-border bg-card/80 px-6 backdrop-blur-sm">
      {/* Logo with hex icon */}
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-9 w-8 items-center justify-center bg-[#8B7355]"
          style={{
            clipPath: "polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)",
          }}
        >
          <Activity className="h-4 w-4 text-white" />
        </div>
        <h1 className="font-heading text-lg font-bold uppercase tracking-tight text-foreground">
          WattLap
        </h1>
        <span className="rounded bg-[#C5BCA1]/15 px-2 py-0.5 font-heading text-[10px] font-bold uppercase tracking-[0.15em] text-[#C5BCA1]">
          BETA
        </span>
      </div>

      {/* Athlete indicator */}
      <div className="flex items-center gap-2">
        {athleteName && (
          <span className="font-body text-sm text-[#C5BCA1]">
            {athleteName}
          </span>
        )}
        <div className="h-7 w-7 rounded-full bg-[#8B7355]/30 flex items-center justify-center">
          <span className="font-heading text-xs font-bold text-[#C5BCA1]">
            {athleteName ? athleteName.charAt(0).toUpperCase() : "?"}
          </span>
        </div>
      </div>
    </header>
  );
}
