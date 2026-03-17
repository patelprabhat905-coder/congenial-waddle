/**
 * AnomalyDetect Pro — Sample Data Generator
 * Generates realistic datasets for demonstration
 */

const SampleData = (() => {

  // Seeded pseudo-random for reproducibility
  function seededRandom(seed) {
    let s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) & 0xffffffff;
      return ((s >>> 0) / 0xffffffff);
    };
  }

  // Normal distribution using Box-Muller
  function normalRandom(rand, mean = 0, std = 1) {
    let u = 0, v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return mean + std * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  /**
   * IoT Sensor Dataset — temperature with seasonal trend + noise + spikes
   */
  function sensor(n = 200) {
    const rand = seededRandom(42);
    const values = [];
    const labels = [];
    const baseTemp = 22;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      // Sinusoidal base + drift
      const base = baseTemp + 4 * Math.sin(2 * Math.PI * t * 3) + 2 * Math.sin(2 * Math.PI * t * 0.5);
      const noise = normalRandom(rand, 0, 0.8);
      let value = base + noise;
      // Inject anomalies
      if ([18, 42, 75, 110, 150, 175, 192].includes(i)) {
        value += (rand() > 0.5 ? 1 : -1) * (8 + rand() * 10);
      }
      values.push(parseFloat(value.toFixed(3)));
      const date = new Date(2024, 0, 1, 0, i * 7);
      labels.push(`${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`);
    }
    return { values, labels, name: 'IoT Sensor Temperature', unit: '°C' };
  }

  /**
   * Financial Dataset — stock price with random walk + crashes/surges
   */
  function finance(n = 200) {
    const rand = seededRandom(137);
    const values = [];
    const labels = [];
    let price = 100;
    for (let i = 0; i < n; i++) {
      const change = normalRandom(rand, 0.02, 1.2);
      price = Math.max(1, price + change);
      let val = price;
      // Crash / surge anomalies
      if ([30, 65, 100, 140, 170].includes(i)) {
        val *= (rand() > 0.5 ? 1.08 + rand() * 0.12 : 0.88 - rand() * 0.12);
      }
      values.push(parseFloat(val.toFixed(2)));
      const d = new Date(2024, 0, 1 + i);
      labels.push(`${d.getMonth()+1}/${d.getDate()}`);
    }
    return { values, labels, name: 'Stock Price', unit: 'USD' };
  }

  /**
   * Network Traffic Dataset — packets/sec with DDoS spikes
   */
  function network(n = 200) {
    const rand = seededRandom(77);
    const values = [];
    const labels = [];
    for (let i = 0; i < n; i++) {
      const base = 300 + 100 * Math.sin(2 * Math.PI * i / 48);
      const noise = normalRandom(rand, 0, 30);
      let val = Math.max(10, base + noise);
      // DDoS spike
      if ([25, 26, 27, 80, 120, 121, 165].includes(i)) {
        val += 400 + rand() * 600;
      }
      // Dropout
      if ([50, 145].includes(i)) {
        val = 5 + rand() * 10;
      }
      values.push(parseFloat(val.toFixed(1)));
      labels.push(`T${i}`);
    }
    return { values, labels, name: 'Network Traffic', unit: 'pkt/s' };
  }

  /**
   * ECG / Heartbeat Dataset — sinusoidal cardiac signal with arrhythmia
   */
  function heartbeat(n = 200) {
    const rand = seededRandom(256);
    const values = [];
    const labels = [];
    for (let i = 0; i < n; i++) {
      // Simulate ECG: normal sinus rhythm
      const phase = (i % 20) / 20;
      let val = 0;
      if (phase < 0.05) val = 0.2 * Math.sin(Math.PI * phase / 0.05);
      else if (phase < 0.15) val = -0.1 * Math.sin(Math.PI * (phase - 0.05) / 0.1);
      else if (phase < 0.20) val = 1.0 * Math.sin(Math.PI * (phase - 0.15) / 0.05);
      else if (phase < 0.30) val = -0.5 * Math.sin(Math.PI * (phase - 0.20) / 0.10);
      else if (phase < 0.45) val = 0.3 * Math.sin(Math.PI * (phase - 0.30) / 0.15);
      else val = 0;
      val += normalRandom(rand, 0, 0.05);
      // Arrhythmia anomalies
      if ([38, 39, 95, 96, 97, 155].includes(i)) {
        val += (rand() > 0.5 ? 1 : -1) * (0.6 + rand() * 0.8);
      }
      values.push(parseFloat(val.toFixed(4)));
      labels.push(`${i}ms`);
    }
    return { values, labels, name: 'ECG Signal', unit: 'mV' };
  }

  return { sensor, finance, network, heartbeat };
})();


/**
 * AnomalyDetect Pro — Core Anomaly Detection Algorithms
 */
const Algorithms = (() => {

  // ─── Statistical Helpers ────────────────────────────────────────────────────

  function mean(arr) {
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  function std(arr, m) {
    const mu = m !== undefined ? m : mean(arr);
    const variance = arr.reduce((s, v) => s + (v - mu) ** 2, 0) / arr.length;
    return Math.sqrt(variance);
  }

  function percentile(sorted, p) {
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function sortedCopy(arr) {
    return [...arr].sort((a, b) => a - b);
  }

  function getSeverity(score, threshold) {
    const ratio = score / threshold;
    if (ratio >= 2.5) return 'high';
    if (ratio >= 1.5) return 'medium';
    return 'low';
  }

  // ─── Z-Score ─────────────────────────────────────────────────────────────────

  function zScore(values, threshold = 2.5) {
    const mu = mean(values);
    const sigma = std(values, mu);
    const anomalies = [];
    const scores = values.map((v, i) => {
      const z = sigma > 0 ? Math.abs((v - mu) / sigma) : 0;
      const isAnomaly = z > threshold;
      if (isAnomaly) {
        anomalies.push({
          index: i,
          value: v,
          score: parseFloat(z.toFixed(4)),
          severity: getSeverity(z, threshold),
          deviation: parseFloat((v - mu).toFixed(4))
        });
      }
      return z;
    });
    return {
      anomalies,
      scores,
      metadata: {
        mean: parseFloat(mu.toFixed(4)),
        std: parseFloat(sigma.toFixed(4)),
        upperBound: parseFloat((mu + threshold * sigma).toFixed(4)),
        lowerBound: parseFloat((mu - threshold * sigma).toFixed(4)),
        threshold,
        algorithm: 'Z-Score'
      }
    };
  }

  // ─── IQR ─────────────────────────────────────────────────────────────────────

  function iqr(values, multiplier = 1.5) {
    const sorted = sortedCopy(values);
    const q1 = percentile(sorted, 25);
    const q3 = percentile(sorted, 75);
    const iqrVal = q3 - q1;
    const lowerFence = q1 - multiplier * iqrVal;
    const upperFence = q3 + multiplier * iqrVal;
    const mu = mean(values);

    const anomalies = [];
    const scores = values.map((v, i) => {
      const dist = Math.max(0, Math.max(lowerFence - v, v - upperFence));
      const score = iqrVal > 0 ? dist / iqrVal : 0;
      const isAnomaly = v < lowerFence || v > upperFence;
      if (isAnomaly) {
        anomalies.push({
          index: i,
          value: v,
          score: parseFloat(score.toFixed(4)),
          severity: getSeverity(score, multiplier),
          deviation: parseFloat((v - mu).toFixed(4))
        });
      }
      return score;
    });

    return {
      anomalies,
      scores,
      metadata: {
        mean: parseFloat(mu.toFixed(4)),
        std: parseFloat(std(values, mu).toFixed(4)),
        upperBound: parseFloat(upperFence.toFixed(4)),
        lowerBound: parseFloat(lowerFence.toFixed(4)),
        q1: parseFloat(q1.toFixed(4)),
        q3: parseFloat(q3.toFixed(4)),
        threshold: multiplier,
        algorithm: 'IQR'
      }
    };
  }

  // ─── Moving Average ───────────────────────────────────────────────────────────

  function movingAverage(values, windowSize = 10, threshold = 2.5) {
    const mu = mean(values);
    const sigma = std(values, mu);
    const movAvg = [];
    const upperBands = [];
    const lowerBands = [];
    const anomalies = [];
    const scores = [];

    for (let i = 0; i < values.length; i++) {
      const start = Math.max(0, i - Math.floor(windowSize / 2));
      const end = Math.min(values.length, i + Math.ceil(windowSize / 2));
      const window = values.slice(start, end);
      const wMean = mean(window);
      const wStd = std(window, wMean);
      movAvg.push(parseFloat(wMean.toFixed(4)));
      upperBands.push(parseFloat((wMean + threshold * wStd).toFixed(4)));
      lowerBands.push(parseFloat((wMean - threshold * wStd).toFixed(4)));

      const deviation = Math.abs(values[i] - wMean);
      const score = wStd > 0 ? deviation / wStd : 0;
      scores.push(score);

      if (score > threshold) {
        anomalies.push({
          index: i,
          value: values[i],
          score: parseFloat(score.toFixed(4)),
          severity: getSeverity(score, threshold),
          deviation: parseFloat((values[i] - wMean).toFixed(4))
        });
      }
    }

    return {
      anomalies,
      scores,
      metadata: {
        mean: parseFloat(mu.toFixed(4)),
        std: parseFloat(sigma.toFixed(4)),
        upperBound: parseFloat((mu + threshold * sigma).toFixed(4)),
        lowerBound: parseFloat((mu - threshold * sigma).toFixed(4)),
        movingAverage: movAvg,
        upperBands,
        lowerBands,
        threshold,
        windowSize,
        algorithm: 'Moving Average'
      }
    };
  }

  // ─── Isolation Forest (Simulated) ────────────────────────────────────────────
  // A real Isolation Forest is complex; this simulates isolation scores
  // using randomized sub-sampling and path-length approximation

  function isolationForest(values, contamination = 0.05, numTrees = 100) {
    const n = values.length;
    const subSampleSize = Math.min(256, n);
    const mu = mean(values);
    const sigma = std(values, mu);

    // Compute an approximate isolation score for each point
    // Score ≈ based on how many sub-samples "isolate" this point quickly
    const anomalyScores = values.map((v) => {
      let totalPathLen = 0;
      for (let t = 0; t < numTrees; t++) {
        // Random subsample
        const sub = [];
        for (let s = 0; s < subSampleSize; s++) {
          sub.push(values[Math.floor(Math.random() * n)]);
        }
        sub.sort((a, b) => a - b);
        // Path length: count of splits needed to isolate v
        let lo = sub[0], hi = sub[sub.length - 1];
        let depth = 0;
        let subArr = [...sub];
        while (subArr.length > 1) {
          const splitVal = lo + Math.random() * (hi - lo);
          const leftPart = subArr.filter(x => x <= splitVal);
          const rightPart = subArr.filter(x => x > splitVal);
          if (v <= splitVal) { subArr = leftPart; hi = splitVal; }
          else { subArr = rightPart; lo = splitVal; }
          depth++;
          if (depth > 20) break;
        }
        totalPathLen += depth;
      }
      const avgPath = totalPathLen / numTrees;
      // c(n) normalization factor
      const cn = subSampleSize > 2
        ? 2 * (Math.log(subSampleSize - 1) + 0.5772156649) - 2 * (subSampleSize - 1) / subSampleSize
        : 1;
      const score = Math.pow(2, -avgPath / cn);
      return score; // 0 = normal, 1 = anomaly
    });

    // Threshold based on contamination
    const sortedScores = [...anomalyScores].sort((a, b) => b - a);
    const cutoff = sortedScores[Math.floor(contamination * n)] || sortedScores[0];

    const anomalies = [];
    anomalyScores.forEach((score, i) => {
      if (score >= cutoff) {
        const deviation = parseFloat((values[i] - mu).toFixed(4));
        anomalies.push({
          index: i,
          value: values[i],
          score: parseFloat(score.toFixed(6)),
          severity: score >= cutoff * 1.2 ? 'high' : score >= cutoff * 1.05 ? 'medium' : 'low',
          deviation
        });
      }
    });

    const maxScore = Math.max(...anomalyScores);
    return {
      anomalies,
      scores: anomalyScores.map(s => parseFloat((s / maxScore).toFixed(4))),
      metadata: {
        mean: parseFloat(mu.toFixed(4)),
        std: parseFloat(sigma.toFixed(4)),
        upperBound: parseFloat((mu + 2 * sigma).toFixed(4)),
        lowerBound: parseFloat((mu - 2 * sigma).toFixed(4)),
        threshold: parseFloat(cutoff.toFixed(6)),
        contamination,
        algorithm: 'Isolation Forest'
      }
    };
  }

  // ─── DBSCAN-like (1D Density-based) ──────────────────────────────────────────
  // Simplified 1D DBSCAN: points not reachable from any core point → anomaly

  function dbscan(values, contamination = 0.05) {
    const n = values.length;
    const mu = mean(values);
    const sigma = std(values, mu);

    // Estimate epsilon based on data scale
    const sorted = sortedCopy(values);
    const iqrVal = percentile(sorted, 75) - percentile(sorted, 25);
    const eps = 1.5 * iqrVal / Math.sqrt(n);
    const minPts = Math.max(2, Math.floor(Math.sqrt(n) * 0.3));

    // Compute local density for each point
    const densities = values.map((v, i) => {
      const neighbors = values.filter(u => Math.abs(u - v) <= eps);
      return neighbors.length;
    });

    // Core points: density >= minPts
    const isCore = densities.map(d => d >= minPts);

    // Score: inverse of density (normalized)
    const maxDens = Math.max(...densities);
    const scores = densities.map(d => parseFloat((1 - d / maxDens).toFixed(4)));

    // Determine anomaly threshold using contamination
    const sortedScores = [...scores].sort((a, b) => b - a);
    const cutoffScore = sortedScores[Math.floor(contamination * n)] || 0;

    const anomalies = [];
    scores.forEach((score, i) => {
      if (!isCore[i] && score >= cutoffScore) {
        const deviation = parseFloat((values[i] - mu).toFixed(4));
        anomalies.push({
          index: i,
          value: values[i],
          score: parseFloat(score.toFixed(4)),
          severity: score > 0.85 ? 'high' : score > 0.65 ? 'medium' : 'low',
          deviation
        });
      }
    });

    return {
      anomalies,
      scores,
      metadata: {
        mean: parseFloat(mu.toFixed(4)),
        std: parseFloat(sigma.toFixed(4)),
        upperBound: parseFloat((mu + 2.5 * sigma).toFixed(4)),
        lowerBound: parseFloat((mu - 2.5 * sigma).toFixed(4)),
        eps: parseFloat(eps.toFixed(4)),
        minPts,
        threshold: parseFloat(cutoffScore.toFixed(4)),
        algorithm: 'DBSCAN'
      }
    };
  }

  // ─── Public API ───────────────────────────────────────────────────────────────

  function run(values, algorithm, settings) {
    const { sensitivity, windowSize, contamination } = settings;
    const contRate = contamination / 100;

    switch (algorithm) {
      case 'zscore':     return zScore(values, sensitivity);
      case 'iqr':        return iqr(values, sensitivity * 0.6);
      case 'movingavg':  return movingAverage(values, windowSize, sensitivity);
      case 'isolation':  return isolationForest(values, contRate);
      case 'dbscan':     return dbscan(values, contRate);
      default:           return zScore(values, sensitivity);
    }
  }

  function computeStats(values) {
    const mu = mean(values);
    const s  = std(values, mu);
    const sorted = sortedCopy(values);
    return {
      mean:   parseFloat(mu.toFixed(4)),
      std:    parseFloat(s.toFixed(4)),
      min:    parseFloat(sorted[0].toFixed(4)),
      max:    parseFloat(sorted[sorted.length - 1].toFixed(4)),
      q1:     parseFloat(percentile(sorted, 25).toFixed(4)),
      median: parseFloat(percentile(sorted, 50).toFixed(4)),
      q3:     parseFloat(percentile(sorted, 75).toFixed(4)),
      count:  values.length
    };
  }

  return { run, computeStats };
})();
