/** The most pages one photo import reads: enough for a long recipe printed from a cluttered web page. */
export const MAX_PHOTO_PAGES = 10;

/** The longest side the app shrinks each page photo to before sending it. Plenty for print to stay readable. */
export const PHOTO_LONG_SIDE = 2000;

/** The largest one page photo can be once shrunk. The app's JPEGs are far smaller. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

/** The largest a whole photo import can be. */
export const MAX_PHOTOS_BYTES = 20 * 1024 * 1024;

/** What a photo import tells the check screen on top of the recipe itself. */
export type PhotoImportInfo = {
  /** How many pages were sent. */
  pages: number;
  /** Pages (counted from 1) that held nothing of the recipe, such as ads or comments. */
  skippedPages: number[];
  /** Ingredients (0-based, in the draft's order) the AI couldn't read clearly. */
  unclearIngredients: number[];
  /** Cooking steps (0-based, in the draft's order) the AI couldn't read clearly. */
  unclearSteps: number[];
  /** The recipe looked handwritten, which isn't fully supported yet. */
  handwritten: boolean;
};
