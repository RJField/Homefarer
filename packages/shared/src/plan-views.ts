/**
 * The week plan's views. Meals and events are separate on purpose: the
 * household doesn't want them stacked in one combined view (it was taken out
 * once and came back by mistake), so there are exactly these two, meals first.
 */
export const PLAN_VIEWS = [
  { key: "meals", label: "Meal plan" },
  { key: "events", label: "Events" },
] as const;

export type PlanView = (typeof PLAN_VIEWS)[number]["key"];

/** What the plan opens on. */
export const DEFAULT_PLAN_VIEW: PlanView = "meals";
