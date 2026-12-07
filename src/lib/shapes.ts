/** A highlight drawn on a video frame. Coordinates are 0..1 of the frame (not the player box). */
export type Shape = { t: "arrow" | "box"; x1: number; y1: number; x2: number; y2: number };
