export function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i+1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (c === ',') { row.push(field); field = ''; closed = false; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = ''; closed = false;
    } else {
      if (closed) throw Error('Unexpected character after a quoted CSV field.');
      field += c;
    }
  }
  if (quoted) throw Error('Unclosed CSV quote.');
  if (field || row.length || closed) { row.push(field); rows.push(row); }
  return rows;
}
export function csvToJson(text) {
  const [headers, ...rows] = parseCsv(text);
  if (!headers) return '[]';
  if (new Set(headers).size !== headers.length) throw Error('CSV column names must be unique.');
  return JSON.stringify(rows.map(row => Object.fromEntries(headers.map((h,i) => [h, row[i] ?? '']))), null, 2);
}
export function jsonToCsv(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data.some(v => !v || typeof v !== 'object' || Array.isArray(v)))
    throw Error('Use a JSON array of objects.');
  const keys = [...new Set(data.flatMap(v => Object.keys(v)))];
  const quote = v => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  };
  return [keys.map(quote).join(','), ...data.map(v => keys.map(k => quote(v[k])).join(','))].join('\n');
}
export function transformText(operation, input, direction = 'encode') {
  switch (operation) {
    case 'json-csv': return jsonToCsv(input);
    case 'csv-json': return csvToJson(input);
    case 'json-format': return JSON.stringify(JSON.parse(input), null, 2);
    case 'json-minify': return JSON.stringify(JSON.parse(input));
    case 'url': return direction === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input);
    case 'base64': {
      if (direction === 'decode') return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(input.trim()), c => c.charCodeAt(0)));
      const bytes = new TextEncoder().encode(input);
      let binary = ''; for (const b of bytes) binary += String.fromCharCode(b);
      return btoa(binary);
    }
    case 'xml-json': {
      if (/<!DOCTYPE/i.test(input)) throw Error('Document type declarations are unsupported.');
      const doc = new DOMParser().parseFromString(input, 'application/xml');
      if (doc.querySelector('parsererror')) throw Error('Invalid XML.');
      function read(el) {
        const obj = {};
        for (const attr of el.attributes) Object.defineProperty(obj, '@' + attr.name, { value: attr.value, enumerable: true, configurable: true });
        const children = [...el.children];
        if (!children.length && !el.attributes.length) return el.textContent;
        const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
        if (text) obj['#text'] = text;
        for (const child of children) {
          const key = child.tagName, val = read(child);
          if (!Object.hasOwn(obj, key)) Object.defineProperty(obj, key, { value: val, writable: true, enumerable: true, configurable: true });
          else if (Array.isArray(obj[key])) obj[key].push(val);
          else obj[key] = [obj[key], val];
        }
        return obj;
      }
      return JSON.stringify({ [doc.documentElement.tagName]: read(doc.documentElement) }, null, 2);
    }
    case 'json-xml': {
      const data = JSON.parse(input);
      if (!data || Array.isArray(data) || typeof data !== 'object' || Object.keys(data).length !== 1)
        throw Error('Use an object with one root element.');
      const doc = document.implementation.createDocument(null, null);
      function append(parent, name, value) {
        if (Array.isArray(value)) { for (const v of value) append(parent, name, v); return; }
        const el = doc.createElement(name); parent.appendChild(el);
        if (value && typeof value === 'object') {
          for (const [k,v] of Object.entries(value)) {
            if (k.startsWith('@')) el.setAttribute(k.slice(1), String(v));
            else if (k === '#text') el.appendChild(doc.createTextNode(String(v)));
            else append(el, k, v);
          }
        } else if (value != null) el.textContent = String(value);
      }
      const [name,value] = Object.entries(data)[0]; append(doc, name, value);
      return new XMLSerializer().serializeToString(doc);
    }
    default: throw Error('Unknown operation.');
  }
}
