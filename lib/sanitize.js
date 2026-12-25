import sanitizeHtml from "sanitize-html";

// Allow the markup TipTap produces (StarterKit + Image + Link + Underline); strip everything else.
const OPTIONS = {
  allowedTags: [
    ...sanitizeHtml.defaults.allowedTags,
    "img", "u", "s", "mark", "h1", "h2",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    img: ["src", "alt", "title", "width", "height"],
    code: ["class"],
    pre: ["class"],
    "*": ["class"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https", "data"] },
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow" }, true),
  },
};

export function sanitizeNoteContent(html) {
  return typeof html === "string" ? sanitizeHtml(html, OPTIONS) : html;
}
