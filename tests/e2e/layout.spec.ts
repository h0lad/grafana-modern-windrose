import { expect, test } from '@grafana/plugin-e2e';
import layoutDashboard from '../../provisioning/dashboards/windrose-layout.json';

const TOLERANCE_PX = 0.5;
const CLEARANCE_PX = 2;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  label: string;
}

for (const { id, title } of layoutDashboard.panels) {
  test(`${title}: texts do not overlap, stay inside the panel and the legend is not clipped`, async ({
    gotoDashboardPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'windrose-layout.json' });
    const dashboardPage = await gotoDashboardPage({ uid: dashboard.uid });
    await dashboardPage.waitForPanelsQueriesToComplete({ scrollAll: true });
    const panel = dashboardPage.getPanelById(String(id)).locator;
    await panel.scrollIntoViewIfNeeded();
    const root = panel.getByTestId('windrose-root');
    await expect(root).toBeVisible();
    await expect(root.getByTestId('windrose-svg')).toBeVisible();

    const measured = await root.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const texts = Array.from(element.querySelectorAll('svg text')).map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          label: node.textContent ?? '',
        };
      });
      const legend = element.querySelector('[data-testid="windrose-legend"]');
      return {
        box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
        texts,
        legend: legend
          ? {
              scrollHeight: legend.scrollHeight,
              clientHeight: legend.clientHeight,
              scrollWidth: legend.scrollWidth,
              clientWidth: legend.clientWidth,
            }
          : undefined,
      };
    });

    const texts: Rect[] = measured.texts;
    for (const text of texts) {
      expect(text.left, `${text.label} left`).toBeGreaterThanOrEqual(measured.box.left - TOLERANCE_PX);
      expect(text.top, `${text.label} top`).toBeGreaterThanOrEqual(measured.box.top - TOLERANCE_PX);
      expect(text.right, `${text.label} right`).toBeLessThanOrEqual(measured.box.right + TOLERANCE_PX);
      expect(text.bottom, `${text.label} bottom`).toBeLessThanOrEqual(measured.box.bottom + TOLERANCE_PX);
    }
    texts.forEach((a, i) => {
      texts.slice(i + 1).forEach((b) => {
        const overlapsHorizontally =
          a.left - CLEARANCE_PX < b.right + CLEARANCE_PX && b.left - CLEARANCE_PX < a.right + CLEARANCE_PX;
        const overlapsVertically =
          a.top - CLEARANCE_PX < b.bottom + CLEARANCE_PX && b.top - CLEARANCE_PX < a.bottom + CLEARANCE_PX;
        expect(overlapsHorizontally && overlapsVertically, `"${a.label}" overlaps "${b.label}"`).toBe(false);
      });
    });

    if (measured.legend) {
      expect(measured.legend.scrollHeight).toBeLessThanOrEqual(measured.legend.clientHeight);
      expect(measured.legend.scrollWidth).toBeLessThanOrEqual(measured.legend.clientWidth);
    }
  });
}
