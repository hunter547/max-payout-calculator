/**
 * Pages a person saved out of their own browser, for the firms that turn
 * everything automated away.
 *
 * Tradeify and Apex let the first page through and answer every one after it
 * with a 403, in a browser this check drives as much as over plain HTTP, and
 * Apex's is a block with nothing on it to clear. The check does not disguise
 * itself to get past that, so those pages are read by a person instead: open
 * each in an ordinary browser, save it (Ctrl+S) into one folder, and hand the
 * folder to `--saved`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export interface SavedPage {
  file: string
  html: string
  savedAt: Date
}

/**
 * A confirmed firm's date moves to today, which says its pages were read
 * today; a copy from last month would move it just the same.
 */
export const SAVED_WITHIN_HOURS = 24

const CHALLENGE = /just a moment|attention required/i

/** One spelling per page: no query, no fragment, no trailing slash. */
export function pageKey(url: string): string | undefined {
  try {
    const { origin, pathname } = new URL(url)
    return origin + pathname.replace(/\/+$/, '')
  } catch {
    return undefined
  }
}

/**
 * The address a saved page came from. Chrome and Edge write it in a comment
 * at the top, "saved from url=(0071)https://…"; Firefox writes nothing, and
 * the page's own canonical link stands in.
 */
export function savedFrom(html: string): string | undefined {
  const marked = html.match(/<!--\s*saved from url=\(\d+\)(\S+)\s*-->/)?.[1]
  if (marked) return pageKey(marked)
  for (const [link] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel=["']?canonical\b/i.test(link)) continue
    const href = link.match(/\bhref=["']?([^"'\s>]+)/i)?.[1]
    if (href) return pageKey(href.replace(/&amp;/g, '&'))
  }
  return undefined
}

/** Every saved page in a folder by where it came from, the newest of each. */
export function savedPages(dir: string): Map<string, SavedPage> {
  const pages = new Map<string, SavedPage>()
  for (const name of readdirSync(dir)) {
    if (!/\.html?$/i.test(name)) continue
    const file = join(dir, name)
    const html = readFileSync(file, 'utf8')
    const key = savedFrom(html)
    if (!key) continue
    const savedAt = statSync(file).mtime
    const other = pages.get(key)
    if (!other || other.savedAt < savedAt) pages.set(key, { file, html, savedAt })
  }
  return pages
}

/** The page's HTML, or why this copy cannot stand for the page today. */
export function savedHtml(page: SavedPage, now: Date): string {
  const hours = (now.getTime() - page.savedAt.getTime()) / 3_600_000
  if (hours > SAVED_WITHIN_HOURS) {
    throw new Error(
      `the saved copy is ${Math.floor(hours / 24)} day(s) old; save the page again`,
    )
  }
  if (CHALLENGE.test(page.html.match(/<title>([^<]*)/i)?.[1] ?? '')) {
    throw new Error('the saved copy is of a Cloudflare page, not the article')
  }
  return page.html
}
