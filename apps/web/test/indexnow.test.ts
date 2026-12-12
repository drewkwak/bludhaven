import { describe, expect, test } from "bun:test";
import { indexNowKeyResponse } from "../src/features/seo/indexnow";

describe("IndexNow key file", () => {
  test("the site serves its key only where indexing is on and the key is well formed", async () => {
    const key = "abcdef0123";
    const r = indexNowKeyResponse(`/${key}.txt`, key, true);
    expect(await r?.text()).toBe(key);
    expect(indexNowKeyResponse(`/${key}.txt`, key, false)).toBeUndefined();
    expect(indexNowKeyResponse("/other.txt", key, true)).toBeUndefined();
    expect(indexNowKeyResponse("/short.txt", "short", true)).toBeUndefined();
    expect(indexNowKeyResponse("/abcdef0123.txt", undefined, true)).toBeUndefined();
  });
});
