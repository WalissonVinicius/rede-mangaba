import assert from "node:assert/strict";
import test from "node:test";
import { videoSlice } from "../lib/preview-video.ts";

test("serve os intervalos que o navegador pede para reproduzir ou avançar no vídeo", () => {
  assert.deepEqual(videoSlice("bytes=0-1", 1024), [0, 1]);
  assert.deepEqual(videoSlice("bytes=600-", 1024), [600, 1023]);
  assert.deepEqual(videoSlice("bytes=-64", 1024), [960, 1023]);
  assert.deepEqual(videoSlice("bytes=600-8192", 1024), [600, 1023]);
  for (const invalid of ["bytes=1024-", "bytes=-0", "bytes=17-7", "bytes=0-1,2-3", "bytes=-"]) {
    assert.equal(videoSlice(invalid, 1024), null);
  }
});
