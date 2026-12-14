// The examples on the site. Each has a drawing (site/example-drawings/<id>.png)
// that went through the real pipeline: scripts/make-examples.mjs sends it to
// the AI, works out the pieces and takes its picture.

import { yarnHex } from './colors'
import ready from './examples-ready.json'

export interface Example {
  id: string
  name: string
  /** What was typed into "What is it?" */
  what: string
  inches: number
  panel: 'sky' | 'butter' | 'moss' | 'blush'
  /** Yarn colour of the preview. */
  color: string
  /** Colours and better names for some pieces, by the calculator's name for them. */
  parts?: Record<string, string>
  labels?: Record<string, string>
  /** Not good enough to show yet, and why. */
  hold?: string
}

const yarn = (name: string) => yarnHex(name.toLowerCase())

/** Every example drawing. Where each came from: site/example-drawings/SOURCES.md */
export const ALL: Example[] = [
  { id: 'bunny', name: 'Long-eared bunny', what: 'a round plush bunny with long ears', inches: 8, panel: 'sky', color: yarn('Rose'), parts: { Ear: yarn('Blush'), 'Front leg': yarn('Blush'), 'Back leg': yarn('Rose') } },
  { id: 'owl', name: 'Round owl', what: 'a round plush owl', inches: 6, panel: 'butter', color: yarn('Teal'), parts: { Arm: yarn('Denim'), Ear: yarn('Butter'), 'Back leg': yarn('Ochre') }, labels: { Arm: 'Wing', Ear: 'Brow', 'Back leg': 'Foot' } },
  { id: 'cat', name: 'Contented cat', what: 'a round plush cat sitting down', inches: 7, panel: 'blush', color: yarn('Grey'), hold: 'its ears come out too small' },
  { id: 'rabbit', name: 'Floppy-eared rabbit', what: 'a plush rabbit standing up with one floppy ear', inches: 9, panel: 'moss', color: yarn('Caramel'), parts: { Ear: yarn('Cream'), Arm: yarn('Cocoa'), Leg: yarn('Cocoa') } },
  { id: 'penguin', name: 'Waddling penguin', what: 'a round plush penguin', inches: 6, panel: 'sky', color: yarn('Denim'), parts: { Leg: yarn('Orange'), Arm: yarn('Navy') }, labels: { Leg: 'Foot', Arm: 'Wing' } },
  { id: 'dinosaur', name: 'Small dinosaur', what: 'a small plush dinosaur with spikes and a heavy tail', inches: 7, panel: 'blush', color: yarn('Moss'), parts: { 'Arm 2': yarn('Ochre'), 'Ear 1': yarn('Ochre'), 'Ear 2': yarn('Ochre'), Tail: yarn('Ochre') }, labels: { 'Leg 1': 'Tail', 'Leg 2': 'Foot', 'Arm 1': 'Arm', 'Arm 2': 'Spike', 'Ear 1': 'Spike', 'Ear 2': 'Spike', Tail: 'Spike' } },
  { id: 'octopus', name: 'Baby octopus', what: 'a round plush baby octopus with curly arms', inches: 6, panel: 'butter', color: yarn('Plum'), hold: 'the AI made it flat' },
  { id: 'puppy', name: 'Sitting puppy', what: 'a plush puppy sitting down', inches: 7, panel: 'moss', color: yarn('Ochre'), hold: 'face lands crooked' },
  { id: 'bear', name: 'Sitting bear', what: 'a plush bear sitting down', inches: 8, panel: 'blush', color: yarn('Brick'), hold: 'lost its ears and paws' },
  { id: 'whale', name: 'Happy whale', what: 'a plush whale', inches: 5, panel: 'butter', color: yarn('Teal'), hold: 'lost its tail fins' },
  { id: 'jackalope', name: 'Jackalope', what: 'a plush jackalope, a rabbit with antlers', inches: 8, panel: 'sky', color: yarn('Ochre') },
  { id: 'mouse', name: 'Round mouse', what: 'a round plush mouse with a long tail', inches: 5, panel: 'moss', color: yarn('Grey') },
  { id: 'mushroom', name: 'Leaning mushroom', what: 'a plush mushroom with a red cap and small arms', inches: 6, panel: 'butter', color: yarn('Brick'), hold: 'the AI added a snout' },
]
/** Only the ones that have been through the pipeline are shown (scripts/make-examples.mjs updates the list). */
export const EXAMPLES: Example[] = ALL.filter((e) => ready.includes(e.id) && !e.hold)
export const HERO = 'bunny'
export const exampleById = (id: string) => ALL.find((e) => e.id === id)
