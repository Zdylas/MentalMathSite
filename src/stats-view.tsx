import { view } from './ui';
import { History } from './history';
import { ScoreSync } from './score-sync';

export function Stats() {
  return (
    <section class="view" id="view-stats" hidden={view() !== 'stats'}>
      <div class="page">
        <header class="page-head">
          <h1>Your Stats</h1>
        </header>

        <ScoreSync />

        <div class="controls">
          <div class="ctl">
            <label for="f-duration">Session length</label>
            <select id="f-duration">
              <option value="all">All</option>
              <option value="30">30s</option>
              <option value="60">60s</option>
              <option value="120">120s</option>
              <option value="300">300s</option>
              <option value="600">600s</option>
            </select>
          </div>
          <div class="ctl">
            <label for="f-range">Chart range</label>
            <select id="f-range">
              <option value="12h">12h</option>
              <option value="24h">24h</option>
              <option value="7d">7d</option>
              <option value="30d">30d</option>
              <option value="all">All</option>
            </select>
          </div>
          <div class="ctl">
            <label for="f-metric">Metric</label>
            <select id="f-metric">
              <option value="score">Score</option>
              <option value="qpm">Questions / min</option>
              <option value="accuracy">Accuracy</option>
              <option value="avgMs">Avg time / problem</option>
            </select>
          </div>
        </div>

        <section class="card">
          <div class="card-head">
            <h2>Performance over time</h2>
            <span class="card-sub" id="performance-sub"></span>
          </div>
          <div class="chart" id="chart-performance"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 id="activity-title">Activity over the past year</h2>
            <span class="card-sub" id="heatmap-sub"></span>
          </div>
          <div class="chart" id="chart-heatmap" tabIndex={0} role="region" aria-labelledby="activity-title"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2>Score distribution</h2>
            <span class="card-sub" id="distribution-sub"></span>
          </div>
          <div class="chart" id="chart-distribution"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 id="history-title">Test history</h2>
            <div class="head-tools">
              <span class="card-sub" id="history-sub"></span>
              <select id="f-history-limit" class="mini-select" aria-label="History limit">
                <option value="25">Last 25</option>
                <option value="50">Last 50</option>
                <option value="100">Last 100</option>
                <option value="all">All</option>
              </select>
            </div>
          </div>
          <div id="history-list" class="history-scroll" tabIndex={0} role="region" aria-labelledby="history-title"><History /></div>
        </section>
      </div>
    </section>
  );
}
