/** Files above this size are refused before they are read. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024

/** Files above this size are accepted, with a warning that importing will take a while. */
export const LARGE_FILE_BYTES = 25 * 1024 * 1024

export function describeSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
