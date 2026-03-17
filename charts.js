/**
 * AnomalyDetect Pro — Chart Visualization Module
 * Handles all Chart.js rendering, updates, and export
 */

const ChartManager = (() => {

  let mainChartInstance   = null;
  let severityChartInst   = null;

  // ─── Color Palette ────────────────────────────────────────────────────────

  const COLORS = {
    normal:       'rgba(66,153,225,0.8)',
    normalBorder: '#4299e1',
    anomalyHigh:  'rgba(252,92,92,1)',
    anomalyMed:   'rgba(237,137,54,1)',
    anomalyLow:   'rgba(246,224,94,1)',
    movAvg:       'rgba(159,122,234,0.9)',
    bandFill:     'rgba(66,153,225,0.06)',
    bandBorder:   'rgba(66,153,225,0.25)',
    gridLine:     'rgba(255,255,255,0.06)',
    tick:         '#4a5568',
    tooltip:      '#0d1421',
  };

  // ─── Chart Defaults ──────────────────────────────────────────────────────

  function applyDefaults() {
    Chart.defaults.color = '#8898aa';
    Chart.defaults.font.family = "'Inter', sans-serif";
    Chart.defaults.font.size = 11;
  }

  // ─── Build Datasets ──────────────────────────────────────────────────────

  function buildDatasets(values, anomalyIndices, metadata, settings, chartType) {
    const datasets = [];
    const isScatter = chartType === 'scatter';
    const isBar     = chartType === 'bar';

    // 1. Confidence Band — Upper (invisible line used as fill target)
    if (settings.showConfidence && metadata.upperBound !== undefined) {
      datasets.push({
        label: 'Upper Bound',
        data: values.map(() => metadata.upperBound),
        borderColor: COLORS.bandBorder,
        borderWidth: 1,
        borderDash: [6, 3],
        pointRadius: 0,
        fill: false,
        tension: 0,
        order: 10,
        type: 'line',
        yAxisID: 'y'
      });
    }

    // 2. Confidence Band — Lower
    if (settings.showConfidence && metadata.lowerBound !== undefined) {
      datasets.push({
        label: 'Lower Bound',
        data: values.map(() => metadata.lowerBound),
        borderColor: COLORS.bandBorder,
        borderWidth: 1,
        borderDash: [6, 3],
        pointRadius: 0,
        fill: '-1',           // fill between upper and lower
        backgroundColor: COLORS.bandFill,
        tension: 0,
        order: 10,
        type: 'line',
        yAxisID: 'y'
      });
    }

    // 3. Moving average line (if available from algorithm or computed)
    if (settings.showMA && metadata.movingAverage) {
      datasets.push({
        label: 'Moving Avg',
        data: metadata.movingAverage,
        borderColor: COLORS.movAvg,
        borderWidth: 1.5,
        pointRadius: 0,
        fill: false,
        tension: 0.3,
        order: 5,
        type: 'line',
        yAxisID: 'y'
      });
    }

    // 4. Normal data points
    const anomalySet = new Set(anomalyIndices);
    const normalData = values.map((v, i) => anomalySet.has(i) ? null : v);
    const anomalyData = values.map((v, i) => anomalySet.has(i) ? v : null);

    if (isScatter) {
      // Scatter normal
      datasets.push({
        label: 'Normal',
        data: values.map((v, i) => anomalySet.has(i) ? null : { x: i, y: v }),
        backgroundColor: COLORS.normal,
        borderColor: COLORS.normalBorder,
        borderWidth: 1,
        pointRadius: 4,
        pointHoverRadius: 6,
        type: 'scatter',
        order: 2,
        yAxisID: 'y'
      });
      // Scatter anomaly
      datasets.push({
        label: 'Anomaly',
        data: values.map((v, i) => anomalySet.has(i) ? { x: i, y: v } : null),
        backgroundColor: 'rgba(252,92,92,0.9)',
        borderColor: '#fc5c5c',
        borderWidth: 2,
        pointRadius: 6,
        pointHoverRadius: 9,
        pointStyle: 'triangle',
        type: 'scatter',
        order: 1,
        yAxisID: 'y'
      });
    } else if (isBar) {
      // Bar chart
      datasets.push({
        label: 'Normal',
        data: normalData,
        backgroundColor: 'rgba(66,153,225,0.5)',
        borderColor: COLORS.normalBorder,
        borderWidth: 1,
        order: 2,
        yAxisID: 'y'
      });
      datasets.push({
        label: 'Anomaly',
        data: anomalyData,
        backgroundColor: 'rgba(252,92,92,0.7)',
        borderColor: '#fc5c5c',
        borderWidth: 1,
        order: 1,
        yAxisID: 'y'
      });
    } else {
      // Line chart (default)
      datasets.push({
        label: 'Normal',
        data: normalData,
        borderColor: COLORS.normalBorder,
        backgroundColor: 'rgba(66,153,225,0.06)',
        borderWidth: 1.5,
        pointRadius: 2,
        pointHoverRadius: 5,
        fill: false,
        tension: 0.2,
        spanGaps: false,
        order: 2,
        type: 'line',
        yAxisID: 'y'
      });
      datasets.push({
        label: 'Anomaly',
        data: anomalyData,
        borderColor: 'transparent',
        backgroundColor: 'rgba(252,92,92,0.9)',
        pointRadius: 6,
        pointHoverRadius: 9,
        pointStyle: 'triangle',
        pointBorderColor: '#fc5c5c',
        pointBorderWidth: 2,
        fill: false,
        spanGaps: false,
        tension: 0,
        order: 1,
        type: 'line',
        yAxisID: 'y'
      });
    }

    return datasets;
  }

  // ─── Main Chart ──────────────────────────────────────────────────────────

  function renderMainChart({ values, labels, anomalyResult, settings, chartType, datasetName }) {
    const ctx = document.getElementById('mainChart');
    if (!ctx) return;

    // Destroy previous
    if (mainChartInstance) {
      mainChartInstance.destroy();
      mainChartInstance = null;
    }

    const { anomalies, metadata } = anomalyResult;
    const anomalyIndices = anomalies.map(a => a.index);

    const datasets = buildDatasets(values, anomalyIndices, metadata, settings, chartType);

    const chartConfig = {
      type: chartType === 'scatter' ? 'scatter' : (chartType === 'bar' ? 'bar' : 'line'),
      data: {
        labels: labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: {
              color: '#8898aa',
              usePointStyle: true,
              pointStyleWidth: 8,
              font: { size: 11 },
              filter: (item) => {
                // Hide boundary lines from legend if not showing confidence
                if (!settings.showConfidence && (item.text === 'Upper Bound' || item.text === 'Lower Bound')) return false;
                if (!settings.showMA && item.text === 'Moving Avg') return false;
                return true;
              },
              padding: 16
            }
          },
          tooltip: {
            backgroundColor: COLORS.tooltip,
            borderColor: 'rgba(255,255,255,0.1)',
            borderWidth: 1,
            titleColor: '#e8edf5',
            bodyColor: '#8898aa',
            padding: 10,
            callbacks: {
              title: (items) => {
                const idx = items[0].dataIndex;
                return `Index: ${idx} | ${labels[idx] || ''}`;
              },
              label: (item) => {
                if (item.dataset.label === 'Anomaly') {
                  const a = anomalies.find(x => x.index === item.dataIndex);
                  if (a) {
                    return [
                      ` ⚠ Anomaly Detected`,
                      ` Value: ${a.value}`,
                      ` Score: ${a.score}`,
                      ` Severity: ${a.severity.toUpperCase()}`,
                      ` Deviation: ${a.deviation}`
                    ];
                  }
                }
                const val = item.raw;
                return ` Value: ${typeof val === 'object' ? val.y : val}`;
              }
            }
          },
          zoom: {
            zoom: {
              wheel: { enabled: true },
              pinch: { enabled: true },
              mode: 'x',
            },
            pan: {
              enabled: true,
              mode: 'x',
            }
          }
        },
        scales: {
          x: {
            grid: {
              color: COLORS.gridLine,
              tickColor: 'transparent'
            },
            ticks: {
              color: COLORS.tick,
              maxTicksLimit: 15,
              maxRotation: 0
            },
            border: { color: 'rgba(255,255,255,0.05)' }
          },
          y: {
            grid: {
              color: COLORS.gridLine,
              tickColor: 'transparent'
            },
            ticks: {
              color: COLORS.tick,
              padding: 8
            },
            border: { color: 'rgba(255,255,255,0.05)' }
          }
        },
        animation: {
          duration: 500,
          easing: 'easeInOutQuart'
        }
      }
    };

    mainChartInstance = new Chart(ctx, chartConfig);
    return mainChartInstance;
  }

  // ─── Severity Doughnut Chart ──────────────────────────────────────────────

  function renderSeverityChart(high, medium, low) {
    const ctx = document.getElementById('severityChart');
    if (!ctx) return;

    if (severityChartInst) {
      severityChartInst.destroy();
      severityChartInst = null;
    }

    const total = high + medium + low;

    if (total === 0) {
      // Render empty state
      severityChartInst = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: ['No Anomalies'],
          datasets: [{
            data: [1],
            backgroundColor: ['rgba(255,255,255,0.05)'],
            borderColor: ['rgba(255,255,255,0.08)'],
            borderWidth: 1
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '72%',
          plugins: {
            legend: { display: false },
            tooltip: { enabled: false }
          }
        }
      });
      return;
    }

    severityChartInst = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['High', 'Medium', 'Low'],
        datasets: [{
          data: [high, medium, low],
          backgroundColor: [
            'rgba(252,92,92,0.85)',
            'rgba(237,137,54,0.85)',
            'rgba(246,224,94,0.85)'
          ],
          borderColor: [
            'rgba(252,92,92,0.3)',
            'rgba(237,137,54,0.3)',
            'rgba(246,224,94,0.3)'
          ],
          borderWidth: 2,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0d1421',
            borderColor: 'rgba(255,255,255,0.1)',
            borderWidth: 1,
            titleColor: '#e8edf5',
            bodyColor: '#8898aa',
            callbacks: {
              label: (item) => {
                const pct = ((item.raw / total) * 100).toFixed(1);
                return ` ${item.label}: ${item.raw} (${pct}%)`;
              }
            }
          }
        },
        animation: { duration: 400 }
      }
    });
    return severityChartInst;
  }

  // ─── Reset Zoom ───────────────────────────────────────────────────────────

  function resetZoom() {
    if (mainChartInstance && mainChartInstance.resetZoom) {
      mainChartInstance.resetZoom();
    }
  }

  // ─── Export Chart as PNG ──────────────────────────────────────────────────

  function exportPNG(datasetName = 'anomaly-chart') {
    if (!mainChartInstance) return false;
    const url = mainChartInstance.toBase64Image('image/png', 1.0);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${datasetName.replace(/\s+/g, '_')}_anomaly_chart.png`;
    a.click();
    return true;
  }

  // ─── Destroy Charts ───────────────────────────────────────────────────────

  function destroy() {
    if (mainChartInstance) { mainChartInstance.destroy(); mainChartInstance = null; }
    if (severityChartInst) { severityChartInst.destroy(); severityChartInst = null; }
  }

  return {
    applyDefaults,
    renderMainChart,
    renderSeverityChart,
    resetZoom,
    exportPNG,
    destroy
  };
})();
