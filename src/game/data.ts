// All game content lives here: species, lands, creatures, special moves, spells, gadgets, managers, story.
// Everything is original to Deck the Dungeon.

export type SpeciesId = 'human' | 'wizard' | 'alien' | 'goblin' | 'undead' | 'critter' | 'construct';

export interface Species {
  id: SpeciesId;
  name: string;
  emoji: string;
  color: string; // glow / accent
  style: string;
  attackShare: number; // how much of a mob's stat total goes to Power (the rest is Defense)
  specials: SpecialId[]; // pool rolled from
  land: { id: string; name: string; flavor: string };
}

// ---- Special moves ----
// Every Mob has one. "Passive" ones are always on. The rest cost mana and can be used once per turn.
export type SpecialId =
  | 'vibes' | 'rally' | 'heckle' | 'swarm' | 'draw' | 'mojo' | 'sneeze' | 'leech' | 'mimic'
  | 'squash' | 'grow' | 'lastword' | 'tax' | 'stare' | 'hype' | 'bodyguard' | 'zap' | 'bonk';

export type TargetKind = 'none' | 'enemyMob' | 'ownMob';

export interface Special {
  id: SpecialId;
  name: string;
  passive: boolean;
  cost: number; // generic mana, ignored when passive
  target: TargetKind;
  text: (n: number) => string;
  tax: number; // stat points a Mob gives up for having this move
}

export const SPECIALS: Record<SpecialId, Special> = {
  vibes: { id: 'vibes', name: 'Vibes', passive: true, cost: 0, target: 'none', text: () => 'Passive: no move, just vibes. Bigger stats instead.', tax: -1 },
  rally: { id: 'rally', name: 'Team Huddle', passive: false, cost: 1, target: 'none', text: (n) => `Your other Mobs get +${n} Power this turn.`, tax: 2 },
  heckle: { id: 'heckle', name: 'Heckle', passive: false, cost: 1, target: 'enemyMob', text: (n) => `An enemy Mob gets -${n + 2} Power this turn.`, tax: 1 },
  swarm: { id: 'swarm', name: 'Dogpile', passive: true, cost: 0, target: 'none', text: (n) => `Passive: +${n} Power for each other Mob of this species you have out.`, tax: 2 },
  draw: { id: 'draw', name: 'Snack Break', passive: false, cost: 2, target: 'none', text: () => 'Draw a card.', tax: 1 },
  mojo: { id: 'mojo', name: 'Side Hustle', passive: false, cost: 0, target: 'none', text: () => 'Tap this Mob: add 1 mana of any species. Helps other species get cast.', tax: 1 },
  sneeze: { id: 'sneeze', name: 'Big Sneeze', passive: false, cost: 3, target: 'enemyMob', text: (n) => `Blow an enemy Mob that costs ${n + 2} or less back to its owner's hand.`, tax: 2 },
  leech: { id: 'leech', name: 'Borrow (Forever)', passive: false, cost: 2, target: 'enemyMob', text: () => 'An enemy Mob loses 1 Power for good. This Mob gains 1 Power for good.', tax: 2 },
  mimic: { id: 'mimic', name: 'Copycat', passive: false, cost: 1, target: 'enemyMob', text: () => "This turn, this Mob's Power becomes an enemy Mob's Power, if that is higher.", tax: 1 },
  squash: { id: 'squash', name: 'Squash', passive: false, cost: 3, target: 'enemyMob', text: (n) => `Destroy an enemy Mob with ${n + 2} Power or less.`, tax: 2 },
  grow: { id: 'grow', name: 'Glow Up', passive: true, cost: 0, target: 'none', text: (n) => `Passive: at the end of your turn, +1 Power and +1 Defense (up to +${n * 2}).`, tax: 2 },
  lastword: { id: 'lastword', name: 'Last Words', passive: true, cost: 0, target: 'none', text: (n) => `Passive: when this dies, another of your Mobs gets +${n} Power and +${n} Defense.`, tax: 1 },
  tax: { id: 'tax', name: 'Audit', passive: false, cost: 1, target: 'none', text: () => 'Your opponent discards a random card.', tax: 1 },
  stare: { id: 'stare', name: 'The Stare', passive: false, cost: 1, target: 'enemyMob', text: () => "Tap an enemy Mob. It can't block this turn.", tax: 1 },
  hype: { id: 'hype', name: 'Hype Man', passive: false, cost: 1, target: 'ownMob', text: (n) => `Another of your Mobs gets +${n + 1} Power and +${n + 1} Defense this turn.`, tax: 1 },
  bodyguard: { id: 'bodyguard', name: 'Bodyguard', passive: true, cost: 0, target: 'none', text: (n) => `Passive: your other Mobs of a different species get +${Math.max(1, n - 1)} Defense.`, tax: 2 },
  zap: { id: 'zap', name: 'Zap', passive: false, cost: 2, target: 'enemyMob', text: (n) => `Deal ${n + 1} damage to an enemy Mob.`, tax: 2 },
  bonk: { id: 'bonk', name: 'Face Bonk', passive: false, cost: 1, target: 'none', text: (n) => `Deal ${n} damage to the other contestant.`, tax: 1 },
};

export const SPECIES: Record<SpeciesId, Species> = {
  human: { id: 'human', name: 'Humans', emoji: '🧑', color: '#ffcc4d', style: 'Team players. Buff and protect each other.', attackShare: 0.5, specials: ['rally', 'hype', 'bodyguard', 'draw', 'vibes'], land: { id: 'land-human', name: 'Strip Mall', flavor: 'Open 24 hours. Nobody knows who works here.' } },
  wizard: { id: 'wizard', name: 'Wizards', emoji: '🧙', color: '#b07cff', style: 'Fragile, but zap and bounce things.', attackShare: 0.45, specials: ['zap', 'sneeze', 'draw', 'grow', 'mojo'], land: { id: 'land-wizard', name: 'Leaky Wizard Tower', flavor: 'One bedroom, one bath, one portal.' } },
  alien: { id: 'alien', name: 'Aliens', emoji: '👽', color: '#8dff5a', style: 'Steal, copy, and lock down enemies.', attackShare: 0.5, specials: ['mimic', 'leech', 'sneeze', 'stare'], land: { id: 'land-alien', name: 'Crop Circle', flavor: 'The farmer has stopped asking questions.' } },
  goblin: { id: 'goblin', name: 'Goblins', emoji: '👺', color: '#ff9a3c', style: 'Cheap swarms that hit fast.', attackShare: 0.6, specials: ['swarm', 'mojo', 'bonk', 'vibes'], land: { id: 'land-goblin', name: 'Goblin Break Room', flavor: 'The fridge has a note: DO NOT EAT. Too late.' } },
  undead: { id: 'undead', name: 'Undead', emoji: '💀', color: '#7fd4ff', style: 'Grow over time and help when they fall.', attackShare: 0.5, specials: ['lastword', 'leech', 'grow', 'draw'], land: { id: 'land-undead', name: 'Haunted Cul-de-Sac', flavor: 'Great schools. Terrible neighbors.' } },
  critter: { id: 'critter', name: 'Critters', emoji: '🦝', color: '#ff7eb6', style: 'Pests that mess with your hand and theirs.', attackShare: 0.5, specials: ['tax', 'heckle', 'mojo', 'draw'], land: { id: 'land-critter', name: 'Dumpster Behind the Diner', flavor: 'Five stars from every raccoon in town.' } },
  construct: { id: 'construct', name: 'Constructs', emoji: '🤖', color: '#3fd9c8', style: 'Slow, huge walls that crush things.', attackShare: 0.45, specials: ['squash', 'bodyguard', 'vibes', 'grow'], land: { id: 'land-construct', name: 'Scrapyard', flavor: 'Everything here used to be a toaster.' } },
};

export const SPECIES_LIST: SpeciesId[] = ['human', 'wizard', 'alien', 'goblin', 'undead', 'critter', 'construct'];

export interface Creature {
  id: string; // matches public/art/<id>.webp
  name: string;
  species: SpeciesId;
  cost: number; // total mana
  power: number; // stat budget before the special-move tax and rarity
  emoji: string;
  flavor: string;
}

const C = (id: string, name: string, species: SpeciesId, cost: number, power: number, emoji: string, flavor: string): Creature => ({ id, name, species, cost, power, emoji, flavor });

export const CREATURES: Creature[] = [
  // Humans
  C('middle-manager', 'Middle Manager', 'human', 2, 4, '👔', "Let's circle back to that fireball."),
  C('wiki-guy', 'Guy Who Read One Wiki Article', 'human', 3, 5, '🤓', 'Actually, dragons are a type of lizard.'),
  C('deep-karen', 'Karen of the Deep', 'human', 4, 7, '💇', 'Wants to speak to the dungeon manager.'),
  C('gym-bro', 'Gym Bro', 'human', 3, 6, '💪', 'Never skips arm day. Always skips leg day.'),
  C('influencer', 'Dungeon Influencer', 'human', 2, 3, '🤳', "Don't forget to like and subscribe before you die."),
  C('mall-cop', 'Mall Cop', 'human', 1, 2, '👮', 'Patrols the dungeon on a wobbly scooter.'),
  C('grandma-knitter', 'Grandma Knits', 'human', 2, 5, '👵', 'Knitted chainmail. Very itchy. Very strong.'),
  C('pizza-guy', 'Lost Pizza Guy', 'human', 1, 2, '🍕', 'Thirty minutes or it is free. It has been six days.'),
  C('camp-counselor', 'Camp Counselor', 'human', 3, 6, '📣', 'Who is ready for a TRUST FALL into the pit?'),
  C('dad-bbq', 'BBQ Dad', 'human', 4, 7, '🍖', "Hi hungry, I'm Dad."),
  // Wizards
  C('sneezeomancer', 'Sneezeomancer', 'wizard', 2, 3, '🤧', 'Knows one spell. It is "achoo".'),
  C('lost-apprentice', 'Apprentice Who Lost the Manual', 'wizard', 1, 1, '📕', 'The book was upside down the whole time.'),
  C('microwave-mage', 'Microwave Mage', 'wizard', 3, 6, '🍿', 'Popcorn setting: apocalypse.'),
  C('hat-wizard', 'Big Hat Wizard', 'wizard', 4, 7, '🎩', 'The hat is the real wizard.'),
  C('toad-witch', 'Toad Witch', 'wizard', 2, 4, '🐸', 'The toad makes all the decisions.'),
  C('crystal-scammer', 'Crystal Scammer', 'wizard', 2, 3, '🔮', 'This rock cures debt. Trust.'),
  C('wifi-sorcerer', 'Wi-Fi Sorcerer', 'wizard', 3, 6, '📶', 'One bar. Casting anyway.'),
  C('bubble-mage', 'Bubble Mage', 'wizard', 1, 2, '🫧', 'Every problem fits in a bubble if you try.'),
  C('nap-warlock', 'Nap Warlock', 'wizard', 5, 10, '😴', 'Casting Zzz. It is super effective.'),
  C('chef-enchanter', 'Chef Enchanter', 'wizard', 4, 7, '👨‍🍳', 'The soup is alive and it has opinions.'),
  // Aliens
  C('zorp-tourist', 'Tourist From Zorp', 'alien', 2, 4, '📸', 'Five stars. Would get probed again.'),
  C('probe-enthusiast', 'Probe Enthusiast', 'alien', 3, 6, '🛸', 'It is for science. Mostly.'),
  C('blob-diplomat', 'Blob Diplomat', 'alien', 2, 3, '🫠', 'Comes in peace. Leaves in pieces.'),
  C('ufo-learner', 'Student Saucer Driver', 'alien', 1, 2, '🚧', 'Has hit four cows and a moon.'),
  C('cowabducter', 'Cow Abductor', 'alien', 4, 8, '🐄', 'The cow is not impressed.'),
  C('space-intern', 'Space Intern', 'alien', 1, 1, '📋', 'Unpaid in eleven galaxies.'),
  C('tentacle-dj', 'Tentacle DJ', 'alien', 3, 7, '🎧', 'Drops the beat. And three other things.'),
  C('guidebook-alien', 'Guidebook Alien', 'alien', 2, 4, '📖', 'Earth greeting: "Yeet the cone."'),
  C('antenna-gossip', 'Antenna Gossip', 'alien', 2, 3, '📡', 'Picks up every rumor in 40 light years.'),
  C('mothership-mom', 'Mothership Mom', 'alien', 5, 10, '🛸', 'Do not make her turn this ship around.'),
  // Goblins
  C('goblin-intern', 'Goblin Intern', 'goblin', 1, 2, '☕', 'Seventeen coffees. Zero breaks.'),
  C('goblin-hr', 'Goblin HR Department', 'goblin', 3, 4, '📝', 'Your complaint has been filed. In the fire.'),
  C('goblin-ceo', 'Goblin CEO', 'goblin', 5, 8, '👑', 'Pays himself in shiny rocks.'),
  C('goblin-mechanic', 'Goblin Mechanic', 'goblin', 2, 4, '🔧', 'It worked before he fixed it.'),
  C('goblin-skater', 'Goblin Skater', 'goblin', 1, 2, '🛹', 'Kickflipped over a trap. Mostly.'),
  C('goblin-chef', 'Goblin Chef', 'goblin', 2, 3, '🍲', "Don't ask what is in the stew."),
  C('goblin-bard', 'Goblin Bard', 'goblin', 2, 3, '🪕', 'Three strings. All out of tune.'),
  C('goblin-hoarder', 'Goblin Hoarder', 'goblin', 3, 5, '🗑️', 'Might need that broken spoon someday.'),
  C('goblin-twins', 'Goblins in a Trench Coat', 'goblin', 3, 6, '🧥', 'Totally one tall adult. Nothing to see.'),
  C('goblin-goalie', 'Goblin Goalie', 'goblin', 4, 6, '🥅', 'Blocked a fireball with a frying pan.'),
  // Undead
  C('back-pain-skeleton', 'Skeleton With Back Pain', 'undead', 2, 4, '🦴', 'Died 400 years ago. Back still hurts.'),
  C('zombie-barista', 'Zombie Barista', 'undead', 3, 5, '🧟', 'Latte art: brains. Again.'),
  C('ghost-landlord', 'Ghost Landlord', 'undead', 4, 7, '👻', 'Rent is due. Forever.'),
  C('mummy-unraveling', 'Unraveling Mummy', 'undead', 2, 4, '🐈', 'The cat started it.'),
  C('vampire-dentist', 'Vampire Dentist', 'undead', 3, 5, '🦷', 'Flossing is for mortals.'),
  C('skeleton-band', 'Rib Xylophone Skeleton', 'undead', 2, 3, '🎶', 'Plays himself. Literally.'),
  C('zombie-jogger', 'Zombie Jogger', 'undead', 1, 2, '🏃', 'Personal best: 0.2 miles per hour.'),
  C('lich-gamer', 'Lich Gamer', 'undead', 5, 9, '🎮', 'Has not slept since the 1300s.'),
  C('banshee-singer', 'Opera Banshee', 'undead', 4, 6, '🎤', 'Hits notes that crack walls.'),
  C('bone-dog', 'Good Bone Boy', 'undead', 1, 2, '🐕', 'Who is a good skeleton? He is.'),
  // Critters
  C('raccoon-accountant', 'Raccoon Accountant', 'critter', 2, 3, '🦝', 'If it was on sale, it is basically free.'),
  C('tax-possum', 'Tax Possum', 'critter', 1, 1, '💼', 'Plays dead every April.'),
  C('pigeon-mailman', 'Pigeon Mail Carrier', 'critter', 1, 2, '🐦', 'Delivers 30% of letters. Eats the rest.'),
  C('squirrel-thief', 'Squirrel Burglar', 'critter', 2, 4, '🐿️', 'Acorns, coins, your car keys. All his.'),
  C('rat-chef', 'Food Truck Rat', 'critter', 3, 6, '🐀', 'Five-star food truck. Zero health inspections.'),
  C('frog-lifeguard', 'Frog Lifeguard', 'critter', 2, 4, '🐸', 'No running near the lava.'),
  C('snail-courier', 'Jetpack Snail', 'critter', 3, 6, '🐌', 'Rocket powered. Still late.'),
  C('cat-overlord', 'Cat Overlord', 'critter', 4, 8, '🐈‍⬛', 'Knocks your best card off the table.'),
  C('goose-bouncer', 'Goose Bouncer', 'critter', 3, 7, '🪿', 'You are not on the list. Honk.'),
  C('hamster-wheel', 'Hamster Power Plant', 'critter', 2, 3, '🐹', 'Powers the whole dungeon. Needs a raise.'),
  // Constructs
  C('vending-machine', 'Haunted Vending Machine', 'construct', 5, 11, '🥤', 'Takes your coin. Keeps your soul.'),
  C('robovac-of-doom', 'Robo-Vac of Doom', 'construct', 6, 12, '🧹', 'Cleans the floor. And the enemies.'),
  C('toaster-knight', 'Toaster Knight', 'construct', 3, 6, '🍞', 'For honor! And bagels.'),
  C('printer-golem', 'Printer Golem', 'construct', 4, 8, '🖨️', 'Paper jam. Again. Forever.'),
  C('traffic-cone-golem', 'Traffic Cone Golem', 'construct', 3, 7, '🚧', 'Lane closed. Permanently.'),
  C('lawnmower-dragon', 'Lawnmower Dragon', 'construct', 5, 10, '🐉', 'Breathes grass clippings.'),
  C('furniture-mimic', 'Flat-Pack Mimic', 'construct', 4, 7, '📦', 'Some assembly required. Some biting too.'),
  C('arcade-cabinet', 'Arcade Cabinet', 'construct', 3, 6, '🕹️', 'Insert coin to continue living.'),
  C('washing-machine', 'Washing Machine Monster', 'construct', 4, 8, '🧦', 'Eats one sock from every pair.'),
  C('fridge-titan', 'Fridge Titan', 'construct', 6, 13, '🧊', 'Covered in magnets. Protects the leftovers.'),
];

export const CREATURE_BY_ID: Record<string, Creature> = Object.fromEntries(CREATURES.map((c) => [c.id, c]));

/** Old creature ids from earlier saves, mapped to their current id. */
export const RENAMED_CREATURES: Record<string, string> = { 'roomba-of-doom': 'robovac-of-doom' };

// Roll 3 picks a title. Rarer cards reach further into the fancy end.
export const TITLES: string[] = [
  'the Unremarkable', 'Who Is Just Visiting', 'From Accounting', 'the Mildly Damp', 'of Tuesday',
  'Who Forgot Their Lunch', 'the Lukewarm', 'With a Coupon', 'on Their Lunch Break', 'Who Read the Terms',
  'the Main Character', 'of Unspoken Rizz', 'the Aura Farmer', 'Who Touched Grass Once', 'Who Thinks About Rome',
  'the Delulu', 'Employee of the Month', 'of the Deep', 'No Cap', 'the Very Demure',
  'Who Ate and Left No Crumbs', 'of Infinite Side Quests', 'the Final Boss', 'Who Has Seen Things', 'the Legend Fr Fr',
];

export type QuirkId = 'none' | 'tough' | 'sturdy' | 'quick' | 'thrifty' | 'snacker';
export interface Quirk { id: QuirkId; text: string }
export const QUIRKS: Quirk[] = [
  { id: 'none', text: '' },
  { id: 'tough', text: 'Quirk: +1 Power.' },
  { id: 'sturdy', text: 'Quirk: +1 Defense.' },
  { id: 'quick', text: 'Quirk: can attack the turn it comes out.' },
  { id: 'thrifty', text: 'Quirk: costs 1 less (never below 1).' },
  { id: 'snacker', text: 'Quirk: when it hits the other contestant, you gain 1 life.' },
];

export type RarityId = 0 | 1 | 2 | 3 | 4 | 5;
// statBonus: added to a Mob's stat total. points: rarity points it uses in a fight's budget.
export const RARITIES = [
  { id: 0, name: 'Common', color: '#9aa0ad', dust: 5, points: 1, statBonus: -1, shout: 'Common. Mid, but loyal.' },
  { id: 1, name: 'Uncommon', color: '#4fd27a', dust: 15, points: 2, statBonus: 0, shout: 'Uncommon! Lowkey fire.' },
  { id: 2, name: 'Rare', color: '#4aa8ff', dust: 50, points: 3, statBonus: 1, shout: 'Rare! It is giving: power.' },
  { id: 3, name: 'Epic', color: '#b66bff', dust: 200, points: 5, statBonus: 2, shout: 'EPIC. Ate.' },
  { id: 4, name: 'Legendary', color: '#ff9c2a', dust: 800, points: 7, statBonus: 3, shout: 'LEGENDARY. No cap.' },
  { id: 5, name: 'Mythic', color: '#ff4fd8', dust: 3000, points: 10, statBonus: 5, shout: 'MYTHIC?! Aura +1,000,000.' },
] as const;

// ---- Spells (one-shot cards) and Gadgets (stay out and make mana of any species) ----
export type SpellEffect =
  | 'buffOne' // your Mob gets +n Power for good
  | 'buffWeakest' // your weakest Mob gets +n Power and +n Defense for good
  | 'draw' // draw n
  | 'heal' // gain n life
  | 'buffAll' // all your Mobs +n Defense for good
  | 'ritual' // add n mana of any species this turn
  | 'pizza' // you draw n, opponent draws 1
  | 'damage' // deal n damage to an enemy Mob
  | 'bounce' // return an enemy Mob to its owner's hand
  | 'tapDown'; // tap an enemy Mob

export interface SpellTemplate {
  id: string;
  name: string;
  cost: number; // generic mana
  base: number;
  effect: SpellEffect;
  target: TargetKind;
  emoji: string;
  flavor: string;
}

export const SPELLS: SpellTemplate[] = [
  { id: 'rubber-chicken-sword', name: 'Rubber Chicken Sword', cost: 2, base: 2, effect: 'buffOne', target: 'ownMob', emoji: '🐔', flavor: 'Squeaks menacingly.' },
  { id: 'main-character-hoodie', name: 'Main Character Hoodie', cost: 3, base: 3, effect: 'buffOne', target: 'ownMob', emoji: '🧥', flavor: 'The plot armor is real.' },
  { id: 'participation-trophy', name: 'Participation Trophy', cost: 1, base: 1, effect: 'buffWeakest', target: 'none', emoji: '🏆', flavor: 'Everyone is a winner. Especially the weakest.' },
  { id: 'suspicious-burrito', name: 'Suspicious Burrito', cost: 2, base: 1, effect: 'draw', target: 'none', emoji: '🌯', flavor: 'Found it on the floor. Still warm.' },
  { id: 'touch-grass', name: 'Touch Grass', cost: 1, base: 3, effect: 'heal', target: 'none', emoji: '🌱', flavor: 'Doctors hate this one trick.' },
  { id: 'girl-dinner', name: 'Snack Plate Dinner', cost: 3, base: 1, effect: 'buffAll', target: 'none', emoji: '🧀', flavor: 'Cheese, three grapes, one pickle. Balanced.' },
  { id: 'energy-drink', name: 'Sus Energy Drink', cost: 0, base: 1, effect: 'ritual', target: 'none', emoji: '🥫', flavor: 'Contains 900% of your daily jitters.' },
  { id: 'free-pizzas', name: '8 Free Pizzas', cost: 3, base: 2, effect: 'pizza', target: 'none', emoji: '🍕', flavor: 'Nobody ordered them. Everybody eats.' },
  { id: 'banana-peel', name: 'Banana Peel', cost: 1, base: 2, effect: 'damage', target: 'enemyMob', emoji: '🍌', flavor: 'A classic for a reason.' },
  { id: 'canon-event', name: "Don't Interfere", cost: 2, base: 0, effect: 'bounce', target: 'enemyMob', emoji: '🕸️', flavor: 'It is a canon event. Go home.' },
  { id: 'wet-floor', name: 'Fake Wet Floor Sign', cost: 0, base: 0, effect: 'tapDown', target: 'enemyMob', emoji: '⚠️', flavor: 'The floor is not wet. They slip anyway.' },
];
export const SPELL_BY_ID: Record<string, SpellTemplate> = Object.fromEntries(SPELLS.map((c) => [c.id, c]));

export function spellText(t: SpellTemplate, n: number): string {
  switch (t.effect) {
    case 'buffOne': return `Give one of your Mobs +${n} Power for good.`;
    case 'buffWeakest': return `Your weakest Mob gets +${n} Power and +${n} Defense for good.`;
    case 'draw': return `Draw ${n + 1} cards.`;
    case 'heal': return `Gain ${n} life.`;
    case 'buffAll': return `All your Mobs get +${n} Defense for good.`;
    case 'ritual': return `Add ${n + 1} mana of any species this turn.`;
    case 'pizza': return `You draw ${n}, your opponent draws 1.`;
    case 'damage': return `Deal ${n} damage to an enemy Mob.`;
    case 'bounce': return "Send an enemy Mob back to its owner's hand.";
    case 'tapDown': return "Tap an enemy Mob. It can't block this turn.";
  }
}

export interface GadgetTemplate { id: string; name: string; cost: number; makes: number; emoji: string; flavor: string }
export const GADGETS: GadgetTemplate[] = [
  { id: 'pet-rock', name: 'Pet Rock of Plenty', cost: 1, makes: 1, emoji: '🪨', flavor: 'Does nothing. Somehow pays the bills.' },
  { id: 'extension-cord', name: 'Sketchy Extension Cord', cost: 2, makes: 2, emoji: '🔌', flavor: 'Seven power strips deep. Totally safe.' },
  { id: 'lucky-penny', name: 'Lucky Penny Jar', cost: 2, makes: 1, emoji: '🫙', flavor: 'Mostly pennies. One button. A tooth?' },
];
export const GADGET_BY_ID: Record<string, GadgetTemplate> = Object.fromEntries(GADGETS.map((c) => [c.id, c]));

// ---- Idle managers: earn Hype. Every level-up you buy gives Sparks (story energy). ----
export interface ManagerDef { id: string; name: string; emoji: string; rate: number; baseCost: number; xp: number; sparks: number; art: string }
export const MANAGERS: ManagerDef[] = [
  { id: 'intern', name: 'Goblin Intern', emoji: '☕', rate: 0.5, baseCost: 40, xp: 2, sparks: 1, art: 'goblin-intern' },
  { id: 'raccoon', name: 'Raccoon Accountant', emoji: '🦝', rate: 3, baseCost: 400, xp: 4, sparks: 2, art: 'raccoon-accountant' },
  { id: 'barista', name: 'Zombie Barista', emoji: '🧟', rate: 12, baseCost: 3000, xp: 6, sparks: 3, art: 'zombie-barista' },
  { id: 'vending', name: 'Haunted Vending Machine', emoji: '🥤', rate: 50, baseCost: 20000, xp: 8, sparks: 4, art: 'vending-machine' },
  { id: 'lich', name: 'Lich Gamer', emoji: '🎮', rate: 200, baseCost: 120000, xp: 10, sparks: 5, art: 'lich-gamer' },
  { id: 'fridge', name: 'Fridge Titan', emoji: '🧊', rate: 900, baseCost: 800000, xp: 12, sparks: 6, art: 'fridge-titan' },
];

export const TAP_UPGRADE = { name: 'Louder Fans', baseCost: 25, growth: 1.6, sparks: 2 };

// ---- Story ----
// Each fight has a rarity-point budget and can lock which species are allowed.
export interface FightRule {
  name: string;
  budget: number; // max total rarity points of the non-land cards in your deck
  species?: SpeciesId[]; // only these species' Mobs (and lands) allowed
  maxRarity?: RarityId; // no card above this rarity
  maxSpecies?: number; // at most this many different species in your deck
  foe: SpeciesId[]; // opponent deck species
  foeLevel: number;
  boss?: string; // creature id of a boss card the foe always starts with in hand
}

export interface ChapterDef { id: number; name: string; blurb: string; fights: FightRule[] }

export const CHAPTERS: ChapterDef[] = [
  { id: 1, name: 'Floor 1: The Open Office', blurb: 'Goblins in ties have taken over the cubicles.', fights: [
    { name: 'Orientation Day', budget: 40, foe: ['goblin'], foeLevel: 1 },
    { name: 'Humans Only: Team Building', budget: 45, species: ['human'], foe: ['goblin'], foeLevel: 1 },
    { name: 'The Copier Room', budget: 50, foe: ['goblin', 'construct'], foeLevel: 2 },
    { name: 'Goblins Only: Union Meeting', budget: 50, species: ['goblin'], foe: ['human'], foeLevel: 2 },
    { name: 'Commons Only: Budget Cuts', budget: 60, maxRarity: 0, foe: ['goblin', 'human'], foeLevel: 3 },
    { name: 'BOSS: Goblin CEO', budget: 60, foe: ['goblin'], foeLevel: 4, boss: 'goblin-ceo' },
  ] },
  { id: 2, name: 'Floor 2: The Haunted Food Court', blurb: 'The undead run every stall. The lines never move.', fights: [
    { name: 'Lunch Rush', budget: 55, foe: ['undead'], foeLevel: 5 },
    { name: 'Critters Only: Health Inspection', budget: 55, species: ['critter'], foe: ['undead'], foeLevel: 5 },
    { name: 'Two Species Max: Combo Meal', budget: 60, maxSpecies: 2, foe: ['undead', 'critter'], foeLevel: 6 },
    { name: 'Undead Only: Graveyard Shift', budget: 60, species: ['undead'], foe: ['critter'], foeLevel: 6 },
    { name: 'Rares and Below: Value Menu', budget: 65, maxRarity: 2, foe: ['undead', 'critter'], foeLevel: 7 },
    { name: 'BOSS: Ghost Landlord', budget: 65, foe: ['undead'], foeLevel: 8, boss: 'ghost-landlord' },
  ] },
  { id: 3, name: 'Floor 3: The Wizard Laundromat', blurb: 'Every dryer is enchanted. None of them dry.', fights: [
    { name: 'Spin Cycle', budget: 65, foe: ['wizard'], foeLevel: 9 },
    { name: 'Wizards Only: Wand-Off', budget: 65, species: ['wizard'], foe: ['human'], foeLevel: 9 },
    { name: 'Lost Sock Hunt', budget: 70, foe: ['wizard', 'human'], foeLevel: 10 },
    { name: 'Humans Only: Fold Your Own', budget: 70, species: ['human'], foe: ['wizard'], foeLevel: 11 },
    { name: 'Commons and Uncommons: Coin Op', budget: 75, maxRarity: 1, foe: ['wizard', 'human'], foeLevel: 11 },
    { name: 'BOSS: Big Hat Wizard', budget: 75, foe: ['wizard'], foeLevel: 12, boss: 'hat-wizard' },
  ] },
  { id: 4, name: 'Floor 4: The Alien Parking Lot', blurb: 'Tourists from Zorp parked across six spaces.', fights: [
    { name: 'Double Parked', budget: 75, foe: ['alien'], foeLevel: 13 },
    { name: 'Constructs Only: Tow Truck', budget: 75, species: ['construct'], foe: ['wizard'], foeLevel: 14 },
    { name: 'Meter Maid Mayhem', budget: 80, foe: ['alien', 'construct'], foeLevel: 15 },
    { name: 'Aliens Only: Space Valet', budget: 80, species: ['alien'], foe: ['construct'], foeLevel: 15 },
    { name: 'Epic and Below: Compact Cars', budget: 85, maxRarity: 3, foe: ['alien', 'construct'], foeLevel: 16 },
    { name: 'BOSS: Mothership Mom', budget: 85, foe: ['alien'], foeLevel: 18, boss: 'mothership-mom' },
  ] },
  { id: 5, name: 'Floor 5: The Flooded Basement', blurb: 'Something down here wants your boat.', fights: [
    { name: 'Wet Socks', budget: 85, foe: ['construct', 'critter'], foeLevel: 19 },
    { name: 'Undead Only: Swamp Things', budget: 85, species: ['undead'], foe: ['construct'], foeLevel: 20 },
    { name: 'Sump Pump Showdown', budget: 90, foe: ['construct', 'undead'], foeLevel: 21 },
    { name: 'Critters Only: Rat Race', budget: 90, species: ['critter'], foe: ['construct', 'undead'], foeLevel: 22 },
    { name: 'Anything Goes', budget: 100, foe: ['construct', 'critter', 'undead'], foeLevel: 24 },
    { name: 'BOSS: Robo-Vac of Doom', budget: 100, foe: ['construct'], foeLevel: 26, boss: 'robovac-of-doom' },
  ] },
  { id: 6, name: 'Floor 6: The Rooftop Afterparty', blurb: 'Everyone who lost on the way up is here. They want a rematch.', fights: [
    { name: 'Velvet Rope', budget: 100, foe: ['human', 'goblin'], foeLevel: 26 },
    { name: 'Wizards and Aliens Only: Cosmic DJ Set', budget: 100, species: ['wizard', 'alien'], foe: ['undead'], foeLevel: 27 },
    { name: 'Two Species Max: Plus-Ones', budget: 105, maxSpecies: 2, foe: ['alien', 'wizard'], foeLevel: 27 },
    { name: 'Goblins Only: Open Bar', budget: 105, species: ['goblin'], foe: ['critter', 'human'], foeLevel: 28 },
    { name: 'Legendary and Below: Dress Code', budget: 110, maxRarity: 4, foe: ['undead', 'construct'], foeLevel: 29 },
    { name: 'BOSS: Lich Gamer', budget: 110, foe: ['undead'], foeLevel: 30, boss: 'lich-gamer' },
  ] },
];

export const SPARKS_PER_FIGHT = 5;
/** Beaten bosses can be fought again, harder, for bonus rewards. */
export const REMATCH_LEVELS = 8;
export function rematchRule(rule: FightRule): FightRule {
  return { ...rule, name: `Rematch: ${rule.name.replace(/^BOSS: /, '')}`, foeLevel: rule.foeLevel + REMATCH_LEVELS, budget: rule.budget + 10 };
}
export const PACK_PRICE = 200;
/** Story opponents start with less life on the early floors, so new players get a gentler start. */
export const FOE_LIFE_BY_FLOOR = [18, 20, 22, 25, 25, 25];
export function foeLife(chapter: number): number { return FOE_LIFE_BY_FLOOR[chapter] ?? 25; }
