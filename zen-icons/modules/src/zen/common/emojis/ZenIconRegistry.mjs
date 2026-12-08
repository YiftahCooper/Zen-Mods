/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {canonicalCategoryName, categoryKey} from './ZenIconCategories.mjs';
import {SYNONYM_GROUPS} from './ZenIconSynonyms.mjs';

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

// Each word or phrase of a synonym group, mapped to its whole group.
const SYNONYMS = new Map();
for (const group of SYNONYM_GROUPS) {
  const members = group.map((word) => spelling(normalizeSearchText(word)));
  for (const member of members) {
    SYNONYMS.set(member, [...(SYNONYMS.get(member) ?? []), ...members]);
  }
}

// The other names for what an icon shows: every synonym of a word or phrase
// in its name, aliases or search words that it doesn't already have. A
// one-word synonym is matched as a word; a phrase ("magnifying glass") only
// as the whole query, so "glass" alone doesn't find the search icons.
function synonymsOf(phrases, words) {
  const own = new Set([...phrases, ...words]);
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
  const value = {
    name,
    joined,
    aliases,
    nameTokens: unique([
      ...tokenizeSearchText(name),
      ...tokenizeSearchText(joined),
    ]),
    aliasTokens: aliases.flatMap(tokenizeSearchText),
    categoryTagTokens: [...record.tags, ...record.categories]
      .flatMap(tokenizeSearchText)
      .map(spelling),
    searchTokens: record.searchTokens.map(spelling),
    id: normalizeSearchText(record.id),
    pack: normalizeSearchText(record.pack),
    path: normalizeSearchText(record.path),
  };
  // A category is no word for what one icon shows: "Home" would make every
  // icon in it a house.
  const categories = new Set(
    record.categories.map((category) => spelling(normalizeSearchText(category))),
  );
  const tags = record.tags
    .map((tag) => spelling(normalizeSearchText(tag)))
    .filter((tag) => !categories.has(tag));
  // Synonyms of the name and aliases rank like the name ("bin" finds Trash
  // before Binary); synonyms of other search words rank like those words.
  const named = synonymsOf(
    [name, joined, ...aliases],
    [...value.nameTokens, ...value.aliasTokens],
  );
  const tagged = synonymsOf(
    [name, joined, ...aliases, ...tags],
    [
      ...value.nameTokens,
      ...value.aliasTokens,
      ...tags.flatMap(tokenizeSearchText),
    ],
  );
  // Other names for the whole name or a whole alias: "bin" for Trash.
  value.wholeNameSynonyms = unique(
    [name, joined, ...aliases].flatMap((phrase) => SYNONYMS.get(phrase) ?? []),
  );
  value.nameSynonymTokens = named.words;
  value.nameSynonymPhrases = named.phrases;
  value.synonymTokens = tagged.words;
  value.synonymPhrases = tagged.phrases;
  searchIndex.set(record, value);
  return value;
}

function scoreRecord(record, normalizedQuery, queryTerms) {
  if (!queryTerms.length) {
    return { score: 0, matchedTerms: 0 };
  }

  const {
    name,
    joined,
    aliases,
    nameTokens,
    aliasTokens,
    categoryTagTokens,
    searchTokens,
    wholeNameSynonyms,
    nameSynonymTokens,
    nameSynonymPhrases,
    synonymTokens,
    synonymPhrases,
    id,
    pack,
    path,
  } = indexedRecord(record);
  const queryIsNameSynonym = nameSynonymPhrases.includes(normalizedQuery);
  const queryIsSynonym = synonymPhrases.includes(normalizedQuery);
  let score = 0;
  let matchedTerms = 0;

  // An icon named exactly what was typed beats one that only has it as a tag
  // (many emoji are tagged "star" or "heart").
  if (name === normalizedQuery || joined === normalizedQuery) {
    score += 12000;
  } else if (aliases.includes(normalizedQuery)) {
    score += 10000;
  } else if (wholeNameSynonyms.includes(normalizedQuery)) {
    // The query is another name for what the icon shows: "bin" for Trash
    // comes before Binary, which only starts with it.
    score += 8000;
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
    } else if (nameSynonymTokens.includes(term) || queryIsNameSynonym) {
      // Another name for what the icon shows (ZenIconSynonyms.mjs).
      termScore = 900;
    } else if (
      nameTokens.some((token) => token.startsWith(term)) ||
      aliasTokens.some((token) => token.startsWith(term))
    ) {
      termScore = 800;
    } else if (categoryTagTokens.includes(term)) {
      termScore = 600;
    } else if (synonymTokens.includes(term) || queryIsSynonym) {
      termScore = 550;
    } else if (
      searchTokens.some((token) => token.includes(term)) ||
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
  const normalizedQuery = spelling(normalizeSearchText(symbol));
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
