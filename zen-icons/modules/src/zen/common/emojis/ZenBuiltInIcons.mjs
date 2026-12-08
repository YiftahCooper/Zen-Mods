/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { createIconRecord } from "./ZenIconRegistry.mjs";

const SOURCE_ROOT = "chrome://browser/skin/zen-icons/selectable/";

function titleFromFilename(filename) {
  return filename
    .replace(/\.svg$/, "")
    .split("-")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function icon(
  filename,
  category,
  {
    name = titleFromFilename(filename),
    aliases = [],
    tags = [],
    // Names the icon had before: a search by the old name finds it as it
    // did (ranked like its name), and they are aliases too.
    formerNames = [],
    // Words to drop, such as "logo" from the file name logo-rss.svg.
    removeTags = [],
    // Lucide icons this icon hides (code and rss only; see the generator).
    lucideEquivalentIds = [],
    // Lucide's line-style twins of this icon, hidden until 0.4.3. Their id
    // words are aliases here, so searching Lucide's name for one ("message
    // circle") lists this icon right after Lucide's own, as 0.4.2 found it.
    lucideTwins = [],
    // false for the files whose name doesn't match their drawing, so the
    // file name doesn't become a search word.
    idTags = true,
  } = {},
) {
  const id = filename.replace(/\.svg$/, "");
  return createIconRecord({
    id,
    provider: "zen",
    name,
    aliases: [...aliases, ...formerNames, ...lucideTwins.map((twin) => twin.replace(/-/g, " "))],
    formerNames,
    lucideTwins,
    tags: [category, ...(idTags ? id.split("-") : []), ...tags].filter((tag) => !removeTags.includes(tag)),
    categories: [category],
    source: `${SOURCE_ROOT}${filename}`,
    kind: "svg",
    lucideEquivalentIds,
  });
}

export const ZEN_BUILT_IN_ICONS = Object.freeze([
  icon("airplane.svg", "Travel", {
    lucideTwins: ["plane"],
    aliases: ["plane", "flight", "aeroplane"],
    tags: ["airport", "flying"],
  }),
  icon("american-football.svg", "Sports", {
    aliases: ["gridiron"],
    tags: ["nfl", "ball", "game"],
  }),
  icon("baseball.svg", "Sports", {
    tags: ["ball", "mlb", "game"],
  }),
  icon("basket.svg", "Shopping", {
    lucideTwins: ["shopping-basket"],
    tags: ["groceries", "store", "cart", "checkout", "buy"],
  }),
  icon("bed.svg", "Home", {
    lucideTwins: ["bed"],
    tags: ["sleep", "hotel", "bedroom"],
  }),
  icon("bell.svg", "Notifications", {
    lucideTwins: ["bell"],
    tags: ["notification", "alert", "reminder", "doorbell"],
  }),
  icon("bookmark.svg", "Reading", {
    lucideTwins: ["bookmark"],
    tags: ["save", "favorite", "later", "favourite"],
  }),
  icon("book.svg", "Reading", {
    lucideTwins: ["book"],
    tags: ["library", "read", "reference", "ebook", "novel"],
  }),
  icon("briefcase.svg", "Work", {
    lucideTwins: ["briefcase", "briefcase-business"],
    tags: ["business", "job", "office", "portfolio"],
  }),
  icon("brush.svg", "Design", {
    lucideTwins: ["brush", "paintbrush"],
    aliases: ["paintbrush"],
    tags: ["art", "paint", "creative"],
  }),
  icon("bug.svg", "Development", {
    lucideTwins: ["bug"],
    tags: ["debug", "issue", "software", "insect", "beetle"],
  }),
  icon("build.svg", "Tools", {
    lucideTwins: ["wrench"],
    name: "Wrench",
    aliases: ["spanner"],
    tags: ["wrench", "repair", "maintenance", "tools"],
    formerNames: ["Build Tools"],
  }),
  icon("cafe.svg", "Food & Drink", {
    lucideTwins: ["coffee"],
    aliases: ["coffee"],
    tags: ["drink", "cup", "break", "tea", "mug"],
  }),
  icon("call.svg", "Communication", {
    lucideTwins: ["phone", "phone-call"],
    name: "Phone Call",
    aliases: ["phone", "telephone"],
    tags: ["voice", "talk", "handset", "contact"],
  }),
  icon("card.svg", "Finance", {
    lucideTwins: ["credit-card"],
    name: "Payment Card",
    aliases: ["credit card", "debit card"],
    tags: ["bank", "money", "payment", "checkout"],
  }),
  icon("chat.svg", "Communication", {
    lucideTwins: ["message-circle"],
    aliases: ["message", "conversation"],
    tags: ["talk", "social", "speech bubble", "texting"],
  }),
  icon("checkbox.svg", "Symbols", {
    lucideTwins: ["square-check"],
    aliases: ["check", "done", "checkmark"],
    tags: ["task", "complete", "tick"],
  }),
  icon("circle.svg", "Shapes", {
    lucideTwins: ["circle"],
    tags: ["round", "dot"],
  }),
  icon("cloud.svg", "Weather", {
    lucideTwins: ["cloud"],
    tags: ["sky", "online", "storage", "solid", "overcast"],
  }),
  icon("code.svg", "Development", {
    tags: ["programming", "developer", "source", "HTML", "markup"],
    lucideEquivalentIds: ["code"],
  }),
  icon("coins.svg", "Finance", {
    lucideTwins: ["coins"],
    tags: ["money", "cash", "currency", "savings"],
  }),
  icon("construct.svg", "Tools", {
    lucideTwins: ["construction"],
    name: "Construction",
    tags: ["work", "maintenance", "hammer", "wrench", "repair", "build", "tools"],
  }),
  icon("cutlery.svg", "Food & Drink", {
    lucideTwins: ["utensils"],
    aliases: ["utensils", "silverware", "flatware"],
    tags: ["fork", "knife", "meal", "restaurant"],
  }),
  icon("egg.svg", "Food & Drink", {
    lucideTwins: ["egg"],
    tags: ["breakfast", "cook", "easter"],
  }),
  icon("extension-puzzle.svg", "Development", {
    lucideTwins: ["puzzle"],
    name: "Puzzle Piece",
    aliases: ["puzzle", "addon", "add-on", "jigsaw"],
    formerNames: ["Extension"],
    tags: ["plugin", "browser"],
  }),
  icon("eye.svg", "Design", {
    lucideTwins: ["eye", "view"],
    aliases: ["view", "visible"],
    tags: ["watch", "preview", "visibility", "sight"],
  }),
  icon("fast-food.svg", "Food & Drink", {
    lucideTwins: ["hamburger"],
    aliases: ["burger", "hamburger"],
    tags: ["meal", "restaurant", "takeout", "takeaway", "soda"],
  }),
  icon("fish.svg", "Animals", {
    lucideTwins: ["fish"],
    tags: ["sea", "ocean", "food", "fishing", "seafood"],
  }),
  icon("flag.svg", "Flags", {
    lucideTwins: ["flag"],
    tags: ["country", "nation", "goal"],
  }),
  icon("flame.svg", "Nature", {
    lucideTwins: ["flame"],
    aliases: ["fire", "hot"],
    tags: ["energy", "campfire"],
  }),
  icon("flask.svg", "Science", {
    lucideTwins: ["flask-conical"],
    aliases: ["laboratory", "experiment", "conical flask"],
    tags: ["chemistry", "research"],
  }),
  icon("folder.svg", "Files", {
    lucideTwins: ["folder"],
    aliases: ["directory"],
    tags: ["organize", "collection", "organise"],
  }),
  icon("game-controller.svg", "Entertainment", {
    lucideTwins: ["gamepad", "gamepad-2"],
    aliases: ["gamepad", "gaming"],
    tags: ["play", "video game"],
  }),
  // Zen's globe-1.svg and globe.svg draw a light bulb and a stack of cards
  // (Ionicons bulb and albums), not globes. Named for what they show; the ids
  // stay, so icons people already chose keep working.
  icon("globe-1.svg", "Objects", {
    name: "Light Bulb",
    aliases: ["idea", "lightbulb"],
    tags: ["bright", "tip", "insight", "lighting", "lamp"],
    idTags: false,
  }),
  icon("globe.svg", "Media", {
    name: "Albums",
    aliases: ["collection", "gallery", "stack"],
    tags: ["photos", "cards", "playlist"],
    idTags: false,
  }),
  icon("grid-2x2.svg", "Layout", {
    lucideTwins: ["grid-2x2"],
    name: "2×2 Grid",
    aliases: ["tiles"],
    tags: ["layout", "dashboard", "app grid"],
    formerNames: ["2 by 2 Grid"],
  }),
  icon("grid-3x3.svg", "Layout", {
    lucideTwins: ["grid-3x3"],
    name: "3×3 Dot Grid",
    aliases: ["apps"],
    tags: ["layout", "dashboard", "launcher", "tiles"],
    formerNames: ["3 by 3 Grid"],
  }),
  icon("heart.svg", "Symbols", {
    lucideTwins: ["heart"],
    aliases: ["love", "favorite", "favourite"],
    tags: ["like", "health"],
  }),
  icon("ice-cream.svg", "Food & Drink", {
    lucideTwins: ["ice-cream-bowl"],
    aliases: ["dessert"],
    tags: ["sweet", "food", "cone"],
  }),
  icon("image.svg", "Media", {
    lucideTwins: ["image"],
    aliases: ["photo", "picture"],
    tags: ["gallery", "visual", "thumbnail"],
  }),
  icon("inbox.svg", "Communication", {
    lucideTwins: ["inbox"],
    tags: ["mail", "messages", "receive", "tray", "incoming"],
  }),
  icon("key.svg", "Security", {
    lucideTwins: ["key"],
    tags: ["password", "access", "login", "unlock"],
  }),
  icon("layers.svg", "Design", {
    lucideTwins: ["layers"],
    tags: ["stack", "collection", "layout", "overlay"],
  }),
  icon("leaf.svg", "Nature", {
    lucideTwins: ["leaf"],
    tags: ["plant", "green", "eco", "foliage", "environment"],
  }),
  icon("lightning.svg", "Weather", {
    lucideTwins: ["zap"],
    aliases: ["bolt", "zap"],
    tags: ["electric", "energy", "storm", "power", "thunder"],
  }),
  icon("location.svg", "Travel", {
    lucideTwins: ["map-pin"],
    name: "Location Pin",
    aliases: ["place", "pin"],
    tags: ["map", "destination", "marker"],
  }),
  icon("lock-closed.svg", "Security", {
    lucideTwins: ["lock"],
    name: "Lock",
    aliases: ["secure", "private", "padlock"],
    tags: ["password", "closed"],
  }),
  icon("logo-rss.svg", "Communication", {
    name: "RSS",
    aliases: ["feed", "syndication"],
    tags: ["news", "subscribe", "web feed"],
    removeTags: ["logo"],
    lucideEquivalentIds: ["rss"],
  }),
  icon("logo-usd.svg", "Finance", {
    lucideTwins: ["circle-dollar-sign"],
    name: "Dollar Sign",
    aliases: ["dollar", "usd"],
    formerNames: ["US Dollar"],
    tags: ["money", "currency"],
    removeTags: ["logo"],
  }),
  icon("mail.svg", "Communication", {
    lucideTwins: ["mail"],
    aliases: ["email", "message", "envelope"],
    tags: ["inbox", "letter"],
  }),
  icon("map.svg", "Travel", {
    lucideTwins: ["map"],
    tags: ["directions", "navigation", "location", "atlas"],
  }),
  icon("megaphone.svg", "Communication", {
    lucideTwins: ["megaphone"],
    aliases: ["announcement", "broadcast", "bullhorn", "loudhailer"],
    tags: ["marketing", "loud"],
  }),
  icon("moon.svg", "Weather", {
    lucideTwins: ["moon"],
    tags: ["night", "dark", "sleep", "crescent"],
  }),
  icon("music.svg", "Entertainment", {
    lucideTwins: ["music", "music-2"],
    name: "Music Notes",
    aliases: ["song", "audio"],
    formerNames: ["Music"],
    tags: ["note", "listen", "beamed", "quaver", "eighth notes"],
  }),
  icon("navigate.svg", "Travel", {
    lucideTwins: ["navigation"],
    name: "Navigation Arrow",
    aliases: ["direction"],
    tags: ["route", "location", "gps", "compass"],
  }),
  icon("nuclear.svg", "Science", {
    lucideTwins: ["radiation"],
    name: "Radiation Symbol",
    aliases: ["radiation", "atomic"],
    tags: ["energy", "hazard", "radioactive", "trefoil"],
    formerNames: ["Nuclear"],
  }),
  icon("page.svg", "Files", {
    lucideTwins: ["file"],
    name: "Document",
    aliases: ["file", "paper"],
    tags: ["page", "text", "sheet"],
  }),
  icon("palette.svg", "Design", {
    lucideTwins: ["palette"],
    tags: ["color", "colour", "art", "theme", "swatches"],
  }),
  icon("paw.svg", "Animals", {
    lucideTwins: ["paw-print"],
    name: "Paw Print",
    aliases: ["pet"],
    tags: ["dog", "cat", "animal", "footprint", "track"],
  }),
  icon("people.svg", "People", {
    lucideTwins: ["users"],
    aliases: ["users", "group", "team"],
    tags: ["social", "contacts", "community", "members"],
  }),
  icon("pizza.svg", "Food & Drink", {
    lucideTwins: ["pizza"],
    tags: ["meal", "restaurant", "slice"],
  }),
  icon("planet.svg", "Science", {
    lucideTwins: ["orbit"],
    aliases: ["space", "saturn"],
    tags: ["astronomy", "world", "ringed"],
  }),
  icon("present.svg", "Events", {
    lucideTwins: ["gift"],
    name: "Gift",
    aliases: ["present"],
    tags: ["birthday", "celebration", "wrapped"],
  }),
  icon("rocket.svg", "Science", {
    lucideTwins: ["rocket"],
    aliases: ["launch", "spaceship"],
    tags: ["space", "startup", "spacecraft"],
  }),
  icon("school.svg", "Education", {
    name: "Graduation Cap",
    aliases: ["mortarboard"],
    tags: ["learn", "study", "class", "college", "university"],
    formerNames: ["School"],
  }),
  icon("shapes.svg", "Shapes", {
    lucideTwins: ["shapes"],
    aliases: ["geometry"],
    tags: ["circle", "triangle"],
  }),
  icon("shirt.svg", "Shopping", {
    lucideTwins: ["shirt"],
    aliases: ["clothing", "t-shirt"],
    tags: ["fashion", "wear"],
  }),
  icon("skull.svg", "Symbols", {
    lucideTwins: ["skull"],
    tags: ["danger", "death", "pirate", "halloween"],
  }),
  icon("squares.svg", "Layout", {
    lucideTwins: ["copy"],
    name: "Overlapping Squares",
    aliases: ["copy"],
    tags: ["multiple", "duplicate", "tiles"],
    formerNames: ["Squares"],
  }),
  icon("square.svg", "Shapes", {
    lucideTwins: ["square"],
    tags: ["box"],
  }),
  // Zen's star-1.svg is the solid five-pointed star and star.svg is the
  // six-armed asterisk (Ionicons star and medical).
  icon("star-1.svg", "Symbols", {
    lucideTwins: ["star"],
    name: "Star",
    aliases: ["favorite", "rating", "favourite"],
    tags: ["bookmark", "special"],
    removeTags: ["1"],
  }),
  icon("star.svg", "Symbols", {
    name: "Asterisk",
    aliases: ["medical", "health"],
    tags: ["medicine", "emergency"],
    idTags: false,
  }),
  icon("stats-chart.svg", "Finance", {
    lucideTwins: ["chart-no-axes-column-increasing"],
    name: "Bar Chart",
    aliases: ["analytics", "graph"],
    tags: ["data", "growth", "business", "statistics", "metrics"],
    formerNames: ["Statistics Chart"],
  }),
  icon("sun.svg", "Weather", {
    lucideTwins: ["sun"],
    tags: ["day", "light", "bright", "sunny"],
  }),
  icon("tada.svg", "Events", {
    lucideTwins: ["party-popper"],
    name: "Party Popper",
    aliases: ["party"],
    tags: ["confetti", "success", "congratulations", "tada"],
    formerNames: ["Celebration"],
  }),
  icon("terminal.svg", "Development", {
    lucideTwins: ["terminal"],
    aliases: ["console", "command line", "shell"],
    tags: ["code", "developer", "cli", "prompt"],
  }),
  icon("ticket.svg", "Events", {
    lucideTwins: ["ticket"],
    tags: ["event", "admission", "travel", "concert", "entry"],
  }),
  icon("time.svg", "Time", {
    lucideTwins: ["clock"],
    name: "Clock",
    aliases: ["time", "schedule"],
    tags: ["history", "watch", "alarm"],
  }),
  icon("trash.svg", "Files", {
    lucideTwins: ["trash", "trash-2"],
    aliases: ["delete", "bin"],
    tags: ["remove", "discard", "garbage", "rubbish"],
  }),
  icon("triangle.svg", "Shapes", {
    lucideTwins: ["triangle"],
    tags: ["geometry", "delta"],
  }),
  icon("video.svg", "Media", {
    lucideTwins: ["video"],
    name: "Video Camera",
    aliases: ["camera", "movie"],
    formerNames: ["Video"],
    tags: ["record", "film", "camcorder"],
  }),
  icon("volume-high.svg", "Media", {
    lucideTwins: ["volume-2"],
    aliases: ["speaker", "sound"],
    tags: ["audio", "loud"],
  }),
  icon("wallet.svg", "Finance", {
    lucideTwins: ["wallet"],
    aliases: ["billfold", "purse"],
    tags: ["money", "payment", "cash"],
  }),
  icon("warning.svg", "Symbols", {
    lucideTwins: ["triangle-alert"],
    aliases: ["alert", "caution"],
    tags: ["danger", "error", "exclamation"],
  }),
  icon("water.svg", "Nature", {
    lucideTwins: ["droplet"],
    name: "Water Drop",
    aliases: ["droplet", "rain"],
    tags: ["liquid", "weather", "hydration"],
  }),
  icon("weight.svg", "Sports", {
    name: "Dumbbell",
    formerNames: ["Weight"],
    tags: ["fitness", "exercise", "gym", "weightlifting", "scale"],
  }),
]);
