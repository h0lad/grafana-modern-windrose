import { frame, speed, dir } from '../../fixtures/frames';
import { sampleAnalysis } from '../../fixtures/analysis';
import { ariaSummary, describeSector, legendContent, statisticLines, summaryLines } from '../../../src/model/describe';
import { analyze } from '../../../src/model/pipeline';
import { countLabel } from '../../../src/model/plural';

describe('accessible wind descriptions', () => {
  it('describes each populated speed class and omits empty ones', () => {
    const analysis = analyze([frame([speed([2, 4, 9], 'velocityms'), dir([90, 90, 180])])], {});
    expect(describeSector(analysis, 4, 'en')).toMatchObject({
      name: 'E',
      range: '78.75°–101.25°',
      classes: [
        { pct: expect.closeTo(100 / 3) },
        { pct: expect.closeTo(100 / 3) },
        { pct: 0 },
        { pct: 0 },
        { pct: 0 },
        { pct: 0 },
        { pct: 0 },
      ],
      ariaLabel: 'E: 66.7 %; 0.5–3.4 m/s · Bft 1–2: 33.3 %; 3.4–5.5 m/s · Bft 3: 33.3 %',
    });
    expect(describeSector(analysis, 0, 'en').ariaLabel).toBe('N: 0 %');
  });

  it('describes an analysis without bins', () => {
    expect(describeSector(analyze([], {}), 0, 'en')).toMatchObject({ classes: [], totalPct: 0, ariaLabel: 'N: 0 %' });
  });

  it('includes the direction convention and complete summary', () => {
    const analysis = sampleAnalysis();
    expect(ariaSummary(analysis, 'en')).toBe(
      `Wind rose, 16 sectors, showing the direction the wind comes from. ${[...summaryLines(analysis, 'en'), ...statisticLines(analysis, 'en')].join('. ')}`
    );
  });

  it('omits absent speed and exclusion statistics', () => {
    const analysis = analyze([frame([speed([NaN], 'velocityms'), dir([0])])], {});
    expect(summaryLines(analysis, 'en')).toEqual(['1 sample with invalid speed excluded']);
    expect(summaryLines(sampleAnalysis(), 'en')).toEqual(['Mean: 9.1 m/s', 'Prevailing: N (40 %)']);
  });

  it('keeps warnings, notes and the selected unit in legend content', () => {
    const analysis = sampleAnalysis({
      showNotes: true,
      showStatistics: true,
      displayUnit: 'km/h',
      classMode: 'custom',
      customBreaks: 'invalid',
    });
    const content = legendContent(analysis);
    expect(content.unit).toBe('km/h');
    expect(content.notes).toEqual([...analysis.warnings, ...analysis.notes]);
    expect(content.notes).toHaveLength(1);
    expect(content.compactSummary).toBe('mean 33 km/h · N 40 %');
  });

  it('hides all visible statistics while preserving legend classes, diagnostics and accessible descriptions', () => {
    const visible = sampleAnalysis({
      showNotes: true,
      showStatistics: true,
      classMode: 'custom',
      customBreaks: 'invalid',
    });
    const hidden = sampleAnalysis({
      classMode: 'custom',
      customBreaks: 'invalid',
      showNotes: true,
      showStatistics: false,
    });
    expect(legendContent(hidden)).toEqual({
      ...legendContent(visible),
      summary: [],
      statistics: [],
      compactSummary: '',
    });
    expect(ariaSummary(hidden, 'en')).toBe(ariaSummary(visible, 'en'));
  });

  it('reports zero shares when no samples form the denominator', () => {
    const analysis = sampleAnalysis();
    const content = legendContent({ ...analysis, bin: { ...analysis.bin!, denominator: 0 } });
    expect(content.rows.every((row) => row.share === '0 %' && !row.populated)).toBe(true);
  });

  it.each([
    [0, '0 samples'],
    [1, '1 sample'],
    [2, '2 samples'],
  ])('uses the correct noun for %p samples', (count, label) => {
    expect(countLabel(count, 'sample')).toBe(label);
  });
});

describe('equally frequent directions', () => {
  it('names every prevailing sector without presenting the first as the unique winner', () => {
    const analysis = analyze([frame([speed([2, 4], 'velocityms'), dir([0, 90])])], { showStatistics: true });
    expect(summaryLines(analysis, 'en')).toEqual(['Mean: 3 m/s', 'Prevailing: N / E (50 % each)']);
    expect(legendContent(analysis).compactSummary).toBe('mean 3 m/s · N / E 50 % each');
  });
});
