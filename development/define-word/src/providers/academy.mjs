import {failure,requestJson,text} from './http.mjs';
const unpointed=value=>text(value).normalize('NFD').replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/gu,'');
const displayWord=value=>text(value).replace(/_פועל$/u,'');
// Pointed spellings can arrive with their marks in a different Unicode order; compare in NFC.
const wordKey=value=>displayWord(value).normalize('NFC');
function rows(data){
  if(!Array.isArray(data))throw failure('unavailable');
  return data.filter(row=>row&&/[א-ת]/u.test(displayWord(row.keyword))).slice(0,100).sort((a,b)=>(Number.isFinite(b.score)?b.score:0)-(Number.isFinite(a.score)?a.score:0)||(Number.isFinite(a.order)?a.order:100)-(Number.isFinite(b.order)?b.order:100));
}
function candidates(entries,except=''){
  // Compare in NFC but show the source's own spelling, once per word.
  const seen=new Set([text(except).normalize('NFC')]),words=[];
  for(const row of entries){const word=displayWord(row.keyword),key=word.normalize('NFC');if(word&&!seen.has(key)){seen.add(key);words.push(word);}}
  return words.slice(0,8).map(word=>({word,language:'he'}));
}
function sourceMatches(row,query){
  const wanted=unpointed(query);
  if([row.keyword,row.keywordWithoutNikud,row.ktiv_male,row.menukad].some(value=>unpointed(displayWord(value))===wanted))return true;
  // Only explicit source inflection mappings qualify; autocomplete prefixes do not.
  const title=text(row.title),separator=title.indexOf(' > ');
  if(separator<0)return false;
  const form=title.slice(0,separator);
  return unpointed(form.replace(/\s*\([^)]*\)\s*$/u,''))===wanted||[...form.matchAll(/\(([^)]+)\)/gu)].some(match=>unpointed(match[1])===wanted);
}
function definitionText(html,parseDocument){
  const document=parseDocument(html);document.querySelectorAll('script,style,iframe,object,template').forEach(node=>node.remove());return text(document.body.textContent);
}
// Only verbs are labelled: the Academy's other item type (AcItemShem) also covers
// adjectives and adverbs, so it does not say "noun".
const isVerb=row=>/Poal/u.test(row.ItemTypeName||'')||/_פועל$/u.test(text(row.keyword));
export function parseAcademyHebrew(data,query,parseDocument){
  const entries=rows(data),defined=entries.map(row=>({row,senses:(Array.isArray(row.hagdarot)?row.hagdarot:[]).filter(value=>typeof value==='string').flatMap(value=>value.split('|')).map(value=>definitionText(value,parseDocument)).filter(Boolean).slice(0,20).map(value=>({partOfSpeech:isVerb(row)?'פועל':'',text:value,examples:[]}))})).filter(entry=>entry.senses.length&&sourceMatches(entry.row,query));
  const selected=defined.find(entry=>wordKey(entry.row.keyword)===text(query).normalize('NFC'))||defined[0];
  if(!selected)return null;
  const headword=displayWord(selected.row.keyword),sourceUrl=`https://hebrew-academy.org.il/דף-מילה/${encodeURIComponent(selected.row.keyword)}/`;
  // Entries with the same pointed spelling (גִּנָּה the verb and גִּנָּה "a small garden",
  // or two rows for one word) are shown together: the match list cannot offer the
  // second, because it reads exactly like the first. Repeated senses appear once.
  const headKey=wordKey(selected.row.keyword),seen=new Set();
  const senses=defined.filter(entry=>wordKey(entry.row.keyword)===headKey).flatMap(entry=>entry.senses)
    .filter(sense=>{const key=sense.text.normalize('NFC');if(seen.has(key))return false;seen.add(key);return true;}).slice(0,20);
  return {headword,language:'he',senses,matches:candidates(entries,headword),sourceUrl,attribution:{label:'האקדמיה ללשון העברית · מילון ההווה',url:sourceUrl}};
}
// The public search endpoint accepts unpointed spelling, even for vocalized
// entries. Keep the original query for exact homograph selection in the parser.
async function search(options){return requestJson(`https://kalanit.hebrew-academy.org.il/api/Ac/?${new URLSearchParams({SearchString:unpointed(options.query)})}`,options);}
export const academyHebrew={id:'academy-he',label:'האקדמיה ללשון העברית',language:'he',keyRequired:false,supportsFallback:false,suggestionsLabel:'Matching dictionary entries',async suggest(options){const data=await search(options);return data===null?[]:candidates(rows(data));},async lookup(options){const data=await search(options);return data===null?null:parseAcademyHebrew(data,options.query,options.parseDocument);},
  // Lookup and suggestions use the same search URL. One request answers both,
  // so a slower parallel suggest cannot replace the list; one label (0.3.6).
  async lookupWithSuggestions(options){const data=await search(options);return data===null?{definition:null,suggestions:[]}:{definition:parseAcademyHebrew(data,options.query,options.parseDocument),suggestions:candidates(rows(data))};}};
