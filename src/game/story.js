// The tale of the Knight of Merrowdale: chapters, objectives, dialogue,
// townsfolk, bounties and named places.
import { PLACES } from '../world/layout.js';

export const PLACE_INFO = [
  { key: 'village', sub: 'Heart of the Vale', icon: '⌂' },
  { key: 'windmill', sub: 'The Old Mill', icon: '✣' },
  { key: 'watchtower', sub: 'Watch over the East Road', icon: '♜' },
  { key: 'quarry', sub: 'Abandoned Stoneworks', icon: '⛏' },
  { key: 'camp', sub: 'Bandit Hideout', icon: '⚑' },
  { key: 'ruins', sub: 'Shrine of the Sun Wardens', icon: '◬' },
  { key: 'castle', sub: 'Seat of the Hollow Warlord', icon: '♛' },
  { key: 'meadow', sub: 'Sheepfolds & Wildflowers', icon: '✿' },
  { key: 'lake', sub: 'Still Waters', icon: '≈' },
];

export const PERKS = [
  { id: 'might', icon: '⚔', name: 'Might', desc: '+12% sword damage', max: 5 },
  { id: 'vigor', icon: '♥', name: 'Vigor', desc: '+25 maximum health', max: 5 },
  { id: 'endurance', icon: '⚡', name: 'Endurance', desc: '+20 stamina and +25% stamina recovery', max: 4 },
  { id: 'precision', icon: '✶', name: 'Precision', desc: '+7% chance to land a critical blow', max: 4 },
  { id: 'cleave', icon: '⚒', name: 'Cleave', desc: 'Charged heavy blows deal +35% damage', max: 3 },
  { id: 'riposte', icon: '⛨', name: 'Riposte', desc: 'Wider parry window; parried foes take +50% damage', max: 3 },
  { id: 'leech', icon: '☩', name: 'Bloodthirst', desc: 'Heal for 4% of the damage you deal', max: 3 },
  { id: 'alchemy', icon: '⚗', name: 'Alchemy', desc: 'Healing draughts restore +15% more health', max: 3 },
  { id: 'fleet', icon: '➹', name: 'Fleet-footed', desc: '+6% movement speed', max: 3 },
  { id: 'bulwark', icon: '◈', name: 'Bulwark', desc: '+5% damage reduction', max: 3 },
  { id: 'fortune', icon: '✪', name: 'Fortune', desc: '+25% gold from foes and chests', max: 3 },
];

export const BOUNTIES = [
  { kind: 'wolf', count: 5, gold: 70, xp: 90, title: 'Cull the wolf packs', text: 'Slay wolves anywhere in the vale' },
  { kind: 'bandit', count: 4, gold: 90, xp: 110, title: 'Stragglers at the Old Quarry', text: 'Defeat bandits', place: 'quarry' },
  { kind: 'undead', count: 6, gold: 110, xp: 140, title: 'Lay the restless dead to rest', text: 'Destroy the risen dead (they walk at night)' },
  { kind: 'alpha', count: 1, gold: 170, xp: 220, title: 'Hunt Ashmaw, the Alpha', text: 'Slay the great black wolf' },
];

// Story steps. Each has chapter, title, objectives (from game state), and a target.
export const STEPS = [
  { id: 'descend', chap: 'Prologue', title: 'The Road to Merrowdale', objs: () => [{ text: 'Follow the road down to the village' }], target: () => PLACES.plaza },
  { id: 'reeve1', chap: 'Chapter I', title: "The Reeve's Plea", objs: () => [{ text: 'Speak with Reeve Aldric in the square' }], target: (g) => g.npcPos('reeve') },
  { id: 'smith1', chap: 'Chapter I', title: 'Steel for the Vale', objs: () => [{ text: 'Visit Holt at the forge' }], target: (g) => g.npcPos('smith') },
  { id: 'wolves', chap: 'Chapter I', title: 'Wolves of Millhill', objs: (g) => [{ text: `Slay the wolves around Millhill  ${Math.min(g.state.stepProg, 6)}/6`, done: g.state.stepProg >= 6 }], target: () => ({ x: -100, z: -72 }), need: 6 },
  { id: 'reeve2', chap: 'Chapter I', title: 'News for the Reeve', objs: () => [{ text: 'Return to Reeve Aldric' }], target: (g) => g.npcPos('reeve') },
  { id: 'camp', chap: 'Chapter II', title: 'Smoke over Pinewood', objs: (g) => [{ text: `Bandits defeated  ${Math.min(g.state.stepProg, 6)}/6`, done: g.state.stepProg >= 6 }, { text: 'Defeat Gorran the Red', done: g.state.chiefDead }], target: () => PLACES.camp },
  { id: 'reeve3', chap: 'Chapter II', title: "The Warden's Seal", objs: () => [{ text: "Bring Gorran's seal to Reeve Aldric" }], target: (g) => g.npcPos('reeve') },
  { id: 'priest1', chap: 'Chapter III', title: 'The Sun Wardens', objs: () => [{ text: 'Seek Father Wendel at the chapel' }], target: (g) => g.npcPos('priest') },
  { id: 'light', chap: 'Chapter III', title: 'Embers of the Sun', objs: (g) => [{ text: `Rekindle the beacons at the Sunken Ruins  ${g.state.beacons.filter(Boolean).length}/3`, done: g.state.beacons.every(Boolean) }, { text: `Claim Sunstones from the old shrines  ${Math.min(3, g.state.sunstones.length)}/3`, done: g.state.sunstones.length >= 3 }], target: (g) => (g.state.beacons.every(Boolean) ? g.nearestStone() : PLACES.ruins) },
  { id: 'priest2', chap: 'Chapter III', title: 'Sunfire', objs: () => [{ text: 'Return to Father Wendel' }], target: (g) => g.npcPos('priest') },
  { id: 'keep', chap: 'Chapter IV', title: 'The Hollow Keep', objs: (g) => [{ text: 'Break the warding seal of the Hollow Keep', done: g.state.sunfire && g.props?.sealBroken }, { text: 'Defeat the Hollow Warlord', done: g.state.bossDead }], target: (g) => (g.props?.sealBroken ? g.arch.spots.bossArena : { x: PLACES.castle.x, z: PLACES.castle.z + 30 }) },
  { id: 'free', chap: 'Epilogue', title: 'Champion of Merrowdale', objs: (g) => [{ text: `Sunstones claimed  ${g.state.sunstones.length}/10`, done: g.state.sunstones.length >= 10 }, { text: `Chests found  ${g.state.chests.length}/12`, done: g.state.chests.length >= 12 }, { text: `Bounties fulfilled  ${g.state.bountiesDone}` }], target: (g) => g.nearestStone() },
];

export const NPC_BARKS = {
  villager: ['Fair day to you, Sir Knight.', 'They say the Hollow Keep stirs again…', 'Mind the wolves past Millhill.', 'Fine weather for the harvest, at last.', 'My cousin swears he saw lights in the Sunken Ruins.', 'The bread at the tavern is half sawdust, mind.', 'Bless you for coming, ser.'],
  woman: ['Have you seen my little Pip? Always running off.', 'The beacons used to light the whole vale at night.', 'Odo charges far too much for his draughts.', 'Take care on the north road, ser knight.', 'Lovely evening, isn\'t it?'],
  farmer: ['Bandits took three sacks of grain last week.', 'Wolves got two of my ewes. Two!', 'Rain\'s coming, I can feel it in my knees.', 'If you see a scarecrow move, run.'],
  guard: ['The bridge holds while I stand.', 'Bandits have been bold of late. Keep your blade close.', 'Eastwatch saw torches near Pinewood again.', 'Parry, then strike. Never the other way round.'],
  kid: ['Are you a REAL knight?!', 'I can run faster than you!', 'Show me your sword! Pleeease!', 'Mum says the dead come out at night. I\'m not scared.'],
  fisher: ['Mirrormere\'s calm today. Fish aren\'t biting though.', 'Wolves drink at the lake at dusk. Watch yourself.'],
  tavern: ['Ale\'s warm and the fire\'s warmer, ser.', 'A knight! Drinks are… still full price, sorry.', 'Heard Gorran the Red keeps his loot in the big tent.'],
  night: ['Best get indoors — the dead walk tonight.', 'Did you hear that? Bones… rattling…', 'Keep the lanterns lit!'],
};
