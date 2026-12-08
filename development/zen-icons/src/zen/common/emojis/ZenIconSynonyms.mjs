/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Words people use for the same thing. An icon's name is only its label:
// search should find it by any common name, so an icon whose name, former
// name or alias includes one word of a group is also found by the others
// (ZenIconRegistry.mjs). "bin" finds Trash, "couch" finds Sofa, "aeroplane"
// finds Airplane, in every set, your own pictures included. An emoji joins a
// group by its name only, and no icon joins one by a search word: the punch
// emoji is tagged "pound", but it isn't money. Matches through a group rank
// below every icon that has the word itself.
//
// Only words with one everyday meaning belong here. Words with two ("bolt":
// lightning or hardware; "tablet": pill or device; "mouse": animal or
// computer; "cell", "notebook", "letter", "shell", "pound", "tv") are added
// to the right icons instead: data/lucide-overrides.json and the Zen records.
// A word marked "~" is one-way: typing it finds the group, but an icon called
// by it doesn't join the group (Lucide's Group is a grouping symbol, not
// people; a git graph isn't statistics).
export const SYNONYM_GROUPS = Object.freeze([
  // Home and furniture
  ["sofa", "couch", "settee"],
  ["house", "home"],
  ["trash", "bin", "garbage", "rubbish", "waste", "wastebasket", "dustbin", "trash can", "garbage can"],
  ["bath", "bathtub", "tub"],
  ["toilet", "restroom", "wc", "loo", "lavatory", "bathroom"],
  ["stairs", "staircase", "steps"],
  ["flashlight", "torch"],
  ["lightbulb", "light bulb", "bulb", "idea"],
  ["armchair", "chair", "seat"],
  // Devices
  ["smartphone", "mobile phone", "cellphone", "cell phone", "mobile", "iphone", "android"],
  ["phone", "telephone"],
  ["~tv", "television", "telly"],
  ["headphones", "headset", "earphones"],
  ["microphone", "mic"],
  ["speaker", "loudspeaker"],
  ["monitor", "screen", "display"],
  ["computer", "pc", "desktop"],
  ["printer", "~print"],
  ["gamepad", "game controller", "controller", "joystick"],
  ["wifi", "wireless", "wlan", "hotspot"],
  ["usb", "usb stick", "flash drive", "thumb drive"],
  // Transport and travel
  ["airplane", "aeroplane", "plane", "aircraft", "flight", "jet"],
  ["car", "automobile"],
  ["bicycle", "bike"],
  ["motorcycle", "motorbike"],
  ["truck", "lorry"],
  ["taxi", "cab"],
  ["subway", "metro", "underground"],
  ["train", "railway", "rail"],
  ["ship", "boat", "vessel"],
  ["luggage", "suitcase", "baggage"],
  ["globe", "earth", "world"],
  ["location", "map pin", "~place", "geolocation"],
  // Food and drink
  ["coffee", "cafe", "espresso", "latte"],
  ["cookie", "biscuit"],
  ["candy", "sweets", "lolly"],
  ["burger", "hamburger", "cheeseburger"],
  ["cocktail", "martini"],
  ["beer", "ale", "pint", "lager"],
  ["cutlery", "utensils", "silverware", "flatware"],
  // People and animals
  ["user", "person", "profile", "account", "avatar"],
  ["users", "people", "~group", "team", "community"],
  ["baby", "infant", "newborn"],
  ["dog", "puppy", "hound"],
  ["cat", "kitten", "kitty"],
  ["rabbit", "bunny", "hare"],
  ["bug", "insect", "beetle"],
  ["horse", "pony"],
  ["cow", "cattle"],
  // Nature and weather
  ["sun", "sunny", "sunshine"],
  ["rain", "rainy", "raining"],
  ["snow", "snowy", "snowflake", "snowing"],
  ["~cloud", "cloudy", "overcast"],
  ["wind", "windy", "breeze"],
  ["storm", "thunderstorm", "thunder"],
  ["lightning", "thunderbolt", "lightning bolt"],
  ["fire", "flame", "blaze"],
  ["flower", "blossom", "bloom"],
  ["leaf", "foliage"],
  ["droplet", "raindrop", "water drop"],
  // Work, files and tools
  ["file", "document", "doc"],
  ["folder", "directory"],
  ["copy", "duplicate", "clone"],
  ["scissors", "~cut"],
  ["link", "~chain", "hyperlink", "url"],
  ["paperclip", "attachment", "attach"],
  ["search", "find", "magnifier", "magnifying glass", "lookup"],
  ["settings", "preferences", "gear", "cog", "configuration", "config"],
  ["pencil", "pen", "edit", "write"],
  ["calendar", "date", "schedule", "agenda", "planner"],
  ["clock", "time"],
  ["chart", "~graph", "statistics", "stats", "analytics"],
  ["code", "coding", "programming"],
  ["terminal", "console", "command line", "cli"],
  ["wrench", "spanner"],
  ["package", "parcel"],
  ["tag", "label"],
  ["puzzle", "jigsaw"],
  ["glasses", "spectacles", "eyeglasses"],
  ["lock", "padlock"],
  // Communication
  ["mail", "email", "envelope"],
  ["chat", "conversation", "speech bubble"],
  ["bell", "notification", "notifications"],
  ["megaphone", "bullhorn", "loudhailer"],
  ["news", "newspaper"],
  // Money and shopping
  ["money", "cash"],
  ["dollar", "usd"],
  ["~pound", "sterling", "pound sterling", "gbp"],
  ["euro", "eur"],
  ["shopping cart", "~trolley", "~cart"],
  ["store", "shop"],
  ["credit card", "debit card", "bank card", "payment card"],
  ["gift", "present"],
  ["party", "celebration"],
  ["trophy", "prize", "award"],
  // Symbols
  ["check", "tick", "checkmark"],
  ["warning", "caution"],
  ["info", "information"],
  ["help", "question"],
  ["heart", "love"],
  ["smile", "smiley", "happy"],
  ["thumbs up", "approve"],
  ["thumbs down", "dislike"],
  ["refresh", "reload"],
  ["mute", "silent"],
  ["movie", "film", "cinema"],
  ["photo", "picture", "image", "photograph"],
  ["shirt", "t-shirt", "tshirt", "tee"],
  ["pill", "capsule", "medication"],
  ["hospital", "clinic"],
]);

// Names in which a group word means something else: their words don't bring
// in that group ("hot dog" isn't a puppy; a QR code isn't programming).
export const OTHER_MEANINGS = Object.freeze([
  "hot dog",
  "paw print",
  "qr code",
  "bell pepper",
  "bunny ears",
  "cut of meat",
  "railway car",
  "tram car",
  "cable car",
  "place medal",
  "place of worship",
  "red envelope",
  "clinking glasses",
  "picture in picture",
  "love hotel",
  "fight cloud",
]);
