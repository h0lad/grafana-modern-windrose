import { expect, test } from '@grafana/plugin-e2e';

test.use({ viewport: { width: 1920, height: 1080 } });

for (const variant of [
  { id: '1', count: 11, last: 'Bft 12', maximum: '80 m/s' },
  { id: '2', count: 10, last: 'Bft 11+', maximum: '80 m/s' },
  { id: '3', count: 11, last: 'Bft 12', maximum: '288 km/h' },
]) {
  test(`renders ${variant.maximum} through ${variant.last} without clipping or overlapping labels`, async ({
    gotoDashboardPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'windrose-beaufort.json' });
    const dashboardPage = await gotoDashboardPage({ uid: dashboard.uid });
    await dashboardPage.waitForPanelsQueriesToComplete({ scrollAll: true });
    const panel = dashboardPage.getPanelById(variant.id).locator;
    await panel.scrollIntoViewIfNeeded();
    await expect(panel.getByTestId('windrose-legend-row')).toHaveCount(variant.count);
    await expect(panel.getByTestId('windrose-legend-row').last()).toContainText(variant.last);
    await expect(panel.getByTestId('windrose-summary')).toContainText(`Max: ${variant.maximum}`);
    if (variant.id === '3') {
      await expect(panel.getByTestId('windrose-class-range')).toContainText([
        '2–12 km/h',
        '12–20 km/h',
        '20–29 km/h',
        '29–39 km/h',
        '39–50 km/h',
        '50–62 km/h',
        '62–75 km/h',
        '75–89 km/h',
        '89–103 km/h',
        '103–118 km/h',
        '≥ 118 km/h',
      ]);
    }
    await expect(panel.getByTestId('windrose-svg')).toHaveCount(1);
    const columns = await panel.getByTestId('windrose-legend').evaluate((legend) => ({
      beaufort: Array.from(
        legend.querySelectorAll('[data-testid="windrose-beaufort-label"]'),
        (label) => label.getBoundingClientRect().left
      ),
      ranges: Array.from(
        legend.querySelectorAll('[data-testid="windrose-class-range"]'),
        (label) => label.getBoundingClientRect().left
      ),
      rangeEnds: Array.from(
        legend.querySelectorAll('[data-testid="windrose-class-range"]'),
        (label) => label.getBoundingClientRect().right
      ),
      swatches: Array.from(
        legend.querySelectorAll('[data-testid="windrose-legend-row"] td:first-child span'),
        (swatch) => swatch.getBoundingClientRect().right
      ),
      beaufortEnds: Array.from(
        legend.querySelectorAll('[data-testid="windrose-beaufort-label"]'),
        (label) => label.getBoundingClientRect().right
      ),
      shareStarts: Array.from(legend.querySelectorAll('[data-testid="windrose-legend-row"] td:last-child'), (cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect().left;
      }),
    }));
    expect(columns.beaufort).toHaveLength(variant.count);
    expect(Math.max(...columns.beaufort) - Math.min(...columns.beaufort)).toBeLessThan(0.5);
    expect(Math.max(...columns.ranges) - Math.min(...columns.ranges)).toBeLessThan(0.5);
    const colourGap = columns.ranges[0] - columns.swatches[0];
    const beaufortGap = columns.beaufort[0] - Math.max(...columns.rangeEnds);
    expect(colourGap).toBeGreaterThanOrEqual(6);
    expect(colourGap).toBeLessThanOrEqual(10);
    expect(beaufortGap).toBeGreaterThanOrEqual(6);
    expect(beaufortGap).toBeLessThanOrEqual(48);
    expect(Math.max(...columns.beaufortEnds)).toBeLessThan(Math.min(...columns.shareStarts));
  });
}
