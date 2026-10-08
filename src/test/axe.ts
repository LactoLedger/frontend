import axe from "axe-core";

// Runs axe-core on a rendered container and returns readable violations.
// - color-contrast is switched off: jsdom has no layout or computed colours, so the rule cannot
//   give a real answer here. Contrast needs a manual check in a browser (README release checklist).
// - TBD-12 is OPEN: no WCAG level is claimed. These are automated checks for common problems only.
export async function axeViolations(container: Element): Promise<string[]> {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "n/a"}): ${violation.help} -> ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(" "))
        .join(" | ")}`,
  );
}
