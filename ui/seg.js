/* ===== Segmented choices that slide, exactly as in Poke Report (assets/seg.js there): when you pick another option, the
   coloured box moves from the old option to the new one, the label under the box stays readable, and it works even when
   the choice is drawn again from scratch. fadeIn() is the short fade of content that changes with a tab. */
(function(){
"use strict";
const SEL='.seg, nav.tabs', ON='button[aria-pressed="true"], button[aria-selected="true"]';
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// a stable name for a control, to find it again after it is redrawn
function keyOf(seg){ if(seg.id) return '#'+seg.id; const cls='.'+[...seg.classList].join('.'); const all=[...document.querySelectorAll(cls)]; return cls+'@'+all.indexOf(seg); }
function find(key){ if(key[0]==='#') return document.querySelector(key); const [cls,i]=key.split('@'); return document.querySelectorAll(cls)[+i]||null; }
function slide(seg, from){
  const to=seg.querySelector(ON); if(!to || !from || to.offsetWidth===0) return;
  const x=to.offsetLeft, w=to.offsetWidth; if(Math.abs(x-from.x)<2 && Math.abs(w-from.w)<2) return;
  let ind=seg.querySelector(':scope > .seg-ind'); if(!ind){ ind=document.createElement('span'); ind.className='seg-ind'; ind.setAttribute('aria-hidden','true'); seg.prepend(ind); }
  // inside the box, a copy of the labels in the box's text colour, moving the other way: the text under the box is always
  // dark and the text outside it always muted, wherever the box is (no grey label on yellow, no dark label on the track)
  const top=to.offsetTop, lab=document.createElement('span'); lab.className='seg-lab';
  lab.style.cssText=`width:${seg.clientWidth}px;height:${seg.clientHeight}px;top:${-top}px`;
  [...seg.children].forEach(b=>{ if(b.tagName!=='BUTTON') return; const c=b.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));
    c.setAttribute('aria-pressed','false'); c.removeAttribute('aria-selected'); c.tabIndex=-1;
    c.style.cssText=`position:absolute;left:${b.offsetLeft}px;top:${b.offsetTop}px;width:${b.offsetWidth}px;height:${b.offsetHeight}px;margin:0;background:transparent;box-shadow:none;color:var(--accent-fg);transition:none`; lab.appendChild(c); });
  ind.replaceChildren(lab);
  const go=(x,w,anim)=>{ const t=anim?'':'none'; ind.style.transition=t; lab.style.transition=t; ind.style.width=w+'px'; ind.style.transform=`translateX(${x}px)`; lab.style.transform=`translateX(${-x}px)`; };
  ind.style.top=top+'px'; ind.style.height=to.offsetHeight+'px'; go(from.x, from.w, false);
  seg.classList.add('sliding'); void ind.offsetWidth;
  go(x, w, true);
  clearTimeout(seg._st); seg._st=setTimeout(()=>{ seg.classList.remove('sliding'); ind.remove(); }, 460);
}
// the slide starts in the same frame as the click, before the browser paints the new choice: otherwise for a frame or two
// both options are half coloured (the old one fading, the new one already filled) and the box seems to flicker
let pend=null;
function run(){ const p=pend; if(!p) return true; const s=document.contains(p.seg)?p.seg:find(p.key); if(!s) { pend=null; return true; }
  const to=s.querySelector(ON); if(!to || (to===p.cur && document.contains(p.cur))) return false;   // not changed yet: the page will redraw later
  pend=null; slide(s, p.from); return true; }
document.addEventListener('click',e=>{
  const b=e.target.closest('button'), seg=b && b.closest(SEL); if(!seg || reduce()) return;
  const cur=seg.querySelector(ON); if(!cur || cur===b) return;
  pend={seg, cur, key:keyOf(seg), from:{x:cur.offsetLeft, w:cur.offsetWidth}};
  // a page that changes the choice later (after loading something): try again on the next frames
  requestAnimationFrame(()=>{ if(!run()) requestAnimationFrame(()=>{ run(); pend=null; }); });
}, true);
// after every handler of the page has run (bubbling up to the window), still in the same task
addEventListener('click',()=>{ if(pend) run(); });
// content that changes with a tab: a short fade, as when the pages change
window.fadeIn = el => { if(!el || reduce()) return; el.classList.remove('fade-in'); void el.offsetWidth; el.classList.add('fade-in'); };
})();
