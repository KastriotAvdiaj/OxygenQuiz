import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SegmentedControl } from "../segmented-control";
import { Tabs, TabsList, TabsTrigger } from "../tabs";

const Segments = () => {
  const [value, setValue] = useState("a");
  return (
    <SegmentedControl
      value={value}
      onValueChange={setValue}
      options={[
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ]}
    />
  );
};
const TwoTabs = () => (
  <Tabs defaultValue="a">
    <TabsList>
      <TabsTrigger value="a">A</TabsTrigger>
      <TabsTrigger value="b">B</TabsTrigger>
    </TabsList>
  </Tabs>
);

const Flow = ({ step }: { step: "first" | "second" }) => (
  <AnimatePresence mode="wait" initial={false}>
    <motion.div key={step} exit={{ opacity: 0 }} transition={{ duration: 0.01 }}>
      {step === "second" ? (
        <p>Second screen</p>
      ) : (
        <>
          <Segments />
          <TwoTabs />
        </>
      )}
    </motion.div>
  </AnimatePresence>
);

// "Choose another board" on Host a board left an empty page: the screen on its way out waited for
// a pill that, once it had moved, never said it was done.
describe("a sliding pill inside AnimatePresence", () => {
  it.each(["radio", "tab"])("lets its screen leave after the %s pill has moved", async (role) => {
    const { rerender } = render(<Flow step="first" />);
    const second = screen.getByRole(role, { name: "B" });
    fireEvent.mouseDown(second, { button: 0 });
    fireEvent.click(second);
    await new Promise((resolve) => setTimeout(resolve, 400));

    rerender(<Flow step="second" />);
    expect(await screen.findByText("Second screen", undefined, { timeout: 2000 })).toBeTruthy();
  });
});
