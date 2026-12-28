// Kleiner ZIP-Schreiber ohne Kompression (Fotos sind schon komprimiert).
// Liest immer nur ein Bild in den Speicher und schickt es sofort weiter.
const { crc32 } = require('zlib');
const { once } = require('events');

async function sendZip(res, files) { // files: [{ name, date, read(): Promise<Buffer|null> }]
  const central = []; let off = 0, count = 0;
  const write = async (b) => { off += b.length; if (res.destroyed) throw new Error('abgebrochen'); if (!res.write(b)) await Promise.race([once(res, 'drain'), once(res, 'close')]); };
  for (const f of files) {
    const data = await f.read(); if (!data) continue;
    const name = Buffer.from(f.name, 'utf8'), crc = crc32(data), d = f.date;
    const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
    const day = ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
    const mid = Buffer.alloc(26); // gemeinsamer Teil beider Kopfsätze
    mid.writeUInt16LE(20, 0); mid.writeUInt16LE(0x0800, 2); mid.writeUInt16LE(0, 4); mid.writeUInt16LE(time, 6); mid.writeUInt16LE(day, 8);
    mid.writeUInt32LE(crc, 10); mid.writeUInt32LE(data.length, 14); mid.writeUInt32LE(data.length, 18); mid.writeUInt16LE(name.length, 22);
    const start = off;
    await write(Buffer.concat([Buffer.from('504b0304', 'hex'), mid, name]));
    await write(data);
    const end = Buffer.alloc(14); end.writeUInt32LE(start, 10);
    central.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), mid, end, name])); count++;
  }
  const dir = Buffer.concat(central), start = off, e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(start, 16);
  await write(dir); res.end(e);
}
module.exports = { sendZip };
