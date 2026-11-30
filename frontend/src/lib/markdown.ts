/**
 * Markdown rendering utility — server-side only.
 *
 * Converts Markdown to sanitised HTML. The content is authored by trusted
 * admins/authors, but we still strip dangerous elements to defence-in-depth
 * against stored XSS.
 */
import { marked } from 'marked';

// Configure marked for clean, safe output.
marked.setOptions({
  gfm: true,
  breaks: false,
});

const DANGEROUS_TAGS = /<\/?(script|iframe|object|embed|form|input|textarea|button|style|link|meta|base|svg|math)\b[^>]*>/gi;
const EVENT_HANDLERS = /\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_ATTRS = /\s+(javascript|vbscript|data)\s*:\s*[^"';]*(?=["';\s]|$)/gi;
const JAVASCRIPT_HREF = /href\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*')/gi;

/**
 * Convert Markdown to sanitised HTML.
 */
export function renderMarkdown(md: string): string {
  if (!md) return '';
  const html = marked.parse(md, { async: false }) as string;
  return sanitizeHtml(html);
}

/**
 * Minimal HTML sanitiser: strips script tags, event handlers, and
 * javascript: URLs. This is sufficient for admin-authored content that has
 * already been through marked. For fully untrusted input, use a dedicated
 * sanitiser library.
 */
export function sanitizeHtml(html: string): string {
  return html
    .replace(DANGEROUS_TAGS, '')
    .replace(EVENT_HANDLERS, '')
    .replace(DANGEROUS_ATTRS, '')
    .replace(JAVASCRIPT_HREF, 'href="#"');
}
