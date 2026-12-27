import { SEARCH_ENGINE_CONFIG } from './engines';
import type { SearchEngine } from '../lib/types';

export const AI_OVERVIEW_HEADING =
  /^(?:ai\s*overview|ai\s*概览|ai\s*摘要|ai\s*摘要由\s*ai\s*生成|ai\s*生成的摘要|ai-generated\s+overview|overview\s+generated\s+by\s+ai|ai\s*回答|ai\s*概览（实验性）|ki\s*[-–]\s*übersicht|vue\s+d['’]ensemble\s+par\s+ia|ai\s*による概要|ai\s*개요|vista\s+general\s+de\s+ia|vis(?:ão|ao)\s+geral\s+da\s+ia|panoramica\s+dell['’]ia|обзор\s+ии|نظرة\s+(?:عامة\s+عن|عامة\s+على)\s+الذكاء\s+الاصطناعي|एआई\s+अवलोकन)$/i;

export function isAiOverviewHeading(text: string): boolean {
  return AI_OVERVIEW_HEADING.test(text.replace(/\s+/g, ' ').trim());
}

/** Resolve redirect links used by Google and DuckDuckGo to their real target. */
export function resolveResultTarget(href: string, baseUrl: string): URL | null {
  let url: URL;
  try {
    url = new URL(href, baseUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');

  if (/(^|\.)google\.[a-z.]+$/.test(host) && (url.pathname === '/url' || url.pathname === '/url/')) {
    const target = url.searchParams.get('q') || url.searchParams.get('url');
    if (target) {
      try {
        url = new URL(target);
      } catch {
        return null;
      }
    }
  }

  if (host === 'duckduckgo.com' && url.pathname.startsWith('/l/')) {
    const target = url.searchParams.get('uddg');
    if (target) {
      try {
        url = new URL(target);
      } catch {
        return null;
      }
    }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url;
}

function isSaneResultContainer(element: Element): boolean {
  if (!element.isConnected) return false;
  if (element === document.body || element === document.documentElement) return false;
  const textLength = (element.textContent || '').trim().length;
  if (textLength < 10 || textLength > 7000) return false;
  const headingCount = element.querySelectorAll('h2, h3').length;
  if (headingCount > 4) return false;
  if (element.querySelector('#search, #rso, #b_results, input[name="q"]')) return false;
  if (element.querySelectorAll('div.MjjYud').length > 2) return false;
  return true;
}

/**
 * Find the block that represents one search result. We prefer known containers
 * per engine, walking up to the outermost sane one, then fall back to a generic
 * "single-heading block" heuristic.
 */
export function findResultContainer(anchor: Element, engine: SearchEngine): Element | null {
  const config = SEARCH_ENGINE_CONFIG[engine];
  const selectors = config.resultContainerSelector
    .split(',')
    .map((selector) => selector.trim())
    .filter(Boolean);

  for (const selector of selectors) {
    const matches: Element[] = [];
    let node: Element | null = anchor;
    for (let i = 0; i < 14 && node; i++) {
      if (node.matches(selector)) matches.push(node);
      node = node.parentElement;
    }
    for (let i = matches.length - 1; i >= 0; i--) {
      const candidate = matches[i];
      if (candidate && isSaneResultContainer(candidate)) return candidate;
    }
  }

  let node: Element | null = anchor;
  let candidate: Element | null = null;
  for (let i = 0; i < 10 && node; i++) {
    node = node.parentElement;
    if (!node) break;
    const headings = node.querySelectorAll('h2, h3').length;
    const textLength = (node.textContent || '').length;
    if (headings === 1 && textLength >= 20 && textLength < 5000) candidate = node;
    if (headings > 2) break;
  }
  return candidate && isSaneResultContainer(candidate) ? candidate : null;
}

function isSaneAiContainer(element: Element): boolean {
  if (!element.isConnected) return false;
  if (element === document.body || element === document.documentElement) return false;
  const textLength = (element.textContent || '').trim().length;
  if (textLength < 8) return false;
  if (element.querySelector('#rso, #search, input[name="q"]')) return false;
  return true;
}

/**
 * Starting from an "AI Overview" heading, climb to the smallest results-level
 * block that contains the whole answer. We stop at direct children of #rso,
 * #search, #center_col or #botstuff instead of hiding those roots themselves.
 */
export function findAiOverviewContainer(heading: Element): Element | null {
  let node: Element | null = heading;
  let fallback: Element | null = heading.parentElement;

  for (let i = 0; i < 14 && node?.parentElement; i++) {
    const parent: Element = node.parentElement;
    if (parent.id === 'rso') return isSaneAiContainer(node) ? node : null;
    if (parent.id === 'search' || parent.id === 'center_col' || parent.id === 'botstuff') {
      if (node.querySelector('#rso, input[name="q"]')) return null;
      return isSaneAiContainer(node) ? node : null;
    }
    if (node.matches('div.MjjYud, div.g, div[data-hveid]')) fallback = node;
    if (parent === document.body || parent === document.documentElement) break;
    node = parent;
  }

  return fallback && isSaneAiContainer(fallback) ? fallback : null;
}
