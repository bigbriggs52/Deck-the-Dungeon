// All game content lives here: species, creatures, abilities, consumables, maps, managers, story.
// Everything is original to Deck the Dungeon.

export type SpeciesId = 'human' | 'wizard' | 'alien' | 'goblin' | 'undead' | 'critter' | 'construct';

export interface Species {
  id: SpeciesId;
  name: string;
  emoji: string;
  color: string; // glow / accent
  style: string;
  abilities: AbilityId[]; // pool rolled from
}

export type AbilityId =
  | 'none'
  | 'rally' // other own Mobs here +n
  | 'heckle' // enemy Mobs here -n
  | 'swarm' // +n for each other own Mob of the same species in play (ongoing)
  | 'draw' // draw a card
  | 'mojo' // +1 Mojo next turn
  | 'sneeze' // push a random enemy Mob here to another map
  | 'leech' // steal 1 Power from each enemy Mob here
  | 'mimic' // power becomes the strongest enemy Mob's power here, if higher
  | 'squash' // destroy the weakest enemy Mob here
  | 'grow' // +n at the end of each turn
  | 'lastword' // when destroyed, a random own Mob gets +n*2
  | 'tax' // opponent discards a random card
  | 'stare'; // enemy Mobs here can't be moved and lose 1 when played here

export interface Ability {
  id: AbilityId;
  name: string;
  text: (n: number) => string;
  tax: number; // power cost of having this ability
}

export const ABILITIES: Record<AbilityId, Ability> = {
  none: { id: 'none', name: 'Vibes', text: () => 'No ability. Just vibes (+1 Power).', tax: -1 },
  rally: { id: 'rally', name: 'Team Huddle', text: (n) => `On reveal: your other Mobs here get +${n}.`, tax: 2 },
  heckle: { id: 'heckle', name: 'Heckle', text: (n) => `On reveal: enemy Mobs here get -${n}.`, tax: 2 },
  swarm: { id: 'swarm', name: 'Swarm', text: (n) => `Ongoing: +${n} for each of your other Mobs of this species in play.`, tax: 2 },
  draw: { id: 'draw', name: 'Snack Break', text: () => 'On reveal: draw a card.', tax: 1 },
  mojo: { id: 'mojo', name: 'Side Hustle', text: () => 'On reveal: +1 Mojo next turn.', tax: 1 },
  sneeze: { id: 'sneeze', name: 'Big Sneeze', text: () => 'On reveal: blow a random enemy Mob here to another map.', tax: 2 },
  leech: { id: 'leech', name: 'Borrow (Forever)', text: () => 'On reveal: steal 1 Power from each enemy Mob here.', tax: 2 },
  mimic: { id: 'mimic', name: 'Copycat', text: () => "On reveal: copy the strongest enemy Mob here's Power, if higher.", tax: 2 },
  squash: { id: 'squash', name: 'Squash', text: () => 'On reveal: destroy the weakest enemy Mob here.', tax: 4 },
  grow: { id: 'grow', name: 'Glow Up', text: (n) => `End of turn: +${n} Power.`, tax: 3 },
  lastword: { id: 'lastword', name: 'Last Words', text: (n) => `When destroyed: a random Mob of yours gets +${n * 2}.`, tax: 1 },
  tax: { id: 'tax', name: 'Audit', text: () => 'On reveal: your opponent discards a random card.', tax: 2 },
  stare: { id: 'stare', name: 'The Stare', text: () => "Ongoing: enemy Mobs played here after this lose 1 and can't move.", tax: 2 },
};

export const SPECIES: Record<SpeciesId, Species> = {
  human: { id: 'human', name: 'Humans', emoji: '🧑', color: '#ffcc4d', style: 'Steady, buff each other', abilities: ['rally', 'heckle', 'draw', 'none'] },
  wizard: { id: 'wizard', name: 'Wizards', emoji: '🧙', color: '#b07cff', style: 'Big spells, risky', abilities: ['sneeze', 'grow', 'draw', 'heckle'] },
  alien: { id: 'alien', name: 'Aliens', emoji: '👽', color: '#8dff5a', style: 'Copy and swap', abilities: ['mimic', 'leech', 'sneeze', 'none'] },
  goblin: { id: 'goblin', name: 'Goblins', emoji: '👺', color: '#ff9a3c', style: 'Swarm, cheap', abilities: ['swarm', 'mojo', 'stare', 'none'] },
  undead: { id: 'undead', name: 'Undead', emoji: '💀', color: '#7fd4ff', style: 'Come back stronger', abilities: ['lastword', 'grow', 'leech', 'none'] },
  critter: { id: 'critter', name: 'Critters', emoji: '🦝', color: '#ff7eb6', style: 'Sneaky pests', abilities: ['tax', 'mojo', 'heckle', 'draw'] },
  construct: { id: 'construct', name: 'Constructs', emoji: '🤖', color: '#3fd9c8', style: 'Slow and huge', abilities: ['squash', 'none', 'rally', 'grow'] },
};

export const SPECIES_LIST: SpeciesId[] = ['human', 'wizard', 'alien', 'goblin', 'undead', 'critter', 'construct'];

export interface Creature {
  id: string; // matches public/art/<id>.webp
  name: string;
  species: SpeciesId;
  cost: number;
  power: number; // before ability tax and rarity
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
  C('grandma-knitter', 'Grandma Knits', 'human', 2, 4, '👵', 'Knitted chainmail. Very itchy. Very strong.'),
  C('pizza-guy', 'Lost Pizza Guy', 'human', 1, 2, '🍕', 'Thirty minutes or it is free. It has been six days.'),
  C('camp-counselor', 'Camp Counselor', 'human', 3, 5, '📣', 'Who is ready for a TRUST FALL into the pit?'),
  C('dad-bbq', 'BBQ Dad', 'human', 4, 7, '🍖', "Hi hungry, I'm Dad."),
  // Wizards
  C('sneezeomancer', 'Sneezeomancer', 'wizard', 2, 3, '🤧', 'Knows one spell. It is "achoo".'),
  C('lost-apprentice', 'Apprentice Who Lost the Manual', 'wizard', 1, 1, '📕', 'The book was upside down the whole time.'),
  C('microwave-mage', 'Microwave Mage', 'wizard', 3, 5, '🍿', 'Popcorn setting: apocalypse.'),
  C('hat-wizard', 'Big Hat Wizard', 'wizard', 4, 7, '🎩', 'The hat is the real wizard.'),
  C('toad-witch', 'Toad Witch', 'wizard', 2, 4, '🐸', 'The toad makes all the decisions.'),
  C('crystal-scammer', 'Crystal Scammer', 'wizard', 2, 3, '🔮', 'This rock cures debt. Trust.'),
  C('wifi-sorcerer', 'Wi-Fi Sorcerer', 'wizard', 3, 5, '📶', 'One bar. Casting anyway.'),
  C('bubble-mage', 'Bubble Mage', 'wizard', 1, 2, '🫧', 'Every problem fits in a bubble if you try.'),
  C('nap-warlock', 'Nap Warlock', 'wizard', 5, 9, '😴', 'Casting Zzz. It is super effective.'),
  C('chef-enchanter', 'Chef Enchanter', 'wizard', 4, 6, '👨‍🍳', 'The soup is alive and it has opinions.'),
  // Aliens
  C('zorp-tourist', 'Tourist From Zorp', 'alien', 2, 4, '📸', 'Five stars. Would get probed again.'),
  C('probe-enthusiast', 'Probe Enthusiast', 'alien', 3, 5, '🛸', 'It is for science. Mostly.'),
  C('blob-diplomat', 'Blob Diplomat', 'alien', 2, 3, '🫠', 'Comes in peace. Leaves in pieces.'),
  C('ufo-learner', 'Student Saucer Driver', 'alien', 1, 2, '🚧', 'Has hit four cows and a moon.'),
  C('cowabducter', 'Cow Abductor', 'alien', 4, 7, '🐄', 'The cow is not impressed.'),
  C('space-intern', 'Space Intern', 'alien', 1, 1, '📋', 'Unpaid in eleven galaxies.'),
  C('tentacle-dj', 'Tentacle DJ', 'alien', 3, 6, '🎧', 'Drops the beat. And three other things.'),
  C('guidebook-alien', 'Guidebook Alien', 'alien', 2, 4, '📖', 'Earth greeting: "Yeet the cone."'),
  C('antenna-gossip', 'Antenna Gossip', 'alien', 2, 3, '📡', 'Picks up every rumor in 40 light years.'),
  C('mothership-mom', 'Mothership Mom', 'alien', 5, 9, '🛸', 'Do not make her turn this ship around.'),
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
  C('squirrel-thief', 'Squirrel Burglar', 'critter', 2, 3, '🐿️', 'Acorns, coins, your car keys. All his.'),
  C('rat-chef', 'Food Truck Rat', 'critter', 3, 5, '🐀', 'Five-star food truck. Zero health inspections.'),
  C('frog-lifeguard', 'Frog Lifeguard', 'critter', 2, 4, '🐸', 'No running near the lava.'),
  C('snail-courier', 'Jetpack Snail', 'critter', 3, 5, '🐌', 'Rocket powered. Still late.'),
  C('cat-overlord', 'Cat Overlord', 'critter', 4, 7, '🐈‍⬛', 'Knocks your best card off the table.'),
  C('goose-bouncer', 'Goose Bouncer', 'critter', 3, 6, '🪿', 'You are not on the list. Honk.'),
  C('hamster-wheel', 'Hamster Power Plant', 'critter', 2, 3, '🐹', 'Powers the whole dungeon. Needs a raise.'),
  // Constructs
  C('vending-machine', 'Haunted Vending Machine', 'construct', 5, 9, '🥤', 'Takes your coin. Keeps your soul.'),
  C('robovac-of-doom', 'Robo-Vac of Doom', 'construct', 6, 10, '🧹', 'Cleans the floor. And the enemies.'),
  C('toaster-knight', 'Toaster Knight', 'construct', 3, 5, '🍞', 'For honor! And bagels.'),
  C('printer-golem', 'Printer Golem', 'construct', 4, 7, '🖨️', 'Paper jam. Again. Forever.'),
  C('traffic-cone-golem', 'Traffic Cone Golem', 'construct', 3, 6, '🚧', 'Lane closed. Permanently.'),
  C('lawnmower-dragon', 'Lawnmower Dragon', 'construct', 5, 8, '🐉', 'Breathes grass clippings.'),
  C('furniture-mimic', 'Flat-Pack Mimic', 'construct', 4, 6, '📦', 'Some assembly required. Some biting too.'),
  C('arcade-cabinet', 'Arcade Cabinet', 'construct', 3, 5, '🕹️', 'Insert coin to continue living.'),
  C('washing-machine', 'Washing Machine Monster', 'construct', 4, 7, '🧦', 'Eats one sock from every pair.'),
  C('fridge-titan', 'Fridge Titan', 'construct', 6, 11, '🧊', 'Covered in magnets. Protects the leftovers.'),
];

export const CREATURE_BY_ID: Record<string, Creature> = Object.fromEntries(CREATURES.map((c) => [c.id, c]));

/** Old creature ids from earlier saves, mapped to their current id. */
export const RENAMED_CREATURES: Record<string, string> = { 'roomba-of-doom': 'robovac-of-doom' };

// Roll 3 picks a title. Lower rolls give plainer titles; 90+ gives the fancy ones.
export const TITLES: string[] = [
  'the Unremarkable', 'Who Is Just Visiting', 'From Accounting', 'the Mildly Damp', 'of Tuesday',
  'Who Forgot Their Lunch', 'the Lukewarm', 'With a Coupon', 'on Their Lunch Break', 'Who Read the Terms',
  'the Main Character', 'of Unspoken Rizz', 'the Aura Farmer', 'Who Touched Grass Once', 'Who Thinks About Rome',
  'the Delulu', 'Employee of the Month', 'of the Deep', 'No Cap', 'the Very Demure',
  'Who Ate and Left No Crumbs', 'of Infinite Side Quests', 'the Final Boss', 'Who Has Seen Things', 'the Legend Fr Fr',
];

export type QuirkId = 'none' | 'tough' | 'earlybird' | 'closer' | 'breakroom' | 'homebody';
export interface Quirk { id: QuirkId; text: string }
export const QUIRKS: Quirk[] = [
  { id: 'none', text: '' },
  { id: 'tough', text: 'Quirk: +1 Power.' },
  { id: 'earlybird', text: 'Quirk: costs 1 less on turns 1-3.' },
  { id: 'closer', text: 'Quirk: +2 Power if played on turn 7 or 8.' },
  { id: 'breakroom', text: 'Quirk: +2 Power at The Break Room.' },
  { id: 'homebody', text: 'Quirk: +1 Power if it is your only Mob on its map.' },
];

export type RarityId = 0 | 1 | 2 | 3 | 4 | 5;
export const RARITIES = [
  { id: 0, name: 'Common', color: '#9aa0ad', dust: 5, shout: 'Common. Mid, but loyal.' },
  { id: 1, name: 'Uncommon', color: '#4fd27a', dust: 15, shout: 'Uncommon! Lowkey fire.' },
  { id: 2, name: 'Rare', color: '#4aa8ff', dust: 50, shout: 'Rare! It is giving: power.' },
  { id: 3, name: 'Epic', color: '#b66bff', dust: 200, shout: 'EPIC. Ate.' },
  { id: 4, name: 'Legendary', color: '#ff9c2a', dust: 800, shout: 'LEGENDARY. No cap.' },
  { id: 5, name: 'Mythic', color: '#ff4fd8', dust: 3000, shout: 'MYTHIC?! Aura +1,000,000.' },
] as const;

// ---- Consumables ----
export type ConsumableKind = 'gear' | 'snack' | 'trick';
export type ConsumableEffect =
  | 'gearPower' // your strongest Mob here gets +n
  | 'gearWeakest' // your weakest Mob here gets +n*2
  | 'snackDraw' // draw n
  | 'snackLocalBuff' // your Mobs here +n
  | 'snackGlobalBuff' // all your Mobs +1 (n times spread)
  | 'snackMojo' // +n Mojo next turn
  | 'snackPizza' // you draw 2, opponent draws 1
  | 'trickPeel' // next enemy Mob played here gets -n
  | 'trickBounce' // next enemy card played here returns to their hand
  | 'trickWetFloor'; // next enemy Mob played here slides to another map

export interface ConsumableTemplate {
  id: string;
  name: string;
  kind: ConsumableKind;
  cost: number;
  base: number;
  effect: ConsumableEffect;
  emoji: string;
  flavor: string;
}

export const CONSUMABLES: ConsumableTemplate[] = [
  { id: 'rubber-chicken-sword', name: 'Rubber Chicken Sword', kind: 'gear', cost: 2, base: 3, effect: 'gearPower', emoji: '🐔', flavor: 'Squeaks menacingly.' },
  { id: 'main-character-hoodie', name: 'Main Character Hoodie', kind: 'gear', cost: 3, base: 4, effect: 'gearPower', emoji: '🧥', flavor: 'The plot armor is real.' },
  { id: 'participation-trophy', name: 'Participation Trophy', kind: 'gear', cost: 1, base: 1, effect: 'gearWeakest', emoji: '🏆', flavor: 'Everyone is a winner. Especially the weakest.' },
  { id: 'suspicious-burrito', name: 'Suspicious Burrito', kind: 'snack', cost: 1, base: 1, effect: 'snackDraw', emoji: '🌯', flavor: 'Found it on the floor. Still warm.' },
  { id: 'touch-grass', name: 'Touch Grass', kind: 'snack', cost: 2, base: 2, effect: 'snackLocalBuff', emoji: '🌱', flavor: 'Doctors hate this one trick.' },
  { id: 'girl-dinner', name: 'Snack Plate Dinner', kind: 'snack', cost: 3, base: 1, effect: 'snackGlobalBuff', emoji: '🧀', flavor: 'Cheese, three grapes, one pickle. Balanced.' },
  { id: 'energy-drink', name: 'Sus Energy Drink', kind: 'snack', cost: 0, base: 2, effect: 'snackMojo', emoji: '🥫', flavor: 'Contains 900% of your daily jitters.' },
  { id: 'free-pizzas', name: '8 Free Pizzas', kind: 'snack', cost: 2, base: 2, effect: 'snackPizza', emoji: '🍕', flavor: 'Nobody ordered them. Everybody eats.' },
  { id: 'banana-peel', name: 'Banana Peel', kind: 'trick', cost: 1, base: 3, effect: 'trickPeel', emoji: '🍌', flavor: 'A classic for a reason.' },
  { id: 'canon-event', name: "Don't Interfere", kind: 'trick', cost: 2, base: 1, effect: 'trickBounce', emoji: '🕸️', flavor: 'It is a canon event. Go home.' },
  { id: 'wet-floor', name: 'Fake Wet Floor Sign', kind: 'trick', cost: 2, base: 1, effect: 'trickWetFloor', emoji: '⚠️', flavor: 'The floor is not wet. They slip anyway.' },
];
export const CONSUMABLE_BY_ID: Record<string, ConsumableTemplate> = Object.fromEntries(CONSUMABLES.map((c) => [c.id, c]));

export function consumableText(t: ConsumableTemplate, n: number): string {
  switch (t.effect) {
    case 'gearPower': return `Gear: your strongest Mob here gets +${n}.`;
    case 'gearWeakest': return `Gear: your weakest Mob here gets +${n * 2}.`;
    case 'snackDraw': return `Snack: draw ${n} card${n > 1 ? 's' : ''}.`;
    case 'snackLocalBuff': return `Snack: your Mobs here get +${n}.`;
    case 'snackGlobalBuff': return `Snack: all your Mobs get +${n}.`;
    case 'snackMojo': return `Snack: +${n} Mojo next turn.`;
    case 'snackPizza': return `Snack: you draw ${n}, your opponent draws 1.`;
    case 'trickPeel': return `Trick: the next enemy Mob played here gets -${n}.`;
    case 'trickBounce': return 'Trick: the next enemy card played here goes back to their hand.';
    case 'trickWetFloor': return 'Trick: the next enemy Mob played here slides to another map.';
  }
}

// ---- Maps ----
export type MapId =
  | 'bouncy' | 'breakroom' | 'escalator' | 'giftshop' | 'slimespa' | 'lostfound'
  | 'confessional' | 'lava' | 'laundromat' | 'parking' | 'audience' | 'mimiccloset';

export interface MapDef { id: MapId; name: string; text: string; emoji: string; unlockLevel: number }

export const MAPS: MapDef[] = [
  { id: 'breakroom', name: 'The Break Room', text: 'Cards here cost 1 less.', emoji: '☕', unlockLevel: 1 },
  { id: 'slimespa', name: 'Slime Spa', text: 'Mobs here get +1 at the end of each turn.', emoji: '🧖', unlockLevel: 1 },
  { id: 'lava', name: 'Floor Is Lava Room', text: 'Mobs here get -1 at the end of each turn.', emoji: '🌋', unlockLevel: 1 },
  { id: 'giftshop', name: 'Gift Shop of Regret', text: 'The first card played here each turn gives its owner a random Snack.', emoji: '🎁', unlockLevel: 1 },
  { id: 'escalator', name: 'Escalator to Nowhere', text: 'After turn 4, nothing can be played here.', emoji: '🛗', unlockLevel: 1 },
  { id: 'laundromat', name: 'Wizard Laundromat', text: 'Wizards here have double Power.', emoji: '🧺', unlockLevel: 1 },
  { id: 'bouncy', name: 'Bouncy Castle Graveyard', text: 'Mobs played here bounce to a random other map at the end of the turn.', emoji: '🏰', unlockLevel: 3 },
  { id: 'audience', name: 'The Audience Pit', text: 'Whoever leads here after turn 5 gets +1 Mojo for the rest of the match.', emoji: '👏', unlockLevel: 5 },
  { id: 'lostfound', name: 'Lost and Found', text: 'When a Mob is destroyed here, its owner gets a random 1-cost card.', emoji: '🧤', unlockLevel: 8 },
  { id: 'parking', name: 'Alien Parking Lot', text: "After turn 6, the strongest Mob on each side here swap Power.", emoji: '🅿️', unlockLevel: 12 },
  { id: 'confessional', name: 'Reality Show Confessional', text: 'Cards played here stay hidden from the other side until turn 8.', emoji: '🎥', unlockLevel: 16 },
  { id: 'mimiccloset', name: 'Mimic Closet', text: 'Copies the effect of a random other map.', emoji: '🚪', unlockLevel: 20 },
];
export const MAP_BY_ID: Record<MapId, MapDef> = Object.fromEntries(MAPS.map((m) => [m.id, m])) as Record<MapId, MapDef>;

// ---- Idle managers ----
export interface ManagerDef { id: string; name: string; emoji: string; rate: number; baseCost: number; xp: number; art: string }
export const MANAGERS: ManagerDef[] = [
  { id: 'intern', name: 'Goblin Intern', emoji: '☕', rate: 0.5, baseCost: 40, xp: 4, art: 'goblin-intern' },
  { id: 'raccoon', name: 'Raccoon Accountant', emoji: '🦝', rate: 3, baseCost: 400, xp: 8, art: 'raccoon-accountant' },
  { id: 'barista', name: 'Zombie Barista', emoji: '🧟', rate: 12, baseCost: 3000, xp: 14, art: 'zombie-barista' },
  { id: 'vending', name: 'Haunted Vending Machine', emoji: '🥤', rate: 50, baseCost: 20000, xp: 22, art: 'vending-machine' },
  { id: 'lich', name: 'Lich Gamer', emoji: '🎮', rate: 200, baseCost: 120000, xp: 32, art: 'lich-gamer' },
  { id: 'fridge', name: 'Fridge Titan', emoji: '🧊', rate: 900, baseCost: 800000, xp: 45, art: 'fridge-titan' },
];

export const TAP_UPGRADE = { name: 'Louder Fans', baseCost: 25, growth: 1.6 };

// ---- Story ----
export interface ChapterDef {
  id: number;
  name: string;
  blurb: string;
  botLevel: number; // battle 1 level; each battle adds 1, the boss adds 2
  theme: SpeciesId[]; // bot deck species
  fixedMap: MapId; // map 1 is always this
  boss: { name: string; creature: string; power: number; cost: number };
}

export const CHAPTERS: ChapterDef[] = [
  { id: 1, name: 'Floor 1: The Open Office', blurb: 'Goblins in ties have taken over the cubicles.', botLevel: 1, theme: ['goblin', 'human'], fixedMap: 'breakroom', boss: { name: 'Goblin CEO, Final Boss of Q4', creature: 'goblin-ceo', power: 12, cost: 5 } },
  { id: 2, name: 'Floor 2: The Haunted Food Court', blurb: 'The undead run every stall. The lines never move.', botLevel: 6, theme: ['undead', 'critter'], fixedMap: 'giftshop', boss: { name: 'Ghost Landlord, Collector of Rent', creature: 'ghost-landlord', power: 13, cost: 4 } },
  { id: 3, name: 'Floor 3: The Wizard Laundromat', blurb: 'Every dryer is enchanted. None of them dry.', botLevel: 12, theme: ['wizard', 'human'], fixedMap: 'laundromat', boss: { name: 'Big Hat Wizard, Hat Is the Boss', creature: 'hat-wizard', power: 14, cost: 4 } },
  { id: 4, name: 'Floor 4: The Alien Parking Lot', blurb: 'Tourists from Zorp parked across six spaces.', botLevel: 20, theme: ['alien', 'construct'], fixedMap: 'parking', boss: { name: 'Mothership Mom, Do Not Test Her', creature: 'mothership-mom', power: 16, cost: 5 } },
  { id: 5, name: 'Floor 5: The Orca Uprising', blurb: 'Something in the flooded basement wants your boat.', botLevel: 30, theme: ['construct', 'critter', 'undead'], fixedMap: 'lava', boss: { name: 'Robo-Vac of Doom, Final Form', creature: 'robovac-of-doom', power: 18, cost: 6 } },
];
