// CSS for den innloggede appen, etter app-designet fra 11.12.2026 («Arvklart-app-11.12.26.html»): lys lin og
// skoggrønn silke, rette hjørner, Bodoni Moda til overskrifter og Karla til resten. Alt er avgrenset til .app-lys
// (App.jsx), og klassene har prefikset a-, så de ikke treffer noe annet. Fargevariablene står på .app-shell, så
// toppfeltet har fargene sine også på de lyse sidene (f.eks. veiviseren i et bo).
//
// Filen lastes med toppfeltet (src/components/felles/TopBar.jsx), som er en egen fil som bare innloggede laster;
// den teller derfor ikke med i budsjettet for JavaScript på de offentlige sidene. Grunnfargen og skriftene står i
// estateTheme.js, så siden har riktig bakgrunn før denne er lastet.
const KORN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .14 -.04'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`
const MORK = `${KORN},radial-gradient(72% 62% at 50% 46%,rgba(54,100,74,.88),rgba(54,100,74,0)),radial-gradient(70% 80% at 0% 0%,rgba(14,33,23,.8),rgba(14,33,23,0)),radial-gradient(60% 70% at 100% 100%,rgba(14,33,23,.75),rgba(14,33,23,0)),linear-gradient(160deg,#22402F 0%,#1B3527 55%,#152C20 100%),#1B3527`
const KURVE_BUNN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1440 100' preserveAspectRatio='none'%3E%3Cpath d='M0 0H1440V38C1340 60 1200 96 1000 96C700 96 360 18 0 10Z'/%3E%3C/svg%3E")`
const KURVE_TOPP = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1440 100' preserveAspectRatio='none'%3E%3Cpath d='M0 100V64C150 80 300 92 440 92C760 92 1100 40 1440 12V100Z'/%3E%3C/svg%3E")`
const ARK = 'radial-gradient(140% 90% at 115% -10%,rgba(54,100,74,0) 46%,rgba(54,100,74,.8) 55%,rgba(54,100,74,0) 64%),radial-gradient(120% 80% at -15% 115%,rgba(12,30,20,0) 44%,rgba(12,30,20,.6) 53%,rgba(12,30,20,0) 62%)'

export const appCss = `
.app-shell{--hvit:#F7F6EF;--silke:#E2EACD;--skog:#24392A;--smaragd:#2F573E;--sheen:#9CC7AA;--ink:#2A1D14;--muted:#4F463A;--teak:#654527;--rule:rgba(42,29,20,.16);--track:#E2DED4;--hover:#E8EBDD;--messing:#E5D8B2;--lys:#F4F2EB;--serif:'Bodoni Moda','Times New Roman',serif;--sans:Karla,system-ui,Arial,sans-serif;--kurve:clamp(30px,4.6vw,72px)}
.app-lys{display:flex;flex-direction:column;font-family:var(--sans);-webkit-font-smoothing:antialiased}
.app-lys *:not([data-rund]){border-radius:0!important}
/* Ingen z-index her: da ville dialoger, kameraet og «Én og én» i fullskjerm (position:fixed inne i innholdet) havnet under toppfeltet */
.app-lys .a-innhold{flex:1 0 auto;position:relative;width:100%;padding-bottom:calc(56px + var(--kurve))}
.app-lys .vh,.app-lys .a-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
@keyframes a-folder{from{transform:translate3d(-1.6%,-1.2%,0) rotate(-.7deg)}to{transform:translate3d(1.6%,1.2%,0) rotate(.7deg)}}

/* Toppfeltet */
/* Det som får fokus eller rulles fram, havner under toppfeltet, ikke bak det (WCAG 2.4.11) */
html:has(.a-top){scroll-padding-top:64px}
.a-top{position:sticky;top:0;z-index:100;height:52px;padding:0 clamp(16px,4vw,40px);display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--lys);background:${KORN},radial-gradient(60% 220% at 50% 50%,rgba(54,100,74,.75),rgba(54,100,74,0)),radial-gradient(40% 200% at 0% 0%,rgba(14,33,23,.8),rgba(14,33,23,0)),linear-gradient(160deg,#22402F 0%,#1B3527 55%,#152C20 100%),#1B3527;font-family:var(--sans)}
.a-top :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-top .tb-logo{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 6px;margin-left:-6px;background:none;border:0;cursor:pointer;color:var(--lys);font:700 0.8125rem/1 var(--sans);letter-spacing:2px}
.a-top .tb-logo:hover,.a-top .tb-logo[aria-expanded=true]{background:rgba(244,242,235,.12)}
.a-top .a-chev{width:10px;height:10px;transition:transform .2s}
.a-top [aria-expanded=true] .a-chev{transform:rotate(180deg)}
.a-topr{display:flex;align-items:center;gap:12px}
.a-tl{display:inline-flex;align-items:center;height:34px;padding:0 10px;color:var(--lys);font-size:0.8125rem;text-decoration:none}
.a-tl:hover{background:rgba(244,242,235,.14);color:#fff}
.a-tl[aria-current=page]{text-decoration:underline;text-underline-offset:6px}
.a-avb{position:relative;display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 12px 0 14px;border:0;cursor:pointer;background:#34503C;color:var(--lys);font:700 0.875rem/1 var(--sans)}
.a-avb:hover,.a-avb[aria-expanded=true]{background:#3D5C46}
.a-avdot{position:absolute;top:-4px;right:-4px;width:10px;height:10px;background:#D2DEBA;border:2px solid var(--skog)}
.a-meny{position:absolute;top:44px;z-index:200;background:var(--hvit);color:var(--ink);border:1px solid var(--ink);box-shadow:0 8px 24px rgba(42,29,20,.12);font-family:var(--sans)}
.a-meny :focus-visible{outline:3px solid var(--smaragd);outline-offset:-3px}
.a-logomeny{left:-6px;min-width:240px}
.a-hvp{right:0;width:380px;max-width:calc(100vw - 24px);max-height:calc(100vh - 64px);overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:10px}
.a-hvp .a-who{margin:0;font-size:0.75rem;color:var(--muted);padding-bottom:10px;border-bottom:1px solid var(--rule)}
.a-hvp .a-t{margin:0;font-size:0.9375rem;font-weight:700}
.a-hvp .a-tx{margin:0;font-size:0.8125rem;color:var(--muted)}
.a-hvp .a-sl{margin:10px 0 0;font-size:0.6875rem;letter-spacing:2px;color:var(--muted)}
.a-hvp .a-sr{display:grid;grid-template-columns:104px minmax(0,1fr) 16px;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--rule);text-decoration:none;color:var(--ink);font-size:0.8125rem}
.a-hvp .a-sr:hover .a-sn{color:var(--teak)}
.a-hvp .a-sn{font-weight:700}
.a-hvp .a-sa{text-align:right}
.a-hvp .a-btn{align-self:flex-start}
.tb-item{display:block;width:100%;min-height:44px;padding:11px 16px;background:none;border:0;text-align:left;cursor:pointer;font:0.875rem/1.3 var(--sans);color:var(--ink)}
.tb-item:hover{background:var(--hover)}
.tb-item.danger{color:#9A3B2E}
.tb-item + .tb-item{border-top:1px solid var(--rule)}
.a-hvp .a-konto{margin:6px -18px -16px;border-top:1px solid var(--ink)}
.a-hvp .a-konto .a-kontohode{padding:10px 16px;font-size:0.75rem;color:var(--muted);border-bottom:1px solid var(--rule)}
@media(max-width:600px){.a-top{height:48px}.a-topr{gap:4px}.a-meny{top:40px}.a-hvp{right:-8px}}

/* Demostripen */
.a-demo{background:#152C20;color:#D9E2D4;border-top:1px solid rgba(244,242,235,.08);font:0.75rem/1.45 var(--sans);padding:10px clamp(16px,4vw,40px)}
.a-demo strong{color:var(--lys)}
.a-demo .a-dshort,.a-demo .a-dxs{display:none}
@media(max-width:600px){.a-demo{padding-top:7px;padding-bottom:7px}.a-demo .a-dlong{display:none}.a-demo .a-dshort{display:inline}}
@media(max-width:385px){.a-demo .a-dmid{display:none}.a-demo .a-dxs{display:inline}}

/* Bunnteksten */
.a-fot{position:relative;isolation:isolate;overflow:hidden;flex:none;margin-top:calc(-1 * var(--kurve));padding:calc(var(--kurve) + 40px) clamp(16px,4vw,40px) 44px;color:#E9E6DC;background:${KORN},radial-gradient(80% 90% at 12% 0%,rgba(38,70,52,.55),rgba(38,70,52,0)),linear-gradient(175deg,#1B3527 0%,#152C20 55%,#10251A 100%),#152C20;-webkit-mask:${KURVE_TOPP} top/100% var(--kurve) no-repeat,linear-gradient(#000 0 0) bottom/100% calc(100% - var(--kurve) + 2px) no-repeat;mask:${KURVE_TOPP} top/100% var(--kurve) no-repeat,linear-gradient(#000 0 0) bottom/100% calc(100% - var(--kurve) + 2px) no-repeat;font-family:var(--sans)}
.a-fot::before{content:"";position:absolute;inset:-14% -10%;z-index:-1;pointer-events:none;animation:a-folder 70s ease-in-out infinite alternate;background:${ARK}}
.a-fot .a-in{max-width:1080px;margin:0 auto;display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap;align-items:flex-end}
.a-fot .a-lg{font-weight:700;letter-spacing:2px;font-size:0.8125rem;color:var(--lys)}
.a-fot p{margin:6px 0 0;font-size:0.8125rem;color:#C9D2C4;max-width:460px}
.a-fot .a-sm{font-size:0.75rem;color:#C9D2C4}
.a-fot a{color:#E9E6DC}
.a-fot :focus-visible{outline:2px solid var(--messing);outline-offset:2px}

/* Sidene */
.a-side{max-width:1080px;margin:0 auto;padding:28px clamp(16px,4vw,40px) 0;display:flex;flex-direction:column;gap:24px;color:var(--ink);font-size:0.875rem;line-height:1.5}
.a-side.a-smal{max-width:880px}
.a-side h1,.a-side h2,.a-side h3{font-family:var(--serif);font-weight:400;margin:0;font-optical-sizing:none}
.a-side p{margin:0}
.a-side a{color:var(--ink)}
.a-side a:hover{color:var(--teak)}
.a-lnk{display:flex;justify-content:space-between;gap:16px;font-size:0.8125rem}
.a-back,.a-lnk a{position:relative;color:var(--muted);font-size:0.8125rem;align-self:flex-start;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:6px;text-decoration-color:var(--rule)}
.a-back:hover,.a-lnk a:hover{color:var(--ink);text-decoration-color:var(--ink)}
.a-back::after{content:'';position:absolute;inset:-12px -8px}
.a-eye{margin:0;font-size:0.6875rem;letter-spacing:3px;color:var(--teak);display:flex;align-items:center;gap:16px;text-transform:uppercase}
.a-eye::before{content:"";width:44px;height:1px;background:var(--teak);flex:none}
.a-eye.a-nol::before{display:none}
.a-h1{font-family:var(--serif);font-weight:400;font-optical-sizing:none;color:var(--ink);font-size:clamp(26px,3.4vw,34px);line-height:1.05;margin-top:6px!important;text-wrap:balance}
.a-intro{margin-top:8px!important;font-size:0.875rem;color:var(--muted);max-width:760px}
.a-intro strong{color:var(--ink)}
.a-head{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;flex-wrap:wrap}
.a-acts{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.a-muted{color:var(--muted)}
.a-lab{margin:0;font-size:0.6875rem;letter-spacing:3px;font-weight:700;color:var(--teak);text-transform:uppercase}
.a-okl{display:flex;align-items:center;gap:6px;color:var(--skog)}
.a-note{font-size:0.75rem;color:var(--muted);margin:0;max-width:720px}
.a-empty{padding:28px 0;color:var(--muted);font-size:0.875rem}
.a-ok{color:var(--skog);font-weight:700}
.a-warn{color:var(--teak);font-weight:700}
.a-pi{width:13px;height:13px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.a-sec{display:flex;flex-direction:column;gap:14px}
.a-sec h2{font-size:1.375rem;line-height:1.15}
.a-box{background:rgba(247,246,239,.82);border:1px solid var(--rule);padding:18px 20px}

/* Knapper */
.a-btn,.a-ghost{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:9px 16px;font:700 0.8125rem/1.2 var(--sans);text-decoration:none;cursor:pointer;transition:background-color .2s,color .2s}
.a-btn{background:var(--skog);color:var(--lys)!important;border:1px solid var(--skog)}
.a-btn:hover{background:var(--smaragd);color:#fff!important}
.a-ghost{background:transparent;color:var(--ink)!important;border:1px solid var(--ink)}
.a-ghost:hover{background:var(--hover)}
.a-btn:disabled,.a-ghost:disabled{opacity:.5;cursor:default}
.a-btn.a-sm,.a-ghost.a-sm{min-height:36px;padding:6px 14px}
.a-btn.a-stor,.a-ghost.a-stor{min-height:48px;font-size:0.875rem}
.a-linkbtn{position:relative;font:inherit;font-size:0.75rem;background:none;border:0;color:var(--muted);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:6px;text-decoration-color:var(--rule);cursor:pointer;padding:6px 0}
.a-linkbtn:hover{color:var(--ink);text-decoration-color:var(--ink)}
.a-linkbtn::after{content:'';position:absolute;inset:-12px -4px}
.a-chip{display:inline-flex;align-items:center;gap:6px;font:0.75rem/1.3 var(--sans);padding:5px 10px;border:1px solid var(--rule);background:var(--hvit);color:var(--muted);text-decoration:none}
.a-chip.todo{color:var(--teak);font-weight:700}
.a-chip.ok{color:var(--skog)}

/* Neste steg */
.a-next{background:rgba(247,246,239,.82);border:1px solid var(--rule);padding:12px;margin:28px -12px 0;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.a-next .a-lab{font-size:0.625rem}
.a-next h2{font-family:var(--serif);font-weight:500;font-size:0.9375rem;line-height:1.15;margin-top:3px!important}
.a-next p.a-tx{font-size:0.8125rem;color:var(--muted);margin-top:4px}

/* Stegene på oversikten, og Praktisk */
.a-steps{border-bottom:1px solid var(--rule);margin:0 -12px}
.a-grp{display:grid;grid-template-columns:48px minmax(0,1fr) auto 24px;align-items:center;gap:16px;padding:18px 12px;border-top:1px solid var(--rule);text-decoration:none;color:var(--ink)!important;transition:color .2s}
.a-grp .a-n{font-family:var(--serif);font-size:1rem;color:var(--teak)}
.a-grp .a-gt{display:block;font-family:var(--serif);font-size:clamp(20px,2.4vw,24px);line-height:1.1}
.a-grp .a-gd{display:block;font-size:0.8125rem;color:var(--muted);max-height:0;opacity:0;overflow:hidden;transition:max-height .2s,opacity .2s,margin .2s}
.a-grp .a-gs2{display:block;font-size:0.8125rem;color:var(--muted);margin-top:3px}
.a-grp:hover .a-gd,.a-grp:focus-visible .a-gd,.a-grp.cur .a-gd{max-height:3em;opacity:1;margin-top:3px}
@media (hover:none){.a-grp .a-gd{max-height:none;opacity:1;margin-top:3px}}
.a-grp:hover .a-gt{color:var(--teak)}
.a-grp .a-st{font-size:0.8125rem;color:var(--muted);text-align:right}
.a-grp .a-st.here{font-size:0.6875rem;letter-spacing:2px;font-weight:700;color:var(--teak)}
.a-grp .a-swatch{display:block;width:22px;height:22px;border:1px solid var(--rule)}
.a-inp.a-kode{letter-spacing:2px;max-width:260px}
.a-inp.a-kode::placeholder{letter-spacing:0}
.a-grp .a-ar{font-size:1.125rem;text-align:right}
.a-grp .a-pi2{width:20px;height:20px;fill:none;stroke:var(--teak);stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round}
.a-grp.cur{position:relative;isolation:isolate;overflow:hidden;color:var(--lys)!important;background:${MORK};border-color:transparent}
.a-grp.cur .a-n,.a-grp.cur .a-st.here{color:var(--messing)}
.a-grp.cur .a-gt,.a-grp.cur:hover .a-gt,.a-grp.cur .a-ar{color:var(--lys)}
.a-grp.cur .a-gd{color:#C9D2C4}
.a-grp.cur:focus-visible{outline:3px solid var(--messing);outline-offset:2px}
@media(max-width:600px){.a-grp{grid-template-columns:32px minmax(0,1fr) auto;row-gap:2px}.a-grp .a-st{grid-column:2;grid-row:2;text-align:left}.a-grp .a-ar{grid-column:3;grid-row:1/3}}
.a-faser{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid var(--rule);border-bottom:1px solid var(--rule)}
.a-faser>div{padding:16px 18px;border-left:1px solid var(--rule)}
.a-faser>div:first-child{border-left:0;padding-left:0}
.a-faser .on{background:rgba(247,246,239,.7);padding-left:18px}
.a-faser h3{font-size:1.125rem;line-height:1.2;margin-top:6px!important}
@media(max-width:560px){.a-faser{grid-template-columns:1fr}.a-faser>div{border-left:0;border-top:1px solid var(--rule);padding-left:0}.a-faser>div:first-child{border-top:0}.a-faser .on{padding-left:12px}}

/* Mørkt bånd med fremdriften øverst på stegsidene */
.a-topband{position:relative;isolation:isolate;overflow:hidden;color:#E9E6DC;margin:-28px calc(50% - 50vw) 0;padding:26px calc(50vw - 50%) calc(var(--kurve) + 30px);display:flex;flex-direction:column;gap:22px;background:${MORK};-webkit-mask:linear-gradient(#000 0 0) top/100% calc(100% - var(--kurve) + 2px) no-repeat,${KURVE_BUNN} bottom/100% var(--kurve) no-repeat;mask:linear-gradient(#000 0 0) top/100% calc(100% - var(--kurve) + 2px) no-repeat,${KURVE_BUNN} bottom/100% var(--kurve) no-repeat}
.a-topband::before{content:"";position:absolute;inset:-14% -10%;z-index:-1;pointer-events:none;animation:a-folder 70s ease-in-out infinite alternate;background:${ARK}}
.a-topband .a-back{color:#C9D2C4;text-decoration-color:rgba(244,242,235,.3)}
.a-topband .a-back:hover{color:var(--lys);text-decoration-color:var(--lys)}
.a-topband :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-prog ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.a-prog li{display:flex}
.a-prog li>a{flex:1;min-width:0;display:block;padding:10px 4px 12px 0;margin:-10px 0 -12px;text-decoration:none;color:var(--lys);cursor:pointer;-webkit-tap-highlight-color:rgba(156,199,170,.18)}
.a-prog li>a:hover .a-pt{text-decoration:underline}
.a-prog .a-pt{margin:0 0 8px;font-size:0.6875rem;letter-spacing:3px;text-transform:uppercase;color:var(--lys)}
.a-prog .cur .a-pt{color:var(--messing);font-weight:700}
.a-prog .later .a-pt{color:#B9C4B5}
.a-bar{display:block;height:6px;background:rgba(244,242,235,.18)}
.a-bar i{display:block;height:100%;background:var(--sheen)}
.a-prog .a-ps{display:flex;gap:5px;align-items:flex-start;margin-top:6px;font-size:0.6875rem;color:#B9C4B5;line-height:1.35}
.a-prog .a-ps.ok{color:var(--sheen)}
.a-prog .a-ps.todo{color:var(--messing);font-weight:700}
.a-prog .a-ps .a-pi{width:12px;height:12px;margin-top:1px}
.a-prog .a-psh{display:none}
@media(max-width:600px){.a-topband{padding-top:20px;gap:16px;padding-bottom:calc(var(--kurve) + 14px)}.a-prog .a-pl{display:none}.a-prog .a-psh{display:inline}.a-prog .a-ps,.a-prog .a-pt{white-space:nowrap}.a-prog ol{grid-template-columns:repeat(4,minmax(max-content,1fr))}.a-prog .a-pt{letter-spacing:1px;font-size:0.625rem}.a-prog li>a{padding-right:8px}}

/* Faner, visninger og verktøy */
.a-tools{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--rule)}
.a-tabs{display:flex;gap:24px;flex-wrap:wrap}
.a-tab{position:relative;font:inherit;font-size:0.8125rem;background:none;border:0;border-bottom:2px solid transparent;padding:8px 0;margin-bottom:-1px;cursor:pointer;color:var(--muted);min-height:40px;text-decoration:none;display:inline-flex;align-items:center}
.a-tab[aria-pressed=true],.a-tab[aria-current=page]{color:var(--ink);font-weight:700;border-bottom-color:var(--skog)}
.a-right{display:flex;gap:10px;align-items:center;padding-bottom:6px;flex-wrap:wrap}
.a-right select,.a-sel{font:inherit;font-size:0.8125rem;min-height:36px;border:1px solid rgba(42,29,20,.55);background:var(--hvit);color:var(--ink);padding:0 8px}
.a-modes{display:flex;border:1px solid var(--rule)}
.a-mode{background:transparent;border:0;border-left:1px solid var(--rule);width:40px;height:36px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--ink);padding:0}
.a-mode svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6}
.a-mode:first-child{border-left:0}
.a-mode[aria-pressed=true]{background:var(--skog);color:var(--lys)}
.a-mode:hover:not([aria-pressed=true]){background:var(--hover)}
.a-selbtn{min-height:38px;padding:0 14px}
.a-selbtn[aria-pressed=true]{background:var(--skog);color:var(--lys)!important;border-color:var(--skog)}
.a-sok{font:inherit;font-size:0.875rem;min-height:36px;border:1px solid rgba(42,29,20,.55);background:var(--hvit);color:var(--ink);padding:0 10px;width:200px;max-width:100%}

/* Rutenett og liste */
.a-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0 16px}
@media(max-width:900px){.a-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:560px){.a-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.a-pic,.a-nopic{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;background:var(--silke)}
.a-nopic{display:flex;align-items:center;justify-content:center;font-size:0.75rem;color:var(--muted);text-align:center}
.a-card{display:grid;grid-row:span 5;grid-template-rows:subgrid;row-gap:0;align-content:start;padding-bottom:28px}
.a-card a.a-im{display:block;text-decoration:none}
.a-card a.a-im:hover .a-pic{opacity:.92}
/* Kortene i rutenettet viser hele bildet (stående bilder kuttes ikke, PR #86); de små radbildene beskjæres */
.a-card .a-pic{object-fit:contain}
.a-card p{margin:2px 0 0;font-size:0.75rem;color:var(--muted)}
.a-card .a-nm{position:relative;margin-top:8px;font-size:0.8125rem;font-weight:700;line-height:1.3;color:var(--ink);display:block;text-decoration:none;align-self:start}
.a-card .a-nm:hover{text-decoration:underline}
.a-card .a-nm::after{content:'';position:absolute;inset:-12px -8px}
.a-card .a-w{color:var(--teak)}
.a-card .a-ca{align-self:start;margin-top:8px}
.a-qa{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.a-qa .a-ghost,.a-qa .a-btn{min-height:34px;padding:0 6px;font-size:0.75rem}
.a-done{display:flex;justify-content:space-between;align-items:center;min-height:34px;font-size:0.75rem;border-top:1px solid var(--rule)}
.a-done b{color:var(--skog)}
.a-done .a-nei{color:var(--muted)}
.a-whyl{display:inline-block;margin-top:6px;font-size:0.75rem;font-weight:700;color:var(--teak)!important}
.a-ny{display:inline-block;font-size:0.625rem;font-weight:700;letter-spacing:1px;background:var(--teak);color:#fff;padding:1px 6px;vertical-align:2px;margin-left:6px}
.a-row{display:grid;grid-template-columns:56px minmax(0,1fr) 150px auto;gap:16px;align-items:center;padding:12px 0;border-top:1px solid var(--rule)}
.a-row .a-pic,.a-row .a-nopic{width:56px;height:56px;font-size:0.625rem}
.a-row .a-nm{margin:0;font-size:0.875rem;font-weight:700;text-decoration:none;color:var(--ink)}
.a-row .a-nm:hover{text-decoration:underline}
.a-row .a-sub{margin:2px 0 0;font-size:0.75rem;color:var(--muted)}
.a-row .a-wa{margin:0;font-size:0.75rem;color:var(--muted)}
.a-ans{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
.a-ans .a-ghost,.a-ans .a-btn{padding:0 14px;min-height:36px;font-size:0.8125rem}
.a-ans .a-val{font-weight:700}
.a-liste{border-bottom:1px solid var(--rule)}
@media(max-width:700px){.a-row{grid-template-columns:48px minmax(0,1fr);gap:6px 12px}.a-row .a-pic,.a-row .a-nopic{width:48px;height:48px}.a-row .a-wa,.a-row .a-ans{grid-column:2}.a-row .a-ans{justify-content:flex-start}}

/* Velg flere */
.a-selbar{position:relative;margin-top:16px;padding:14px 52px 14px 18px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;color:#ECF0E2;background:${KORN},radial-gradient(120% 140% at 15% 0%,#34503c 0%,#24392A 55%,#1B3527 100%)}
.a-selbar .a-sl,.a-selbar .a-sr{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.a-selbar .a-sl strong{font-size:0.9375rem;margin-right:6px}
.a-selg{position:relative;font:inherit;font-size:0.75rem;font-weight:700;cursor:pointer;padding:0 12px;min-height:32px;background:transparent;color:#ECF0E2;border:2px solid #34503C}
.a-selg:hover:not(:disabled){background:#34503C}
.a-selg::after{content:'';position:absolute;inset:-4px -2px}
.a-sell{font:inherit;font-size:0.8125rem;font-weight:700;cursor:pointer;min-height:38px;padding:0 14px;background:#E2EACD;color:var(--ink);border:1px solid #E2EACD}
.a-sell:hover:not(:disabled){background:#ECF0E2;border-color:#ECF0E2}
.a-sell.yes{background:#3F6049;color:#ECF0E2;border-color:#3F6049}
.a-sell.yes:hover:not(:disabled){background:#4A6E55;border-color:#4A6E55}
.a-selbar button:disabled{opacity:.45;cursor:default}
.a-selbar :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-selx{position:absolute;top:6px;right:8px;width:34px;height:34px;border:0;background:none;color:#ECF0E2;font-size:1.5rem;line-height:1;cursor:pointer}
.a-selx:hover{color:var(--messing)}
.a-selmsg{margin-top:16px;padding:12px 18px;background:var(--silke);display:flex;justify-content:space-between;align-items:center;gap:12px}
.a-pick{font:inherit;text-align:left;cursor:pointer;background:none;border:0;padding:0;color:var(--ink);width:100%}
.a-pick:focus-visible{outline:2px solid var(--teak);outline-offset:3px}
.a-card.a-pick{display:flex;flex-direction:column;padding-bottom:24px}
.a-card.a-pick .a-pw{position:relative;display:block}
.a-card.a-pick .a-pw .a-pchk{position:absolute;top:8px;left:8px}
.a-card.a-pick .a-vv{font-size:0.75rem;color:var(--muted)}
.a-pchk{width:22px;height:22px;display:grid;place-items:center;font-size:0.8125rem;font-weight:700;background:var(--hvit);border:1px solid var(--ink);color:var(--lys);flex:none}
.a-pick[aria-pressed=true] .a-pchk{background:var(--skog);border-color:var(--skog)}
.a-card.a-pick[aria-pressed=true] .a-pic,.a-card.a-pick[aria-pressed=true] .a-nopic{outline:3px solid var(--skog);outline-offset:-3px}
.a-row.a-pick{grid-template-columns:22px 56px minmax(0,1fr);border:0;border-top:1px solid var(--rule)}
@media(max-width:700px){.a-selbar{padding-right:48px}.a-right{flex-wrap:wrap}}

/* Gjenstanden: bilde til venstre, tekst og knapper til høyre (gjenstandssiden og «Én og én») */
.a-one{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:32px;align-items:stretch}
.a-one .a-pic,.a-one .a-nopic{aspect-ratio:4/3}
.a-one .a-pic{object-fit:contain}
.a-ipic{position:relative}
.a-ipic .a-byl{position:absolute;left:0;top:100%;margin:8px 0 0;font-size:0.75rem;color:var(--muted)}
.a-iside{display:flex;flex-direction:column;min-width:0}
.a-ititle{font-size:2rem!important;line-height:1.1;margin-top:6px!important}
.a-idesc{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-top:12px;font-size:0.9375rem}
.a-ddv{display:flex;flex-direction:column;align-items:flex-start;gap:8px;flex:1;min-width:0}
.a-dclip{display:flex;flex-direction:column;gap:8px;position:relative;overflow:hidden}
.a-dclip.cut:not(.open){cursor:pointer}
.a-dclip.open{max-height:none!important}
.a-dclip p{margin:0;font-size:0.9375rem;line-height:1.5}
.a-dwho{font-weight:700}
.a-dmorebtn{font-size:0.8125rem;color:var(--teak);padding:4px 0;margin-top:2px}
.a-ibot{margin-top:auto;padding-top:28px;display:flex;flex-direction:column;gap:26px}
.a-ival{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-top:22px;border-top:1px solid var(--rule)}
.a-ival.two{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.a-vlab{display:flex;align-items:center;gap:6px;font-size:0.6875rem;letter-spacing:2.5px;text-transform:uppercase;color:var(--muted)}
.a-vrow{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.a-vbig{font-family:var(--serif);font-size:1.625rem;line-height:1.2;color:var(--ink)}
.a-vsug{font-size:0.8125rem;font-style:italic;color:var(--muted);margin-top:6px}
.a-cbtn{flex:none;width:32px;height:32px;display:grid;place-items:center;border:1px solid #A9B39C;background:transparent;color:var(--skog);cursor:pointer}
.a-cbtn:hover{background:var(--hover);border-color:var(--skog)}
.a-big{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.a-big .a-btn,.a-big .a-ghost{min-height:48px;font-size:0.875rem}
.a-aband{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:14px 18px;color:#ECF0E2;background:${KORN},radial-gradient(120% 140% at 15% 0%,#2f4a37 0%,#24392A 55%,#1B3527 100%)}
.a-aband span{font-weight:700;font-size:1rem;display:flex;align-items:center;gap:8px}
.a-aband button{font:inherit;font-size:0.8125rem;background:none;border:0;padding:6px 0;min-height:36px;cursor:pointer;color:var(--messing);text-decoration:underline;text-underline-offset:3px}
.a-aband :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-aband.nei{background:var(--silke);color:var(--ink)}
.a-aband.nei button{color:var(--teak)}
.a-aband.nei :focus-visible{outline-color:var(--smaragd)}
.a-iform{width:100%;margin-top:6px}
.a-iform .a-ig{align-items:flex-start}
.a-iform label{display:block;font-size:0.75rem;font-weight:700;margin-bottom:4px}
.a-ig{display:flex;gap:8px;flex-wrap:wrap}
.a-ig input,.a-ig textarea{flex:1;min-width:160px;min-height:40px;padding:0 12px;font:inherit;font-size:1rem;border:1px solid rgba(42,29,20,.55);background:var(--hvit);color:var(--ink)}
.a-ig textarea{padding:8px 12px;min-height:72px;resize:vertical}
.a-isec{border-top:1px solid var(--rule);padding-top:18px;display:flex;flex-direction:column;gap:2px}
.a-isec>.a-eye{margin:0 0 8px}
.a-irow{display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px;padding:10px 0;border-bottom:1px solid var(--rule);font-size:0.875rem;align-items:baseline}
.a-irow .a-iw{display:flex;align-items:center;gap:6px}
.a-ini{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;flex:none;background:var(--skog);color:var(--lys);font-size:0.6875rem;font-weight:700;margin-right:4px}
.a-ini.k1{background:var(--teak)}.a-ini.k2{background:#4F463A}.a-ini.k3{background:var(--smaragd)}.a-ini.k4{background:#5E4A6E}
.a-irow .a-ini{width:22px;height:22px;font-size:0.625rem;margin:0}
.a-wlist{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,max-content);gap:6px 16px}
.a-wlist li{display:flex;align-items:center;gap:6px;font-size:0.8125rem}
.a-wlist .a-ini{width:18px;height:18px;font-size:0.625rem;margin:0}
.a-wnone{margin-top:6px;font-size:0.875rem;font-style:italic;color:var(--muted)}
.a-morebtn{position:absolute;left:12px;bottom:12px;display:inline-flex;align-items:center;gap:6px;padding:10px 16px;font-size:0.875rem;font-weight:700;color:var(--ink)!important;text-decoration:none;background:#F4F6EE;border:1px solid var(--ink)}
.a-morebtn:hover{background:#fff}
.a-eyerow{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.a-eyerow .a-cnt{font-size:0.75rem;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.a-onenav{display:flex;justify-content:space-between;align-items:center;margin-top:22px;padding-top:14px;border-top:1px solid var(--rule)}
.a-onenav button{font:inherit;font-size:0.8125rem;font-weight:700;background:none;border:0;cursor:pointer;color:var(--ink);padding:8px 0;min-height:44px;min-width:44px}
.a-onenav button:disabled{color:rgba(42,29,20,.38);cursor:default}
.a-enbar{display:none}
.a-why textarea{width:100%;font:inherit;font-size:1rem;border:1px solid rgba(42,29,20,.55);background:rgba(247,246,239,.9);color:var(--ink);padding:10px 12px;resize:vertical}
@media(max-width:700px){.a-one{grid-template-columns:1fr;gap:16px}.a-ipic .a-byl{position:static}.a-irow{grid-template-columns:1fr;gap:2px}.a-morebtn{left:8px;bottom:8px;padding:8px 12px;font-size:0.8125rem}}
@media(max-width:600px){
  .a-enfull{position:fixed;inset:0;z-index:1000;margin:0!important;overflow-y:auto;scroll-padding:56px 0 56px;-webkit-overflow-scrolling:touch;padding:0 16px;display:flex;flex-direction:column;background:linear-gradient(180deg,#F1F3EA,#ECF0E2)}
  html:has(.a-enfull){overflow:hidden}
  .a-enfull .a-enbar{display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:2;margin:0 -16px 12px;padding:2px 4px 2px 16px;background:var(--skog);color:#ECF0E2;font-size:0.8125rem;font-weight:700}
  .a-enfull .a-enbar button{width:44px;height:44px;border:0;background:none;color:#ECF0E2;font-size:1.75rem;line-height:1;cursor:pointer}
  .a-enfull .a-enbar :focus-visible{outline:2px solid var(--messing);outline-offset:-2px}
  .a-enfull .a-one{gap:12px}
  .a-enfull .a-pic,.a-enfull .a-nopic{height:30vh;width:100%;object-fit:contain;aspect-ratio:auto}
  .a-enfull .a-ititle{font-size:1.5rem!important;margin-top:2px!important}
  .a-enfull .a-eyerow .a-cnt{display:none}
  .a-enfull .a-vbig{font-size:1.25rem}
  .a-enfull .a-ibot{padding-top:16px;gap:16px}
  .a-enfull .a-ival{padding-top:14px}
  .a-enfull .a-onenav{position:sticky;bottom:0;margin:auto -16px 0;padding:0 16px;background:#ECF0E2;border-top:1px solid var(--rule)}
  .a-enfull .a-morebtn{padding:7px 11px;font-size:0.75rem}
}

/* Gjenstandssiden: bildene, verdien, hvem som vil ha den, og detaljene under */
.a-side .a-eye,.a-side .a-vlab{font-family:var(--sans);font-weight:400}
.a-car{position:relative}
.a-car .a-pic{object-fit:contain}
.a-carb{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;display:grid;place-items:center;border:0;background:rgba(42,29,20,.66);color:#F4F2EB;font-size:1.625rem;line-height:1;cursor:pointer}
.a-carb:hover{background:rgba(42,29,20,.85)}
.a-carb:disabled{opacity:0;pointer-events:none}
.a-carl{left:8px}.a-carr{right:8px}
.a-carn{position:absolute;right:8px;bottom:8px;padding:3px 8px;font-size:0.75rem;background:rgba(42,29,20,.66);color:#F4F2EB}
.a-vsrc{font-size:0.75rem;color:var(--muted);margin-top:-4px}
.a-one:has(.a-ipic>.a-byl){margin-bottom:14px}
.a-vuse{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.a-vmid{font-size:1.375rem;margin:0}
.a-dslett{font-size:0.75rem;padding:0;margin-left:4px}
.a-rowb{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.a-ireason{display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-width:0}
.a-isec .a-eyerow{align-items:center;margin-bottom:6px}
.a-isec .a-eyerow .a-eye{margin:0}
.a-talk{display:flex;flex-direction:column;gap:4px;padding:12px 16px;background:var(--silke);font-size:0.875rem;margin:2px 0 6px}
.a-talk b{color:var(--teak)}
.a-wdone{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 14px;background:var(--hvit);border:1px solid var(--rule);font-size:0.875rem;margin:2px 0 6px}
.a-assign{display:flex;flex-direction:column;gap:10px;padding:16px;background:rgba(247,246,239,.82);border:1px solid var(--rule);margin:2px 0 10px}
.a-assign>.a-box{padding:10px 12px;font-size:0.8125rem}
.a-plist{display:flex;flex-direction:column;gap:6px}
.a-plist button{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 12px;background:var(--hvit);border:1px solid var(--rule);font:inherit;font-size:0.875rem;color:var(--ink);cursor:pointer;text-align:left}
.a-plist button:hover,.a-plist button[aria-pressed=true]{border-color:var(--ink)}
.a-plist .a-ini{margin:0}
.a-ptag{margin-left:auto;font-size:0.75rem;color:var(--smaragd)}
.a-ie{padding:10px 0;font-style:italic}
.a-itxt{font-size:0.875rem;line-height:1.6;max-width:720px}
.a-ih2{font-size:1.375rem}
.a-vote{display:flex;flex-direction:column;gap:8px;margin-top:6px}
.a-dets{display:flex;flex-direction:column;border-bottom:1px solid var(--rule)}
.a-dets>details{background:none!important;border:0!important;border-top:1px solid var(--rule)!important;padding:0!important;margin:0!important}
.a-dets>details>summary{font-size:0.875rem!important;font-weight:700;padding:14px 0!important;min-height:48px;cursor:pointer;color:var(--ink)!important}
.a-dets>details>:not(summary){padding-bottom:16px}
/* Ferdig med å ta stilling */
.a-fin{display:flex;flex-direction:column;gap:12px;padding:12px 0 8px;max-width:760px}
.a-fin h2{font-size:1.625rem;line-height:1.15}
.a-wr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:16px;padding:8px 0;border-top:1px solid var(--rule);font-size:0.875rem;min-height:48px}
.a-wr .a-wl,.a-wr .a-wd{text-align:center}
.a-wr .a-wl{color:var(--teak);font-weight:700}
.a-wr .a-wd{color:var(--skog)}

/* Legg til */
.a-choice{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.a-choice a{display:block;border:1px solid var(--ink);background:var(--hvit);padding:28px;text-decoration:none;color:var(--ink);min-height:180px}
.a-choice a:hover{background:var(--hover);color:var(--ink)}
.a-choice h2{font-size:1.5rem;margin-top:14px!important}
.a-choice p{margin-top:6px!important;color:var(--muted)}
.a-choice svg{width:36px;height:36px;stroke:var(--skog);fill:none;stroke-width:1.5}
@media(max-width:600px){.a-choice{grid-template-columns:1fr}}

/* Arvinger */
.a-hcards{display:grid;gap:16px}
.a-hcards.n1,.a-hcards.n2{grid-template-columns:repeat(2,minmax(0,1fr))}
.a-hcards.n3{grid-template-columns:repeat(3,minmax(0,1fr))}
.a-hcards.n4{grid-template-columns:repeat(4,minmax(0,1fr));gap:13px}
.a-hcard{position:relative;color:#ECF0E2;padding:18px 24px 20px;display:flex;flex-direction:column;gap:12px;background:${KORN},radial-gradient(120% 90% at 18% 0%,#34503c 0%,#24392A 50%,#1B3527 100%)}
.a-hcards.n4 .a-hcard{padding:17px 19px 19px}
.a-hcard h3{margin:0;padding-bottom:12px;border-bottom:1px solid rgba(236,240,226,.18);font-family:var(--serif);font-weight:400;font-size:1.5rem;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.a-hcards.n4 .a-hcard h3{font-size:1.2188rem}
.a-hcards.n1 .a-hcard h3,.a-hcards.n2 .a-hcard h3{font-size:1.625rem}
.a-hcard dl{margin:0;display:flex;flex-direction:column;gap:10px}
.a-hcards.n1 .a-hcard dl,.a-hcards.n2 .a-hcard dl{display:grid;grid-template-columns:1fr 1fr;gap:14px 28px}
.a-hcard dt{font-size:0.6562rem;letter-spacing:2.6px;text-transform:uppercase;color:var(--sheen)}
.a-hcard dd{margin:2px 0 0;font-size:0.9375rem;overflow-wrap:anywhere}
.a-hcards.n4 .a-hcard dd{font-size:0.8438rem}
.a-hcard .a-hok{color:#CFE7D6;font-weight:700}
.a-hcard .a-hwait{color:var(--messing);font-weight:700}
.a-hchk{list-style:none;margin:3px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.a-hchk li{display:flex;align-items:center;gap:8px}
.a-hchk i{font-style:normal;width:17px;height:17px;flex:none;display:grid;place-items:center;font-size:0.7188rem;font-weight:700;background:var(--sheen);color:#1B3527}
.a-hchk li.no{color:#C9D2C4}.a-hchk li.no i{background:transparent;border:1px solid #A9B6A8;color:#C9D2C4}
.a-hcard .a-hacts{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:auto;padding-top:10px;border-top:1px solid rgba(236,240,226,.18)}
.a-hcard .a-hacts button,.a-hcard .a-hacts a{position:relative;font:inherit;font-size:0.8125rem;background:none;border:0;padding:6px 0;cursor:pointer;color:var(--messing);text-decoration:underline;text-underline-offset:4px}
.a-hcard .a-hacts .slett{color:#F2B5A8}
.a-hcard :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
@media(max-width:900px){.a-hcards.n3,.a-hcards.n4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:700px){.a-hcards.n1,.a-hcards.n2,.a-hcards.n3,.a-hcards.n4{grid-template-columns:1fr}.a-hcards .a-hcard dl{grid-template-columns:1fr}}
.a-addp{position:relative;display:grid;grid-template-columns:1fr 1fr;margin:4px 0 6px;border:1px solid var(--rule);background:linear-gradient(180deg,#F4F6EE,#ECF0E2)}
.a-addc{padding:20px 22px 18px;display:flex;flex-direction:column;gap:8px}
.a-addc + .a-addc{border-left:1px solid var(--rule)}
.a-addc h3{font-size:1.375rem}
.a-addc .a-code{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:6px}
.a-addc .a-code span{font-family:var(--serif);font-size:1.625rem;letter-spacing:5px}
.a-invf{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:8px;margin-top:6px}
.a-addx{position:absolute!important;top:10px;right:14px;font-size:0.8125rem!important}
@media(max-width:760px){.a-addp{grid-template-columns:1fr}.a-addc + .a-addc{border-left:0;border-top:1px solid var(--rule)}.a-invf{grid-template-columns:1fr}}
.a-inp{font:inherit;font-size:1rem;min-height:40px;border:1px solid rgba(42,29,20,.55);background:var(--hvit);color:var(--ink);padding:0 10px;width:100%;min-width:0}
.a-inp.a-kort{width:160px}
.a-inp.a-pct{width:80px;text-align:right}
.a-f label{display:block;font-size:0.75rem;font-weight:700;margin-bottom:6px}
.a-seg{display:inline-flex;border:1px solid var(--ink);flex-wrap:wrap}
.a-seg button{font:inherit;font-size:0.8125rem;font-weight:700;background:transparent;border:0;border-left:1px solid var(--ink);padding:0 14px;min-height:38px;cursor:pointer;color:var(--ink)}
.a-seg button:first-child{border-left:0}
.a-seg button[aria-pressed=true]{background:var(--skog);color:var(--lys)}
.a-seg button:hover:not([aria-pressed=true]){background:var(--hover)}
.a-tbl{width:100%;border-collapse:collapse;font-size:0.8125rem}
.a-tbl th{font-size:0.75rem;text-align:left;color:var(--muted);font-weight:700;padding:8px 10px 8px 0;border-bottom:1px solid var(--rule)}
.a-tbl td{padding:12px 10px 12px 0;border-bottom:1px solid var(--rule);vertical-align:middle}
.a-tbl .a-num{text-align:right;white-space:nowrap}

.a-addp.a-en{grid-template-columns:1fr}
.a-hform{display:grid;grid-template-columns:1fr 1fr;gap:12px 14px;margin:4px 0 6px}
.a-hform .a-f label{font-size:0.75rem}
.a-ul{margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px}
.a-self{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;font-size:0.875rem;padding:14px 18px}
.a-self>span{flex:1 1 320px}
.a-hnote{font-size:0.8125rem;font-style:italic;color:#C9D2C4}
.a-hmail{display:flex;flex-direction:column;gap:6px;margin-top:4px}
.a-hmail .a-inp{min-height:36px}
.a-hcard .a-btn.a-lysk{background:var(--lys);color:var(--skog)!important;border-color:var(--lys)}
.a-hcard .a-hlink{font:inherit;font-size:0.8125rem;background:none;border:0;padding:6px 0;cursor:pointer;color:var(--messing);text-decoration:underline;text-underline-offset:4px}
.a-calc{display:flex;gap:24px;align-items:flex-end;flex-wrap:wrap}
.a-flab{margin:0 0 6px;font-size:0.75rem;font-weight:700}
@media(max-width:760px){.a-hform{grid-template-columns:1fr}}

.a-dlist{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
.a-dlist>li{display:flex;flex-direction:column;gap:4px;padding:14px 0;border-bottom:1px solid var(--rule);font-size:0.875rem}
.a-dlist>li>.a-rowb{margin-top:6px}
.a-dlist>li>.a-rowb:empty{display:none}
.a-dtop{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline}
.a-dtop b{font-size:0.9375rem}
.a-dyes{color:var(--smaragd);font-weight:700;font-size:0.8125rem}
.a-dtop .a-muted{font-size:0.8125rem}
.a-dwarn{color:var(--teak)}
.a-dblk{display:flex;flex-direction:column;align-items:flex-start;gap:6px;margin-top:4px}
.a-dform{display:flex;flex-direction:column;gap:10px;margin-top:8px;padding:14px 16px;background:rgba(247,246,239,.82);border:1px solid var(--rule);max-width:640px}
/* Fordel */
.a-cline{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:-12px}
.a-cline .a-cl{display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:0.875rem}
.a-cline .a-cw b{color:var(--teak)}
.a-cline .a-ck{color:var(--skog)}
.a-cline .a-cs{color:var(--rule)}
.a-vlab.wait,.a-vlab.todo{color:var(--teak);font-weight:700;letter-spacing:3px}
.a-vlab.ok{color:var(--skog);font-weight:700;letter-spacing:3px}
.a-metband{margin-top:28px}
.a-meth{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:10px}
.a-mcol{display:flex;flex-direction:column;gap:10px;padding:20px 20px 22px;color:#E9E6DC;background:${KORN},radial-gradient(90% 70% at 30% 20%,rgba(54,100,74,.85),rgba(54,100,74,0)),radial-gradient(70% 80% at 100% 100%,rgba(14,33,23,.8),rgba(14,33,23,0)),linear-gradient(160deg,#22402F 0%,#1B3527 55%,#152C20 100%),#1B3527}
.a-mcol.on{box-shadow:inset 0 0 0 2px var(--messing)}
.a-mcol h3{font-family:var(--sans)!important;font-weight:700!important;font-size:clamp(15px,1.5vw,17px);line-height:1.2;color:var(--lys)}
.a-mcol .a-fit{color:#C9D2C4;font-size:0.75rem;font-style:italic;min-height:3.6em}
.a-mcol .a-how summary{cursor:pointer;font-size:0.8125rem;font-weight:700;list-style:none;display:flex;align-items:center;gap:8px;min-height:36px;color:#E9E6DC}
.a-mcol .a-how summary::-webkit-details-marker{display:none}
.a-mcol .a-how summary::before{content:"+";font-size:1rem;width:12px}
.a-mcol .a-how[open] summary::before{content:"−"}
.a-mcol ol{margin:4px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:0.875rem;color:#E9E6DC}
.a-mcol .a-btn{align-self:flex-start;background:var(--lys);color:#1B3527!important;border-color:var(--lys)}
.a-mcol .a-btn:hover{background:#fff}
.a-mcol .a-ghost{align-self:flex-start;color:var(--lys)!important;border-color:rgba(244,242,235,.7)}
.a-mcol .a-ghost:hover{background:rgba(244,242,235,.12)}
.a-mcol :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-mcol .a-note{color:#C9D2C4}
@media(max-width:700px){.a-meth{grid-template-columns:1fr;gap:12px}.a-mcol{padding:18px}}
.a-wrow{display:grid;grid-template-columns:64px minmax(0,1.2fr) minmax(0,1fr) 120px;gap:24px;align-items:center;padding:14px 0;border-top:1px solid var(--rule);text-decoration:none;color:var(--ink)!important}
.a-wrow:hover{background:var(--hover)}
.a-wrow .a-pic,.a-wrow .a-nopic{width:64px;height:64px;font-size:0.625rem}
.a-wrow .a-wn{font-size:0.9375rem;font-weight:700}
.a-wrow .a-ww{font-size:0.875rem;color:var(--teak)}
.a-wrow .a-wv{font-size:0.875rem;color:var(--muted);text-align:right}
@media(max-width:700px){.a-wrow{grid-template-columns:56px minmax(0,1fr);gap:4px 14px}.a-wrow .a-pic,.a-wrow .a-nopic{width:56px;height:56px;grid-row:1/4}.a-wrow .a-wv{text-align:left}}

/* Rader på «Fordel»: gjenstanden, begrunnelsene og handlingen til høyre */
.a-ctds{border-bottom:1px solid var(--rule)}
.a-ctd{display:grid;grid-template-columns:72px minmax(0,1fr) minmax(0,240px);gap:18px;padding:18px 0;border-top:1px solid var(--rule);align-items:start}
.a-ctd>:first-child{width:100%!important;max-width:none!important}
.a-sec>h2.a-eye{font-size:0.6875rem;line-height:1.4}
.a-ctd h3{font-family:var(--sans)!important;font-size:0.9375rem!important;font-weight:700!important;line-height:1.3}
.a-ctd h3 a{color:var(--ink);text-decoration:none}
.a-ctd h3 a:hover{text-decoration:underline}
.a-ctd .a-ctdm{margin:2px 0 6px;font-size:0.75rem;color:var(--muted)}
.a-ctd .a-res{display:flex;flex-direction:column;gap:8px;align-items:flex-end;text-align:right}
.a-ctd .a-res .a-muted{font-size:0.8125rem}
.a-quote{margin:4px 0 0;font-size:0.8125rem;line-height:1.5}
.a-quote b{font-weight:700}
.a-quote i{color:var(--muted)}
.a-quote .a-ini{width:20px;height:20px;font-size:0.625rem;margin-right:6px;vertical-align:-5px}
.a-drawn{font-family:var(--serif);font-size:2rem;line-height:1;color:var(--smaragd)}
.a-order{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border-top:1px solid var(--rule);max-width:520px}
.a-order li{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--rule);font-size:0.875rem}
.a-order .a-on{font-weight:700;color:var(--smaragd)}
.a-turn{display:flex;flex-direction:column;gap:4px;padding:16px 20px;background:var(--silke);font-size:0.875rem}
.a-turn b{font-size:1.125rem;font-family:var(--serif);font-weight:400}
.a-applybar{position:fixed;left:0;right:0;bottom:0;z-index:90;color:#ECF0E2;background:${KORN},radial-gradient(120% 140% at 15% 0%,#34503c 0%,#24392A 55%,#1B3527 100%)}
.a-applybar>div{max-width:1120px;margin:0 auto;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.a-applybar strong{font-size:0.9375rem}
.a-applybar p{margin:2px 0 0;font-size:0.8125rem;color:#C9D2C4}
.a-applybar .a-btn{background:var(--lys);color:#1B3527!important;border-color:var(--lys)}
.a-applybar .a-btn:hover{background:#fff}
.a-applybar :focus-visible{outline:2px solid var(--messing);outline-offset:2px}
.a-hasbar{padding-bottom:120px}
@media(max-width:700px){.a-ctd{grid-template-columns:56px minmax(0,1fr);gap:4px 14px}.a-ctd .a-res{grid-column:2;align-items:flex-start;text-align:left;margin-top:8px}.a-applybar .a-btn{width:100%}.a-hasbar{padding-bottom:170px}}

/* Protokoll */
.a-pib{position:relative;display:inline-flex;align-items:center;gap:8px;min-height:30px;padding:4px 10px;font-size:0.75rem;border:0;color:var(--lys)!important;background:${KORN},linear-gradient(160deg,#2C5139 0%,#1B3527 60%,#152C20 100%),#1B3527}
.a-pib:hover{background:${KORN},linear-gradient(160deg,#36644A 0%,#22402F 60%,#1B3527 100%),#22402F}
.a-pib svg{transition:transform .2s}
.a-pib[aria-expanded=true] svg{transform:rotate(180deg)}
.a-pib::after{content:'';position:absolute;inset:-4px -2px}
.a-pinfo{position:relative;margin-top:-8px;padding:20px 52px 20px 22px;background:var(--hvit);border:1px solid var(--rule);border-top:3px solid var(--skog);display:flex;flex-direction:column;gap:10px}
.a-pinfo h3{font-size:1.375rem}
.a-pinfo p{font-size:0.875rem;color:var(--muted);max-width:760px}
.a-pst{list-style:none;margin:4px 0;padding:0;display:flex;flex-direction:column;border-top:1px solid var(--rule);max-width:520px}
.a-pst li{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid var(--rule);font-size:0.875rem}
.a-pst li.pl{font-size:0.8125rem;color:var(--muted);justify-content:flex-start}
.a-pst .pd{color:var(--skog)}.a-pst .pw{color:var(--teak)}
.a-pix{position:absolute;top:8px;right:10px;width:34px;height:34px;border:0;background:none;font-size:1.5rem;line-height:1;cursor:pointer;color:var(--ink)}
.a-pix:hover{color:var(--teak)}
.a-glist{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
.a-glist li{display:flex;justify-content:space-between;align-items:center;gap:6px 16px;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid var(--rule);font-size:0.875rem}
.a-glist li>span:last-child{font-size:0.8125rem}
.a-ovm{display:none}
@media(max-width:600px){
  .a-cline.a-stable .a-cl{flex-direction:column;align-items:stretch;gap:8px;width:100%}
  .a-cline.a-stable .a-cl>.a-vlab{align-self:flex-start}
  .a-cline.a-stable .a-pib{width:100%;justify-content:space-between;min-height:40px}
  .a-tbl.a-har-ovm{display:none}
  .a-ovm{display:block}
  .a-ovr{padding:14px 0;border-top:1px solid var(--rule)}
  .a-ovr.ovx{display:flex;justify-content:space-between;align-items:center;padding:12px 0}
  .a-ovr.ovx i{font-size:0.8125rem;color:var(--muted)}
  .a-ovh{display:flex;align-items:center;gap:10px;font-size:0.9375rem}
  .a-ovl{margin:6px 0 8px!important;font-size:0.8125rem;color:var(--muted)}
  .a-ovv{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:0.875rem}
  .a-ovv span{display:block;font-size:0.625rem;letter-spacing:2.5px;text-transform:uppercase;font-weight:700;color:var(--muted)}
  .a-ovv .dp{color:var(--skog)}.a-ovv .dn{color:var(--teak)}
  .a-ovt{display:flex;justify-content:space-between;padding:12px 0;border-top:1px solid var(--ink);font-size:0.875rem}
}
/* Søk, utvalg og analyse i gjenstandslisten */
.a-filt{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px}
.a-filt .a-sok{flex:1 1 200px;width:auto;max-width:300px}
.a-filt select{font:inherit;font-size:0.8125rem;min-height:36px;max-width:100%;border:1px solid rgba(42,29,20,.55);background:var(--hvit);color:var(--ink);padding:0 8px}
.a-anab[aria-pressed=true]{background:var(--skog);color:var(--lys)!important;border-color:var(--skog)}
.a-count{margin:0 0 0 auto!important;font-size:0.75rem;color:var(--muted)}
.a-linkbtn.a-rust{color:#9A3B2E}
.a-btn.a-slett{background:#9A3B2E;border-color:#9A3B2E}
.a-btn.a-slett:hover{background:#7E2F24}
.a-done span{display:inline-flex;gap:10px;align-items:center}
.a-ana{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start}
.a-ana h2{font-size:1.375rem;margin-bottom:14px!important}
.a-bars{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.a-bars li{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,2fr) 32px;gap:12px;align-items:center;font-size:0.8125rem}
.a-bars .a-sb{display:block;height:10px;background:var(--track)}
.a-bars .a-sb i{display:block;height:100%;background:var(--skog)}
.a-bars .a-n2{text-align:right;font-weight:700}
.a-stack{display:flex;height:16px;background:var(--track)}
.a-stack span{display:block;height:100%}
.a-legend{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px 18px;font-size:0.8125rem}
.a-legend li{display:flex;align-items:center;gap:6px}
.a-legend i{display:inline-block;width:12px;height:12px}
@media(max-width:700px){.a-ana{grid-template-columns:1fr}.a-count{margin:0!important;flex-basis:100%}}
@media(max-width:600px){.a-filt{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:8px}.a-filt .a-sok{grid-column:1/-1;max-width:none;width:100%}.a-filt select{width:100%}.a-filt .a-count{grid-column:1/-1}}
@media (prefers-reduced-motion:reduce){.a-fot::before,.a-topband::before{animation:none}.app-lys *{transition:none!important}}
`
