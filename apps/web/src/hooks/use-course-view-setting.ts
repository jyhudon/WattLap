"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "wattlap_course_view_enabled";

/** The Course view switch. Off by default, remembered on the device. */
export function useCourseViewSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);

  useEffect(() => {
    try {
      setOn(localStorage.getItem(STORAGE_KEY) === "true");
    } catch {
      // Storage blocked: stay off
    }
  }, []);

  const change = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // The switch still works for this visit
    }
  };

  return [on, change];
}
