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
    aliases: [...aliases, ...formerNames],
    formerNames,
    tags: [category, ...(idTags ? id.split("-") : []), ...tags].filter((tag) => !removeTags.includes(tag)),
    categories: [category],
    source: `${SOURCE_ROOT}${filename}`,
    kind: "svg",
    lucideEquivalentIds,
  });
}

export const ZEN_BUILT_IN_ICONS = Object.freeze([
  icon("airplane.svg", "Travel", {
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
    tags: ["groceries", "store", "cart", "checkout", "buy"],
  }),
  icon("bed.svg", "Home", {
    tags: ["sleep", "hotel", "bedroom"],
  }),
  icon("bell.svg", "Notifications", {
    tags: ["notification", "alert", "reminder", "doorbell"],
  }),
  icon("bookmark.svg", "Reading", {
    tags: ["save", "favorite", "later", "favourite"],
  }),
  icon("book.svg", "Reading", {
    tags: ["library", "read", "reference", "ebook", "novel"],
  }),
  icon("briefcase.svg", "Work", {
    tags: ["business", "job", "office", "portfolio"],
  }),
  icon("brush.svg", "Design", {
    aliases: ["paintbrush"],
    tags: ["art", "paint", "creative"],
  }),
  icon("bug.svg", "Development", {
    tags: ["debug", "issue", "software", "insect", "beetle"],
  }),
  icon("build.svg", "Tools", {
    name: "Wrench",
    aliases: ["spanner"],
    tags: ["wrench", "repair", "maintenance", "tools"],
    formerNames: ["Build Tools"],
  }),
  icon("cafe.svg", "Food & Drink", {
    aliases: ["coffee"],
    tags: ["drink", "cup", "break", "tea", "mug"],
  }),
  icon("call.svg", "Communication", {
    name: "Phone Call",
    aliases: ["phone", "telephone"],
    tags: ["voice", "talk", "handset", "contact"],
  }),
  icon("card.svg", "Finance", {
    name: "Payment Card",
    aliases: ["credit card", "debit card"],
    tags: ["bank", "money", "payment", "checkout"],
  }),
  icon("chat.svg", "Communication", {
    aliases: ["message", "conversation"],
    tags: ["talk", "social", "speech bubble", "texting"],
  }),
  icon("checkbox.svg", "Symbols", {
    aliases: ["check", "done", "checkmark"],
    tags: ["task", "complete", "tick"],
  }),
  icon("circle.svg", "Shapes", {
    tags: ["round", "dot"],
  }),
  icon("cloud.svg", "Weather", {
    tags: ["sky", "online", "storage", "solid", "overcast"],
  }),
  icon("code.svg", "Development", {
    tags: ["programming", "developer", "source", "HTML", "markup"],
    lucideEquivalentIds: ["code"],
  }),
  icon("coins.svg", "Finance", {
    tags: ["money", "cash", "currency", "savings"],
  }),
  icon("construct.svg", "Tools", {
    name: "Construction",
    tags: ["work", "maintenance", "hammer", "wrench", "repair", "build", "tools"],
  }),
  icon("cutlery.svg", "Food & Drink", {
    aliases: ["utensils", "silverware", "flatware"],
    tags: ["fork", "knife", "meal", "restaurant"],
  }),
  icon("egg.svg", "Food & Drink", {
    tags: ["breakfast", "cook", "easter"],
  }),
  icon("extension-puzzle.svg", "Development", {
    name: "Puzzle Piece",
    aliases: ["puzzle", "addon", "add-on", "jigsaw"],
    formerNames: ["Extension"],
    tags: ["plugin", "browser"],
  }),
  icon("eye.svg", "Design", {
    aliases: ["view", "visible"],
    tags: ["watch", "preview", "visibility", "sight"],
  }),
  icon("fast-food.svg", "Food & Drink", {
    aliases: ["burger", "hamburger"],
    tags: ["meal", "restaurant", "takeout", "takeaway", "soda"],
  }),
  icon("fish.svg", "Animals", {
    tags: ["sea", "ocean", "food", "fishing", "seafood"],
  }),
  icon("flag.svg", "Flags", {
    tags: ["country", "nation", "goal"],
  }),
  icon("flame.svg", "Nature", {
    aliases: ["fire", "hot"],
    tags: ["energy", "campfire"],
  }),
  icon("flask.svg", "Science", {
    aliases: ["laboratory", "experiment", "conical flask"],
    tags: ["chemistry", "research"],
  }),
  icon("folder.svg", "Files", {
    aliases: ["directory"],
    tags: ["organize", "collection", "organise"],
  }),
  icon("game-controller.svg", "Entertainment", {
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
    name: "2×2 Grid",
    aliases: ["tiles"],
    tags: ["layout", "dashboard", "app grid"],
    formerNames: ["2 by 2 Grid"],
  }),
  icon("grid-3x3.svg", "Layout", {
    name: "3×3 Dot Grid",
    aliases: ["apps"],
    tags: ["layout", "dashboard", "launcher", "tiles"],
    formerNames: ["3 by 3 Grid"],
  }),
  icon("heart.svg", "Symbols", {
    aliases: ["love", "favorite", "favourite"],
    tags: ["like", "health"],
  }),
  icon("ice-cream.svg", "Food & Drink", {
    aliases: ["dessert"],
    tags: ["sweet", "food", "cone"],
  }),
  icon("image.svg", "Media", {
    aliases: ["photo", "picture"],
    tags: ["gallery", "visual", "thumbnail"],
  }),
  icon("inbox.svg", "Communication", {
    tags: ["mail", "messages", "receive", "tray", "incoming"],
  }),
  icon("key.svg", "Security", {
    tags: ["password", "access", "login", "unlock"],
  }),
  icon("layers.svg", "Design", {
    tags: ["stack", "collection", "layout", "overlay"],
  }),
  icon("leaf.svg", "Nature", {
    tags: ["plant", "green", "eco", "foliage", "environment"],
  }),
  icon("lightning.svg", "Weather", {
    aliases: ["bolt", "zap"],
    tags: ["electric", "energy", "storm", "power", "thunder"],
  }),
  icon("location.svg", "Travel", {
    name: "Location Pin",
    aliases: ["place", "pin"],
    tags: ["map", "destination", "marker"],
  }),
  icon("lock-closed.svg", "Security", {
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
    name: "Dollar Sign",
    aliases: ["dollar", "usd"],
    formerNames: ["US Dollar"],
    tags: ["money", "currency"],
    removeTags: ["logo"],
  }),
  icon("mail.svg", "Communication", {
    aliases: ["email", "message", "envelope"],
    tags: ["inbox", "letter"],
  }),
  icon("map.svg", "Travel", {
    tags: ["directions", "navigation", "location", "atlas"],
  }),
  icon("megaphone.svg", "Communication", {
    aliases: ["announcement", "broadcast", "bullhorn", "loudhailer"],
    tags: ["marketing", "loud"],
  }),
  icon("moon.svg", "Weather", {
    tags: ["night", "dark", "sleep", "crescent"],
  }),
  icon("music.svg", "Entertainment", {
    name: "Music Notes",
    aliases: ["song", "audio"],
    formerNames: ["Music"],
    tags: ["note", "listen", "beamed", "quaver", "eighth notes"],
  }),
  icon("navigate.svg", "Travel", {
    name: "Navigation Arrow",
    aliases: ["direction"],
    tags: ["route", "location", "gps", "compass"],
  }),
  icon("nuclear.svg", "Science", {
    name: "Radiation Symbol",
    aliases: ["radiation", "atomic"],
    tags: ["energy", "hazard", "radioactive", "trefoil"],
    formerNames: ["Nuclear"],
  }),
  icon("page.svg", "Files", {
    name: "Document",
    aliases: ["file", "paper"],
    tags: ["page", "text", "sheet"],
  }),
  icon("palette.svg", "Design", {
    tags: ["color", "colour", "art", "theme", "swatches"],
  }),
  icon("paw.svg", "Animals", {
    name: "Paw Print",
    aliases: ["pet"],
    tags: ["dog", "cat", "animal", "footprint", "track"],
  }),
  icon("people.svg", "People", {
    aliases: ["users", "group", "team"],
    tags: ["social", "contacts", "community", "members"],
  }),
  icon("pizza.svg", "Food & Drink", {
    tags: ["meal", "restaurant", "slice"],
  }),
  icon("planet.svg", "Science", {
    aliases: ["space", "saturn"],
    tags: ["astronomy", "world", "ringed"],
  }),
  icon("present.svg", "Events", {
    name: "Gift",
    aliases: ["present"],
    tags: ["birthday", "celebration", "wrapped"],
  }),
  icon("rocket.svg", "Science", {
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
    aliases: ["geometry"],
    tags: ["circle", "triangle"],
  }),
  icon("shirt.svg", "Shopping", {
    aliases: ["clothing", "t-shirt"],
    tags: ["fashion", "wear"],
  }),
  icon("skull.svg", "Symbols", {
    tags: ["danger", "death", "pirate", "halloween"],
  }),
  icon("squares.svg", "Layout", {
    name: "Overlapping Squares",
    aliases: ["copy"],
    tags: ["multiple", "duplicate", "tiles"],
    formerNames: ["Squares"],
  }),
  icon("square.svg", "Shapes", {
    tags: ["box"],
  }),
  // Zen's star-1.svg is the solid five-pointed star and star.svg is the
  // six-armed asterisk (Ionicons star and medical).
  icon("star-1.svg", "Symbols", {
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
    name: "Bar Chart",
    aliases: ["analytics", "graph"],
    tags: ["data", "growth", "business", "statistics", "metrics"],
    formerNames: ["Statistics Chart"],
  }),
  icon("sun.svg", "Weather", {
    tags: ["day", "light", "bright", "sunny"],
  }),
  icon("tada.svg", "Events", {
    name: "Party Popper",
    aliases: ["party"],
    tags: ["confetti", "success", "congratulations", "tada"],
    formerNames: ["Celebration"],
  }),
  icon("terminal.svg", "Development", {
    aliases: ["console", "command line", "shell"],
    tags: ["code", "developer", "cli", "prompt"],
  }),
  icon("ticket.svg", "Events", {
    tags: ["event", "admission", "travel", "concert", "entry"],
  }),
  icon("time.svg", "Time", {
    name: "Clock",
    aliases: ["time", "schedule"],
    tags: ["history", "watch", "alarm"],
  }),
  icon("trash.svg", "Files", {
    aliases: ["delete", "bin"],
    tags: ["remove", "discard", "garbage", "rubbish"],
  }),
  icon("triangle.svg", "Shapes", {
    tags: ["geometry", "delta"],
  }),
  icon("video.svg", "Media", {
    name: "Video Camera",
    aliases: ["camera", "movie"],
    formerNames: ["Video"],
    tags: ["record", "film", "camcorder"],
  }),
  icon("volume-high.svg", "Media", {
    aliases: ["speaker", "sound"],
    tags: ["audio", "loud"],
  }),
  icon("wallet.svg", "Finance", {
    aliases: ["billfold", "purse"],
    tags: ["money", "payment", "cash"],
  }),
  icon("warning.svg", "Symbols", {
    aliases: ["alert", "caution"],
    tags: ["danger", "error", "exclamation"],
  }),
  icon("water.svg", "Nature", {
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
