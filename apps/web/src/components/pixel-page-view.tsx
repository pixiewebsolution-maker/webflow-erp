"use client";

import { useEffect } from "react";
import { trackPixel } from "@/lib/meta-pixel";

/** Reports one page view to our Meta Pixel. For public pages only, never inside the app. */
export function PixelPageView() {
  useEffect(() => trackPixel("PageView"), []);
  return null;
}
