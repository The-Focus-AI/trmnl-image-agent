// Look up only records in the local verified snapshot. The model receives bounded
// excerpts and source numbers, never a database handle or a query language.
export const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const clean = s => s
  .replace(/(?:https?:\/\/|www\.|\S*zoom\.us\/)\S+|\S+@\S+\.\S+/gi, ' ')
  .replace(/\b(?:meeting\s*(?:id|number)|pass\s*(?:code|word)|pwd|pin|access code)\s*[:=#-]?\s*(?:[\d -]{5,}|\S+)/gi, ' ')
  .replace(/\b(?:bearer\s+|sk-)[\w.-]+|(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}\b/gi, ' ')
  .replace(/\s+/g, ' ').trim();

// The case locator is the page introducing the application. A motion can
// continue onto the following page. Prefer the page containing the outcome.
export function decisionPage(doc, locator, excerpt) {
  if (doc.format !== 'pdf' || !doc.pages[locator]) return locator;
  const ending = normalize(excerpt.split(' … ').at(-1)).slice(-85).trim();
  if (ending.length < 35 || normalize(doc.pages[locator-1]).includes(ending)) return locator;
  return normalize(doc.pages[locator]).includes(ending) ? locator+1 : locator;
}
