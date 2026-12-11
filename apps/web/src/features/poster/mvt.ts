// A minimal Mapbox Vector Tile reader: polygon rings and the string id of each feature, nothing
// else. Enough to draw the map picture on the server from the same tiles MapLibre draws, without a
// dependency. Spec: https://github.com/mapbox/vector-tile-spec (v2).

export interface MvtFeature {
  /** The `idKey` property (geo_id), as a string. */
  id: string;
  /** Rings in tile units (0..extent, a buffer either side), flat [x0, y0, x1, y1, ...]. Lines are open parts. */
  rings: Int32Array[];
  /** The properties asked for with `props`, when present. */
  props?: Record<string, unknown>;
}

export interface MvtLayer {
  name: string;
  extent: number;
  features: MvtFeature[];
}

const zigzag = (n: number) => (n >>> 1) ^ -(n & 1);

/** Decode one layer of an uncompressed tile. Features without the id property are skipped. */
/** A tile value: string, number or boolean, or null when its type is not one of those. */
type MvtValue = string | number | boolean | null;

export function decodeLayer(buf: Uint8Array, layerName: string, idKey = "geo_id", props: readonly string[] = []): MvtLayer | undefined {
  let p = 0;
  const varint = () => {
    let r = 0, s = 0, b: number;
    do {
      b = buf[p++]!;
      r += (b & 0x7f) * 2 ** s;
      s += 7;
    } while (b & 0x80);
    return r;
  };
  const skip = (wire: number) => {
    if (wire === 0) varint();
    else if (wire === 1) p += 8;
    else if (wire === 2) {
      const n = varint();
      p += n;
    }
    else if (wire === 5) p += 4;
  };
  const text = new TextDecoder();
  const str = (n: number) => text.decode(buf.subarray(p, (p += n)));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  while (p < buf.length) {
    const tag = varint();
    if (tag >> 3 !== 3 || (tag & 7) !== 2) {
      skip(tag & 7);
      continue;
    }
    const len = varint();
    const end = p + len;
    // The layer's name first, skipping the rest unread: only the asked-for layer is decoded. (A
    // tile has a handful of layers; decoding each in full to read its name cost most of a street
    // map's drawing time.) The last name field wins, as when the layer is read in full.
    const start = p;
    let named = "";
    while (p < end) {
      const t = varint();
      if (t >> 3 === 1 && (t & 7) === 2) named = str(varint());
      else skip(t & 7);
    }
    if (named !== layerName) continue;
    p = start;
    let name = "";
    let extent = 4096;
    const keys: string[] = [];
    const values: MvtValue[] = [];
    const raw: { tags: number[]; geom: number[] }[] = [];
    while (p < end) {
      const t = varint();
      const f = t >> 3;
      if (f === 1) name = str(varint());
      else if (f === 3) keys.push(str(varint()));
      else if (f === 5) extent = varint();
      else if (f === 4) {
        const vl = varint();
        const ve = p + vl;
        let v: MvtValue = null;
        while (p < ve) {
          const vt = varint();
          const vf = vt >> 3;
          if (vf === 1) v = str(varint());
          else if (vf === 2) {
            v = view.getFloat32(p, true);
            p += 4;
          } else if (vf === 3) {
            v = view.getFloat64(p, true);
            p += 8;
          }
          else if (vf === 4 || vf === 5) v = varint();
          else if (vf === 6) v = zigzag(varint());
          else if (vf === 7) v = varint() !== 0;
          else skip(vt & 7);
        }
        values.push(v);
      } else if (f === 2) {
        const fl = varint();
        const fe = p + fl;
        const feat = { tags: [] as number[], geom: [] as number[] };
        while (p < fe) {
          const ft = varint();
          const ff = ft >> 3;
          if (ff === 2 || ff === 4) {
            const pl = varint();
            const pe = p + pl;
            const into = ff === 2 ? feat.tags : feat.geom;
            while (p < pe) into.push(varint());
          } else skip(ft & 7);
        }
        raw.push(feat);
      } else skip(t & 7);
    }
    if (name !== layerName) continue;
    const idIx = keys.indexOf(idKey);
    const want = props.map((k) => keys.indexOf(k));
    const features: MvtFeature[] = [];
    for (const { tags, geom } of raw) {
      let id: MvtValue | undefined;
      let got: Record<string, unknown> | undefined;
      for (let i = 0; i < tags.length; i += 2) {
        if (tags[i] === idIx) id = values[tags[i + 1]!];
        const w = want.indexOf(tags[i]!);
        if (w >= 0) (got ??= {})[props[w]!] = values[tags[i + 1]!];
      }
      if (id == null) continue;
      features.push(got ? { id: String(id), rings: rings(geom), props: got } : { id: String(id), rings: rings(geom) });
    }
    return { name, extent, features };
  }
  return undefined;
}

/**
 * A layer's extent without its features, as decodeLayer would give it (4096 when the layer names
 * none), or undefined when the tile has no such layer.
 */
export function layerExtent(buf: Uint8Array, layerName: string): number | undefined {
  let p = 0;
  const varint = () => {
    let r = 0, s = 0, b: number;
    do {
      b = buf[p++] ?? 0;
      r += (b & 0x7f) * 2 ** s;
      s += 7;
    } while (b & 0x80);
    return r;
  };
  const skip = (wire: number) => {
    if (wire === 0) varint();
    else if (wire === 1) p += 8;
    else if (wire === 2) {
      const n = varint();
      p += n;
    } else if (wire === 5) p += 4;
  };
  const text = new TextDecoder();
  while (p < buf.length) {
    const tag = varint();
    if (tag >> 3 !== 3 || (tag & 7) !== 2) {
      skip(tag & 7);
      continue;
    }
    const end = varint() + p;
    let name = "", extent = 4096;
    while (p < end) {
      const t = varint();
      if (t >> 3 === 1 && (t & 7) === 2) {
        const n = varint();
        name = text.decode(buf.subarray(p, (p += n)));
      } else if (t >> 3 === 5) extent = varint();
      else skip(t & 7);
    }
    if (name === layerName) return extent;
  }
  return undefined;
}

function rings(g: number[]): Int32Array[] {
  const out: Int32Array[] = [];
  let x = 0, y = 0, i = 0;
  let ring: number[] | undefined;
  while (i < g.length) {
    const c = g[i++]!;
    const cmd = c & 7;
    const n = c >> 3;
    if (cmd === 1 || cmd === 2) {
      for (let k = 0; k < n; k++) {
        x += zigzag(g[i++]!);
        y += zigzag(g[i++]!);
        if (cmd === 1) {
          if (ring) out.push(Int32Array.from(ring));
          ring = [x, y];
        } else ring!.push(x, y);
      }
    } else if (cmd === 7 && ring) {
      out.push(Int32Array.from(ring));
      ring = undefined;
    }
  }
  if (ring) out.push(Int32Array.from(ring));
  return out;
}
