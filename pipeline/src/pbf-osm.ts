// Minimal streaming OSM PBF reader (format: https://wiki.openstreetmap.org/wiki/PBF_Format).
import { openSync, readSync, closeSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { PbfReader } from 'pbf';

export type Tags = Record<string, string>;
export interface OsmNode {
  id: number;
  lon: number;
  lat: number;
  tags: Tags | null;
}
export interface OsmWay {
  id: number;
  tags: Tags;
  refs: number[];
}
export interface OsmRelation {
  id: number;
  tags: Tags;
  members: { type: 'node' | 'way' | 'relation'; ref: number; role: string }[];
}
export interface Handlers {
  node?: (n: OsmNode) => void;
  way?: (w: OsmWay) => void;
  relation?: (r: OsmRelation) => void;
}

const td = new TextDecoder();
// Not `p.pos += p.readVarint()`: that reads the old pos before the varint advances it.
const skip = (p: PbfReader) => {
  const len = p.readVarint();
  p.pos += len;
};
const packed = (pbf: PbfReader, fn: () => number): number[] => {
  const end = pbf.readVarint() + pbf.pos;
  const out: number[] = [];
  while (pbf.pos < end) out.push(fn());
  return out;
};

export function readOsm(file: string, h: Handlers): void {
  const fd = openSync(file, 'r');
  const lenBuf = Buffer.alloc(4);
  let offset = 0;
  try {
    while (readSync(fd, lenBuf, 0, 4, offset) === 4) {
      offset += 4;
      const head = Buffer.alloc(lenBuf.readUInt32BE(0));
      readSync(fd, head, 0, head.length, offset);
      offset += head.length;
      let type = '',
        size = 0;
      new PbfReader(head).readFields((tag: number, _r: unknown, p: PbfReader) => {
        if (tag === 1) type = p.readString();
        else if (tag === 3) size = p.readVarint();
      }, null);
      const blob = Buffer.alloc(size);
      readSync(fd, blob, 0, size, offset);
      offset += size;
      if (type !== 'OSMData') continue;
      let raw: Uint8Array | null = null;
      new PbfReader(blob).readFields((tag: number, _r: unknown, p: PbfReader) => {
        if (tag === 1) raw = p.readBytes();
        else if (tag === 3) raw = inflateSync(p.readBytes());
      }, null);
      if (!raw) throw new Error('Unsupported PBF blob compression');
      primitiveBlock(raw, h);
    }
  } finally {
    closeSync(fd);
  }
}

function primitiveBlock(buf: Uint8Array, h: Handlers): void {
  const strings: string[] = [];
  const groups: [number, number][] = [];
  let gran = 100,
    latOff = 0,
    lonOff = 0;
  const p = new PbfReader(buf);
  p.readFields((tag: number, _r: unknown, q: PbfReader) => {
    if (tag === 1) {
      const end = q.readVarint() + q.pos;
      while (q.pos < end) {
        q.readVarint(); // field 1, length-delimited
        strings.push(td.decode(q.readBytes()));
      }
    } else if (tag === 2) {
      const len = q.readVarint();
      groups.push([q.pos, q.pos + len]);
      q.pos += len;
    } else if (tag === 17) gran = q.readVarint();
    else if (tag === 19) latOff = q.readVarint(true);
    else if (tag === 20) lonOff = q.readVarint(true);
  }, null);
  const deg = (v: number, off: number) => (off + gran * v) * 1e-9;

  for (const [start, end] of groups) {
    p.pos = start;
    while (p.pos < end) {
      const field = p.readVarint() >> 3;
      if (field === 2 && h.node) dense(p, strings, deg, latOff, lonOff, h.node);
      else if (field === 3 && h.way) way(p, strings, h.way);
      else if (field === 4 && h.relation) relation(p, strings, h.relation);
      else if (field === 1) throw new Error('Non-dense nodes are not supported');
      else skip(p);
    }
  }
}

function dense(
  p: PbfReader,
  s: string[],
  deg: (v: number, o: number) => number,
  latOff: number,
  lonOff: number,
  cb: (n: OsmNode) => void,
) {
  const end = p.readVarint() + p.pos;
  let ids: number[] = [],
    lats: number[] = [],
    lons: number[] = [],
    kv: number[] = [];
  while (p.pos < end) {
    const f = p.readVarint() >> 3;
    if (f === 1) ids = packed(p, () => p.readSVarint());
    else if (f === 8) lats = packed(p, () => p.readSVarint());
    else if (f === 9) lons = packed(p, () => p.readSVarint());
    else if (f === 10) kv = packed(p, () => p.readVarint());
    else skip(p);
  }
  let id = 0,
    lat = 0,
    lon = 0,
    k = 0;
  for (let i = 0; i < ids.length; i++) {
    id += ids[i];
    lat += lats[i];
    lon += lons[i];
    let tags: Tags | null = null;
    if (kv.length) {
      while (kv[k] !== 0) {
        (tags ??= {})[s[kv[k]]] = s[kv[k + 1]];
        k += 2;
      }
      k++;
    }
    cb({ id, lon: deg(lon, lonOff), lat: deg(lat, latOff), tags });
  }
}

function way(p: PbfReader, s: string[], cb: (w: OsmWay) => void) {
  const end = p.readVarint() + p.pos;
  let id = 0,
    keys: number[] = [],
    vals: number[] = [],
    refs: number[] = [];
  while (p.pos < end) {
    const t = p.readVarint(),
      f = t >> 3;
    if (f === 1) id = p.readVarint();
    else if (f === 2) keys = packed(p, () => p.readVarint());
    else if (f === 3) vals = packed(p, () => p.readVarint());
    else if (f === 8) {
      let r = 0;
      refs = packed(p, () => (r += p.readSVarint()));
    } else if ((t & 7) === 0) p.readVarint();
    else skip(p);
  }
  const tags: Tags = {};
  keys.forEach((k, i) => {
    tags[s[k]] = s[vals[i]];
  });
  cb({ id, tags, refs });
}

const MT = ['node', 'way', 'relation'] as const;
function relation(p: PbfReader, s: string[], cb: (r: OsmRelation) => void) {
  const end = p.readVarint() + p.pos;
  let id = 0,
    keys: number[] = [],
    vals: number[] = [],
    roles: number[] = [],
    mem: number[] = [],
    types: number[] = [];
  while (p.pos < end) {
    const t = p.readVarint(),
      f = t >> 3;
    if (f === 1) id = p.readVarint();
    else if (f === 2) keys = packed(p, () => p.readVarint());
    else if (f === 3) vals = packed(p, () => p.readVarint());
    else if (f === 8) roles = packed(p, () => p.readVarint());
    else if (f === 9) {
      let r = 0;
      mem = packed(p, () => (r += p.readSVarint()));
    } else if (f === 10) types = packed(p, () => p.readVarint());
    else if ((t & 7) === 0) p.readVarint();
    else skip(p);
  }
  const tags: Tags = {};
  keys.forEach((k, i) => {
    tags[s[k]] = s[vals[i]];
  });
  cb({ id, tags, members: mem.map((ref, i) => ({ type: MT[types[i]], ref, role: s[roles[i]] })) });
}
