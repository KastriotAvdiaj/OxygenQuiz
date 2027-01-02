import { useState } from "react";

/** Same content, same string: a number typed into a field comes back as text, and an empty one as "" or null. */
const contentKey = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    v === null || v === "" ? undefined : typeof v === "object" ? v : v === undefined ? v : String(v),
  );

/**
 * Whether `value` says something else than it did on the first render; changing it back counts as
 * unchanged. For the leave warning while editing what is already saved, where there is no draft to
 * ask. Compare content, never what an editor writes by itself when it opens.
 */
export const useHasChanged = (value: unknown): boolean => {
  const key = contentKey(value);
  const [initialKey] = useState(key);
  return key !== initialKey;
};
