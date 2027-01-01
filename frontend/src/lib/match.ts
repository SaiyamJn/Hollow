const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** Every word of the search appears somewhere in the text. */
export const matches = (text: string, search: string) => {
  const hay = text.toLowerCase();
  return words(search).every((w) => hay.includes(w));
};

/** For cmdk lists: looks at an item's keywords and ignores its id. */
export const matchWords = (_id: string, search: string, keywords: string[] = []) =>
  matches(keywords.join(" "), search) ? 1 : 0;
