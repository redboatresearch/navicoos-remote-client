import { expect, test } from "vitest";
import { App } from "./app.tsx";

test("App returns the placeholder element", () => {
  const vnode = App();
  expect(vnode.type).toBe("main");
  expect(vnode.props.children).toBe("nos-mirror");
});
