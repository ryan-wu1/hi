/* eslint-disable @typescript-eslint/no-explicit-any -- demo data mirrors loosely typed JSON from the backend */
/*
 * GreenQuest demo mode.
 *
 * When the Supabase keys are missing (or NEXT_PUBLIC_DEMO_MODE=true), the app runs
 * entirely in the browser: sign-in is local, data lives in localStorage, and every
 * call to the backend is answered here with the same response shapes the FastAPI
 * backend returns. The game rules (XP, levels, plant stages, streaks, CO2 estimates)
 * mirror backend/app/game_mechanics.py and backend/app/routers/*.py.
 * All data in demo mode is sample data.
 */

export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === 'true' ||
  (process.env.NEXT_PUBLIC_DEMO_MODE !== 'false' && !process.env.NEXT_PUBLIC_SUPABASE_URL);

const STORE_KEY = 'greenquest_demo_state';
const DAY = 86_400_000;

type Category = 'transportation' | 'food' | 'energy' | 'shopping';

interface Mission {
  id: string; title: string; description: string; category: Category;
  co2_saved_kg: number; money_saved: number; xp_reward: number;
  mission_type: 'one_time' | 'repeatable' | 'streak'; tips: string[];
  status: 'available' | 'completed'; completed_at?: string; created_at: string;
}
interface Activity {
  id: string; activity_type: 'freeform' | 'mission'; mission_id?: string | null;
  user_input: string | null; ai_summary: string; detected_category: string;
  xp_earned: number; co2_saved_kg: number | null; money_saved: number | null;
  emoji: string; created_at: string;
}
interface Profile {
  profile_type: string; baseline_co2_kg: number; opportunity_areas: string[];
  total_xp: number; total_co2_saved: number; total_missions_completed: number;
  total_money_saved: number; current_streak_days: number; longest_streak_days: number;
  last_activity_date: string | null; plant_type: string;
}
interface State {
  profile: Profile | null; survey: Record<string, unknown> | null;
  missions: Mission[]; activities: Activity[];
  receipts: Record<string, any>[]; receiptItems: Record<string, any[]>;
  shoppingLists: Record<string, any>[];
}

/* ---------------- game mechanics (same as backend/app/game_mechanics.py) ---------------- */
const XP_MULTIPLIER = 60;
export function levelThreshold(level: number) { let t = 0; for (let i = 2; i <= level; i++) t += i * XP_MULTIPLIER; return t; }
export function calculateLevel(totalXp: number) { let level = 1, need = 0; while (need <= totalXp) { level++; need += level * XP_MULTIPLIER; } return level - 1; }
export function plantStage(level: number) { return level <= 2 ? 1 : level <= 4 ? 2 : level <= 7 ? 3 : level <= 10 ? 4 : level <= 15 ? 5 : level <= 20 ? 6 : 7; }
const STAGE_END: Record<number, number> = { 1: 2, 2: 4, 3: 7, 4: 10, 5: 15, 6: 20, 7: 999 };
const STAGE_NAMES: Record<number, string> = { 1: 'Seed', 2: 'Sprout', 3: 'Seedling', 4: 'Young Tree', 5: 'Mature Tree', 6: 'Ancient Tree', 7: 'Forest Guardian' };
export function calculateXp(co2: number, category: string) {
  const bonus: Record<string, number> = { transportation: 10, food: 5, energy: 5, shopping: 5 };
  return Math.min(10 + Math.min(Math.floor(co2 * 5), 40) + (bonus[category] || 0), 50);
}
function moneySaved(category: string, co2: number) {
  if (category === 'transportation') return (co2 / 0.25) * 0.6;
  if (category === 'food') return 3;
  if (category === 'energy') return (co2 / 0.42) * 0.13;
  return 0;
}
const EMOJI: Record<string, string> = { transportation: '🚌', food: '🥗', energy: '⚡', shopping: '🛍️' };
const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------------- mission templates ---------------- */
const MISSION_POOL: Omit<Mission, 'id' | 'status' | 'created_at'>[] = [
  { title: 'Bus or train to school 3 times', description: 'Swap three car trips this week for public transit.', category: 'transportation', co2_saved_kg: 4.5, money_saved: 9, xp_reward: 45, mission_type: 'repeatable', tips: ['Check the transit app the night before', 'Use a monthly pass to save more'] },
  { title: 'Bike or walk one short trip', description: 'Any trip under 3 km: leave the car at home.', category: 'transportation', co2_saved_kg: 0.8, money_saved: 2, xp_reward: 25, mission_type: 'repeatable', tips: ['Plan a safe route with bike lanes'] },
  { title: 'Carpool once this week', description: 'Share a ride with a friend or classmate.', category: 'transportation', co2_saved_kg: 2.5, money_saved: 5, xp_reward: 35, mission_type: 'repeatable', tips: ['Set up a group chat for rides'] },
  { title: 'Car-free weekend', description: 'Get through Saturday and Sunday without driving.', category: 'transportation', co2_saved_kg: 6, money_saved: 12, xp_reward: 50, mission_type: 'streak', tips: ['Pick errands you can walk to'] },
  { title: 'Meatless Monday', description: 'Eat plant-based for a whole day.', category: 'food', co2_saved_kg: 3.6, money_saved: 6, xp_reward: 40, mission_type: 'repeatable', tips: ['Try a lentil curry or bean chili'] },
  { title: 'Cook at home instead of takeout', description: 'Make one dinner at home you would normally order.', category: 'food', co2_saved_kg: 1.2, money_saved: 15, xp_reward: 30, mission_type: 'repeatable', tips: ['Batch-cook on Sunday'] },
  { title: 'Zero food waste day', description: 'Use up leftovers and plan portions so nothing is thrown out.', category: 'food', co2_saved_kg: 1, money_saved: 4, xp_reward: 25, mission_type: 'one_time', tips: ['Freeze bread and ripe fruit'] },
  { title: 'Swap beef for chicken or beans', description: 'Replace beef in one meal this week.', category: 'food', co2_saved_kg: 5, money_saved: 3, xp_reward: 45, mission_type: 'repeatable', tips: ['Beans are the lowest-carbon protein'] },
  { title: 'Unplug idle chargers and devices', description: 'Kill phantom power for a full day.', category: 'energy', co2_saved_kg: 0.4, money_saved: 0.5, xp_reward: 20, mission_type: 'repeatable', tips: ['Use a power bar with a switch'] },
  { title: 'Lower the thermostat by 1°C', description: 'Keep it one degree cooler for a week.', category: 'energy', co2_saved_kg: 3, money_saved: 4, xp_reward: 40, mission_type: 'streak', tips: ['Wear a sweater indoors'] },
  { title: 'Wash clothes in cold water', description: 'Run your next three loads on cold.', category: 'energy', co2_saved_kg: 1.5, money_saved: 2, xp_reward: 30, mission_type: 'repeatable', tips: ['Modern detergents work in cold water'] },
  { title: '5-minute showers for a week', description: 'Cut hot water use with shorter showers.', category: 'energy', co2_saved_kg: 2, money_saved: 3, xp_reward: 35, mission_type: 'streak', tips: ['Play one song as a timer'] },
  { title: 'Bring a reusable bag and bottle', description: 'Skip single-use plastic on your next shop.', category: 'shopping', co2_saved_kg: 0.5, money_saved: 1, xp_reward: 20, mission_type: 'repeatable', tips: ['Keep a bag in your backpack'] },
  { title: 'Buy one item second-hand', description: 'Thrift clothing or gear instead of buying new.', category: 'shopping', co2_saved_kg: 8, money_saved: 20, xp_reward: 50, mission_type: 'one_time', tips: ['Try local thrift stores or marketplace apps'] },
  { title: 'Choose local, seasonal produce', description: 'Fill half your basket with local in-season food.', category: 'shopping', co2_saved_kg: 1.5, money_saved: 2, xp_reward: 30, mission_type: 'repeatable', tips: ['Visit a farmers market'] },
  { title: 'Refill instead of rebuy', description: 'Refill soap, shampoo or detergent at a refill shop.', category: 'shopping', co2_saved_kg: 0.6, money_saved: 3, xp_reward: 25, mission_type: 'repeatable', tips: ['Bring clean jars from home'] },
];

function makeMissions(focus: Category[]): Mission[] {
  // Round-robin across categories, focus areas first, biggest CO2 savings first within each.
  const now = new Date().toISOString();
  const order: Category[] = [...focus, ...(['transportation', 'food', 'energy', 'shopping'] as Category[]).filter(c => !focus.includes(c))];
  const queues = order.map(c => MISSION_POOL.filter(m => m.category === c).sort((a, b) => b.co2_saved_kg - a.co2_saved_kg));
  const picked: typeof MISSION_POOL = [];
  while (picked.length < 10 && queues.some(q => q.length)) for (const q of queues) { const m = q.shift(); if (m && picked.length < 10) picked.push(m); }
  return picked.map(m => ({ ...m, id: uid(), status: 'available', created_at: now }));
}

/* ---------------- state ---------------- */
function emptyState(): State {
  return { profile: null, survey: null, missions: [], activities: [], receipts: [], receiptItems: {}, shoppingLists: [] };
}

/** A lived-in account: ~2 weeks of activity, a 4-day streak, level 3 (Sprout). */
export function sampleState(): State {
  const s = emptyState();
  const now = Date.now();
  s.survey = { commute_method: 'Public transportation (bus, train, subway)', diet_type: 'I eat meat several times a week', sample: true };
  s.profile = { profile_type: 'INTERMEDIATE', baseline_co2_kg: 9800, opportunity_areas: ['transportation', 'food', 'energy'], total_xp: 0, total_co2_saved: 0, total_missions_completed: 0, total_money_saved: 0, current_streak_days: 0, longest_streak_days: 0, last_activity_date: null, plant_type: 'oak' };
  s.missions = makeMissions(['transportation', 'food', 'energy']);
  const log: [number, string, string, Category, number][] = [
    [13, 'Bus commute', '🚌', 'transportation', 2.0], [12, 'Plant-based lunch', '🥗', 'food', 1.8],
    [10, 'Biked to the library', '🚲', 'transportation', 1.25], [8, 'Unplugged electronics overnight', '⚡', 'energy', 0.4],
    [6, 'Reusable bag at grocery store', '🛍️', 'shopping', 0.5], [3, 'Bus commute', '🚌', 'transportation', 2.0],
    [2, 'Vegetarian dinner', '🥗', 'food', 1.8], [1, 'Walked to school', '🚶', 'transportation', 0.75],
  ];
  for (const [ago, summary, emoji, cat, co2] of log) {
    const xp = calculateXp(co2, cat);
    s.activities.push({ id: uid(), activity_type: 'freeform', user_input: summary, ai_summary: summary, detected_category: cat, xp_earned: xp, co2_saved_kg: co2, money_saved: r2(moneySaved(cat, co2)) || null, emoji, created_at: new Date(now - ago * DAY - 3 * 3600_000).toISOString() });
  }
  // two completed missions
  for (const [i, ago] of [[1, 9], [8, 4]] as const) {
    const m = s.missions[i]; if (!m) continue;
    m.status = 'completed'; m.completed_at = new Date(now - ago * DAY).toISOString();
    s.activities.push({ id: uid(), activity_type: 'mission', mission_id: m.id, user_input: null, ai_summary: m.title, detected_category: m.category, xp_earned: m.xp_reward, co2_saved_kg: m.co2_saved_kg, money_saved: m.money_saved, emoji: EMOJI[m.category], created_at: m.completed_at });
  }
  s.activities.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const p = s.profile;
  for (const a of s.activities) {
    p.total_xp += a.xp_earned; p.total_co2_saved += a.co2_saved_kg || 0; p.total_money_saved += a.money_saved || 0;
    if (a.activity_type === 'mission') p.total_missions_completed++;
  }
  p.total_co2_saved = r2(p.total_co2_saved); p.total_money_saved = r2(p.total_money_saved);
  p.current_streak_days = 4; p.longest_streak_days = 4; p.last_activity_date = isoDay(new Date(now - DAY));
  const rid = uid();
  s.receipts.push({ id: rid, store_name: 'Sample Grocery (demo)', scan_date: isoDay(new Date(now - 5 * DAY)), total_items: 4, total_co2_kg: 9.4, comparison_metric: 'About the same as driving 38 km in an average car', xp_earned: 50, created_at: new Date(now - 5 * DAY).toISOString() });
  s.receiptItems[rid] = receiptItems(rid).slice(0, 4);
  return s;
}

function load(): State {
  if (typeof window === 'undefined') return emptyState();
  try { const raw = localStorage.getItem(STORE_KEY); if (raw) return JSON.parse(raw); } catch { /* fall through */ }
  const s = sampleState(); save(s); return s;
}
function save(s: State) { if (typeof window !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(s)); }
export function resetDemo(kind: 'sample' | 'empty' = 'sample') { save(kind === 'sample' ? sampleState() : emptyState()); }

function blankProfile(): Profile {
  return { profile_type: 'BEGINNER', baseline_co2_kg: 0, opportunity_areas: [], total_xp: 0, total_co2_saved: 0, total_missions_completed: 0, total_money_saved: 0, current_streak_days: 0, longest_streak_days: 0, last_activity_date: null, plant_type: 'oak' };
}

/** Same rules as update_user_stats in backend/app/routers/activities.py */
function addStats(s: State, xp: number, co2: number, missions: number, money: number) {
  const p = s.profile || (s.profile = blankProfile());
  const today = isoDay(new Date()), yesterday = isoDay(new Date(Date.now() - DAY));
  if (!p.last_activity_date) p.current_streak_days = 1;
  else if (p.last_activity_date === today) { /* same day */ }
  else if (p.last_activity_date === yesterday) p.current_streak_days += 1;
  else p.current_streak_days = 1;
  p.longest_streak_days = Math.max(p.longest_streak_days, p.current_streak_days);
  p.total_xp += xp; p.total_co2_saved = r2(p.total_co2_saved + (co2 || 0));
  p.total_missions_completed += missions; p.total_money_saved = r2(p.total_money_saved + (money || 0));
  p.last_activity_date = today;
}

function addActivity(s: State, a: Omit<Activity, 'id' | 'created_at'>) {
  const act = { ...a, id: uid(), created_at: new Date().toISOString() };
  s.activities.push(act); return act;
}

/* ---------------- freeform activity parser (stands in for Gemini) ---------------- */
const KEYWORDS: [RegExp, Category, string, string][] = [
  [/\b(bus|transit|subway|streetcar)\b/i, 'transportation', 'bus', '🚌'],
  [/\b(train|go train|metro|light rail)\b/i, 'transportation', 'train', '🚆'],
  [/\b(bike|biked|biking|cycled|cycling|bicycle)\b/i, 'transportation', 'bicycle', '🚲'],
  [/\b(walk|walked|walking|on foot)\b/i, 'transportation', 'walk', '🚶'],
  [/\b(carpool|carpooled|ride ?share)\b/i, 'transportation', 'carpool', '🚗'],
  [/\b(vegan|vegetarian|plant[- ]based|meatless|tofu|lentil|beans|salad)\b/i, 'food', 'plant', '🥗'],
  [/\b(leftovers|cooked at home|home[- ]cooked|meal prep|compost)\b/i, 'food', 'home', '🍲'],
  [/\b(unplug|unplugged|lights off|turned off|thermostat|cold water|line[- ]dry|shorter shower|led)\b/i, 'energy', 'energy', '⚡'],
  [/\b(reusable|refill|thrift|second[- ]hand|secondhand|bulk|local|farmers market|tote|no plastic)\b/i, 'shopping', 'shopping', '🛍️'],
  [/\b(recycl|repair|fixed|mended)\w*/i, 'shopping', 'shopping', '♻️'],
];
const ALT_EMISSIONS: Record<string, number> = { bus: 0.05, bicycle: 0, walk: 0, train: 0.04, carpool: 0.125 };

function parseActivity(text: string) {
  const hit = KEYWORDS.find(([re]) => re.test(text));
  if (!hit) return null;
  const [, category, mode, emoji] = hit;
  let co2 = 0;
  if (category === 'transportation') {
    const km = text.match(/(\d+(?:\.\d+)?)\s*(km|kilomet)/i);
    const mi = text.match(/(\d+(?:\.\d+)?)\s*(mi|mile)/i);
    const dist = km ? parseFloat(km[1]) : mi ? parseFloat(mi[1]) * 1.609 : 10;
    co2 = (0.25 - (ALT_EMISSIONS[mode] ?? 0.1)) * dist;
  } else if (category === 'food') co2 = 1.8;
  else if (category === 'energy') { const h = text.match(/(\d+(?:\.\d+)?)\s*(h|hour)/i); co2 = (h ? parseFloat(h[1]) : 4) * 0.05; }
  else co2 = 0.5;
  co2 = Math.min(Math.max(co2, 0.1), 10);
  const clean = text.trim().replace(/^i\s+/i, '');
  const summary = (clean.charAt(0).toUpperCase() + clean.slice(1)).slice(0, 50);
  return { category, emoji, co2, summary };
}

/* ---------------- receipts (stands in for Gemini Vision + Climatiq) ---------------- */
function receiptItems(scanId: string) {
  const items = [
    { item_name: 'Ground beef 500 g', price: 7.99, carbon_footprint_kg: 6.0, impact_level: 'high', alternative_name: 'Chicken thighs or lentils', alternative_carbon_kg: 1.4, carbon_savings_percent: 77, alternative_note: 'Poultry and pulses have a much lower footprint per gram of protein.' },
    { item_name: 'Cheddar cheese 400 g', price: 6.49, carbon_footprint_kg: 2.1, impact_level: 'medium', alternative_name: 'Smaller block or plant-based cheese', alternative_carbon_kg: 0.9, carbon_savings_percent: 57, alternative_note: 'Dairy cheese is carbon-intensive; buying less helps.' },
    { item_name: 'Bottled water 12-pack', price: 4.29, carbon_footprint_kg: 0.9, impact_level: 'medium', alternative_name: 'Reusable bottle + tap water', alternative_carbon_kg: 0.02, carbon_savings_percent: 98, alternative_note: 'Tap water has almost no packaging footprint.' },
    { item_name: 'Bananas 1 kg', price: 1.59, carbon_footprint_kg: 0.4, impact_level: 'low', alternative_name: null, alternative_carbon_kg: null, carbon_savings_percent: null, alternative_note: null },
    { item_name: 'Oat milk 1.75 L', price: 4.49, carbon_footprint_kg: 0.5, impact_level: 'low', alternative_name: null, alternative_carbon_kg: null, carbon_savings_percent: null, alternative_note: null },
    { item_name: 'Asparagus (air-freighted)', price: 4.99, carbon_footprint_kg: 1.5, impact_level: 'medium', alternative_name: 'Local seasonal vegetables', alternative_carbon_kg: 0.3, carbon_savings_percent: 80, alternative_note: 'Air freight multiplies a vegetable’s footprint.' },
  ];
  return items.map(i => ({ ...i, id: uid(), receipt_scan_id: scanId, has_alternative: !!i.alternative_name, price_difference: null, had_previous_commitment: false }));
}

/* ---------------- shopping agent (stands in for the ReAct agent) ---------------- */
function shoppingList(input: string) {
  const store = input.match(/(?:to|at)\s+([A-Z][\w'&]*(?:\s+[A-Z][\w'&]*)*)/)?.[1] || 'the store';
  return {
    store,
    thinking: [
      `Looking at your past receipts and commitments before you head to ${store}...`,
      'You committed to swapping beef and bottled water, so I will plan around those.',
      'Checking what is in season right now to keep food miles low...',
      'Putting together a balanced list with the biggest carbon savings first.',
    ],
    items: [
      { name: 'Red lentils', category: 'protein', original_item: 'Ground beef', reason: 'About 90% lower footprint per gram of protein', carbon_saved_kg: 5.2, emoji: '🫘' },
      { name: 'Chicken thighs', category: 'protein', original_item: 'Steak', reason: 'Poultry has a fraction of beef’s emissions', carbon_saved_kg: 4.1, emoji: '🍗' },
      { name: 'Oat milk', category: 'dairy', original_item: 'Cow’s milk', reason: 'Lower emissions, land and water use', carbon_saved_kg: 0.8, emoji: '🥛' },
      { name: 'Seasonal apples', category: 'produce', reason: 'Local and in season, no air freight', carbon_saved_kg: 0.3, emoji: '🍎' },
      { name: 'Carrots and squash', category: 'produce', reason: 'Hardy local vegetables store well', carbon_saved_kg: 0.4, emoji: '🥕' },
      { name: 'Bulk oats (bring a jar)', category: 'pantry', original_item: 'Boxed cereal', reason: 'Less packaging, lower processing', carbon_saved_kg: 0.3, emoji: '🥣' },
      { name: 'Refillable dish soap', category: 'household', original_item: 'New plastic bottle', reason: 'Refill saves a plastic bottle', carbon_saved_kg: 0.2, emoji: '🧴' },
    ],
  };
}

/* ---------------- router ---------------- */
type Json = Record<string, unknown> | unknown[];
const json = (body: Json, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (status: number, detail: string) => json({ detail }, status);

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime(), days = Math.floor(diff / DAY);
  if (days > 1) return `${days} days ago`;
  if (days === 1) return 'Yesterday';
  const h = Math.floor(diff / 3600_000), m = Math.floor(diff / 60_000);
  return h >= 1 ? `${h} hour${h > 1 ? 's' : ''} ago` : m >= 1 ? `${m} minute${m > 1 ? 's' : ''} ago` : 'Just now';
}

function stats(s: State) {
  const p = s.profile || blankProfile();
  const total = p.total_xp, level = calculateLevel(total);
  const lt = levelThreshold(level), nt = levelThreshold(level + 1);
  const stage = plantStage(level), end = STAGE_END[stage];
  const co2 = p.total_co2_saved;
  return {
    xp: { total_xp: total, current_level: level, xp_current_level: total - lt, xp_to_next_level: nt - total, level_progress_percent: Math.floor(((total - lt) / (nt - lt)) * 100) },
    plant: { stage, type: p.plant_type, stage_name: STAGE_NAMES[stage], xp_to_next_stage: end === 999 ? 0 : Math.max(0, levelThreshold(end + 1) - total) },
    impact: { total_co2_saved: co2, total_missions_completed: p.total_missions_completed, total_money_saved: p.total_money_saved, current_streak_days: p.current_streak_days, longest_streak_days: p.longest_streak_days },
    equivalents: { trees_planted: r1(co2 / 22), miles_not_driven: r1(co2 / 0.404), led_hours: Math.round(co2 / 0.006) },
  };
}

function projections(s: State) {
  const since = Date.now() - 30 * DAY;
  const co2_30 = s.activities.filter(a => new Date(a.created_at).getTime() >= since).reduce((t, a) => t + (a.co2_saved_kg || 0), 0);
  const monthly = Math.max(co2_30, 1);
  const available = s.missions.filter(m => m.status === 'available');
  const best = monthly + available.reduce((t, m) => t + (m.co2_saved_kg || 0), 0) * 4;
  const cats: Category[] = ['transportation', 'food', 'shopping', 'energy'];
  const totals: Record<string, number> = { transportation: 0, food: 0, shopping: 0, energy: 0 };
  const details: Record<string, Record<string, { co2: number; count: number }>> = { transportation: {}, food: {}, shopping: {}, energy: {} };
  let lifetime = 0;
  for (const a of s.activities) {
    const cat = cats.includes(a.detected_category as Category) ? a.detected_category : 'energy';
    const co2 = a.co2_saved_kg || 0; totals[cat] += co2; lifetime += co2;
    const d = (details[cat][a.ai_summary] ||= { co2: 0, count: 0 }); d.co2 += co2; d.count++;
  }
  const top: Record<string, { name: string; co2: number; count: number }[]> = {};
  for (const c of cats) top[c] = Object.entries(details[c]).map(([name, v]) => ({ name, co2: r1(v.co2), count: v.count })).sort((a, b) => b.co2 - a.co2).slice(0, 5);
  const breakdown = lifetime > 0
    ? cats.map(c => ({ category: c, percentage: Math.round((totals[c] / lifetime) * 100), amount_kg: r1(totals[c]) }))
    : [{ category: 'transportation', percentage: 40, amount_kg: 0 }, { category: 'food', percentage: 35, amount_kg: 0 }, { category: 'shopping', percentage: 15, amount_kg: 0 }, { category: 'energy', percentage: 10, amount_kg: 0 }];
  const stage = plantStage(calculateLevel(s.profile?.total_xp || 0));
  return {
    success: true,
    projections: {
      current_pace: { '1_month': r1(monthly), '6_months': r1(monthly * 6), '1_year': r1(monthly * 12) },
      best_case: { '1_month': r1(best), '6_months': r1(best * 6), '1_year': r1(best * 12) },
    },
    category_breakdown: breakdown,
    suggestions: [...available].sort((a, b) => b.co2_saved_kg - a.co2_saved_kg).slice(0, 3),
    monthly_pace_kg: r1(monthly),
    potential_annual_savings_kg: r1(best * 12),
    user_profile: { plant_stage: stage, plant_type: 'oak', plant_stage_name: STAGE_NAMES[stage] },
    top_actions: top,
  };
}

function classify(survey: Record<string, any>) {
  const focus: Category[] = [];
  const commute = String(survey.commute_method || '');
  if (/drive alone|carpool|Mix/i.test(commute) || (survey.commute_distance ?? 0) > 10) focus.push('transportation');
  if (/meat with most|several times/i.test(String(survey.diet_type || ''))) focus.push('food');
  if (/house/i.test(String(survey.housing_type || ''))) focus.push('energy');
  focus.push('shopping');
  for (const c of ['transportation', 'food', 'energy', 'shopping'] as Category[]) if (!focus.includes(c)) focus.push(c);
  const lowImpact = [/Public|bike|walk|home/i.test(commute), /Vegan|Vegetarian|Pescatarian|occasionally/i.test(String(survey.diet_type || ''))].filter(Boolean).length;
  const profile_type = lowImpact >= 2 ? 'EXPERT' : lowImpact === 1 ? 'INTERMEDIATE' : 'BEGINNER';
  const baseline = 14000 - lowImpact * 2500;
  return { focus: focus.slice(0, 3), profile_type, baseline };
}

function sseStream(events: Record<string, unknown>[], delay = 700) {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const e of events) {
        await new Promise(r => setTimeout(r, delay));
        controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      }
      controller.close();
    },
  });
}

export async function demoFetch(url: URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const body = typeof init.body === 'string' ? (() => { try { return JSON.parse(init.body as string); } catch { return {}; } })() : {};
  const auth = new Headers(init.headers).get('Authorization');
  if (!auth || !auth.startsWith('Bearer ') || auth === 'Bearer null') return fail(401, 'Missing or invalid authorization header');
  await new Promise(r => setTimeout(r, 150)); // feel like a network call
  const s = load();
  const done = (res: Response) => { save(s); return res; };

  // ----- survey
  if (path === '/survey' && method === 'POST') { s.survey = body; return done(json({ success: true, message: 'Survey response saved successfully', survey_id: 'demo-survey' })); }
  if (path === '/survey' && method === 'GET') return s.survey ? json({ success: true, data: s.survey }) : json({ success: false, message: 'No survey found for this user' });

  // ----- missions
  if (path === '/missions/generate' && method === 'POST') {
    if (!s.survey) return fail(404, 'Survey not found. Please complete the survey first.');
    await new Promise(r => setTimeout(r, 2500)); // let the loading messages show
    const c = classify(s.survey as Record<string, any>);
    const keep = s.profile;
    s.profile = { ...(keep || blankProfile()), profile_type: c.profile_type, baseline_co2_kg: c.baseline, opportunity_areas: c.focus };
    s.missions = [...s.missions.filter(m => m.status === 'completed'), ...makeMissions(c.focus)];
    return done(json({ success: true, user_profile: { profile_type: c.profile_type, baseline_co2_kg: c.baseline, opportunity_areas: c.focus }, missions: s.missions.filter(m => m.status === 'available'), message: 'Missions generated successfully' }));
  }
  if (path === '/missions' && method === 'GET') return json({ success: true, missions: s.missions });
  if (path === '/missions/profile') return s.profile ? json({ success: true, profile: s.profile }) : fail(404, 'Profile not found');
  if (path === '/missions/stats') return json({ success: true, stats: stats(s) });

  // ----- activities
  if (path === '/activities/freeform' && method === 'POST') {
    const text = String(body.activity_text || '').trim();
    if (text.length < 10) return fail(400, 'Activity description too short (min 10 characters)');
    if (text.length > 200) return fail(400, 'Activity description too long (max 200 characters)');
    const today = isoDay(new Date());
    const todays = s.activities.filter(a => a.activity_type === 'freeform' && a.user_input && isoDay(new Date(a.created_at)) === today);
    if (todays.length >= 20) return fail(429, 'Daily activity limit reached (20 per day)');
    if (s.activities.some(a => a.user_input?.toLowerCase() === text.toLowerCase() && Date.now() - new Date(a.created_at).getTime() < 4 * 3600_000)) return fail(400, 'Similar activity already logged recently');
    const p = parseActivity(text);
    if (!p) return fail(400, 'Unable to recognize this as an eco-friendly activity. Please be more specific.');
    const xp = calculateXp(p.co2, p.category), money = moneySaved(p.category, p.co2);
    const act = addActivity(s, { activity_type: 'freeform', user_input: text, ai_summary: p.summary, detected_category: p.category, xp_earned: xp, co2_saved_kg: r2(p.co2), money_saved: money > 0 ? r2(money) : null, emoji: p.emoji });
    addStats(s, xp, p.co2, 0, money);
    return done(json({ success: true, activity: act, message: `Great job! You earned ${xp} XP and saved ${p.co2.toFixed(1)}kg CO2!` }));
  }
  if (path === '/activities/complete-mission' && method === 'POST') {
    const m = s.missions.find(x => x.id === body.mission_id);
    if (!m) return fail(404, 'Mission not found');
    if (m.status === 'completed') return fail(400, 'Mission already completed');
    m.status = 'completed'; m.completed_at = new Date().toISOString();
    const act = addActivity(s, { activity_type: 'mission', mission_id: m.id, user_input: null, ai_summary: m.title, detected_category: m.category, xp_earned: m.xp_reward, co2_saved_kg: m.co2_saved_kg, money_saved: m.money_saved, emoji: EMOJI[m.category] || '🌱' });
    addStats(s, m.xp_reward, m.co2_saved_kg, 1, m.money_saved);
    return done(json({ success: true, activity: act, message: `Mission completed! +${m.xp_reward} XP` }));
  }
  if (path === '/activities/feed') {
    const limit = Number(url.searchParams.get('limit') || 20), offset = Number(url.searchParams.get('offset') || 0);
    const list = [...s.activities].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(offset, offset + limit);
    return json({ success: true, activities: list.map(a => ({ id: a.id, type: a.activity_type, summary: a.ai_summary, emoji: a.emoji, xp_earned: a.xp_earned, co2_saved_kg: a.co2_saved_kg, money_saved: a.money_saved, time_ago: timeAgo(a.created_at), created_at: a.created_at })), total_count: list.length });
  }

  // ----- impact
  if (path === '/impact/projections') return json(projections(s));

  // ----- receipts
  if ((path === '/receipts/scan-and-analyze' || path === '/receipts/scan') && method === 'POST') {
    await new Promise(r => setTimeout(r, 1800));
    const id = uid(), items = receiptItems(id);
    const total = r2(items.reduce((t, i) => t + i.carbon_footprint_kg, 0));
    const receipt = { id, store_name: 'Sample Grocery (demo)', scan_date: isoDay(new Date()), total_items: items.length, total_co2_kg: total, comparison_metric: `About the same as driving ${Math.round(total / 0.25)} km in an average car`, xp_earned: 50, created_at: new Date().toISOString() };
    s.receipts.push(receipt); s.receiptItems[id] = items;
    addActivity(s, { activity_type: 'freeform', user_input: `🧾 Scanned receipt from ${receipt.store_name}`, ai_summary: `Scanned ${items.length} items and analyzed carbon footprint`, detected_category: 'shopping', xp_earned: 50, co2_saved_kg: 0, money_saved: null, emoji: '🧾' });
    addStats(s, 50, 0, 0, 0);
    return done(json({ success: true, receipt_scan_id: id, store_name: receipt.store_name, scan_date: receipt.scan_date, total_items: items.length, total_co2_kg: total, comparison_metric: receipt.comparison_metric, xp_earned: 50, commitment_bonus_xp: 0, items }));
  }
  if (path === '/receipts/history') {
    const limit = Number(url.searchParams.get('limit') || 10);
    return json({ success: true, receipts: [...s.receipts].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, limit) });
  }
  const det = path.match(/^\/receipts\/([^/]+)\/details$/);
  if (det) { const r = s.receipts.find(x => x.id === det[1]); return r ? json({ success: true, receipt: r, items: s.receiptItems[r.id] || [] }) : fail(404, 'Receipt not found'); }
  if (path === '/receipts/commitments' && method === 'POST') {
    const n = Array.isArray(body.commitments) ? body.commitments.length : 0;
    if (!n) return fail(400, 'No commitments provided');
    addActivity(s, { activity_type: 'freeform', user_input: `🌱 Committed to ${n} sustainable alternative${n > 1 ? 's' : ''}`, ai_summary: `Made ${n} commitment${n > 1 ? 's' : ''} to try eco-friendly alternatives`, detected_category: 'commitment', xp_earned: 50, co2_saved_kg: 0, money_saved: null, emoji: '🌱' });
    addStats(s, 50, 0, 0, 0);
    return done(json({ success: true, commitments_saved: n, bonus_xp_awarded: true, bonus_xp: 50 }));
  }

  // ----- shopping
  if (path === '/shopping/generate-list' && method === 'POST') {
    const plan = shoppingList(String(body.user_input || ''));
    const co2 = r2(plan.items.reduce((t, i) => t + i.carbon_saved_kg, 0));
    const listId = uid();
    s.shoppingLists.push({ id: listId, user_input: body.user_input, items: plan.items, total_items: plan.items.length, estimated_co2_saved: co2, created_at: new Date().toISOString() });
    addActivity(s, { activity_type: 'freeform', user_input: '🛒 Used AI Shopping Assistant', ai_summary: `Generated personalized shopping list with ${plan.items.length} sustainable items`, detected_category: 'shopping', xp_earned: 25, co2_saved_kg: co2, money_saved: null, emoji: '🛒' });
    addStats(s, 25, co2, 0, 0);
    save(s);
    const events: Record<string, unknown>[] = plan.thinking.map((t, i) => ({ type: 'thinking', iteration: i + 1, thinking: t }));
    events.push({ type: 'complete', shopping_list: plan.items, total_items: plan.items.length, estimated_co2_saved: co2, iterations: [] });
    events.push({ type: 'saved', shopping_list_id: listId });
    return new Response(sseStream(events), { headers: { 'Content-Type': 'text/event-stream' } });
  }
  if (path === '/shopping/complete-shopping' && method === 'POST') {
    const l = s.shoppingLists.find(x => x.id === body.shopping_list_id);
    if (!l) return fail(404, 'Shopping list not found');
    l.completed_at = new Date().toISOString();
    addActivity(s, { activity_type: 'freeform', user_input: '✅ Completed sustainable shopping', ai_summary: `Completed shopping list with ${l.total_items} sustainable items`, detected_category: 'shopping', xp_earned: 100, co2_saved_kg: l.estimated_co2_saved, money_saved: null, emoji: '✅' });
    addStats(s, 100, l.estimated_co2_saved, 0, 0);
    return done(json({ success: true, xp_earned: 100, co2_saved: l.estimated_co2_saved }));
  }
  if (path === '/shopping/history') return json({ success: true, shopping_lists: [...s.shoppingLists].reverse().slice(0, Number(url.searchParams.get('limit') || 10)) });

  return fail(404, `Demo mode: no handler for ${method} ${path}`);
}

/* ---------------- auth ---------------- */
const b64url = (o: object) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
export function demoToken(email: string) {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: 'demo-user', email, demo: true })}.demo`;
}
export function demoSignIn(email: string, fresh: boolean) {
  if (fresh) resetDemo('empty');
  else if (!localStorage.getItem(STORE_KEY)) resetDemo('sample');
  const token = demoToken(email || 'demo@greenquest.app');
  localStorage.setItem('supabase_token', token);
  const user = { id: 'demo-user', email };
  return { data: { user, session: { access_token: token, user } }, error: null };
}

/* ---------------- fetch interception ---------------- */
let installed = false;
export function installDemoFetch(apiUrl: string) {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const base = new URL(apiUrl);
  const real = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let u: URL;
    try { u = new URL(href, window.location.href); } catch { return real(input, init); }
    if (u.origin === base.origin) {
      if (base.pathname !== '/' && u.pathname.startsWith(base.pathname)) u = new URL(u.pathname.slice(base.pathname.length) + u.search, base.origin);
      return demoFetch(u, init || {}).then(res => {
        if (!res.ok) console.warn(`[demo] ${init?.method || 'GET'} ${u.pathname} -> ${res.status}`);
        return res;
      });
    }
    return real(input, init);
  };
}
