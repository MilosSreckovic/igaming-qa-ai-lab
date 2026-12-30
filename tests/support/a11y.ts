import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** WCAG 2.0/2.1 level A and AA: the usual conformance target. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Runs axe-core on the current page and fails with a readable list of violations:
 * rule id, impact and the first few offending elements.
 */
export async function expectNoA11yViolations(page: Page, scope?: string) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (scope) builder = builder.include(scope);
  const { violations } = await builder.analyze();

  const report = violations.map((v) => {
    const targets = v.nodes
      .slice(0, 3)
      .map((n) => `    - ${n.target.join(' ')}`)
      .join('\n');
    return `${v.id} (${v.impact}): ${v.help}\n${targets}`;
  });
  expect(report, `Accessibility violations found:\n${report.join('\n')}`).toEqual([]);
}
