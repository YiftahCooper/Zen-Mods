/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {canonicalCategoryName, categoryKey} from './ZenIconCategories.mjs';
import {OTHER_MEANINGS, SYNONYM_GROUPS} from './ZenIconSynonyms.mjs';

export const ICON_PROVIDERS = Object.freeze([
  "emoji",
  "zen",
  "lucide",
  "custom",
]);

const PROVIDER_ORDER = new Map(
  ICON_PROVIDERS.map((provider, index) => [provider, index]),
);
// While searching, icons come before emoji that match equally well (owner,
// 8 Dec 2026): "love" lists Zen's Heart before the emoji tagged "love". An
// emoji that matches better still comes first. Browsing keeps ICON_PROVIDERS'
// order.
const SEARCH_PROVIDER_ORDER = new Map(
  ["zen", "lucide", "custom", "emoji"].map((provider, index) => [provider, index]),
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
  // Names the icon had before (0.4.3): found like its name.
  const formerNames = normalizeList(record.formerNames);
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
    ...(formerNames.length ? { formerNames } : {}),
    ...(record.lucideTwins?.length ? { lucideTwins: unique(record.lucideTwins) } : {}),
    ...(record.lucideEquivalentIds?.length
      ? { lucideEquivalentIds: unique(record.lucideEquivalentIds) }
      : {}),
  };
}

// British and American spellings find the same icons: "colour" finds an icon
// tagged "color", and "favorite" one aliased "favourite".
const SPELLINGS = new Map([
  ["colour", "color"],
  ["colours", "colors"],
  ["favourite", "favorite"],
  ["favourites", "favorites"],
  ["centre", "center"],
  ["grey", "gray"],
  ["organise", "organize"],
]);
const spelling = (text) =>
  text
    .split(" ")
    .map((word) => SPELLINGS.get(word) ?? word)
    .join(" ");

// A name written with a hyphen or apostrophe is also found as one word:
// "Wi-Fi" as "wifi", "4 O'Clock" as "4 oclock".
const joinedName = (text) =>
  normalizeSearchText(
    String(text ?? "")
      .toLocaleLowerCase("en-US")
      .replace(/(\p{L})[-'\u2019](?=\p{L})/gu, "$1"),
  );

// Each word or phrase of a synonym group, mapped to its whole group. A word
// marked "~" is one-way: it finds the group, but an icon called by it doesn't
// join the group ("group" finds Users, but Lucide's Group, a grouping symbol,
// isn't found by "people").
const SYNONYMS = new Map();
for (const group of SYNONYM_GROUPS) {
  const members = group.map((word) => ({
    word: spelling(normalizeSearchText(word.replace(/^~/, ""))),
    oneWay: word.startsWith("~"),
  }));
  const words = members.map((member) => member.word);
  for (const { word, oneWay } of members) {
    if (!oneWay) SYNONYMS.set(word, [...(SYNONYMS.get(word) ?? []), ...words]);
  }
}
// Phrases whose words mean something else ("hot dog", "paw print"): their
// words don't bring in synonyms.
const OTHER_MEANING_PATTERNS = OTHER_MEANINGS.map(
  (phrase) => new RegExp(`(^| )${spelling(normalizeSearchText(phrase))}( |$)`, "g"),
);
const withoutOtherMeanings = (text) =>
  OTHER_MEANING_PATTERNS.reduce((value, pattern) => value.replace(pattern, " "), text)
    .replace(/\s+/g, " ")
    .trim();

// The other names for what an icon is called: every synonym of its name, a
// former name or an alias (for an emoji, its name only: its aliases are its
// search words). Search words never bring in synonyms: a lamp tagged "home"
// isn't a house, and the punch emoji tagged "pound" isn't money. A one-word
// synonym is matched as a word; a phrase ("magnifying glass") only as the
// whole query, so "glass" alone doesn't find the search icons.
function synonymsOf(phrases) {
  const own = new Set([...phrases, ...phrases.flatMap(tokenizeSearchText)]);
  const found = new Set();
  for (const key of own) {
    for (const member of SYNONYMS.get(key) ?? []) {
      if (!own.has(member)) found.add(member);
    }
  }
  const all = [...found];
  return {
    words: all.filter((member) => !member.includes(" ")),
    phrases: all.filter((member) => member.includes(" ")),
  };
}

// Catalogues replace records rather than mutate them; weak keys retain no old pack.
const searchIndex = new WeakMap();
function indexedRecord(record) {
  if (searchIndex.has(record)) return searchIndex.get(record);
  const name = spelling(normalizeSearchText(record.name));
  const joined = spelling(joinedName(record.name));
  const aliases = record.aliases.map((alias) =>
    spelling(normalizeSearchText(alias)),
  );
  const formerNames = (record.formerNames ?? []).map((former) =>
    spelling(normalizeSearchText(former)),
  );
  const value = {
    name,
    joined,
    aliases,
    formerNames,
    nameTokens: unique([
      ...tokenizeSearchText(name),
      ...tokenizeSearchText(joined),
    ]),
    aliasTokens: aliases.flatMap(tokenizeSearchText),
    categoryTagTokens: [...record.tags, ...record.categories]
      .flatMap(tokenizeSearchText)
      .map(spelling),
    searchTokens: record.searchTokens.map(spelling),
    // An uncatalogued native icon's id holds its whole URL (0.4.4); only its
    // file name should be searchable, not words from the folders around it.
    id: normalizeSearchText(
      /^zen:native-/.test(record.id)
        ? `native ${String(record.id).split("/").pop().replace(/\.[^.]*$/, "")}`
        : record.id,
    ),
    pack: normalizeSearchText(record.pack),
    path: normalizeSearchText(record.path),
  };
  const called = unique([
    name,
    joined,
    ...formerNames,
    ...(record.provider === "emoji" ? [] : aliases),
  ]);
  const named = synonymsOf(unique(called.map(withoutOtherMeanings)));
  // Other names for the whole name or a whole alias: "bin" for Trash.
  value.wholeNameSynonyms = unique(
    called.flatMap((phrase) => SYNONYMS.get(phrase) ?? []),
  );
  value.synonymTokens = named.words;
  value.synonymPhrases = named.phrases;
  searchIndex.set(record, value);
  return value;
}

// How a query word matched, best first. Results are ranked by the weakest
// word of the query, then by score, so a match reached only through another
// name (a synonym) never outranks one that has the word itself as a name or
// search word: "love" lists every icon tagged "love" before those tagged
// only "heart". A synonym still beats a bare prefix: "bin" lists the bins
// before Binary.
const DIRECT = 2;
const SYNONYM = 1;
const PARTIAL = 0;

function scoreRecord(record, normalizedQuery, queryTerms) {
  if (!queryTerms.length) {
    return { score: 0, matchedTerms: 0, level: DIRECT, exact: false };
  }

  const {
    name,
    joined,
    aliases,
    formerNames,
    nameTokens,
    aliasTokens,
    categoryTagTokens,
    searchTokens,
    wholeNameSynonyms,
    synonymTokens,
    synonymPhrases,
    id,
    pack,
    path,
  } = indexedRecord(record);
  const queryIsSynonym = synonymPhrases.includes(normalizedQuery);
  let score = 0;
  let matchedTerms = 0;
  let level = DIRECT;
  let exact = false;

  // An icon named exactly what was typed beats one that only has it as a tag
  // (many emoji are tagged "star" or "heart"). A former name counts as the
  // name: "celebration" still finds Party Popper first.
  if (
    name === normalizedQuery ||
    joined === normalizedQuery ||
    formerNames.includes(normalizedQuery)
  ) {
    score += 12000;
    exact = true;
  } else if (aliases.includes(normalizedQuery)) {
    score += 10000;
    exact = true;
  } else if (wholeNameSynonyms.includes(normalizedQuery)) {
    // The query is another name for what the icon shows: "bin" for Trash.
    score += 8000;
  } else if (
    name.includes(normalizedQuery) ||
    aliases.some((alias) => alias.includes(normalizedQuery))
  ) {
    score += 4000;
  }

  for (const term of queryTerms) {
    let termScore = 0;
    let termLevel = DIRECT;
    if (nameTokens.includes(term) || aliasTokens.includes(term)) {
      termScore = 1000;
    } else if (categoryTagTokens.includes(term)) {
      termScore = 600;
    } else if (synonymTokens.includes(term) || queryIsSynonym) {
      // Another name for what the icon is called (ZenIconSynonyms.mjs).
      termScore = 900;
      termLevel = SYNONYM;
    } else if (
      nameTokens.some((token) => token.startsWith(term)) ||
      aliasTokens.some((token) => token.startsWith(term))
    ) {
      termScore = 800;
      termLevel = PARTIAL;
    } else if (
      searchTokens.some((token) => token.includes(term)) ||
      id.includes(term) ||
      pack.includes(term) ||
      path.includes(term)
    ) {
      termScore = 250;
      termLevel = PARTIAL;
    }
    if (termScore) {
      matchedTerms++;
      score += termScore;
      level = Math.min(level, termLevel);
    }
  }

  return { score, matchedTerms, level, exact };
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

export function searchIconRecords(records, query, options = {}) {
  return rankIconRecords(records, query, options).map((result) => result.record);
}

// The search results, best first, each with how it matched (its tier):
// "exact" (the whole query is its name, a former name or an alias), "direct"
// (every word is a word of its name, aliases or search words), "synonym"
// (found only through another name) or "partial" (a word only starts or is
// part of one, or is missing). The results are already in tier order.
export const MATCH_TIERS = Object.freeze(["exact", "direct", "synonym", "partial"]);
function rankIconRecords(
  records,
  query,
  { providers = new Set(ICON_PROVIDERS) } = {},
) {
  const bySymbol = (found) => found.map((record) => ({ record, tier: "exact" }));
  const symbol = String(query ?? "").slice(0, MAX_QUERY_LENGTH).trim();
  if (symbol && isEmojiQuery(symbol)) {
    return bySymbol(searchBySymbol(records, symbol, providers));
  }
  const normalizedQuery = spelling(normalizeSearchText(symbol));
  const queryTerms = [...new Set(tokenizeSearchText(normalizedQuery))].slice(
    0,
    MAX_QUERY_TERMS,
  );
  if (!queryTerms.length && symbol) {
    return bySymbol(searchBySymbol(records, symbol, providers));
  }

  const providerOrder = queryTerms.length ? SEARCH_PROVIDER_ORDER : PROVIDER_ORDER;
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
        b.level - a.level ||
        b.score - a.score ||
        (providerOrder.get(a.record.provider) ?? 99) -
          (providerOrder.get(b.record.provider) ?? 99) ||
        // Your own pictures get their order from the folder scan, which can
        // change between runs; while searching, equal ones go by their stable
        // id (pack and path) instead.
        (queryTerms.length && a.record.provider === "custom" && b.record.provider === "custom"
          ? (a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0)
          : 0) ||
        a.record.order - b.record.order ||
        a.index - b.index ||
        a.record.id.localeCompare(b.record.id),
    )
    .map((result) => ({
      record: result.record,
      tier: result.exact
        ? "exact"
        : result.matchedTerms < queryTerms.length || result.level === PARTIAL
          ? "partial"
          : result.level === DIRECT ? "direct" : "synonym",
    }));
}

export function groupIconRecords(records, options = {}) {
  const query = options.query ?? "";
  const results = rankIconRecords(records, query, {
    providers: options.providers ?? new Set(ICON_PROVIDERS),
  });
  // One group per category, under the category's own name, and each icon
  // once (owner, 8 Dec 2026). Search results arrive best first (exact, then
  // other direct matches, other names, partial), so while searching a group
  // is created at its category's best match and the groups keep that order:
  // a category whose best match is weak comes after every category with a
  // better one. Inside a group the results keep that order too. Each group
  // records the tier of its best match. Without a search the groups are
  // listed alphabetically.
  const searching = String(query).trim() !== "";
  const groups = new Map();
  const names = [];
  const shown = new Set();

  for (const { record, tier } of results) {
    // The same icon (same set, pack and id) is never listed twice.
    if (shown.has(record.id)) continue;
    shown.add(record.id);
    const category = canonicalCategoryName(record.categories[0], names);
    if (!names.includes(category)) names.push(category);
    if (!groups.has(category)) {
      groups.set(category, { category, records: [], ...(searching ? { tier } : {}) });
    }
    groups.get(category).records.push(record);
  }

  const entries = [...groups.values()];
  if (searching) {
    return entries;
  }
  return entries.sort((left, right) =>
    String(left.category).localeCompare(String(right.category), "en", {
      sensitivity: "base",
      numeric: true,
    }),
  );
}
