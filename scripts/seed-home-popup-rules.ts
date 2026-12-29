// home-popups starter set: ~20 friendly, no-pressure milestone rules,
// created as DRAFTS only (never published by this script - a staff member
// reviews and publishes each one from /admin/home-popups). Tone rules
// (founder's explicit spec): no pressure, no guilt, no countdown, never
// "trade more", never investment advice.
//
// SAFE BY DEFAULT: only writes when run with --apply, same convention as
// scripts/oneoff/upload-world-backgrounds.ts / scripts/teardown-dev-users.ts.
// Idempotent either way - a rule is matched by its `metric` + `value` (+
// `metricParam` for contest_top_n_finish) and skipped if one already
// exists, so running this twice never creates duplicates.
//
// Run via `npx tsx scripts/seed-home-popup-rules.ts` (dry run, prints every
// rule's full en/hi/hx text) or `npx tsx scripts/seed-home-popup-rules.ts
// --apply` (writes the drafts).
import "../envConfig";
import { db } from "../src/db/client";
import { homePopupRules } from "../src/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { VM_TO_LEDGER_PAISE } from "../src/server/economy/schemas";
import type { HomePopupMetric, HomePopupScreen } from "../src/server/home-popups/schemas";

type LocalizedText = { en: string; hi: string; hx: string };

type StarterRule = {
  metric: HomePopupMetric;
  value: number;
  metricParam?: number;
  repeatable?: boolean;
  minDaysBetweenRepeats?: number;
  buttonDestination: HomePopupScreen;
  title: LocalizedText;
  text: LocalizedText;
  buttonLabel: LocalizedText;
};

const VM = (whole: number) => Math.round(whole * VM_TO_LEDGER_PAISE);

const STARTER_RULES: StarterRule[] = [
  {
    metric: "streak_days_current",
    value: 3,
    buttonDestination: "home",
    title: { en: "3-day streak!", hi: "3 दिन की लकीर!", hx: "3-din ki streak chal gayi!" },
    text: {
      en: "You've shown up {{count}} days in a row. Nice and steady.",
      hi: "आप लगातार {{count}} दिनों से आ रहे हैं। बहुत बढ़िया।",
      hx: "Aap lagatar {{count}} din se aa rahe ho. Mast consistency!",
    },
    buttonLabel: { en: "Keep going", hi: "आगे बढ़ें", hx: "Aage badho" },
  },
  {
    metric: "streak_days_current",
    value: 5,
    buttonDestination: "home",
    title: { en: "5-day streak!", hi: "5 दिन की लकीर!", hx: "5-din ki streak!" },
    text: {
      en: "{{count}} days in a row - you're building a real habit.",
      hi: "लगातार {{count}} दिन - आप एक असली आदत बना रहे हैं।",
      hx: "{{count}} din lagatar - ek sachhi habit ban rahi hai.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "streak_days_current",
    value: 10,
    buttonDestination: "home",
    title: { en: "10-day streak!", hi: "10 दिन की लकीर!", hx: "10-din ki streak!" },
    text: {
      en: "{{count}} days in a row of showing up. That adds up.",
      hi: "{{count}} दिनों से लगातार आना - यह मायने रखता है।",
      hx: "{{count}} din se lagatar aa rahe ho - ye add up hota hai.",
    },
    buttonLabel: { en: "Keep it up", hi: "जारी रखें", hx: "Chalu rakho" },
  },
  {
    metric: "streak_days_current",
    value: 30,
    buttonDestination: "home",
    title: { en: "30-day streak!", hi: "30 दिन की लकीर!", hx: "30-din ki streak!" },
    text: {
      en: "A whole month of showing up, {{count}} days running. Well done.",
      hi: "पूरे एक महीने से, लगातार {{count}} दिन। बहुत बढ़िया।",
      hx: "Pura ek mahina, {{count}} din lagatar. Zabardast!",
    },
    buttonLabel: { en: "Amazing", hi: "शानदार", hx: "Zabardast" },
  },
  {
    metric: "lessons_completed",
    value: 1,
    buttonDestination: "lessons",
    title: { en: "First lesson done!", hi: "पहला पाठ पूरा!", hx: "Pehla lesson done!" },
    text: {
      en: "You just finished your first lesson. That's the hardest part - starting.",
      hi: "आपने अभी अपना पहला पाठ पूरा किया। सबसे मुश्किल हिस्सा यही था - शुरुआत करना।",
      hx: "Aapne abhi apna pehla lesson complete kiya. Shuruaat karna hi sabse mushkil tha.",
    },
    buttonLabel: { en: "See more lessons", hi: "और पाठ देखें", hx: "Aur lessons dekho" },
  },
  {
    metric: "lessons_completed",
    value: 10,
    buttonDestination: "lessons",
    title: { en: "10 lessons done!", hi: "10 पाठ पूरे!", hx: "10 lessons complete!" },
    text: {
      en: "You've finished {{count}} lessons so far.",
      hi: "अब तक आपने {{count}} पाठ पूरे किए हैं।",
      hx: "Ab tak aapne {{count}} lessons complete kiye hain.",
    },
    buttonLabel: { en: "Keep learning", hi: "सीखते रहें", hx: "Seekhte raho" },
  },
  {
    metric: "worlds_cleared",
    value: 1,
    buttonDestination: "world_map",
    title: { en: "World cleared!", hi: "वर्ल्ड पूरा!", hx: "World clear ho gayi!" },
    text: {
      en: "You've cleared your first world - every lesson and the Boss Quiz too.",
      hi: "आपने अपनी पहली वर्ल्ड पूरी कर ली - हर पाठ और बॉस क्विज़ भी।",
      hx: "Aapne apni pehli world clear kar li - har lesson aur Boss Quiz bhi.",
    },
    buttonLabel: { en: "See the map", hi: "मैप देखें", hx: "Map dekho" },
  },
  {
    metric: "perfect_quizzes",
    value: 1,
    buttonDestination: "lessons",
    title: { en: "Perfect quiz!", hi: "परफेक्ट क्विज़!", hx: "Perfect quiz!" },
    text: {
      en: "Every answer right on that quiz. Nicely done.",
      hi: "उस क्विज़ में हर जवाब सही था। बहुत बढ़िया।",
      hx: "Us quiz mein har answer sahi tha. Zabardast!",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "pulse_checks_done",
    value: 1,
    buttonDestination: "pulse_check",
    title: { en: "First Pulse Check done!", hi: "पहला पल्स चेक पूरा!", hx: "Pehla Pulse Check done!" },
    text: {
      en: "You just completed your first Pulse Check.",
      hi: "आपने अभी अपना पहला पल्स चेक पूरा किया।",
      hx: "Aapne abhi apna pehla Pulse Check complete kiya.",
    },
    buttonLabel: { en: "See today's Pulse Check", hi: "आज का पल्स चेक देखें", hx: "Aaj ka Pulse Check dekho" },
  },
  {
    metric: "perfect_pulse_checks",
    value: 1,
    buttonDestination: "pulse_check",
    title: { en: "Perfect Pulse Check!", hi: "परफेक्ट पल्स चेक!", hx: "Perfect Pulse Check!" },
    text: {
      en: "Every question right on a Pulse Check. Great recall.",
      hi: "पल्स चेक में हर सवाल सही था। बहुत बढ़िया याददाश्त।",
      hx: "Pulse Check mein har sawaal sahi tha. Zabardast recall!",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "vmoney_earned_total",
    value: VM(100),
    buttonDestination: "none",
    title: { en: "{{amount}} V Money earned!", hi: "{{amount}} वी मनी कमाए!", hx: "{{amount}} V Money kama liye!" },
    text: {
      en: "You've earned {{amount}} V Money so far from learning and playing.",
      hi: "सीखते और खेलते हुए अब तक आपने {{amount}} वी मनी कमाए हैं।",
      hx: "Seekhte aur khelte hue ab tak {{amount}} V Money kama chuke ho.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "vmoney_earned_total",
    value: VM(1000),
    buttonDestination: "none",
    title: { en: "{{amount}} V Money earned!", hi: "{{amount}} वी मनी कमाए!", hx: "{{amount}} V Money kama liye!" },
    text: {
      en: "{{amount}} V Money earned so far. Keep learning at your own pace.",
      hi: "अब तक {{amount}} वी मनी कमाए। अपनी गति से सीखते रहें।",
      hx: "Ab tak {{amount}} V Money kama chuke ho. Apni speed se seekhte raho.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "vmoney_earned_total",
    value: VM(10000),
    buttonDestination: "none",
    title: { en: "{{amount}} V Money earned!", hi: "{{amount}} वी मनी कमाए!", hx: "{{amount}} V Money kama liye!" },
    text: {
      en: "{{amount}} V Money earned in total - a nice milestone.",
      hi: "कुल मिलाकर {{amount}} वी मनी कमाए - एक अच्छा पड़ाव।",
      hx: "Total {{amount}} V Money kama liye - ek achha milestone.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "xp_total",
    value: 500,
    buttonDestination: "none",
    title: { en: "{{count}} XP!", hi: "{{count}} XP!", hx: "{{count}} XP!" },
    text: {
      en: "You've earned {{count}} XP so far.",
      hi: "अब तक आपने {{count}} XP कमाए हैं।",
      hx: "Ab tak {{count}} XP kama chuke ho.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "xp_total",
    value: 5000,
    buttonDestination: "none",
    title: { en: "{{count}} XP!", hi: "{{count}} XP!", hx: "{{count}} XP!" },
    text: {
      en: "{{count}} XP earned in total. You've been putting in the time.",
      hi: "कुल मिलाकर {{count}} XP कमाए। आपने समय लगाया है।",
      hx: "Total {{count}} XP kama liye. Tumne time diya hai.",
    },
    buttonLabel: { en: "Nice", hi: "बढ़िया", hx: "Mast" },
  },
  {
    metric: "badge_earned_count",
    value: 1,
    buttonDestination: "badges",
    title: { en: "New badge!", hi: "नया बैज!", hx: "Naya badge!" },
    text: {
      en: "You've unlocked a new badge.",
      hi: "आपने एक नया बैज अनलॉक किया है।",
      hx: "Aapne ek naya badge unlock kiya hai.",
    },
    buttonLabel: { en: "See my badges", hi: "मेरे बैज देखें", hx: "Mere badges dekho" },
  },
  {
    metric: "trades_filled",
    value: 1,
    buttonDestination: "trade",
    title: { en: "First trade placed!", hi: "पहला ट्रेड हुआ!", hx: "Pehla trade ho gaya!" },
    text: {
      en: "You've made your first trade with virtual money.",
      hi: "आपने वर्चुअल मनी से अपना पहला ट्रेड किया।",
      hx: "Aapne virtual money se apna pehla trade kiya.",
    },
    buttonLabel: { en: "See my trades", hi: "मेरे ट्रेड देखें", hx: "Mere trades dekho" },
  },
  {
    metric: "sip_plans_created",
    value: 1,
    buttonDestination: "portfolio",
    title: { en: "First SIP set up!", hi: "पहला SIP शुरू!", hx: "Pehla SIP shuru!" },
    text: {
      en: "You've set up your first SIP with virtual money.",
      hi: "आपने वर्चुअल मनी से अपना पहला SIP शुरू किया।",
      hx: "Aapne virtual money se apna pehla SIP set kiya.",
    },
    buttonLabel: { en: "See my portfolio", hi: "मेरा पोर्टफोलियो देखें", hx: "Mera portfolio dekho" },
  },
  {
    metric: "booked_profit_total",
    value: 1,
    buttonDestination: "portfolio",
    title: { en: "Booked your first profit!", hi: "पहला मुनाफ़ा बुक किया!", hx: "Pehla profit book kiya!" },
    text: {
      en: "You booked a profit of {{amount}} on a sale.",
      hi: "आपने एक बिक्री पर {{amount}} का मुनाफ़ा बुक किया।",
      hx: "Aapne ek sale par {{amount}} ka profit book kiya.",
    },
    buttonLabel: { en: "See my portfolio", hi: "मेरा पोर्टफोलियो देखें", hx: "Mera portfolio dekho" },
  },
  {
    metric: "contest_top_n_finish",
    value: 1,
    metricParam: 10,
    buttonDestination: "arena_contests",
    title: { en: "Top 10 finish!", hi: "टॉप 10 में आए!", hx: "Top 10 mein aa gaye!" },
    text: {
      en: "You finished in the top {{count}} of a contest.",
      hi: "आप एक प्रतियोगिता में टॉप {{count}} में रहे।",
      hx: "Aap ek contest mein top {{count}} mein rahe.",
    },
    buttonLabel: { en: "See contests", hi: "प्रतियोगिताएं देखें", hx: "Contests dekho" },
  },
  {
    metric: "return_after_break_days",
    value: 3,
    repeatable: true,
    minDaysBetweenRepeats: 7,
    buttonDestination: "home",
    title: { en: "Welcome back!", hi: "वापसी पर स्वागत है!", hx: "Welcome back!" },
    text: {
      en: "Good to see you again. Pick up right where you left off, whenever you're ready.",
      hi: "आपको फिर से देखकर अच्छा लगा। जब भी तैयार हों, वहीं से शुरू करें जहां छोड़ा था।",
      hx: "Aapko phir se dekh kar accha laga. Jab bhi ready ho, wahin se shuru karo jahan chhoda tha.",
    },
    buttonLabel: { en: "Let's go", hi: "चलिए", hx: "Chalo" },
  },
];

function describeRule(rule: StarterRule, index: number): string {
  const lines = [`#${index + 1} ${rule.metric} (value=${rule.value}${rule.metricParam ? `, metricParam=${rule.metricParam}` : ""})`];
  for (const lang of ["en", "hi", "hx"] as const) {
    lines.push(`  [${lang}] title: ${rule.title[lang]}`);
    lines.push(`  [${lang}] text: ${rule.text[lang]}`);
    lines.push(`  [${lang}] button: ${rule.buttonLabel[lang]}`);
  }
  return lines.join("\n");
}

async function ruleAlreadyExists(rule: StarterRule): Promise<boolean> {
  const [existing] = await db
    .select({ id: homePopupRules.id })
    .from(homePopupRules)
    .where(
      and(
        eq(homePopupRules.metric, rule.metric),
        eq(homePopupRules.value, rule.value),
        rule.metricParam ? eq(homePopupRules.metricParam, rule.metricParam) : isNull(homePopupRules.metricParam),
      ),
    )
    .limit(1);
  return existing != null;
}

async function main() {
  const apply = process.argv.includes("--apply");

  console.log(`${STARTER_RULES.length} starter home popup rule(s):\n`);
  for (const [i, rule] of STARTER_RULES.entries()) {
    console.log(describeRule(rule, i));
    console.log("");
  }

  if (!apply) {
    console.log("Dry run only - nothing was written. Re-run with --apply to save these as DRAFTS.");
    return;
  }

  let created = 0;
  let skipped = 0;
  for (const rule of STARTER_RULES) {
    if (await ruleAlreadyExists(rule)) {
      skipped++;
      continue;
    }
    await db.insert(homePopupRules).values({
      metric: rule.metric,
      value: rule.value,
      metricParam: rule.metricParam ?? null,
      repeatable: rule.repeatable ?? false,
      minDaysBetweenRepeats: rule.minDaysBetweenRepeats ?? null,
      position: "bottom",
      title: rule.title,
      text: rule.text,
      buttonLabel: rule.buttonLabel,
      buttonDestination: rule.buttonDestination,
      priority: 0,
      status: "draft",
    });
    created++;
  }

  console.log(`\nCreated ${created} draft rule(s), skipped ${skipped} already-existing one(s). None were published.`);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
