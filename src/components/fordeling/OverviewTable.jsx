// «Hvem får hva» (app-designet fra 11.12.2026): per arving det som er tildelt, summen av fordelingsverdiene og
// forskjellen mot bekreftet andel (uten bekreftede andeler vises ingen forskjell). Tabell på større skjermer, liste per arving på mobil.
// s er summarizeDistribution() fra src/lib/fordeling/distributionSummary.js. Sammenligningen er beslutningsstøtte.
import { Ini } from '../felles/Steps'
import { L } from '../../lib/oversettelse/lang'
import { formatNOK } from '../../lib/oversettelse/format'

const count = n => L(`${n} ${n === 1 ? 'gjenstand' : 'gjenstander'}`, `${n} ${n === 1 ? 'item' : 'items'}`)

export default function OverviewTable({ s, pdfNote = false }) {
  const tolerance = Math.max(100, s.totalKnown * 0.02)
  const diff = h => {
    if (h.unconfirmed || !s.totalKnown || h.diff === null || h.diff === undefined) return null
    if (Math.abs(h.diff) <= tolerance) return { text: L('Omtrent likt', 'About even') }
    return { text: `${h.diff > 0 ? '+' : '−'} ${formatNOK(Math.abs(h.diff))}`, cls: h.diff > 0 ? 'dp' : 'dn' }
  }
  const value = h => (h.items.length ? formatNOK(h.sum) : '0 kr') + (h.unknown ? L(` + ${h.unknown} uten verdi`, ` + ${h.unknown} without value`) : '')
  const nItems = s.perHeir.reduce((n, h) => n + h.items.length, 0)
  // Kolonnen vises bare med bekreftede andeler; like andeler antas aldri
  const vsLabel = L('Mot andelen', 'Against the share')
  const titles = h => h.items.map(i => i.title).join(', ')

  if (!s.perHeir.length) return <p className="a-empty">{L('Ingen er registrert som mottakere ennå.', 'No one is registered as a recipient yet.')}</p>

  return (
    <>
      <table className="a-tbl a-har-ovm">
        <thead><tr><th>{L('Arving', 'Heir')}</th><th>{L('Får', 'Gets')}</th><th className="a-num">{L('Verdi', 'Value')}</th>{s.weighted && <th className="a-num">{vsLabel}</th>}</tr></thead>
        <tbody>
          {s.perHeir.map((h, i) => (
            <tr key={h.heir_id || h.user_id || h.name}>
              <td><Ini name={h.name} index={i} /> {h.name}{h.unconfirmed && <span className="a-muted"> ({L('ikke bekreftet', 'not confirmed')})</span>}</td>
              <td>{h.items.length ? titles(h) : <span className="a-muted">{L('Ingenting ennå', 'Nothing yet')}</span>}</td>
              <td className="a-num">{value(h)}</td>
              {s.weighted && <td className="a-num">{diff(h)?.text || '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="a-ovm">
        {s.perHeir.map((h, i) => {
          const d = diff(h)
          return h.items.length || !nItems ? (
            <div key={h.heir_id || h.user_id || h.name} className="a-ovr">
              <div className="a-ovh"><Ini name={h.name} index={i} /><b>{h.name}</b>{h.unconfirmed && <span className="a-muted">({L('ikke bekreftet', 'not confirmed')})</span>}</div>
              <p className="a-ovl">{h.items.length ? `${count(h.items.length)}: ${titles(h)}` : L(`Ingenting fordelt til ${h.name.split(' ')[0]} ennå`, `Nothing distributed to ${h.name.split(' ')[0]} yet`)}</p>
              <div className="a-ovv">
                <div><span>{L('Verdi', 'Value')}</span><b>{value(h)}</b></div>
                {s.weighted && <div><span>{vsLabel}</span>{d ? (d.cls ? <b className={d.cls}>{d.text}</b> : d.text) : '—'}</div>}
              </div>
            </div>
          ) : (
            <div key={h.heir_id || h.user_id || h.name} className="a-ovr ovx">
              <div className="a-ovh"><Ini name={h.name} index={i} /><b>{h.name}</b></div><i>{L('Ingenting ennå', 'Nothing yet')}</i>
            </div>
          )
        })}
        <div className="a-ovt"><b>{L('Totalt', 'Total')}</b><span>{L(`${nItems} av ${s.itemCount}`, `${nItems} of ${s.itemCount}`)}{s.totalKnown ? <> · <b>{formatNOK(s.totalKnown)}</b></> : L(' fordelt', ' distributed')}</span></div>
      </div>
      <p className="a-note">
        {L('Verdiene er fordelingsverdiene dere har satt. Sammenligningen er beslutningsstøtte, ikke en fasit.', 'The values are the distribution values you have set. The comparison is decision support, not a final answer.')}{' '}
        {s.weighted
          ? L('Den bygger på arveandelene administratoren har bekreftet.', 'It uses the inheritance shares the administrator has confirmed.')
          : L('Arveandelene er ikke bekreftet, så avvik fra andelene vises ikke. Like andeler antas ikke: ektefelle, felleseie og testament kan gi helt andre andeler. Administratoren kan bekrefte dem under «Bo og familie».', 'The inheritance shares have not been confirmed, so deviations from them are not shown. Equal shares are not assumed: a spouse, community property or a will can give quite different shares. The administrator can confirm them under «Estate and family».')}
        {pdfNote && ' ' + L('Utkastet kan lastes ned som PDF.', 'The draft can be downloaded as a PDF.')}
      </p>
    </>
  )
}
