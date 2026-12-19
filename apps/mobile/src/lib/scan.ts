/** There's no document scanner on the web: the caller falls back to the camera through the file picker. */
export async function scanPages(_max: number): Promise<string[] | null> {
  return null;
}
