import { trackEtsyClick } from '../../src/analytics'
import { ETSY_URL, PRICE, SHOP_OPEN } from './app'
import { DRAWING_TIPS, GOES_WRONG, WORKS } from './tips'

const Strip = ({ list }: { list: { id: string; say: string }[] }) => (
  <ul className="tip-strip">
    {list.map((d) => <li key={d.id}><img src={`/examples/${d.id}.png`} alt={`Drawing: ${d.id}`} loading="lazy" /><p>{d.say}</p></li>)}
  </ul>
)

export function Help() {
  return (
    <main className="wrap narrow page help">
      <h1>Help and privacy</h1>
      <h2 id="drawing-tips">Drawings that work best</h2>
      <ul>{DRAWING_TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
      <h3>Works well</h3>
      <Strip list={WORKS} />
      <h3>Often goes wrong</h3>
      <p>Real results from our own tries.</p>
      <Strip list={GOES_WRONG} />
      <p>Then say what it is in a few plain words, like "a round bunny with long ears". The AI reads that with your drawing.</p>
      <h2>How AI is used</h2>
      <p>AI turns your drawing into a 3D shape, and it guesses the sides your drawing doesn't show. Our stitch calculator, which is ordinary software, turns that shape into rounds.</p>
      <p>A person checks every pattern we sell. We read every round and fix the piece shapes. We don't crochet each one first.</p>
      <h2 id="drawings">What happens to your drawing</h2>
      <ul>
        <li>AI services look at your drawing and your short description, to make the 3D shape and suggest colours.</li>
        <li>Your design is kept under its code for 30 days, or for good once you order. Only someone with the code can open it.</li>
        <li>Press "Delete this design now" on its page to remove it sooner.</li>
        <li>If you tell us a preview doesn't look like your drawing, we may look at the drawing and its 3D shape to make previews better.</li>
        <li>We would ask you separately before ever showing it to anyone.</li>
        <li>Please don't include a child's name or photo, or anything private.</li>
      </ul>
      <h3>The AI services</h3>
      <p>In use today: an open 3D model that we run on Modal's computers, and Google Gemini for colours. We may also use Anthropic Claude, OpenAI ChatGPT, or models we run ourselves, for the same jobs. We'll keep this list up to date.</p>
      <p>Each service handles what it receives under its own terms. Some may keep it for a while, and free versions may use it to improve their products, so don't upload a drawing you want to keep secret.</p>
      <h3>Daily limits</h3>
      <p>During our beta, each person can make 10 previews a day. To count them we keep a scrambled form of your internet address, which changes every day and can't be turned back into the address.</p>
      <h2>Orders</h2>
      {!SHOP_OPEN ? <p>The Guided Pattern, with every piece and every round, is coming soon. You can't order it yet. Everything marked free works now.</p> : <p>The Guided Pattern is {PRICE}. You pay on <a href={ETSY_URL} target="_blank" rel="noopener" onClick={() => trackEtsyClick('help')}>our Etsy shop</a> and send us your design code with the order. We check the pattern, and the PDF arrives through Etsy within 7 days.</p>}
      <h2>Sketch credits</h2>
      <p>Some example sketches are public domain (CC0) drawings from Openclipart: the rabbit by Colleen O'Dell, the cat by Linnaea Mallette, and the owl and penguin by gammillian. The bunny and dinosaur are ours.</p>
      <h2>Visitor counting</h2>
      <p>We count visits, previews, copied codes, clicks on Etsy links and answers to "Does it look like your drawing?", without cookies. Your drawing, what you call it and your design code are never included.</p>
    </main>
  )
}
