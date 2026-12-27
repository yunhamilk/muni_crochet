// Which drawings work best, said the same way before upload (Upload.tsx), on Help, and after a
// preview that didn't look right (Design.tsx). Placement agreed with marketing: decision 43.

import type { Why } from '../../src/analytics'

export const DRAWING_TIPS = [
  'One character, drawn straight from the front',
  'Dark lines on plain paper, the whole character in the photo',
  'Close every outline, so each part is a closed shape',
  'Leave a clear gap between arms, legs and body',
  'Round, chunky shapes work best. Thin tails, hair and loose clothes often get lost.',
]

/** "Not quite": what's wrong, and what helps next time. */
export const NOT_QUITE: { why: Why; what: string; tip: string }[] = [
  { why: 'missing', what: 'A part is missing', tip: 'Close every outline, so each part is a closed shape. Naming the part helps too, like "with two long ears".' },
  { why: 'stuck', what: 'Parts are stuck together', tip: 'Leave a clear gap between arms, legs and body.' },
  { why: 'proportions', what: 'The proportions are off', tip: 'Draw it straight from the front, with nothing hidden behind. You can also describe the shape, like "a big round head and short legs".' },
  { why: 'different', what: "It's a different thing entirely", tip: 'Say what it is in a few plain words, like "a round bunny with long ears".' },
]

/** Real examples for Help: drawings from site/public/examples (all CC0 or ours, see SOURCES.md). */
export const WORKS = [
  { id: 'bunny', say: 'Round body, clear ears and legs' },
  { id: 'owl', say: 'One chunky shape from the front' },
  { id: 'penguin', say: 'Wings and feet apart from the body' },
]
export const GOES_WRONG = [
  { id: 'whale', say: 'Its thin tail fins got lost' },
  { id: 'bear', say: 'Its ears and paws got lost' },
  { id: 'octopus', say: 'Curly arms: it came out flat' },
]
