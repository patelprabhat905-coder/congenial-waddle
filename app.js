/**
 * AnomalyDetect Pro — Main Application Controller
 * Handles UI, state management, data flow, and user interactions
 */

document.addEventListener('DOMContentLoaded', () => {

  // ─── Apply Chart.js Defaults ──────────────────────────────────────────────
  ChartManager.applyDefaults();

  // ─── Application State ────────────────────────────────────────────────────
  const state = {
    rawData:         null,     // { values: [], labels: [], name: '', unit: '' }
    lastResult:      null,     // last detection result
    selectedDataset: 'sensor', // current sample dataset key
    algorithm:       'zscore',
    chartType:       'line',
    settings: {
      sensitivity:   2.5,
      windowSize:    10,
      contamination: 5,
      showConfidence: true,
      showMA:         true,
      autoRun:        false
    }
  };

  // ─── Cache DOM Elements ───────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const el = {
    // Stats
    statTotalVal:   $('statTotalVal'),
    statAnomaliesVal: $('statAnomaliesVal'),
    statRateVal:    $('statRateVal'),
    statMeanVal:    $('statMeanVal'),
    statMinMaxVal:  $('statMinMaxVal'),
    // Chart
    mainChart:      $('mainChart'),
    chartPlaceholder: $('chartPlaceholder'),
    chartTitle:     $('chartTitle'),
    // Results
    resultsBody:    $('resultsBody'),
    anomalyCount:   $('anomalyCount'),
    // Severity
    sevHigh:        $('sevHigh'),
    sevMedium:      $('sevMedium'),
    sevLow:         $('sevLow'),
    // Mini stats
    msAlgorithm:    $('msAlgorithm'),
    msThreshold:    $('msThreshold'),
    msTime:         $('msTime'),
    msDataset:      $('msDataset'),
    // Controls
    sliderSensitivity:   $('sliderSensitivity'),
    sliderWindow:        $('sliderWindow'),
    sliderContamination: $('sliderContamination'),
    valSensitivity:      $('valSensitivity'),
    valWindow:           $('valWindow'),
    valContamination:    $('valContamination'),
    selectChartType:     $('selectChartType'),
    toggleConfidence:    $('toggleConfidence'),
    toggleMA:            $('toggleMA'),
    toggleAutoRun:       $('toggleAutoRun'),
    // Data Input
    manualInput:    $('manualInput'),
    uploadZone:     $('uploadZone'),
    fileInput:      $('fileInput'),
    uploadStatus:   $('uploadStatus'),
    // Buttons
    btnRunDetection: $('btnRunDetection'),
    btnLoadSample:   $('btnLoadSample'),
    btnParseManual:  $('btnParseManual'),
    btnExportCSV:    $('btnExportCSV'),
    btnExportPNG:    $('btnExportPNG'),
    btnResetZoom:    $('btnResetZoom'),
    btnToggleFullscreen: $('btnToggleFullscreen'),
    btnQuickStart:   $('btnQuickStart'),
    // Misc
    toastContainer: $('toastContainer'),
    loadingOverlay: $('loadingOverlay'),
    loadingText:    $('loadingText'),
    chartWrapper:   $('chartWrapper')
  };

  // ─── Toast Notifications ──────────────────────────────────────────────────
  function showToast(message, type = 'info', duration = 3000) {
    const icons = { success: 'check-circle', error: 'times-circle', info: 'info-circle' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="fas fa-${icons[type] || 'info-circle'}"></i><span>${message}</span>`;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.transition = 'opacity 0.3s, transform 0.3s';
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(20px)';
      setTimeout(() => toast.remove(), 350);
    }, duration);
  }

  // ─── Loading ──────────────────────────────────────────────────────────────
  function showLoading(msg = 'Running Detection...') {
    el.loadingText.textContent = msg;
    el.loadingOverlay.classList.add('active');
  }
  function hideLoading() {
    el.loadingOverlay.classList.remove('active');
  }

  // ─── Tab Switching ────────────────────────────────────────────────────────
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const group = btn.closest('.panel-body');
      group.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      group.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const tabId = `tab-${btn.dataset.tab}`;
      const content = $(`${tabId}`);
      if (content) content.classList.add('active');
    });
  });

  // ─── Dataset Selection ────────────────────────────────────────────────────
  document.querySelectorAll('.dataset-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.dataset-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      state.selectedDataset = card.dataset.dataset;
    });
  });

  // ─── Load Sample Dataset ──────────────────────────────────────────────────
  function loadSampleDataset(key) {
    const loaders = {
      sensor:    () => SampleData.sensor(200),
      finance:   () => SampleData.finance(200),
      network:   () => SampleData.network(200),
      heartbeat: () => SampleData.heartbeat(200)
    };
    const loader = loaders[key] || loaders.sensor;
    state.rawData = loader();
    showToast(`Loaded "${state.rawData.name}" (${state.rawData.values.length} points)`, 'success');
    updateDataInfo();
  }

  el.btnLoadSample.addEventListener('click', () => {
    loadSampleDataset(state.selectedDataset);
    if (state.settings.autoRun) runDetection();
  });

  // ─── Manual Data Entry ────────────────────────────────────────────────────
  el.btnParseManual.addEventListener('click', () => {
    const raw = el.manualInput.value.trim();
    if (!raw) { showToast('Please enter some data values.', 'error'); return; }
    const parts = raw.split(/[\s,;\n]+/).filter(s => s.length > 0);
    const values = parts.map(Number).filter(v => !isNaN(v));
    if (values.length < 5) {
      showToast('Need at least 5 numeric values.', 'error');
      return;
    }
    state.rawData = {
      values,
      labels: values.map((_, i) => `[${i}]`),
      name: 'Manual Input',
      unit: ''
    };
    showToast(`Loaded ${values.length} manual data points.`, 'success');
    updateDataInfo();
    if (state.settings.autoRun) runDetection();
  });

  // ─── File Upload ──────────────────────────────────────────────────────────
  el.uploadZone.addEventListener('click', () => el.fileInput.click());

  el.uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.uploadZone.classList.add('drag-over');
  });

  el.uploadZone.addEventListener('dragleave', () => {
    el.uploadZone.classList.remove('drag-over');
  });

  el.uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.uploadZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  });

  el.fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) processFile(file);
    e.target.value = '';
  });

  function processFile(file) {
    const name = file.name.toLowerCase();
    if (!name.endsWith('.csv') && !name.endsWith('.json')) {
      showToast('Only CSV and JSON files are supported.', 'error');
      return;
    }
    showLoading('Parsing file...');
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        let values = [];
        let labels = [];
        if (name.endsWith('.json')) {
          const parsed = JSON.parse(e.target.result);
          if (Array.isArray(parsed)) {
            // Array of numbers or objects
            parsed.forEach((item, i) => {
              if (typeof item === 'number') {
                values.push(item);
                labels.push(`[${i}]`);
              } else if (typeof item === 'object') {
                // Try to find first numeric field
                const numKey = Object.keys(item).find(k => typeof item[k] === 'number');
                if (numKey) {
                  values.push(item[numKey]);
                  labels.push(item.timestamp || item.time || item.date || `[${i}]`);
                }
              }
            });
          }
        } else {
          // CSV parsing
          const lines = e.target.result.split('\n').filter(l => l.trim());
          let startIdx = 0;
          // Skip header if first line is not numeric
          if (isNaN(parseFloat(lines[0].split(',')[0]))) startIdx = 1;
          for (let i = startIdx; i < lines.length; i++) {
            const cols = lines[i].split(',');
            // Find first numeric column
            let val = null;
            let label = '';
            for (let c = 0; c < cols.length; c++) {
              const n = parseFloat(cols[c].trim());
              if (!isNaN(n)) {
                if (val === null) {
                  val = n;
                } else {
                  // if second numeric found, use first as label candidate
                  break;
                }
              } else if (c === 0) {
                label = cols[c].trim();
              }
            }
            if (val !== null) {
              values.push(val);
              labels.push(label || `[${i - startIdx}]`);
            }
          }
        }

        if (values.length < 5) {
          showToast('Could not extract enough numeric values from file.', 'error');
          hideLoading();
          return;
        }

        state.rawData = { values, labels, name: file.name.replace(/\.[^.]+$/, ''), unit: '' };
        el.uploadStatus.textContent = `✓ ${file.name} — ${values.length} data points loaded`;
        showToast(`Loaded "${file.name}" (${values.length} points)`, 'success');
        updateDataInfo();
        hideLoading();
        if (state.settings.autoRun) runDetection();
      } catch (err) {
        hideLoading();
        showToast(`File parse error: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ─── Algorithm Selection ──────────────────────────────────────────────────
  document.querySelectorAll('input[name="algorithm"]').forEach(radio => {
    radio.addEventListener('change', () => {
      state.algorithm = radio.value;
      if (state.settings.autoRun && state.rawData) runDetection();
    });
  });

  // ─── Sliders ──────────────────────────────────────────────────────────────
  el.sliderSensitivity.addEventListener('input', () => {
    state.settings.sensitivity = parseFloat(el.sliderSensitivity.value);
    el.valSensitivity.textContent = state.settings.sensitivity.toFixed(1);
    if (state.settings.autoRun && state.rawData) runDetection();
  });

  el.sliderWindow.addEventListener('input', () => {
    state.settings.windowSize = parseInt(el.sliderWindow.value);
    el.valWindow.textContent = state.settings.windowSize;
    if (state.settings.autoRun && state.rawData) runDetection();
  });

  el.sliderContamination.addEventListener('input', () => {
    state.settings.contamination = parseInt(el.sliderContamination.value);
    el.valContamination.textContent = `${state.settings.contamination}%`;
    if (state.settings.autoRun && state.rawData) runDetection();
  });

  // ─── Toggles & Selects ────────────────────────────────────────────────────
  el.toggleConfidence.addEventListener('change', () => {
    state.settings.showConfidence = el.toggleConfidence.checked;
    if (state.lastResult && state.rawData) renderChart();
  });

  el.toggleMA.addEventListener('change', () => {
    state.settings.showMA = el.toggleMA.checked;
    if (state.lastResult && state.rawData) renderChart();
  });

  el.toggleAutoRun.addEventListener('change', () => {
    state.settings.autoRun = el.toggleAutoRun.checked;
  });

  el.selectChartType.addEventListener('change', () => {
    state.chartType = el.selectChartType.value;
    if (state.lastResult && state.rawData) renderChart();
  });

  // ─── Run Detection ────────────────────────────────────────────────────────
  async function runDetection() {
    if (!state.rawData || !state.rawData.values || state.rawData.values.length === 0) {
      showToast('Please load a dataset first.', 'error');
      return;
    }

    showLoading('Running Detection...');

    // Use setTimeout to allow loading overlay to render
    await new Promise(r => setTimeout(r, 80));

    const t0 = performance.now();

    try {
      const result = Algorithms.run(state.rawData.values, state.algorithm, state.settings);
      const elapsed = (performance.now() - t0).toFixed(1);
      state.lastResult = result;

      // Update UI
      updateStats(result, elapsed);
      renderChart();
      renderResultsTable(result);
      renderSeverityBreakdown(result);
      updateMiniStats(result, elapsed);

      // Hide placeholder
      el.chartPlaceholder.classList.add('hidden');

      showToast(
        `Detection complete: ${result.anomalies.length} anomalies found (${elapsed}ms)`,
        result.anomalies.length > 0 ? 'info' : 'success'
      );
    } catch (err) {
      console.error('Detection error:', err);
      showToast(`Detection failed: ${err.message}`, 'error');
    } finally {
      hideLoading();
    }
  }

  el.btnRunDetection.addEventListener('click', runDetection);
  el.btnQuickStart.addEventListener('click', () => {
    loadSampleDataset('sensor');
    setTimeout(runDetection, 100);
  });

  // ─── Render Chart ─────────────────────────────────────────────────────────
  function renderChart() {
    if (!state.rawData || !state.lastResult) return;
    ChartManager.renderMainChart({
      values:        state.rawData.values,
      labels:        state.rawData.labels,
      anomalyResult: state.lastResult,
      settings:      state.settings,
      chartType:     state.chartType,
      datasetName:   state.rawData.name
    });
    el.chartTitle.textContent = `${state.rawData.name} — ${state.lastResult.metadata.algorithm} Detection`;
  }

  // ─── Update Stats ─────────────────────────────────────────────────────────
  function updateStats(result, elapsed) {
    const n = state.rawData.values.length;
    const stats = Algorithms.computeStats(state.rawData.values);
    const anomCount = result.anomalies.length;
    const rate = ((anomCount / n) * 100).toFixed(1);

    el.statTotalVal.textContent = n.toLocaleString();
    el.statAnomaliesVal.textContent = anomCount;
    el.statRateVal.textContent = `${rate}%`;
    el.statMeanVal.textContent = `${stats.mean} / ${stats.std}`;
    el.statMinMaxVal.textContent = `${stats.min} / ${stats.max}`;

    // Animate anomaly card
    const anomCard = $('statAnomalies');
    anomCard.style.borderColor = anomCount > 0 ? 'rgba(252,92,92,0.4)' : 'var(--border)';
  }

  // ─── Update Data Info (before running) ───────────────────────────────────
  function updateDataInfo() {
    if (!state.rawData) return;
    const n = state.rawData.values.length;
    el.statTotalVal.textContent = n.toLocaleString();
    el.statAnomaliesVal.textContent = '—';
    el.statRateVal.textContent = '—';
    const stats = Algorithms.computeStats(state.rawData.values);
    el.statMeanVal.textContent = `${stats.mean} / ${stats.std}`;
    el.statMinMaxVal.textContent = `${stats.min} / ${stats.max}`;
  }

  // ─── Render Results Table ─────────────────────────────────────────────────
  function renderResultsTable(result) {
    const tbody = el.resultsBody;
    tbody.innerHTML = '';

    if (result.anomalies.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="6"><i class="fas fa-check-circle" style="color:var(--accent-green)"></i> No anomalies detected</td></tr>`;
      el.anomalyCount.textContent = '0';
      return;
    }

    el.anomalyCount.textContent = result.anomalies.length;

    result.anomalies.forEach((a, rowIdx) => {
      const label = state.rawData.labels[a.index] || a.index;
      const devStr = a.deviation >= 0 ? `+${a.deviation}` : `${a.deviation}`;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="color:var(--text-muted)">${rowIdx + 1}</td>
        <td style="color:var(--text-primary)">${a.index} <span style="color:var(--text-muted);font-size:0.65rem">${label}</span></td>
        <td style="color:${a.severity === 'high' ? 'var(--accent-red)' : a.severity === 'medium' ? 'var(--accent-orange)' : 'var(--accent-yellow)'}; font-weight:600">${a.value}</td>
        <td>${a.score}</td>
        <td><span class="sev-badge ${a.severity}">${a.severity.toUpperCase()}</span></td>
        <td style="color:${a.deviation >= 0 ? 'var(--accent-orange)' : 'var(--accent-blue)'}">${devStr}</td>
      `;
      // Click to highlight chart area
      tr.style.cursor = 'pointer';
      tr.title = `Index: ${a.index}, Value: ${a.value}`;
      tbody.appendChild(tr);
    });
  }

  // ─── Render Severity Breakdown ────────────────────────────────────────────
  function renderSeverityBreakdown(result) {
    const high   = result.anomalies.filter(a => a.severity === 'high').length;
    const medium = result.anomalies.filter(a => a.severity === 'medium').length;
    const low    = result.anomalies.filter(a => a.severity === 'low').length;

    el.sevHigh.textContent   = high;
    el.sevMedium.textContent = medium;
    el.sevLow.textContent    = low;

    ChartManager.renderSeverityChart(high, medium, low);
  }

  // ─── Update Mini Stats ────────────────────────────────────────────────────
  function updateMiniStats(result, elapsed) {
    const algoLabels = {
      zscore: 'Z-Score', iqr: 'IQR', movingavg: 'Mov. Avg',
      isolation: 'Iso. Forest', dbscan: 'DBSCAN'
    };
    el.msAlgorithm.textContent  = algoLabels[state.algorithm] || state.algorithm;
    el.msThreshold.textContent  = result.metadata.threshold !== undefined
      ? String(result.metadata.threshold).substring(0, 8)
      : '—';
    el.msTime.textContent       = `${elapsed}ms`;
    el.msDataset.textContent    = state.rawData.name.substring(0, 14);
  }

  // ─── Reset Zoom ───────────────────────────────────────────────────────────
  el.btnResetZoom.addEventListener('click', () => {
    ChartManager.resetZoom();
  });

  // ─── Fullscreen Chart ─────────────────────────────────────────────────────
  el.btnToggleFullscreen.addEventListener('click', () => {
    const wrapper = el.chartWrapper;
    if (!document.fullscreenElement) {
      wrapper.requestFullscreen().then(() => {
        wrapper.style.height = '100vh';
        wrapper.style.borderRadius = '0';
        el.btnToggleFullscreen.innerHTML = '<i class="fas fa-compress"></i>';
      }).catch(() => {});
    } else {
      document.exitFullscreen().then(() => {
        wrapper.style.height = '';
        wrapper.style.borderRadius = '';
        el.btnToggleFullscreen.innerHTML = '<i class="fas fa-expand"></i>';
      }).catch(() => {});
    }
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) {
      el.chartWrapper.style.height = '';
      el.chartWrapper.style.borderRadius = '';
      el.btnToggleFullscreen.innerHTML = '<i class="fas fa-expand"></i>';
    }
  });

  // ─── Export CSV ───────────────────────────────────────────────────────────
  el.btnExportCSV.addEventListener('click', () => {
    if (!state.lastResult || !state.rawData) {
      showToast('Run detection first before exporting.', 'error');
      return;
    }

    const result = state.lastResult;
    const rows = ['Index,Label,Value,Score,Severity,Deviation,Algorithm'];

    result.anomalies.forEach(a => {
      const label = state.rawData.labels[a.index] || '';
      rows.push(`${a.index},"${label}",${a.value},${a.score},${a.severity},${a.deviation},${result.metadata.algorithm}`);
    });

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${(state.rawData.name || 'anomalies').replace(/\s+/g, '_')}_anomalies.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${result.anomalies.length} anomalies as CSV.`, 'success');
  });

  // ─── Export PNG ───────────────────────────────────────────────────────────
  el.btnExportPNG.addEventListener('click', () => {
    const ok = ChartManager.exportPNG(state.rawData?.name || 'chart');
    if (ok) {
      showToast('Chart exported as PNG.', 'success');
    } else {
      showToast('Generate a chart first.', 'error');
    }
  });

  // ─── Keyboard Shortcut ────────────────────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runDetection();
    }
  });

  // ─── Initial Load ─────────────────────────────────────────────────────────
  // Auto-load sample sensor dataset and run detection on startup
  setTimeout(() => {
    loadSampleDataset('sensor');
    setTimeout(runDetection, 200);
  }, 300);

});
