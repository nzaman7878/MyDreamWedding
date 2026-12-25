import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import Home from "../src/app/page";

afterEach(cleanup);

test("the home page identifies the app in its main heading", () => {
  render(<Home />);
  const title = screen.getByRole("heading", { level: 1, name: "MyDreamWedding" });
  expect(screen.getByRole("main").contains(title)).toBe(true);
});
