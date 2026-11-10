// Macht gespeichertes HTML ungefährlich, bevor es in die Seite gesetzt wird.
//
// Projektbeschreibungen kommen aus dem Texteditor und liegen als HTML in der
// Datenbank. Über eine Sicherung oder den Abgleich kann dort aber beliebiges
// HTML landen – mit `dangerouslySetInnerHTML` würde es ungeprüft ausgeführt.
// Erlaubt bleibt nur, was der Editor selbst erzeugt: Absätze, Listen, fett,
// kursiv, unterstrichen und Links auf http(s)- und Mail-Adressen. Alles andere
// (Skripte, Bilder, Ereignis-Attribute, Stile) fällt weg; der Text darin
// bleibt erhalten.

const ERLAUBT = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'A', 'H2', 'H3', 'BLOCKQUOTE', 'SPAN', 'DIV']);
/** Diese Elemente samt Inhalt entfernen – ihr Text ist kein Lesetext. */
const VERWERFEN = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'LINK', 'META']);

function sichereAdresse(href: string): string | null {
  const wert = href.trim();
  return /^(https?:|mailto:)/i.test(wert) ? wert : null;
}

function saeubere(quelle: Node, ziel: Node, doc: Document): void {
  for (const kind of Array.from(quelle.childNodes)) {
    if (kind.nodeType === Node.TEXT_NODE) {
      ziel.appendChild(doc.createTextNode(kind.textContent ?? ''));
      continue;
    }
    if (kind.nodeType !== Node.ELEMENT_NODE) continue;
    const el = kind as Element;
    const name = el.tagName.toUpperCase();
    if (VERWERFEN.has(name)) continue;
    if (!ERLAUBT.has(name)) {
      // Unbekanntes Element: nur seinen Inhalt übernehmen.
      saeubere(el, ziel, doc);
      continue;
    }
    const neu = doc.createElement(name.toLowerCase());
    if (name === 'A') {
      const href = sichereAdresse(el.getAttribute('href') ?? '');
      if (href) {
        neu.setAttribute('href', href);
        neu.setAttribute('target', '_blank');
        neu.setAttribute('rel', 'noopener noreferrer');
      }
    }
    saeubere(el, neu, doc);
    ziel.appendChild(neu);
  }
}

/** HTML ohne Skripte, Ereignis-Attribute und fremde Elemente. */
export function sicheresHtml(html: string | null | undefined): string {
  if (!html) return '';
  const quelle = new DOMParser().parseFromString(html, 'text/html');
  const ziel = document.implementation.createHTMLDocument('');
  saeubere(quelle.body, ziel.body, ziel);
  return ziel.body.innerHTML;
}

/** Nur der Lesetext – für Listen und Vorschauen. */
export function nurText(html: string | null | undefined): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,template').forEach((el) => el.remove());
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

// ─── Mail-Inhalt ─────────────────────────────────────────────────────────────

const MAIL_VERBOTEN = 'script,iframe,frame,frameset,object,embed,applet,link,meta,base,form,input,button,textarea,select,template,noscript,svg,math';

/** Text für HTML: aus `<` wird `&lt;` usw. – für Betreff, Absender und Ähnliches. */
export function alsText(wert: string | null | undefined): string {
  return (wert ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * HTML einer E-Mail so entschärfen, dass es in die Seite gesetzt werden darf:
 * Aufbau, Tabellen, Bilder und Stile bleiben (sonst sähe das PDF der Mail
 * nicht mehr nach der Mail aus), aber alles, was Code ausführt, fällt weg –
 * Skripte, eingebettete Seiten, Formulare, Ereignis-Attribute (`onerror` …)
 * und Adressen mit `javascript:`.
 *
 * Geparst wird in einem eigenen, untätigen Dokument: Dort lädt und läuft
 * nichts, bevor die gefährlichen Teile entfernt sind.
 */
export function entschaerfeMailHtml(html: string | null | undefined): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll(MAIL_VERBOTEN).forEach((el) => el.remove());
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const wert = attr.value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
      if (
        name.startsWith('on')
        || name === 'srcdoc'
        || ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction')
          && (wert.startsWith('javascript:') || wert.startsWith('vbscript:') || wert.startsWith('data:text/html')))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return doc.body.innerHTML;
}
