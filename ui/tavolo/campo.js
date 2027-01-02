// The place comes alive: its picture is drawn by a small WebGL program that bends it. A blow starts a ring from the middle of the table;
// when it reaches a tree, a column, a pack of cards (pezzi.js), that thing swings on its foot. Water, lava, clouds and the crowd
// move by themselves. Without WebGL2, or if the device is slow, the still picture that is already there is enough.
import { PEZZI, MODI, QUANTI, molla } from './pezzi.js';
import { immagine } from './aspetto.js';
const W = 1344, H = 756, CENTRO = [672, 364], FLUIDI = ['', 'folla', 'nubi', 'mare', 'lava', 'azzurra', 'cristalli', 'acqua'];

const VS = `#version 300 es
in vec2 q; out vec2 v; void main(){ v = (q*.5+.5)*vec2(${W}.,${H}.); gl_Position = vec4(q.x,-q.y,0.,1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D img; uniform vec4 P[${QUANTI}]; uniform vec4 B[${QUANTI}]; uniform int n, fluido; uniform float t, urto, raggio, tifo, ola;
const vec2 S = vec2(${W}.,${H}.), C = vec2(${CENTRO}.);
float caso(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
vec3 vela(vec2 p, float l){ return textureLod(img, p/S, l).rgb; }   // the picture out of focus: a mask without hard edges
void main(){
  vec2 p = v, d = (v-C)*vec2(1.,1.3); float r = length(d), x = (r-raggio)/62., luce = 0.;
  p -= d/max(r,1.)*exp(-x*x)*sin(x*2.4+.9)*urto*11.;
  if(length((v-C)/vec2(470.,205.))>1.) for(int i=0;i<${QUANTI};i++){ if(i>=n) break; vec2 q=(v-P[i].xy)/P[i].zw; float w=1.-smoothstep(.42,1.,dot(q,q)); if(w>0.){ vec2 b=v-B[i].xy; p -= w*vec2(-b.y,b.x)*B[i].z; p.y += w*B[i].w; } }
  float fuori = smoothstep(.97,1.1,length((v-C)/vec2(572.,300.)));   // out of the field of stone
  vec3 k = vela(v,3.);
  if(fluido==1){ vec2 e=abs(v-vec2(672.,387.))/vec2(594.,283.); if(pow(e.x,3.2)+pow(e.y,3.2)>1.1){ vec2 c=floor(v/vec2(9.,13.)); float h=caso(c), g=atan(v.y-387.,v.x-672.);
      float onda=exp(-pow((mod(g-ola+3.1416,6.2832)-3.1416)*2.6,2.))*step(0.,ola)*step(ola,8.); p.y += max(0.,sin(t*(5.+4.*h)+h*40.))*tifo*6.+onda*8.; luce=onda*1.1+tifo*.25*h; } }
  else if(fluido==2){ float m=fuori*smoothstep(-.02,.07,k.b-k.r)*smoothstep(.5,.75,k.g); p += m*vec2(sin(v.y*.018+t*.35)*9.+sin(t*.16)*7., sin(v.x*.013+t*.28)*5.)*(1.+urto*2.); }
  else if(fluido==3){ float m=smoothstep(-.02,.1,k.b-k.r)*(1.-smoothstep(112.,135.,v.y)); p += m*vec2(sin(v.y*.11+t*1.1)*3., sin(v.x*.012+t*.8)*4.5+sin(v.x*.031-t*1.3)*2.)*(1.+urto*3.); luce=m*(.05*sin(v.x*.03+v.y*.16+t*1.7)+urto*.15); }
  else if(fluido==4||fluido==5){ float a = fluido==4 ? k.r-k.b : k.b-k.r, m=smoothstep(.25,.55,a)*fuori; p += m*vec2(sin(v.y*.05+t*.9)+sin(v.x*.03-t*.6), cos(v.x*.045+t*.8)+sin((v.x+v.y)*.03+t*.5))*(2.6+urto*5.); luce=smoothstep(.12,.5,a)*(.09*sin(t*1.4+v.x*.011+v.y*.017)+urto*.9); }
  else if(fluido==6){ float a=smoothstep(.12,.45,k.b-k.r); luce=a*(.16*sin(t*1.1+v.x*.006+v.y*.004)+urto*1.1); p += fuori*smoothstep(.02,.12,k.b-k.r)*(1.-smoothstep(.2,.4,k.b))*vec2(sin(v.y*.09+t)*1.6, sin(v.x*.05+t*.8)*1.2)*(1.+urto*3.); }
  else if(fluido==7){ float m=fuori*smoothstep(.005,.05,k.b-k.r); p += m*vec2(sin(v.y*.07+t*1.2)*2.4, sin(v.x*.05+t)*1.8)*(1.+urto*3.); luce=m*(.12*sin(v.x*.04+v.y*.07+t*1.5)+urto*.4); }
  o = vec4(texture(img, clamp(p/S,.001,.999)).rgb*(1.+luce), 1.);
}`;

// calmo(): the system asks for less movement
export function creaCampo(calmo) {
  let tela = null, gl = null, U = {}, vivo = false, quale = '', D = null, M = [], t = 0, prima = 0, urti = 0, ola = 99, tifo = 0, onda = 1e4, forza = 0, copia = null, lento = 0, conta = 0, pigro = false, pronta = false;
  function prepara() {
    if (tela) return !!gl; tela = document.createElement('canvas'); tela.width = W; tela.height = H; tela.className = 'viva';
    try { gl = tela.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false }); if (!gl) return false;
      const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
      gl.linkProgram(p); gl.useProgram(p); for (const k of ['P', 'B', 'n', 'fluido', 't', 'urto', 'raggio', 'tifo', 'ola']) U[k] = gl.getUniformLocation(p, k);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(p, 'q'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
      tela.addEventListener('webglcontextlost', () => { gl = null; via(); });
    } catch (e) { console.warn('campo', e); gl = null; }
    return !!gl;
  }
  function disegna() {
    const P = new Float32Array(QUANTI * 4), B = new Float32Array(QUANTI * 4);
    M.forEach((m, i) => { const [, x, y, rx, ry, px, py] = m.z, K = m.K; P.set([x, y, rx, ry], i * 4); B.set([px, py, m.x.a * K.ang + K.vento * (Math.sin(t * 1.3 + x * .01) + .5 * Math.sin(t * 2.3 + y * .02)), Math.abs(m.x.a) * Math.min(K.su, ry * .1)], i * 4); });
    gl.uniform4fv(U.P, P); gl.uniform4fv(U.B, B); gl.uniform1i(U.n, M.length); gl.uniform1i(U.fluido, FLUIDI.indexOf(D.fluido)); gl.uniform1f(U.t, t); gl.uniform1f(U.urto, urti); gl.uniform1f(U.raggio, onda); gl.uniform1f(U.tifo, tifo); gl.uniform1f(U.ola, ola);
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (copia) copia.drawImage(tela, 0, 0);
  }
  const mosso = () => urti > .01 || ola < 9 || M.some(m => m.arriva || Math.abs(m.x.a) + Math.abs(m.x.v) / 20 > .004);
  function giro(ora) {
    if (!vivo) return; requestAnimationFrame(giro); if (!gl || !pronta || document.hidden || !tela.isConnected) { prima = ora; return; }
    const attivo = mosso(), dt = (ora - prima) / 1000; if (!attivo && (pigro || dt < .03)) { if (pigro) prima = ora; return; }   // at rest 30 times a second are enough
    prima = ora; const h = Math.min(.05, dt); t += h;
    if (!attivo && dt > .07) { if (++lento > 20) pigro = true; } else if (!attivo && ++conta % 8 === 0) lento = Math.max(0, lento - 1);   // a slow device moves the place only when there is a blow
    onda += h * 1150; urti *= Math.exp(-h * 2.6); if (urti < .01) urti = 0; ola += h * 3.4; tifo += ((D.fluido === 'folla' ? .1 : 0) - tifo) * (1 - Math.exp(-h * .9));
    for (const m of M) { if (m.arriva && onda >= m.d) { m.x.v += m.arriva * m.K.w * (m.x.v < 0 ? -1 : 1); m.arriva = 0; } molla(m.x, m.K, h); }
    disegna();
  }
  function via() { vivo = false; tela?.remove(); copia = null; quale = ''; }
  return {
    via,
    // the picture in `quadro` is the one of `campo`: its moving copy goes over it, under the same light (ui/tavolo/aspetto.css)
    vesti(quadro, campo) {
      if (calmo() || !prepara()) return via();
      const [i1, i2] = quadro.querySelectorAll('.vista i'); i1.append(tela); copia = null;
      if (i2 && getComputedStyle(i2).display !== 'none') { const c = document.createElement('canvas'); c.width = W; c.height = H; c.className = 'viva'; i2.append(c); copia = c.getContext('2d'); }   // what shines at night
      if (quale !== campo) { quale = campo; D = PEZZI[campo]; M = D.pezzi.map(z => ({ z, K: MODI[z[0]], x: { a: 0, v: 0 }, arriva: 0, d: Math.hypot(z[1] - CENTRO[0], (z[2] - CENTRO[1]) * 1.3) })); urti = 0; onda = 1e4; ola = 99; pronta = false; tela.style.visibility = 'hidden';
        const im = new Image(); im.onload = () => { if (quale !== campo || !gl) return; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); pronta = true; disegna(); tela.style.visibility = ''; }; im.src = immagine(campo); }
      else if (pronta) disegna();
      if (!vivo) { vivo = true; prima = performance.now(); requestAnimationFrame(giro); }
    },
    // on a phone only the middle of the picture is seen, and only that is drawn
    misura(quadro) { if (!gl || !vivo) return; const r = quadro.getBoundingClientRect(), a = Math.max(0, -r.left / r.width), b = Math.min(1, (innerWidth - r.left) / r.width); if (b > a) { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(a * W) - 30, 0, Math.ceil((b - a) * W) + 60, H); if (pronta) disegna(); } },
    // a blow on the table: f from 0 to about 1.3. festa: the crowd does the wave
    urto(f, festa) {
      if (!vivo || !pronta) return; urti = Math.min(1.3, Math.max(urti, f)); onda = 0; tifo = Math.min(1, tifo + f * .8); if (festa) ola = -.6;
      M.forEach((m, i) => { m.arriva = f * (.75 + .5 * (i * .618 % 1)) * (i % 2 ? 1 : -1); });
    },
    stato: () => ({ vivo, quale, pronta, pigro, urti, n: M.length, max: Math.max(0, ...M.map(m => Math.abs(m.x.a))) }),
  };
}
