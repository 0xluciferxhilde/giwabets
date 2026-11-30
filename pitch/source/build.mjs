// Builds the GiwaBets pitch slides as 1920x1080 HTML pages (rendered to PNG with Playwright).
import fs from "node:fs";

const OUT = "/projects/sandbox/.scratch/slides";
const TOTAL = 8;
const logo = fs.readFileSync("/projects/sandbox/giwabets/public/favicon.svg", "utf8")
  .replace(/<style>.*?<\/style>/s, "<style>path{fill:currentColor}</style>");

const icon = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
};

const css = `
:root{--bg:#0d0f14;--surface:#171a21;--surface2:#1f232c;--border:#3b4150;--ink:#f3f4f6;--ink2:#c3c9d4;--muted:#8b93a3;
--blue:#3b82f6;--yellow:#facc15;--green:#22c55e;--red:#f87171;--purple:#7c5cff;--cyan:#22d3ee;
--display:"Urbanist","Pretendard Variable",sans-serif;--body:"Pretendard Variable",Pretendard,sans-serif;--mono:"JetBrains Mono",monospace}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1920px;height:1080px;overflow:hidden}
body{background:var(--bg);color:var(--ink);font-family:var(--body);-webkit-font-smoothing:antialiased;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:64px 64px}
.glow{position:absolute;inset:0;background:radial-gradient(1000px 640px at 88% 4%,rgba(59,130,246,.17),transparent 62%),radial-gradient(900px 640px at 0% 100%,rgba(124,92,255,.15),transparent 62%)}
.slide{position:absolute;inset:0;padding:64px 96px 110px;display:flex;flex-direction:column}
.top{display:flex;align-items:center;justify-content:space-between;margin-bottom:44px}
.brand{display:flex;align-items:center;gap:16px;font:700 36px var(--display);letter-spacing:-.02em}
.brand .mark{width:52px;height:52px;color:#fff;display:block}
.brand b{color:var(--blue);font-weight:700}
.tag{font:600 19px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink2);border:2px solid var(--border);background:var(--surface);padding:11px 18px;border-radius:12px;box-shadow:5px 5px 0 #000;display:flex;align-items:center;gap:12px}
.dot{width:12px;height:12px;border-radius:50%;background:var(--green);box-shadow:0 0 14px var(--green)}
.foot{position:absolute;left:96px;right:96px;bottom:44px;display:flex;justify-content:space-between;font:500 22px var(--mono);color:var(--muted)}
h2{font:800 88px/1 var(--display);letter-spacing:-.03em}
h2 b{color:var(--yellow);font-weight:800}
.sub{font:500 32px/1.4 var(--body);color:var(--ink2);margin-top:18px}
.card{background:var(--surface);border:3px solid var(--border);border-radius:24px;box-shadow:8px 8px 0 #000;padding:36px 40px}
.yellow{background:var(--yellow)!important;color:#0a0a0a!important;border-color:#000!important}
.label{font:700 20px var(--mono);letter-spacing:.16em;text-transform:uppercase}
.chip{display:inline-flex;align-items:center;gap:10px;font:700 30px var(--display);padding:16px 26px;border-radius:16px;border:3px solid var(--border);background:var(--surface);box-shadow:6px 6px 0 #000}
.chip.blue{background:var(--blue);border-color:#000;color:#fff}
.ic{width:34px;height:34px;flex:none}
.li{display:flex;gap:18px;align-items:flex-start;font:500 31px/1.35 var(--body);color:var(--ink2)}
.li .ic{margin-top:4px}
`;

const page = (n, body, { top = true, tag = "GIWA Sepolia · Season 1" } = {}) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" rel="stylesheet" />
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@500;600;700;800;900&family=JetBrains+Mono:wght@500;600;700&display=swap" rel="stylesheet" />
<style>${css}</style></head><body><div class="grid"></div><div class="glow"></div>
<div class="slide">
${top ? `<div class="top"><div class="brand"><span class="mark">${logo}</span><span>Giwa<b>Bets</b></span></div><div class="tag">${tag}</div></div>` : ""}
${body}
</div>
<div class="foot"><span>giwabets.test-hub.xyz</span><span>${String(n).padStart(2, "0")} / ${String(TOTAL).padStart(2, "0")}</span></div>
</body></html>`;

const slides = [];

/* 1. Cover */
slides.push(page(1, `
<style>
.cover{flex:1;display:flex;align-items:center;justify-content:space-between;gap:80px}
.cover h1{font:900 196px/0.95 var(--display);letter-spacing:-.045em}
.cover h1 b{color:var(--blue);font-weight:900}
.tagline{font:700 60px/1.15 var(--display);letter-spacing:-.02em;margin-top:34px;max-width:1000px}
.tagline span{color:var(--yellow)}
.chips{display:flex;gap:22px;margin-top:56px}
.mark-card{width:520px;height:520px;flex:none;display:grid;place-items:center;border-radius:40px;background:var(--surface);border:3px solid var(--border);box-shadow:14px 14px 0 var(--blue);transform:rotate(-3deg)}
.mark-card .mark{width:340px;height:340px;color:#fff;display:block}
.pre{display:inline-flex;margin-bottom:40px}
</style>
<div class="cover">
  <div>
    <div class="tag pre"><span class="dot"></span>Live on GIWA Sepolia</div>
    <h1>Giwa<b>Bets</b></h1>
    <p class="tagline">On-chain betting, decided by <span>real GIWA blocks.</span></p>
    <div class="chips"><span class="chip blue">8 game modes</span><span class="chip">Flat 0.01 ETH bets</span><span class="chip yellow">Automatic payouts</span></div>
  </div>
  <div class="mark-card"><span class="mark">${logo}</span></div>
</div>`, { top: false }));

/* 2. Team (placeholders until the real names arrive) */
slides.push(page(2, `
<style>
.team{flex:1;display:grid;grid-template-columns:repeat(3,1fr);gap:44px;margin-top:56px}
.member{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:48px 40px}
.avatar{width:200px;height:200px;border-radius:50%;border:4px dashed var(--border);display:grid;place-items:center;color:var(--muted);background:var(--surface2)}
.avatar svg{width:110px;height:110px}
.name{font:800 48px var(--display);margin-top:34px;letter-spacing:-.02em}
.role{font:700 24px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--blue);margin-top:14px}
.bio{font:500 28px/1.4 var(--body);color:var(--ink2);margin-top:22px}
</style>
<h2>The team</h2>
<p class="sub">The people building GiwaBets.</p>
<div class="team">
  ${[1, 2, 3].map(() => `<div class="card member"><div class="avatar">${icon.user}</div><div class="name">[Name]</div><div class="role">[Role]</div><p class="bio">[One line about your background]</p></div>`).join("")}
</div>`));

/* 3. Problem -> vision */
slides.push(page(3, `
<style>
.why{display:grid;grid-template-columns:1fr 90px 1fr;align-items:stretch;margin-top:60px;gap:0}
.why .card{padding:44px 48px}
.why h3{font:800 50px/1.12 var(--display);letter-spacing:-.02em;margin:22px 0 30px}
.why .list{display:flex;flex-direction:column;gap:20px}
.arrow{display:grid;place-items:center;color:var(--yellow)}
.arrow svg{width:64px;height:64px}
.red{color:var(--red)} .green{color:var(--green)}
.vision p{font:500 33px/1.45 var(--body);color:var(--ink2)}
.strip{display:flex;gap:26px;margin-top:54px}
.strip .chip{font:700 29px var(--display);padding:22px 26px;flex:1;white-space:nowrap}
.strip .ic{color:var(--green);width:30px;height:30px}
</style>
<h2>Why <b>GiwaBets</b></h2>
<div class="why">
  <div class="card">
    <div class="label red">The problem</div>
    <h3>Online betting runs on servers you have to trust.</h3>
    <div class="list">
      <div class="li"><span class="ic red">${icon.x}</span>The house picks the random number</div>
      <div class="li"><span class="ic red">${icon.x}</span>The house holds your money</div>
      <div class="li"><span class="ic red">${icon.x}</span>Payouts wait on the house</div>
    </div>
  </div>
  <div class="arrow">${icon.arrow}</div>
  <div class="card vision">
    <div class="label green">Our vision</div>
    <h3>Simple, transparent games that live fully on-chain.</h3>
    <p>Make GIWA the home of on-chain games, and give its early community a fun reason to use the chain every day.</p>
  </div>
</div>
<div class="strip">
  <span class="chip"><span class="ic">${icon.check}</span>Real GIWA blocks decide rounds</span>
  <span class="chip"><span class="ic">${icon.check}</span>Bets go wallet to contract</span>
  <span class="chip"><span class="ic">${icon.check}</span>Winners paid automatically</span>
</div>`));

/* 4. How it works */
const modes = [
  ["Coin Flip", "Hash even or odd"], ["Hi-Lo", "Last hex digit high or low"], ["Lucky Digit", "Last hex digit, 0–f"], ["Number 0–99", "Hash mod 100"],
  ["Txn Over/Under", "More than 21 transactions?"], ["Gas Over/Under", "More than 2M gas used?"], ["Closest (PvP)", "Nearest to hash mod 1000"], ["Perfect Block", "The exact block number"],
];
slides.push(page(4, `
<style>
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:40px;margin-top:44px}
.step{display:flex;gap:26px;align-items:flex-start;padding:32px 34px}
.num{width:68px;height:68px;flex:none;border-radius:50%;display:grid;place-items:center;font:900 36px var(--display);background:var(--yellow);color:#0a0a0a;border:3px solid #000;box-shadow:4px 4px 0 #000}
.step h3{font:800 38px var(--display);letter-spacing:-.02em;margin-bottom:10px}
.step p{font:500 26px/1.4 var(--body);color:var(--ink2)}
.mtitle{margin:50px 0 22px;color:var(--ink2)}
.mtitle b{color:var(--yellow)}
.modes{display:grid;grid-template-columns:repeat(4,1fr);gap:22px}
.mode{padding:22px 26px;border-radius:18px;box-shadow:6px 6px 0 #000}
.mode .n{font:800 30px var(--display);letter-spacing:-.01em}
.mode .r{font:500 22px var(--mono);color:var(--muted);margin-top:8px}
.mode:first-child{background:var(--blue);border-color:#000}
.mode:first-child .r{color:#dbeafe}
</style>
<h2>How it <b>works</b></h2>
<div class="steps">
  <div class="card step"><div class="num">1</div><div><h3>Bet</h3><p>Pick a round and a mode. Bet 0.01 ETH straight from your wallet.</p></div></div>
  <div class="card step"><div class="num">2</div><div><h3>A block decides</h3><p>Betting locks, and a real GIWA block sets the result.</p></div></div>
  <div class="card step"><div class="num">3</div><div><h3>Get paid</h3><p>The contract pays winners automatically. Anyone can check the block.</p></div></div>
</div>
<div class="label mtitle"><b>8 modes</b> · one block settles them all</div>
<div class="modes">${modes.map(([n, r]) => `<div class="card mode"><div class="n">${n}</div><div class="r">${r}</div></div>`).join("")}</div>`));

/* 5. Live product */
slides.push(page(5, `
<style>
.demo{flex:1;display:grid;grid-template-columns:1106px 1fr;gap:56px;margin-top:34px;min-height:0}
.browser{padding:0;overflow:hidden;border-radius:22px;align-self:start}
.bar{height:46px;display:flex;align-items:center;gap:10px;padding:0 20px;background:var(--surface2);border-bottom:3px solid var(--border)}
.bar i{width:14px;height:14px;border-radius:50%;display:block}
.bar span{margin-left:18px;font:500 19px var(--mono);color:var(--muted)}
.browser img{display:block;width:1100px;height:619px}
.feats{display:flex;flex-direction:column;gap:20px}
.feats .chip{font:700 29px var(--display);padding:20px 24px}
.feats .ic{color:var(--green);width:30px;height:30px}
h2.small{font-size:76px}
</style>
<h2 class="small">Live on <b>GIWA Sepolia</b></h2>
<div class="demo">
  <div class="card browser"><div class="bar"><i style="background:#f87171"></i><i style="background:#facc15"></i><i style="background:#22c55e"></i><span>giwabets.test-hub.xyz/bettingzone</span></div><img src="live-zone.png"></div>
  <div class="feats">
    <span class="chip"><span class="ic">${icon.check}</span>5 rounds open at once</span>
    <span class="chip"><span class="ic">${icon.check}</span>Free practice mode</span>
    <span class="chip"><span class="ic">${icon.check}</span>Live activity feed</span>
    <span class="chip"><span class="ic">${icon.check}</span>Per-mode trends</span>
    <span class="chip"><span class="ic">${icon.check}</span>Full bet history</span>
    <span class="chip yellow"><span class="ic" style="color:#0a0a0a">${icon.check}</span>Season 1 leaderboard</span>
  </div>
</div>`));

/* 6. Business model */
slides.push(page(6, `
<style>
.biz{display:grid;grid-template-columns:640px 1fr;gap:48px;margin-top:48px;height:620px}
.big{display:flex;flex-direction:column;justify-content:center;padding:56px 56px;box-shadow:12px 12px 0 #000}
.big .pct{font:900 260px/0.9 var(--display);letter-spacing:-.05em}
.big .what{font:800 50px/1.1 var(--display);letter-spacing:-.02em;margin-top:20px}
.big .note{font:500 28px/1.4 var(--body);margin-top:24px;color:#1f2937}
.col{display:flex;flex-direction:column;gap:24px;min-height:0}
.col .card{padding:24px 38px;flex:1;display:flex;flex-direction:column;justify-content:center}
.col h3{font:800 38px var(--display);letter-spacing:-.02em;margin-bottom:12px}
.col p{font:500 28px/1.45 var(--body);color:var(--ink2)}
.col .label{color:var(--blue);margin-bottom:10px}
</style>
<h2>Business <b>model</b></h2>
<div class="biz">
  <div class="card yellow big"><div class="pct">1%</div><div class="what">fee on every round's pool</div><p class="note">Taken from the pool when a round settles, before winners are paid.</p></div>
  <div class="col">
    <div class="card"><h3>When nobody wins</h3><p>Two-sided games keep 50% of the pool. Pool games keep 1% and refund the rest.</p></div>
    <div class="card"><h3>Treasury</h3><p>Fees collect in each game contract. The operator can withdraw fees only, never player stakes.</p></div>
    <div class="card"><h3>On mainnet</h3><p>The same model with real ETH. Season 1 points are planned to convert into a mainnet token.</p></div>
  </div>
</div>`));

/* 7. Go-to-market */
const phase = (pill, cls, items) => `<div class="card phase"><div class="pill ${cls}">${pill}</div><div class="list">${items.map((t) => `<div class="li"><span class="ic">${icon.check}</span>${t}</div>`).join("")}</div></div>`;
slides.push(page(7, `
<style>
.gtm{display:grid;grid-template-columns:1fr 70px 1fr 70px 1fr;margin-top:52px;align-items:stretch}
.tiers{display:flex;align-items:center;gap:18px;margin-top:46px}
.tiers .label{color:var(--ink2);margin-right:8px}
.tier{font:700 25px var(--display);padding:14px 20px;border-radius:14px;border:3px solid var(--border);background:var(--surface);box-shadow:5px 5px 0 #000;white-space:nowrap}
.tier b{color:var(--yellow);margin-left:8px;font-family:var(--mono);font-weight:700}
.tier.g b{color:var(--green)}
.phase{padding:40px 38px}
.pill{display:inline-block;font:700 22px var(--mono);letter-spacing:.12em;text-transform:uppercase;padding:12px 18px;border-radius:12px;border:3px solid #000;box-shadow:4px 4px 0 #000;margin-bottom:34px}
.p1{background:var(--green);color:#052e16}.p2{background:var(--blue);color:#fff}.p3{background:var(--yellow);color:#0a0a0a}
.phase .list{display:flex;flex-direction:column;gap:24px}
.phase .li{font-size:29px}
.phase .ic{color:var(--green);width:30px;height:30px}
.join{display:grid;place-items:center;color:var(--yellow)}
.join svg{width:50px;height:50px}
</style>
<h2>Go-to-<b>market</b></h2>
<div class="gtm">
  ${phase("Now · Testnet", "p1", ["Season 1 points and a weekly leaderboard", "Free practice mode for newcomers", "Weekly winners shared on X and in GIWA community channels"])}
  <div class="join">${icon.arrow}</div>
  ${phase("Next · Growth", "p2", ["Quests and tournaments with GIWA ecosystem partners", "Multi-mode bet slip: several modes in one go"])}
  <div class="join">${icon.arrow}</div>
  ${phase("Then · Mainnet", "p3", ["Launch when GIWA mainnet goes live", "Season 1 points convert into a mainnet token (planned)"])}
</div>
<div class="tiers"><span class="label">Season 1 rewards</span>
  <span class="tier g">3 bets a day<b>+100</b></span>
  <span class="tier">#1<b>10,000</b></span><span class="tier">#2–5<b>8,000</b></span><span class="tier">#6–10<b>5,000</b></span><span class="tier">#11–50<b>2,000</b></span><span class="tier">#51–100<b>1,000</b></span>
</div>`));

/* 8. Thank you */
slides.push(page(8, `
<style>
.end{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.end .mark{width:170px;height:170px;color:#fff;display:block}
.end h1{font:900 150px/1 var(--display);letter-spacing:-.04em;margin-top:30px}
.end h1 b{color:var(--yellow);font-weight:900}
.end .sub{margin-top:20px;font-size:36px}
.links{display:flex;gap:34px;margin-top:64px}
.links .card{padding:26px 36px;text-align:left;flex:none;white-space:nowrap}
.links .label{color:var(--blue);margin-bottom:12px}
.links .u{font:600 27px var(--mono);color:var(--ink)}
.links .card.yellow .u{color:#0a0a0a}
.links .card.yellow .label{color:#1e3a8a}
</style>
<div class="end">
  <span class="mark">${logo}</span>
  <h1>Thank <b>you</b></h1>
  <p class="sub">Come play a round on GIWA.</p>
  <div class="links">
    <div class="card yellow"><div class="label">Play</div><div class="u">giwabets.test-hub.xyz</div></div>
    <div class="card"><div class="label">Docs</div><div class="u">giwabets.test-hub.xyz/docs</div></div>
    <div class="card"><div class="label">Code</div><div class="u">github.com/0xluciferxhilde/giwabets</div></div>
  </div>
</div>`, { top: false }));

const names = ["01-cover", "02-team", "03-why", "04-how-it-works", "05-live-product", "06-business-model", "07-go-to-market", "08-thank-you"];
slides.forEach((html, i) => fs.writeFileSync(`${OUT}/${names[i]}.html`, html));
fs.writeFileSync(`${OUT}/names.json`, JSON.stringify(names));
console.log("wrote", slides.length, "slides");
