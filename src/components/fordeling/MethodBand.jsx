// De tre fordelingsmetodene på «Fordel» (app-designet fra 11.12.2026): loddtrekning, vekslende runder og jevn
// verdifordeling, hver med når den passer og «Slik fordeles det». Med onPick (administrator) kan metoden velges.
import { L } from '../../lib/oversettelse/lang'

export const METHODS = () => [
  {
    id: 'lottery', title: L('Loddtrekning', 'Lottery'), use: L('Bruk loddtrekning', 'Use the lottery'),
    fit: L('Passer for ting med mest følelsesmessig verdi, når dere ikke blir enige.', 'Suits things with the most sentimental value, when you cannot agree.'),
    how: [
      L('Alle som ønsker gjenstanden, er med i trekningen.', 'Everyone who wants the item takes part in the draw.'),
      L('Appen trekker én vinner tilfeldig. Alle har lik sjanse. Det trekkes én gang; ny trekning er bare mulig hvis ønskene endres.', 'The app draws one winner at random. Everyone has the same chance. Lots are drawn once; a new draw is only possible if the wishes change.'),
      L('Trekningen logges, også om den gjøres på nytt.', 'The draw is logged, also if it is done again.'),
    ],
  },
  {
    id: 'snake', title: L('Vekslende runder', 'Alternating rounds'), use: L('Bruk vekslende runder', 'Use alternating rounds'),
    fit: L('Passer når det er mange ting, og de betyr ulikt for hver av dere.', 'Suits many things that mean different things to each of you.'),
    how: [
      L('Dere bestemmer rekkefølgen, eller trekker den tilfeldig.', 'You decide the order, or draw it at random.'),
      L('Hver arving velger én gjenstand per runde, blant det som er igjen og som hen ønsker.', 'Each heir picks one item per round, among what is left that they want.'),
      L('Rekkefølgen snus hver runde, så ingen alltid velger først.', 'The order is reversed each round, so no one always picks first.'),
    ],
  },
  {
    id: 'equal', title: L('Jevn verdifordeling', 'Even value split'), use: L('Bruk jevn verdifordeling', 'Use the even value split'),
    fit: L('Passer når verdien i kroner er det viktigste.', 'Suits when the value in kroner matters most.'),
    how: [
      L('Hver gjenstand har en fordelingsverdi.', 'Each item has a distribution value.'),
      L('Appen foreslår en fordeling der alle får så lik verdi som mulig.', 'The app proposes a split where everyone gets as equal a value as possible.'),
      L('Forskjellen som er igjen, vises, så dere kan bli enige om å jevne ut.', 'The remaining difference is shown, so you can agree on how to even it out.'),
    ],
  },
]

export default function MethodBand({ mode, onPick }) {
  return (
    <section className="a-sec a-metband" aria-labelledby="metoder">
      <h2 id="metoder" className="a-eye a-nol" style={{ margin: 0 }}>{L('Fordelingsmetoder', 'Distribution methods')}</h2>
      <div className="a-meth">
        {METHODS().map(m => {
          const sel = !!onPick && mode === m.id
          return (
            <div key={m.id} className={`a-mcol${sel ? ' on' : ''}`}>
              <h3>{m.title}</h3>
              <p className="a-fit">{m.fit}</p>
              <details className="a-how">
                <summary>{L('Slik fordeles det', 'How it works')}</summary>
                <ol>{m.how.map(h => <li key={h}>{h}</li>)}</ol>
              </details>
              {onPick && (
                <button type="button" className={sel ? 'a-btn' : 'a-ghost'} aria-pressed={sel} onClick={() => onPick(m.id)}>
                  {sel ? L('Valgt', 'Selected') : m.use}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
