import {freeDictionary} from './free-dictionary.mjs';
import {wiktionary} from './wiktionary.mjs';
import {merriamWebster} from './merriam-webster.mjs';
import {lexicalaHebrew} from './lexicala.mjs';
import {academyHebrew} from './academy.mjs';
import {milogHebrew} from './milog.mjs';
// Same order as Configure's lists: defaults first, keyed dictionaries last.
export const providers=new Map([wiktionary('en'),freeDictionary,merriamWebster('collegiate'),merriamWebster('learners'),academyHebrew,milogHebrew,wiktionary('he'),lexicalaHebrew].map(p=>[p.id,p]));
