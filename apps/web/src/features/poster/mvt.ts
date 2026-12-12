// Minimal Mapbox Vector Tile (v2) reader: polygon rings and selected feature properties.
export interface MvtFeature {
  id: string;
  rings: Int32Array[];
  props?: Record<string, unknown>;
}

export interface MvtLayer {
  name: string;
  extent: number;
  features: MvtFeature[];
}

type MvtValue = string | number | boolean | null;
const zigzag = (n: number) => (n >>> 1) ^ -(n & 1);
const TEXT = new TextDecoder();

function reader(buf: Uint8Array) {
  let p = 0;
  const varint = () => {
    let r = 0, s = 0, b: number;
    do { b = buf[p++] ?? 0; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80);
    return r;
  };
  const skip = (wire: number) => {
    if (wire === 0) varint();
    else if (wire === 1) p += 8;
    else if (wire === 2) { const n = varint(); p += n; }
    else if (wire === 5) p += 4;
  };
  const str = (n: number) => TEXT.decode(buf.subarray(p, (p += n)));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return {
    get p() { return p; },
    set p(v: number) { p = v; },
    varint, skip, str, view,
    /** Scan matching layers (field 3, wire 2), invoking `fn(start, end)` when the layer's name matches. */
    findLayer<T>(layerName: string, fn: (start: number, end: number, extent: number) => T): T | undefined {
      while (p < buf.length) {
        const tag = varint();
        if (tag >> 3 !== 3 || (tag & 7) !== 2) { skip(tag & 7); continue; }
        const end = varint() + p, start = p;
        let name = "", extent = 4096;
        while (p < end) {
          const t = varint(), f = t >> 3;
          if (f === 1 && (t & 7) === 2) name = str(varint());
          else if (f === 5) extent = varint();
          else skip(t & 7);
        }
        if (name === layerName) return fn(start, end, extent);
      }
      return undefined;
    },
  };
}

/** Decode one layer of an uncompressed tile. Features without `idKey` are skipped. */
export function decodeLayer(buf: Uint8Array, layerName: string, idKey = "geo_id", props: readonly string[] = []): MvtLayer | undefined {
  const r = reader(buf);
  return r.findLayer(layerName, (start, end, extent) => {
    r.p = start;
    const keys: string[] = [], values: MvtValue[] = [];
    const raw: { tags: number[]; geom: number[] }[] = [];
    while (r.p < end) {
      const t = r.varint(), f = t >> 3;
      if (f === 3) keys.push(r.str(r.varint()));
      else if (f === 4) {
        const ve = r.varint() + r.p;
        let v: MvtValue = null;
        while (r.p < ve) {
          const vt = r.varint(), vf = vt >> 3;
          if (vf === 1) v = r.str(r.varint());
          else if (vf === 2) { v = r.view.getFloat32(r.p, true); r.p += 4; }
          else if (vf === 3) { v = r.view.getFloat64(r.p, true); r.p += 8; }
          else if (vf === 4 || vf === 5) v = r.varint();
          else if (vf === 6) v = zigzag(r.varint());
          else if (vf === 7) v = r.varint() !== 0;
          else r.skip(vt & 7);
        }
        values.push(v);
      } else if (f === 2) {
        const fe = r.varint() + r.p;
        const feat = { tags: [] as number[], geom: [] as number[] };
        while (r.p < fe) {
          const ft = r.varint(), ff = ft >> 3;
          if (ff === 2 || ff === 4) {
            const pe = r.varint() + r.p, into = ff === 2 ? feat.tags : feat.geom;
            while (r.p < pe) into.push(r.varint());
          } else r.skip(ft & 7);
        }
        raw.push(feat);
      } else r.skip(t & 7);
    }
    const idIx = keys.indexOf(idKey), want = props.map((k) => keys.indexOf(k));
    const features: MvtFeature[] = [];
    for (const { tags, geom } of raw) {
      let id: MvtValue | undefined, got: Record<string, unknown> | undefined;
      for (let i = 0; i < tags.length; i += 2) {
        if (tags[i] === idIx) id = values[tags[i + 1]!];
        const w = want.indexOf(tags[i]!);
        if (w >= 0) (got ??= {})[props[w]!] = values[tags[i + 1]!];
      }
      if (id != null) features.push(got ? { id: String(id), rings: rings(geom), props: got } : { id: String(id), rings: rings(geom) });
    }
    return { name: layerName, extent, features };
  });
}

/** A layer's extent without decoding its features (default 4096), or undefined if absent. */
export const layerExtent = (buf: Uint8Array, layerName: string): number | undefined =>
  reader(buf).findLayer(layerName, (_s, _e, extent) => extent);

function rings(g: number[]): Int32Array[] {
  const out: Int32Array[] = [];
  let x = 0, y = 0, i = 0, ring: number[] | undefined;
  while (i < g.length) {
    const c = g[i++]!, cmd = c & 7, n = c >> 3;
    if (cmd === 1 || cmd === 2) {
      for (let k = 0; k < n; k++) {
        x += zigzag(g[i++]!);
        y += zigzag(g[i++]!);
        if (cmd === 1) { if (ring) out.push(Int32Array.from(ring)); ring = [x, y]; }
        else ring!.push(x, y);
      }
    } else if (cmd === 7 && ring) { out.push(Int32Array.from(ring)); ring = undefined; }
  }
  if (ring) out.push(Int32Array.from(ring));
  return out;
}
