import { Progress } from './progress';
import { OperationBreakdown, PersonalBests, SummaryCards } from './stat-panels';
import { view } from './ui';
import { History } from './history';

export function Stats() {
  return (
    <section class="view" id="view-stats" hidden={view() !== 'stats'}>
      <div class="page">
        <header class="page-head">
          <h1>Your Stats</h1>
          <p class="page-sub">Stored locally in this browser</p>
        </header>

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
          <div class="ctl">
            <label>Operations</label>
            <div class="chips" id="f-ops">
              <button class="chip is-active" data-op="all">All</button>
              <button class="chip" data-op="add">+</button>
              <button class="chip" data-op="sub">−</button>
              <button class="chip" data-op="mul">×</button>
              <button class="chip" data-op="div">÷</button>
            </div>
          </div>
        </div>

        <div class="cards" id="stat-cards"><SummaryCards /></div>

        <section class="card">
          <div class="card-head">
            <h2>Performance over time</h2>
            <span class="card-sub" id="performance-sub"></span>
          </div>
          <div class="chart" id="chart-performance"></div>
        </section>

        <section class="card" id="progress-card">
          <div class="card-head">
            <h2>Progress</h2>
            <div class="head-tools">
              <span class="card-sub" id="progress-sub"></span>
              <select id="f-progress-window" class="mini-select" aria-label="Rounds to compare">
                <option value="5">5 vs 5</option>
                <option value="10">10 vs 10</option>
                <option value="20">20 vs 20</option>
                <option value="50">50 vs 50</option>
              </select>
            </div>
          </div>
          <div id="progress-table"><Progress /></div>
        </section>

        <div class="grid-2">
          <section class="card">
            <div class="card-head">
              <h2>Activity</h2>
              <span class="card-sub" id="heatmap-sub">Problems solved per day</span>
            </div>
            <div class="chart" id="chart-heatmap"></div>
          </section>
          <section class="card">
            <div class="card-head">
              <h2>Score distribution</h2>
              <span class="card-sub" id="distribution-sub"></span>
            </div>
            <div class="chart" id="chart-distribution"></div>
          </section>
        </div>

        <div class="grid-2">
          <section class="card">
            <div class="card-head">
              <h2>Per operation</h2>
              <span class="card-sub">Average solve time</span>
            </div>
            <div id="op-breakdown"><OperationBreakdown /></div>
          </section>
          <section class="card">
            <div class="card-head">
              <h2>Personal bests</h2>
              <span class="card-sub">Best score per session length</span>
            </div>
            <div id="personal-bests"><PersonalBests /></div>
          </section>
        </div>

        <section class="card">
          <div class="card-head">
            <h2>Test history</h2>
            <div class="head-tools">
              <span class="card-sub" id="history-sub"></span>
              <select id="f-history-limit" class="mini-select">
                <option value="25">Last 25</option>
                <option value="50">Last 50</option>
                <option value="100">Last 100</option>
                <option value="all">All</option>
              </select>
            </div>
          </div>
          <div id="history-list" class="history-scroll"><History /></div>
        </section>
      </div>
    </section>
  );
}
