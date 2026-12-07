/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {canonicalCategoryName, categoryKey} from './ZenIconCategories.mjs';

export const ICON_PROVIDERS = Object.freeze([
  "emoji",
  "zen",
  "lucide",
  "custom",
]);

const PROVIDER_ORDER = new Map(
  ICON_PROVIDERS.map((provider, index) => [provider, index]),
);

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function normalizeSearchText(value) {
  return String(value ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function tokenizeSearchText(value) {
  const normalized = normalizeSearchText(value);
  return normalized ? normalized.split(" ") : [];
}

function normalizeList(values) {
  return unique((values ?? []).map(normalizeSearchText));
}

export function createIconRecord(record) {
  if (!ICON_PROVIDERS.includes(record.provider)) {
    throw new Error(`Unknown icon provider: ${record.provider}`);
  }
  if (!record.id || !record.name || !record.source || !record.kind) {
    throw new Error("Icon records require id, name, source, and kind");
  }

  const idPrefix = `${record.provider}:`;
  const aliases = normalizeList(record.aliases);
  const tags = normalizeList(record.tags);
  const categories = unique(
    (record.categories ?? []).map((category) => String(category).trim()),
  );
  const id = String(record.id).startsWith(idPrefix)
    ? String(record.id)
    : `${idPrefix}${record.id}`;
  const searchTokens = unique(
    [
      ...tokenizeSearchText(record.name),
      ...aliases.flatMap(tokenizeSearchText),
      ...tags.flatMap(tokenizeSearchText),
      ...categories.flatMap(tokenizeSearchText),
      ...tokenizeSearchText(record.pack),
      ...tokenizeSearchText(record.path),
    ].filter(Boolean),
  );

  return {
    id,
    provider: record.provider,
    name: String(record.name).trim(),
    aliases,
    tags,
    categories,
    source: String(record.source),
    kind: record.kind,
    order: Number.isFinite(record.order) ? record.order : 0,
    searchTokens,
    ...(record.pack ? { pack: String(record.pack) } : {}),
    ...(record.path ? { path: String(record.path) } : {}),
    ...(record.lucideEquivalentIds?.length
      ? { lucideEquivalentIds: unique(record.lucideEquivalentIds) }
      : {}),
    ...(record.lucideAllowedIds?.length
      ? { lucideAllowedIds: unique(record.lucideAllowedIds) }
      : {}),
    ...(record.allowConceptVariant ? { allowConceptVariant: true } : {}),
  };
}

// Catalogues replace records rather than mutate them; weak keys retain no old pack.
const searchIndex = new WeakMap();
function indexedRecord(record) {
  if (searchIndex.has(record)) return searchIndex.get(record);
  const name = normalizeSearchText(record.name);
  const aliases = record.aliases.map(normalizeSearchText);
  const value = {
    name,
    aliases,
    nameTokens: tokenizeSearchText(name),
    aliasTokens: aliases.flatMap(tokenizeSearchText),
    categoryTagTokens: [...record.tags, ...record.categories].flatMap(
      tokenizeSearchText,
    ),
    id: normalizeSearchText(record.id),
    pack: normalizeSearchText(record.pack),
    path: normalizeSearchText(record.path),
  };
  searchIndex.set(record, value);
  return value;
}

function scoreRecord(record, normalizedQuery, queryTerms) {
  if (!queryTerms.length) {
    return { score: 0, matchedTerms: 0 };
  }

  const {
    name,
    aliases,
    nameTokens,
    aliasTokens,
    categoryTagTokens,
    id,
    pack,
    path,
  } = indexedRecord(record);
  let score = 0;
  let matchedTerms = 0;

  // An icon named exactly what was typed beats one that only has it as a tag
  // (many emoji are tagged "star" or "heart").
  if (name === normalizedQuery) {
    score += 12000;
  } else if (aliases.includes(normalizedQuery)) {
    score += 10000;
  } else if (
    name.includes(normalizedQuery) ||
    aliases.some((alias) => alias.includes(normalizedQuery))
  ) {
    score += 4000;
  }

  for (const term of queryTerms) {
    let termScore = 0;
    if (nameTokens.includes(term) || aliasTokens.includes(term)) {
      termScore = 1000;
    } else if (
      nameTokens.some((token) => token.startsWith(term)) ||
      aliasTokens.some((token) => token.startsWith(term))
    ) {
      termScore = 800;
    } else if (categoryTagTokens.includes(term)) {
      termScore = 600;
    } else if (
      record.searchTokens.some((token) => token.includes(term)) ||
      id.includes(term) ||
      pack.includes(term) ||
      path.includes(term)
    ) {
      termScore = 250;
    }
    if (termScore) {
      matchedTerms++;
      score += termScore;
    }
  }

  return { score, matchedTerms };
}

// Variation selectors (text/emoji style) and skin tones do not change which
// emoji it is; the catalogue lists each emoji once, without a skin tone.
const bareEmoji = (value) =>
  String(value).replace(/[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, "");

// A pasted emoji is searched as a symbol, before text tokenization: a keycap
// such as 1\uFE0F\u20E3 would otherwise be read as the digit "1". The query
// must contain a real emoji part (pictograph, keycap mark or flag letter) and
// nothing but emoji parts and spaces, so plain digits stay a text search.
const EMOJI_PART = /[\p{Extended_Pictographic}\u20E3\p{Regional_Indicator}]/u;
const ONLY_EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Component}\p{Emoji_Modifier}\u20E3\uFE0E\uFE0F\u200D\s]+$/u;
const isEmojiQuery = (value) => EMOJI_PART.test(value) && ONLY_EMOJI.test(value);

// Long pastes: only this much of the query is searched, and each distinct
// word once, so the picker stays responsive.
const MAX_QUERY_LENGTH = 200;
const MAX_QUERY_TERMS = 16;

// A query with no letters or digits, such as a pasted emoji, finds the emoji
// that contain it, exact matches first, instead of showing every icon. Several
// emoji separated by spaces find any of them. A part with no emoji in it (a
// lone variation selector, joiner or punctuation) finds nothing.
function searchBySymbol(records, symbol, providers) {
  const wanted = [
    ...new Set(
      symbol
        .split(/\s+/)
        .map(bareEmoji)
        .filter((part) => EMOJI_PART.test(part)),
    ),
  ];
  if (!wanted.length) return [];
  return records
    .filter((record) => providers.has(record.provider) && record.kind === "emoji")
    .map((record, index) => {
      const source = bareEmoji(record.source);
      return {
        record,
        index,
        exact: wanted.includes(source),
        match: wanted.some((part) => source.includes(part)),
      };
    })
    .filter((result) => result.match)
    .sort((a, b) => b.exact - a.exact || a.record.order - b.record.order || a.index - b.index)
    .map((result) => result.record);
}

export function searchIconRecords(
  records,
  query,
  { providers = new Set(ICON_PROVIDERS) } = {},
) {
  const symbol = String(query ?? "").slice(0, MAX_QUERY_LENGTH).trim();
  if (symbol && isEmojiQuery(symbol)) {
    return searchBySymbol(records, symbol, providers);
  }
  const normalizedQuery = normalizeSearchText(symbol);
  const queryTerms = [...new Set(tokenizeSearchText(normalizedQuery))].slice(
    0,
    MAX_QUERY_TERMS,
  );
  if (!queryTerms.length && symbol) {
    return searchBySymbol(records, symbol, providers);
  }

  return records
    .filter((record) => providers.has(record.provider))
    .map((record, index) => ({
      record,
      index,
      ...scoreRecord(record, normalizedQuery, queryTerms),
    }))
    .filter((result) => !queryTerms.length || result.matchedTerms > 0)
    .sort(
      (a, b) =>
        b.matchedTerms - a.matchedTerms ||
        b.score - a.score ||
        (PROVIDER_ORDER.get(a.record.provider) ?? 99) -
          (PROVIDER_ORDER.get(b.record.provider) ?? 99) ||
        a.record.order - b.record.order ||
        a.index - b.index ||
        a.record.id.localeCompare(b.record.id),
    )
    .map((result) => result.record);
}

export function groupIconRecords(records, options = {}) {
  const query = options.query ?? "";
  const filteredRecords = searchIconRecords(records, query, {
    providers: options.providers ?? new Set(ICON_PROVIDERS),
  });
  // Search results arrive best first. A group is created at its best match,
  // so while searching the groups keep that order and the closest matches
  // (an icon named exactly what was typed) come first. Without a search the
  // groups are listed alphabetically.
  const searching = String(query).trim() !== "";
  const groups = new Map();

  for (const record of filteredRecords) {
    const category = canonicalCategoryName(record.categories[0], [...groups.keys()]);
    if (!groups.has(category)) {
      groups.set(category, []);
    }
    groups.get(category).push(record);
  }

  const entries = [...groups];
  if (searching) {
    return entries.map(([category, groupRecords]) => ({
      category,
      records: groupRecords,
    }));
  }
  return entries
    .sort(([left], [right]) =>
      String(left).localeCompare(String(right), "en", {
        sensitivity: "base",
        numeric: true,
      }),
    )
    .map(([category, groupRecords]) => ({
      category,
      records: groupRecords,
    }));
}
