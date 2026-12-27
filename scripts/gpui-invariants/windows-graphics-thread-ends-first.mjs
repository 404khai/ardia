import assert from "node:assert/strict";
import { test } from "node:test";
import { functionBody, production, read, rust } from "../lib/gpui-source.mjs";

const windows = "third_party/gpui/gpui_windows/src";
const threads = {
  "dialog.rs": ["the dialog's owner waits for its answer"],
  "dispatcher.rs": ["real-time audio, which its caller ends"],
  "fast/drop_target_helper.rs": ["makes one Shell object and uses no graphics driver"],
  "fast/early_devices.rs": ["joined when Early is dropped"],
  "platform.rs": ["the VSync thread stops with its platform, and a join would deadlock its window messages"],
};

test("a Windows thread that makes the graphics device ends before its platform does (#18464)", () => {
  const early = production(read(`${windows}/fast/early_devices.rs`));
  assert.match(early, /impl<T> Drop for Early<T> \{\s*fn drop\(&mut self\) \{[^}]*self\.let_go\(\);[^}]*\.join\(\)/);
  assert.doesNotMatch(early, /mem::forget|ManuallyDrop/);
  const platform = production(read(`${windows}/platform.rs`));
  const teardown = platform.slice(platform.indexOf("impl Drop for WindowsPlatform {"));
  const joined = teardown.indexOf("drop(self.early_devices.borrow_mut().take());");
  assert.ok(joined > 0 && joined < teardown.indexOf("OleUninitialize()"), "the platform waits for the thread first");
  assert.match(functionBody(platform, "connect_initially"), /early\.let_go\(\)/, "a start without windows waits for nothing");
});

test("every thread that Windows GPUI starts says how it ends", () => {
  const starts = rust(windows).flatMap((path) => {
    const code = production(read(path));
    assert.doesNotMatch(code, /\bthread::(?:\{[^;]*\b(?:spawn|Builder)\b|(?:spawn|Builder)\s*(?:;|,|\}|as\b)|\*)/, `${path} starts threads as thread::spawn or thread::Builder::new, so that they are counted`);
    const found = code.match(/\bthread::(?:spawn\b|Builder::new\b)/g) ?? [];
    return found.length ? [[path.slice(windows.length + 1), found.length]] : [];
  });
  const listed = Object.entries(threads).map(([path, ends]) => [path, ends.length]);
  assert.deepEqual(starts, listed, "a thread that is still in a driver when the process ends can crash it (#18464)");
});
