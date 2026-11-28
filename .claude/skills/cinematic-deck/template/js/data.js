/* Deck · content registry.
 * META configures the runtime. SOURCES holds one entry per number shown on a slide; a slide points at it with
 * <i class="r" data-src="S1 P2"></i>. kind: 'source' = external source, 'proof' = our own evidence (measurement, simulation, log),
 * 'assumption' = an explicit assumption. Put data series that slides draw (charts, timelines) here too, never inside slides.js.
 */
(function () {
  'use strict';
  var DK = window.DK = window.DK || {};

  DK.META = {
    id: 'stage-deck',                 // channel name for the presenter window; change per deck
    brand: 'Stage<b>Deck</b>',        // HTML, shown in the presenter window header
    parallax: 1,                      // 0..1: how much the camera follows the pointer
    sway: 1                           // 0..1: slow ambient camera drift
  };

  DK.KIND = { source: 'External source', proof: 'Project evidence', assumption: 'Assumption' };

  DK.SOURCES = {
    S1: {
      kind: 'source',
      title: 'Example external source: author, title, year',
      rel: 'One sentence: what this source says and why the slide needs it.',
      url: 'https://example.org/report'
    },
    P1: {
      kind: 'proof',
      title: 'Example of our own evidence: a measurement, a simulation run or a log',
      rel: 'What was measured and under which conditions.',
      calc: '12 modules x 80 units = 960 units',
      where: 'where to find or rebuild it, e.g. results/run-07.csv'
    },
    A1: {
      kind: 'assumption',
      title: 'Example assumption',
      rel: 'What we assume and why it is reasonable.',
      note: 'This is a planning assumption, not a measured fact.'
    }
  };

  /* demo series for the chart slide */
  DK.SERIES = {
    months: [82, 74, 61, 40, 24, 9, 8, 9, 19, 41, 66, 79],
    trend: [[2019, 1.4], [2021, 1.6], [2024, 2.1], [2027, 2.9], [2030, 4.0]]
  };
})();
