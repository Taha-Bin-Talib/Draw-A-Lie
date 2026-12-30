// Illustrated how-to-play: the three steps of a lying turn, the Impostor clue sweet spot, and tips.
import { cardImageUrl } from '../../../shared/types.ts';
import { ClayAvatar } from './clay.tsx';

function TargetArt() {
  return (
    <div className="step-art">
      <div className="mini-target">
        <span>Target</span>
        <b>A</b>
      </div>
      <img className="mini-card tilt-l" src={cardImageUrl('7C')} alt="" />
      <img className="mini-card tilt-r" src={cardImageUrl('QH')} alt="" />
    </div>
  );
}

function PaintArt() {
  return (
    <div className="step-art">
      <div className="mini-painted">
        <img className="mini-card" src={cardImageUrl('7H')} alt="" />
        <svg viewBox="0 0 250 350" className="mini-paint" aria-hidden>
          <path d="M40 30 L110 30 L110 100 L40 100 Z" fill="#fff" />
          <path d="M140 230 L210 230 L210 320 L140 320 Z" fill="#fff" />
          <path d="M70 150 C70 120 180 120 180 150 L180 220 L70 220 Z" fill="#fff" />
          <path d="M28 96 L44 34 L60 96 M34 74 L54 74" fill="none" stroke="#900020" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M125 240 C110 220 75 205 75 180 C75 160 95 150 108 158 C116 163 122 170 125 178 C128 170 134 163 142 158 C155 150 175 160 175 180 C175 205 140 220 125 240 Z" fill="#900020" />
        </svg>
      </div>
      <svg className="mini-brush" viewBox="0 0 80 80" aria-hidden>
        <line x1="10" y1="70" x2="56" y2="24" stroke="#78350f" strokeWidth="8" strokeLinecap="round" />
        <path d="M54 26 C62 10 76 14 66 32 Z" fill="#900020" />
      </svg>
    </div>
  );
}

function CallArt() {
  return (
    <div className="step-art">
      <img className="mini-card" src={cardImageUrl('AS')} alt="" />
      <svg className="mini-glass" viewBox="0 0 90 90" aria-hidden>
        <circle cx="36" cy="36" r="24" fill="#e0f2fe" fillOpacity=".55" stroke="#f59e0b" strokeWidth="6" />
        <line x1="54" y1="54" x2="78" y2="78" stroke="#92400e" strokeWidth="8" strokeLinecap="round" />
      </svg>
      <span className="mini-liar">Liar!</span>
    </div>
  );
}

export function HowToPlay() {
  return (
    <div className="howto">
      <section className="panel howto-section">
        <header className="howto-head">
          <span className="pill coral">The Art of Lying · 2–8 players</span>
          <h2>Bluff, except every card is face up</h2>
          <p className="muted">Play goes round the table one player at a time. Nothing is hidden: if you lie, you have to paint the lie right onto the card.</p>
        </header>
        <div className="steps">
          <article className="step">
            <span className="step-num">1</span>
            <h3>Lead the target</h3>
            <TargetArt />
            <p>Whoever starts a trick calls its target rank, any rank they like, then puts down 1–4 cards and claims they're all that rank.</p>
            <span className="step-foot mint">Match the target</span>
          </article>
          <article className="step">
            <span className="step-num">2</span>
            <h3>Paint, then play face up</h3>
            <PaintArt />
            <p>Wrong card? Paint the target's rank and suit over it: you get a minute for the whole play. Win 3 tricks to earn the eraser for one play. You may paint real cards too, as decoys.</p>
            <span className="step-foot coral">Every card face up</span>
          </article>
          <article className="step">
            <span className="step-num sky">3</span>
            <h3>Bluff, pass or add</h3>
            <CallArt />
            <p>Next player: zoom in, then call Bluff on a card, pass, or add your own cards. Painted? The liar takes the pile. Real? You do. After everyone passes, plus one more pass, the pile is cleared.</p>
            <span className="step-foot sky">Catch lies for points</span>
          </article>
        </div>
        <div className="score-row">
          <span><b>+3</b> each fake nobody catches</span>
          <span><b>+2</b> correct call</span>
          <span><b>−2</b> wrong call</span>
          <span><b>+10</b> win the round (best of 3)</span>
        </div>
      </section>

      <section className="panel howto-section">
        <header className="howto-head">
          <span className="pill sky">Who's the Impostor? · 3–8 players</span>
          <h2>Draw the secret word without giving it away</h2>
          <p className="muted">
            Everyone draws the secret word except the impostors (1 for 3–4 players, 2 for 5–8). They only get the category and a hint close to the word.
            Three rounds of one-minute turns, then 90 seconds to discuss and vote at the same time.
          </p>
        </header>
        <div className="spectrum" aria-hidden />
        <div className="sweet">
          <article className="sweet-card literal">
            <h3>Too literal</h3>
            <p>Drawing the exact thing in full detail.</p>
            <span>Risk: the impostor works out the word straight away.</span>
          </article>
          <article className="sweet-card spot">
            <h3>Sweet spot</h3>
            <p>Draw a side detail, where it lives, or what it does.</p>
            <span>Insiders nod along; the impostor sweats.</span>
          </article>
          <article className="sweet-card cryptic">
            <h3>Too cryptic</h3>
            <p>Squiggles nobody else can read.</p>
            <span>Risk: your own team votes you out.</span>
          </article>
        </div>
        <div className="score-row">
          <span><b>+5</b> innocent who votes for an impostor</span>
          <span><b>+8</b> impostor who survives</span>
          <span><b>+4</b> caught impostor who guesses the word</span>
        </div>
      </section>

      <section className="panel tips">
        <h2>Table tips</h2>
        <div className="tip-grid">
          <div className="tip">
            <ClayAvatar seat={0} size={46} mood="sly" />
            <p><b>Paint your honest cards sometimes.</b> If the brush only comes out when you lie, people learn it fast.</p>
          </div>
          <div className="tip">
            <ClayAvatar seat={3} size={46} mood="happy" />
            <p><b>Get the big shapes right first.</b> Eyes check the suit and the corner rank before the fine lines.</p>
          </div>
          <div className="tip">
            <ClayAvatar seat={1} size={46} mood="neutral" />
            <p><b>Watch who hesitates.</b> An impostor often waits to peek at other drawings before committing.</p>
          </div>
          <div className="tip">
            <ClayAvatar seat={2} size={46} mood="neutral" />
            <p><b>Ask before you accuse.</b> "Which part of the word is that?" makes a faker talk themselves into a corner.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
