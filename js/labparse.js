/* =========================================================================
   Pase UCIN — desglose de laboratorios escritos como texto del pase
   Ej.: "GB 15.400 (75/12/12/1/0) Hto 42,4 Hb 15 Iono 133/4,8/110 PCR <0,02"
   Devuelve { v: {clave: valor}, resto: texto no reconocido }.
   El resultado SIEMPRE se muestra para que el médico lo verifique antes de guardar.
   ========================================================================= */
'use strict';

const LabParse = (() => {
  const KEYS = [
    [/^(hb|hgb|hemoglobina)$/i, 'hb'], [/^(hto|htc|hcto|hematocrito)$/i, 'hto'],
    [/^(gb|hmg|leucocitos|glob\.?\s*blancos)$/i, 'gb'], [/^(pla|plaq|plaquetas|plt|plq|pl)$/i, 'plaq'],
    [/^(ret|reti|retis|reis|retos|reticulocitos)$/i, 'ret'], [/^ferritina$/i, 'ferr'],
    [/^(cai|ca\+\+|ca\s*i|ca\s*io?nico|ca\s*i[oó]n)$/i, 'cai'], [/^(ca|cat|ca\s*total|calcio)$/i, 'ca'],
    [/^(p|fos|fosforo|fósforo|f)$/i, 'p'], [/^(mg|mgn|magnesio)$/i, 'mg'],
    [/^(glu|gluc|gl|glucemia|glicemia|g)$/i, 'glu'], [/^(dx|dxt|hgt|dextro|dext|dex)$/i, 'dxt'],
    [/^(u|ur|urea)$/i, 'urea'], [/^(cr|crea|cea|creat|creatinina)$/i, 'crea'],
    [/^(lac|lact|al|[aá]c\.?\s*l[aá]ct\.?|[aá]c\s*l[aá]ctico|ácido\s*láctico|lactato)$/i, 'lact'],
    [/^(btc)$/i, 'btc'], [/^(bt|bil\s*total)$/i, 'bt'], [/^(bd|bil\s*directa)$/i, 'bd'],
    [/^(got|tgo|ast)$/i, 'got'], [/^(gpt|tgp|alt)$/i, 'gpt'], [/^fal$/i, 'fal'], [/^ggt$/i, 'ggt'],
    [/^(pt|pr|prot|proteinas|proteínas)$/i, 'prot'], [/^(alb|albu|albumina|albúmina)$/i, 'alb'],
    [/^pcr$/i, 'pcr'], [/^(pct|procalcitonina)$/i, 'pct'], [/^(tg|trigliceridos|triglicéridos)$/i, 'tg'],
    [/^(ct|colesterol)$/i, 'ct'], [/^(na)$/i, 'na'], [/^(k)$/i, 'k'], [/^(cl)$/i, 'cl']
  ];
  const keyOf = (w) => { for (const [re, k] of KEYS) if (re.test(w.trim())) return k; return null; };
  const numOf = (s) => {
    if (s === undefined || s === null) return null;
    let t = String(s).trim().replace(/%$/, '');
    if (/^[<>]/.test(t)) return t.replace(',', '.');           // "<0,02" se guarda como texto
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // 15.400 → 15400
    t = t.replace(',', '.');
    const n = Number(t); return Number.isFinite(n) ? n : null;
  };
  const WBC = { n: 'neut', ns: 'neut', s: 'neut', l: 'linf', m: 'mono', c: 'cay', e: 'eos', b: 'baso' };

  function parse(text) {
    const v = {}, used = [];
    let s = ' ' + String(text || '') + ' ';
    const take = (k, val) => { if (val === null || val === undefined || val === '') return; if (k === 'bd' && 'bd' in v && !('bt' in v)) { v.bt = v.bd; v.bd = val; return; } if (!(k in v)) v[k] = val; };
    const cut = (m) => { used.push(m); s = s.replace(m, ' '); };

    // 1) Fórmula leucocitaria entre paréntesis
    s.replace(/\(([^()]*)\)/g, (all, inner) => {
      const lab = [...inner.matchAll(/([a-zA-Z]{1,2})\s*(\d+(?:[.,]\d+)?)\s*%?|(\d+(?:[.,]\d+)?)\s*%?\s*([a-zA-Z]{1,2})\b/g)];
      const rest = inner.replace(/([a-zA-Z]{1,2})\s*(\d+(?:[.,]\d+)?)\s*%?|(\d+(?:[.,]\d+)?)\s*%?\s*([a-zA-Z]{1,2})\b/g, '').replace(/[\s\/,;]/g, '');
      if (lab.length >= 2 && !rest && lab.every(x => WBC[(x[1] || x[4] || '').toLowerCase()])) {
        lab.forEach(x => take(WBC[(x[1] || x[4]).toLowerCase()], numOf(x[2] || x[3]))); cut(all); return all;
      }
      const parts = inner.split('/').map(x => x.trim());
      if (parts.length >= 2 && parts.length <= 5 && parts.every(x => /^\d+(?:[.,]\d+)?$/.test(x))) {
        ['neut', 'linf', 'mono', 'eos', 'baso'].slice(0, parts.length).forEach((k, i) => take(k, numOf(parts[i]))); cut(all);
      }
      return all;
    });
    // barras usadas como separador entre analitos ("109/CA++ 1.35/HCTO 36")
    s = s.replace(/\/(?=\s*[A-Za-zÁÉÍÓÚáéíóúñ])/g, ' ');
    // 2) Ionograma Na/K/Cl (Na entre 100 y 180)
    s = s.replace(/(?:\b(?:iono(?:grama)?|ion|ino|na)\s*)?\b(1[0-7]\d(?:[.,]\d)?)\s*\/\s*([\d.,]+|-|\*)?\s*\/\s*([\d.,]+|-|\*)?(?=[\s·,;]|$)/gi, (all, na, k, cl) => {
      take('na', numOf(na)); if (k && !/[-*]/.test(k)) take('k', numOf(k)); if (cl && !/[-*]/.test(cl)) take('cl', numOf(cl)); used.push(all); return ' ';
    });
    // Cr x/y → creatinina / urea ; "Iono 138" solo (sodio)
    s = s.replace(/\bCr\s*([\d.,]+)\s*\/\s*(\d+(?:[.,]\d+)?)/gi, (all, a, b) => { take('crea', numOf(a)); take('urea', numOf(b)); used.push(all); return ' '; });
    s = s.replace(/\biono(?:grama)?\s+(1[0-7]\d(?:[.,]\d)?)(?![\d.,]*\s*\/)/gi, (all, a) => { take('na', numOf(a)); used.push(all); return ' '; });
    // 3) BT x/y → BT y BD
    s = s.replace(/\bBT\s*([\d.,]+)\s*\/\s*([<\d.,]+)/gi, (all, a, b) => { take('bt', numOf(a)); take('bd', numOf(b)); used.push(all); return ' '; });
    // 4) Clave + valor
    s = s.replace(/\bU\s*(\d+(?:[.,]\d+)?)\s+C\s*(\d+(?:[.,]\d+)?)\b/g, (all, a, b) => { take('urea', numOf(a)); take('crea', numOf(b)); used.push(all); return ' '; });
    s = s.replace(/(?:^|[\s·,;])((?:[aá]c\.?\s*l[aá]ct\.?|ca\+\+|ca\s*i[oó]n(?:ico)?|ca\s*i|[a-záéíóú]{1,11}))\s*[:=]?\s*([<>]?\s*\d+(?:[.,]\d+)*)\s*%?(?=[\s·,;)]|$)/gi, (all, w, val) => {
      let k = keyOf(w); if (!k) return all;
      let n = numOf(val.replace(/\s/g, ''));
      if (n === null) return all;
      if (k === 'p' && typeof n === 'number' && n > 1000) k = 'plaq';           // "P 177000" = plaquetas
      if (k === 'ca' && typeof n === 'number' && n < 3) k = 'cai';             // "Ca 1.39" = calcio iónico
      if (k === 'gb' && typeof n === 'number' && n < 500 && !/\.\d{3}$/.test(val)) return all;
      if ((k === 'gb' || k === 'plaq') && typeof n === 'number' && n < 1000 && /\.\d{3}$/.test(val)) n = n * 1000;
      if (k === 'crea' && typeof n === 'number' && n > 20) return all;          // "C" ambiguo
      if (k === 'glu' && typeof n === 'number' && n < 15) return all;
      take(k, n); used.push(all.trim()); return ' ';
    });
    const resto = s.replace(/[·,;]+/g, ' ').replace(/\b(iono(?:grama)?|hmg|qmc|tt|\(a\)|a)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return { v, resto };
  }
  return { parse };
})();
/* Separa un texto del pase en muestras (" · ") y desglosa cada una. Devuelve [{v, resto, hora}] */
LabParse.split = function (text) {
  return String(text || '').split(/\s+·\s+/).map(x => x.trim()).filter(Boolean).map(seg => {
    const r = LabParse.parse(seg); let resto = (r.resto || '').trim(), hora = null;
    if (/^\(\s*\)$/.test(resto)) resto = '';
    const m = resto.match(/^(\d{1,2}):(\d{2})$/); if (m) { hora = String(+m[1]).padStart(2, '0') + ':' + m[2]; resto = ''; }
    if (resto === 'del gas') resto = 'Iono del gas';
    return { v: r.v, resto: resto || null, hora };
  }).filter(x => Object.keys(x.v).length || x.resto);
};
if (typeof module !== "undefined") module.exports = LabParse;
